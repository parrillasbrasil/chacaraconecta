/**
 * CHÁCARA CONECTA — MÓDULO "PATROCÍNIOS" (somente super admin)
 * Fase 1: Dashboard, Patrocinadores, Convites de cadastro, Categorias e cotas, Configurações.
 * Fase 2: Contratos (modelo, PDF, assinatura, versões, renovação), Financeiro e Documentos.
 * Publicidade, TV, agenda, contrapartidas e relatórios entram nas próximas fases.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Building2, FileSignature, FolderLock, LayoutDashboard, Layers, Mail, RefreshCw, Settings, Users, Wallet } from 'lucide-react';
import { sponsorshipApi, type SponsorshipOverview, type SponsorshipSettings } from '../../../services/sponsorshipService';
import { SponsorshipCategories } from './SponsorshipCategories';
import { SponsorshipInvites } from './SponsorshipInvites';
import { SponsorshipSponsors } from './SponsorshipSponsors';
import { SponsorshipContracts } from './SponsorshipContracts';
import { MonthlyRevenueChart, SponsorshipFinance } from './SponsorshipFinance';
import { ContractorSettingsPanel, SponsorshipDocuments } from './SponsorshipDocuments';
import { contractsApi, type FinanceOverview, type SponsorshipAlerts } from '../../../services/sponsorshipContractsService';
import { formatCentsBrl } from '../../../../shared/sponsorship';
import { formatDateBr } from '../../../../shared/sponsorshipContracts';
import { Field, inputClass } from '../../sponsorship/SponsorProfileForms';
import { btnPrimary, btnSecondary, cardClass, ErrorBox, Spinner } from './ui';

type Tab = 'dashboard' | 'sponsors' | 'invites' | 'categories' | 'contracts' | 'finance' | 'documents' | 'settings';

const TABS: Array<{ id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'sponsors', label: 'Patrocinadores', icon: Building2 },
  { id: 'invites', label: 'Convites de cadastro', icon: Mail },
  { id: 'categories', label: 'Categorias e cotas', icon: Layers },
  { id: 'contracts', label: 'Contratos', icon: FileSignature },
  { id: 'finance', label: 'Financeiro', icon: Wallet },
  { id: 'documents', label: 'Documentos', icon: FolderLock },
  { id: 'settings', label: 'Configurações', icon: Settings },
];

const Kpi: React.FC<{ label: string; value: number | string; hint?: string; tone?: 'default' | 'alert' }> = ({ label, value, hint, tone }) => (
  <div className={`${cardClass} ${tone === 'alert' ? 'border-amber-300 bg-amber-50' : ''}`}>
    <p className="text-xs text-[#16232D]/65">{label}</p>
    <p className="font-editorial text-3xl font-semibold text-[#0B3B5A] mt-1">{value}</p>
    {hint && <p className="text-[11px] text-[#16232D]/55 mt-0.5">{hint}</p>}
  </div>
);

const Dashboard: React.FC<{ tenantId: string; onGo: (t: Tab) => void }> = ({ tenantId, onGo }) => {
  const [data, setData] = useState<SponsorshipOverview | null>(null);
  const [alerts, setAlerts] = useState<SponsorshipAlerts | null>(null);
  const [finance, setFinance] = useState<FinanceOverview | null>(null);
  const [error, setError] = useState('');
  const year = new Date().getMonth() === 11 ? new Date().getFullYear() + 1 : new Date().getFullYear();
  const load = useCallback(() => {
    setError('');
    sponsorshipApi.overview(tenantId).then(setData).catch((e: Error) => setError(e.message));
    // Contratos/financeiro: se falhar, o restante do painel continua aparecendo.
    contractsApi.alerts(tenantId).then(setAlerts).catch(() => setAlerts(null));
    contractsApi.finance(tenantId, year).then(setFinance).catch(() => setFinance(null));
  }, [tenantId, year]);
  useEffect(load, [load]);

  if (error) return <ErrorBox text={error} />;
  if (!data) return <Spinner />;
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" onClick={load} className={btnSecondary}>
          <RefreshCw className="w-4 h-4" /> Atualizar
        </button>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Patrocinadores ativos na vitrine" value={data.activeSponsors} hint={`${data.totalSponsors} cadastrados`} />
        <Kpi label="Cotas comercializadas" value={data.slotsUsed} hint={`de ${data.slotsTotal} cotas ativas`} />
        <Kpi label="Cotas disponíveis" value={data.slotsAvailable} />
        <Kpi label="Cadastros aguardando aprovação" value={data.pendingReview} tone={data.pendingReview ? 'alert' : 'default'} />
        <Kpi label="Convites abertos" value={data.openInvites} hint="aguardando preenchimento" />
        <Kpi label="Correções solicitadas" value={data.correctionRequested} />
        <Kpi label="Aprovados não publicados" value={data.unpublishedSponsors} />
        {alerts && (
          <>
            <Kpi label="Contratos aguardando aprovação" value={alerts.contractsAwaitingApproval} tone={alerts.contractsAwaitingApproval ? 'alert' : 'default'} />
            <Kpi label="Contratos aguardando assinatura" value={alerts.contractsAwaitingSignature} tone={alerts.contractsAwaitingSignature ? 'alert' : 'default'} />
            <Kpi label="Contratos vigentes / assinados" value={alerts.contractsActive} />
          </>
        )}
      </div>

      {finance && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <Kpi label={`Receita contratada ${finance.year}`} value={formatCentsBrl(finance.kpis.contractedCents)} />
          <Kpi label="Recebido" value={formatCentsBrl(finance.kpis.receivedCents)} />
          <Kpi label="A receber" value={formatCentsBrl(finance.kpis.openCents)} />
          <Kpi label="Em atraso" value={formatCentsBrl(finance.kpis.overdueCents)} hint={`${finance.kpis.overdueCount} parcela(s)`} tone={finance.kpis.overdueCount ? 'alert' : 'default'} />
        </div>
      )}

      {alerts && (alerts.overdueCount > 0 || alerts.dueSoon.length > 0 || alerts.expiringContracts.length > 0) && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
          {(alerts.overdueCount > 0 || alerts.dueSoon.length > 0) && (
            <div className={`${cardClass} space-y-2`}>
              <h3 className="text-sm font-semibold text-[#0B3B5A]">Vencimentos</h3>
              {alerts.overdueCount > 0 && (
                <p className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-sm text-red-800">
                  {alerts.overdueCount} parcela(s) em atraso, somando {formatCentsBrl(alerts.overdueCents)}.{' '}
                  <button type="button" className="underline font-semibold cursor-pointer" onClick={() => onGo('finance')}>Ver no Financeiro</button>
                </p>
              )}
              <ul className="text-xs divide-y divide-[#0B3B5A]/10">
                {alerts.dueSoon.map((d) => (
                  <li key={d.receivableId} className="py-1.5 flex justify-between gap-2">
                    <span>{d.sponsorName} · {d.sequence}/{d.total}</span>
                    <span className="tabular-nums">{formatDateBr(d.dueDate)} · {formatCentsBrl(d.openCents)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {alerts.expiringContracts.length > 0 && (
            <div className={`${cardClass} space-y-2`}>
              <h3 className="text-sm font-semibold text-[#0B3B5A]">Contratos perto do fim (renovação)</h3>
              <ul className="text-xs divide-y divide-[#0B3B5A]/10">
                {alerts.expiringContracts.map((c) => (
                  <li key={c.contractId} className="py-1.5 flex justify-between gap-2">
                    <span>{c.number} · {c.sponsorName}</span>
                    <span className={c.daysLeft <= 15 ? 'text-red-700 font-semibold' : ''}>{c.daysLeft} dia(s) · {formatDateBr(c.endDate)}</span>
                  </li>
                ))}
              </ul>
              <button type="button" className={btnSecondary} onClick={() => onGo('contracts')}>Abrir contratos</button>
            </div>
          )}
        </div>
      )}

      {finance && <MonthlyRevenueChart data={finance.monthly} />}

      <div className={cardClass}>
        <h3 className="text-sm font-semibold text-[#0B3B5A] mb-3">Ocupação das cotas</h3>
        {data.categories.length === 0 ? (
          <div className="text-sm text-[#16232D]/70 space-y-2">
            <p>Nenhuma categoria cadastrada ainda.</p>
            <button type="button" onClick={() => onGo('categories')} className={btnPrimary}>Configurar categorias e cotas</button>
          </div>
        ) : (
          <ul className="space-y-3">
            {data.categories.map((c) => {
              const pct = c.slots ? Math.round((c.usedSlots / c.slots) * 100) : 0;
              return (
                <li key={c.categoryId}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-semibold text-[#0B3B5A]">{c.name} · {c.referenceYear}</span>
                    <span className="text-[#16232D]/70">{c.usedSlots} de {c.slots} ({c.availableSlots} {c.availableSlots === 1 ? 'livre' : 'livres'})</span>
                  </div>
                  <div className="h-3 rounded-full bg-[#F1F6F6] overflow-hidden" role="img" aria-label={`${pct}% ocupado`}>
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: c.color || '#2F7D24' }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="text-[11px] text-[#16232D]/55">
        Divulgações programadas e contrapartidas entram na Fase 3 do módulo.
      </p>
    </div>
  );
};

const SettingsPanel: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const [s, setS] = useState<SponsorshipSettings | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    sponsorshipApi.getSettings(tenantId).then(setS).catch((e: Error) => setError(e.message));
  }, [tenantId]);
  if (error && !s) return <ErrorBox text={error} />;
  if (!s) return <Spinner />;
  return (
    <div className={`${cardClass} space-y-4 max-w-xl`}>
      <Field label="Validade padrão dos convites (dias)" hint="Entre 1 e 180 dias. Pode ser alterada em cada convite.">
        <input type="number" min={1} max={180} className={inputClass} value={s.inviteValidityDays} onChange={(e) => setS({ ...s, inviteValidityDays: Number(e.target.value) })} />
      </Field>
      <Field label="E-mail para avisos de novos cadastros" hint="Em branco: usa o e-mail do administrador principal.">
        <input type="email" className={inputClass} value={s.notifyEmail} onChange={(e) => setS({ ...s, notifyEmail: e.target.value })} />
      </Field>
      {error && <ErrorBox text={error} />}
      {saved && <p className="text-sm text-[#2F7D24]">Configurações salvas.</p>}
      <button
        type="button"
        disabled={saving}
        className={btnPrimary}
        onClick={async () => {
          setSaving(true);
          setError('');
          setSaved(false);
          try {
            setS(await sponsorshipApi.saveSettings(tenantId, s));
            setSaved(true);
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Falha ao salvar.');
          } finally {
            setSaving(false);
          }
        }}
      >
        Salvar configurações
      </button>
    </div>
  );
};

export const SponsorshipModule: React.FC<{ tenantId: string; onPublicChange?: () => void }> = ({ tenantId, onPublicChange }) => {
  const [tab, setTab] = useState<Tab>('dashboard');
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#0B3B5A] text-white p-4 flex items-start gap-3">
        <Users className="w-5 h-5 text-[#8BC34A] shrink-0 mt-0.5" />
        <p className="text-xs leading-relaxed text-white/85">
          Área restrita ao administrador responsável. Dados do representante legal, contratação e observações internas
          ficam guardados no servidor e nunca aparecem no aplicativo dos moradores.
        </p>
      </div>
      <nav className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Seções de Patrocínios">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`shrink-0 min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              tab === id ? 'bg-[#2F7D24] text-white' : 'bg-white border border-[#0B3B5A]/15 text-[#0B3B5A] hover:bg-[#F1F6F6]'
            }`}
            aria-current={tab === id ? 'page' : undefined}
          >
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </nav>
      {tab === 'dashboard' && <Dashboard tenantId={tenantId} onGo={setTab} />}
      {tab === 'sponsors' && <SponsorshipSponsors tenantId={tenantId} onPublicChange={onPublicChange} />}
      {tab === 'invites' && <SponsorshipInvites tenantId={tenantId} onApproved={() => setTab('sponsors')} />}
      {tab === 'categories' && <SponsorshipCategories tenantId={tenantId} />}
      {tab === 'contracts' && <SponsorshipContracts tenantId={tenantId} />}
      {tab === 'finance' && <SponsorshipFinance tenantId={tenantId} />}
      {tab === 'documents' && <SponsorshipDocuments tenantId={tenantId} />}
      {tab === 'settings' && (
        <div className="space-y-4">
          <ContractorSettingsPanel tenantId={tenantId} />
          <SettingsPanel tenantId={tenantId} />
        </div>
      )}
    </div>
  );
};
