/**
 * CHÁCARA CONECTA — PENDÊNCIAS DE APROVAÇÃO NA ENTRADA DO PAINEL (v1.17)
 *
 * Junta, num só lugar, tudo o que está esperando a gestão liberar: cadastros de moradores,
 * Guia Comercial, Clube de Benefícios, food trucks, fotos do Mural, profissionais da academia
 * e cadastros de patrocinadores (só super admin). Cada fila é lida com as permissões normais;
 * uma fila que falhar ao carregar não derruba as outras. As filas lidas do servidor são
 * conferidas por `refresh()`, que o painel chama sempre que a entrada (Dashboard) abre.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { BellRing, CheckCircle2, ChevronRight, RefreshCw } from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import { ApprovalStatus } from '../../domain/models';
import { listBenefitPartnersFromFirestore } from '../../services/benefitClubService';
import { listPendingSubmissions } from '../../services/foodTruckSignupService';
import { sponsorshipApi } from '../../services/sponsorshipService';
import { contractsApi } from '../../services/sponsorshipContractsService';

export type PendingSectionId =
  | 'settings'
  | 'commercial_guide'
  | 'benefits'
  | 'gastronomy'
  | 'memories'
  | 'gym'
  | 'sponsorship';

export interface PendingQueue {
  section: PendingSectionId;
  label: string;
  count: number;
}

export function useAdminPendingCounts(options: {
  tenantId: string;
  canSeeResidents: boolean;
  canSeeAdminQueues: boolean;
  isSuperAdmin: boolean;
}) {
  const { tenantId, canSeeResidents, canSeeAdminQueues, isSuperAdmin } = options;
  const { residentDirectory, adminCommercialGuideItems, adminMemoryPhotos, adminGymProfessionals } =
    useTenant();
  const [remote, setRemote] = useState<{ benefits: number; trucks: number; sponsors: number; contracts: number; overdue: number }>({
    benefits: 0,
    trucks: 0,
    sponsors: 0,
    contracts: 0,
    overdue: 0,
  });
  const [loading, setLoading] = useState(false);

  const refresh = useCallback(async () => {
    if (!canSeeAdminQueues) return;
    setLoading(true);
    const [benefitsRes, trucksRes, sponsorsRes, alertsRes] = await Promise.allSettled([
      listBenefitPartnersFromFirestore(tenantId),
      listPendingSubmissions(tenantId),
      isSuperAdmin ? sponsorshipApi.overview(tenantId) : Promise.resolve(null),
      isSuperAdmin ? contractsApi.alerts(tenantId) : Promise.resolve(null),
    ]);
    const alerts = alertsRes.status === 'fulfilled' ? alertsRes.value : null;
    setRemote({
      benefits:
        benefitsRes.status === 'fulfilled'
          ? benefitsRes.value.filter((b) => b.status === 'pending').length
          : 0,
      trucks: trucksRes.status === 'fulfilled' ? trucksRes.value.length : 0,
      sponsors:
        sponsorsRes.status === 'fulfilled' && sponsorsRes.value ? sponsorsRes.value.pendingReview : 0,
      contracts: alerts ? alerts.contractsAwaitingApproval : 0,
      overdue: alerts ? alerts.overdueCount : 0,
    });
    setLoading(false);
  }, [canSeeAdminQueues, isSuperAdmin, tenantId]);

  const queues = useMemo<PendingQueue[]>(() => {
    const list: PendingQueue[] = [];
    if (canSeeResidents) {
      list.push({
        section: 'settings',
        label: 'Cadastros de moradores',
        count: residentDirectory.filter((r) => r.membership.status === ApprovalStatus.PENDING_APPROVAL)
          .length,
      });
    }
    if (canSeeAdminQueues) {
      list.push(
        {
          section: 'commercial_guide',
          label: 'Guia Comercial',
          count: adminCommercialGuideItems.filter((i) => i.status === 'pending').length,
        },
        { section: 'benefits', label: 'Clube de Benefícios', count: remote.benefits },
        { section: 'gastronomy', label: 'Cadastros de food trucks', count: remote.trucks },
        {
          section: 'memories',
          label: 'Fotos do Mural de Memórias',
          count: adminMemoryPhotos.filter((p) => p.moderationStatus === 'pending').length,
        },
        {
          section: 'gym',
          label: 'Profissionais da Academia',
          count: adminGymProfessionals.filter((p) =>
            ['pending', 'update_requested'].includes(p.approvalStatus),
          ).length,
        },
      );
    }
    if (isSuperAdmin) {
      list.push(
        { section: 'sponsorship', label: 'Cadastros de patrocinadores', count: remote.sponsors },
        { section: 'sponsorship', label: 'Contratos de patrocínio aguardando aprovação', count: remote.contracts },
        { section: 'sponsorship', label: 'Parcelas de patrocínio em atraso', count: remote.overdue },
      );
    }
    return list;
  }, [
    adminCommercialGuideItems,
    adminGymProfessionals,
    adminMemoryPhotos,
    canSeeAdminQueues,
    canSeeResidents,
    isSuperAdmin,
    remote,
    residentDirectory,
  ]);

  const total = queues.reduce((n, q) => n + q.count, 0);
  const countBySection = useMemo(() => {
    const map: Partial<Record<PendingSectionId, number>> = {};
    for (const q of queues) map[q.section] = (map[q.section] || 0) + q.count;
    return map;
  }, [queues]);

  return { queues, total, countBySection, loading, refresh };
}

export const AdminPendingApprovalsCard: React.FC<{
  queues: PendingQueue[];
  total: number;
  loading: boolean;
  onRefresh: () => void;
  onOpen: (section: PendingSectionId) => void;
}> = ({ queues, total, loading, onRefresh, onOpen }) => {
  const waiting = queues.filter((q) => q.count > 0);

  if (total === 0) {
    return (
      <div className="rounded-2xl bg-emerald-50 border border-emerald-200 px-5 py-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-emerald-900">
          <CheckCircle2 className="w-5 h-5" />
          <span>{loading ? 'Conferindo pendências…' : 'Nada aguardando aprovação'}</span>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Conferir pendências de novo"
          className="p-2 rounded-xl text-emerald-900 hover:bg-emerald-100 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="Aguardando aprovação"
      className="rounded-2xl bg-amber-50 border-2 border-amber-300 p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-amber-900">
          <BellRing className="w-5 h-5" />
          <h2 className="font-editorial text-lg font-semibold">
            {total === 1 ? '1 item aguardando aprovação' : `${total} itens aguardando aprovação`}
          </h2>
        </div>
        <button
          type="button"
          onClick={onRefresh}
          aria-label="Conferir pendências de novo"
          className="p-2 rounded-xl text-amber-900 hover:bg-amber-100 cursor-pointer"
        >
          <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
        </button>
      </div>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {waiting.map((q) => (
          <li key={q.label}>
            <button
              type="button"
              onClick={() => onOpen(q.section)}
              className="w-full min-h-[52px] rounded-xl bg-white border border-amber-200 hover:border-amber-400 px-4 py-2.5 flex items-center justify-between gap-3 text-left cursor-pointer"
            >
              <span className="text-sm font-semibold text-[#0B3B5A]">{q.label}</span>
              <span className="flex items-center gap-1.5 shrink-0">
                <span className="min-w-[28px] h-7 px-2 rounded-full bg-amber-500 text-white text-xs font-bold flex items-center justify-center tabular-nums">
                  {q.count}
                </span>
                <ChevronRight className="w-4 h-4 text-amber-700" />
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
};
