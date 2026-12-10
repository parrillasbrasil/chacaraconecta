/**
 * CHÁCARA CONECTA — PAINEL MASTER DA ACADEMIA CONECTA:
 * INDICADORES AGREGADOS PRIVACIDADE-PRESERVADA E TRILHA DE AUDITORIA (CICLO C25.5)
 * Desenvolvido por MODTRAX | Versão 1.4.0
 *
 * Princípios obrigatórios:
 * - Zero exposição de dados individuais de treinos, sessões ou mensagens dos moradores.
 * - Supressão por k-anonimato (< 5) em métricas agregadas quando aplicável.
 * - Consulta exclusiva a contadores agregados (`gymAggregatedMetrics`), equipamentos,
 *   profissionais e trilha imutável `auditLogs` (`module == 'gym'`).
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  CheckCircle2,
  ClipboardList,
  Dumbbell,
  Eye,
  Loader2,
  Lock,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
  Video,
} from 'lucide-react';
import {
  formatPrivacySafeMetric,
  GYM_K_ANONYMITY_THRESHOLD,
  GymAggregatedMetricsSummary,
  GymEquipment,
  GymEquipmentAggregatedMetric,
  GymProfessional,
  TenantAuditLogRecord,
} from '../../domain/models';
import {
  getGymAggregatedMetricsForMasterFromFirestore,
  listGymAuditLogsForMasterFromFirestore,
} from '../../services/gymEvolutionService';
import { listAllGymProfessionalsForMasterFromFirestore } from '../../services/gymProfessionalService';

interface AdminGymAnalyticsAuditTabProps {
  tenantId: string;
  gymEquipment: GymEquipment[];
}

function formatIsoPtBr(iso?: string): string {
  if (!iso) return '—';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return iso;
    return d.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export const AdminGymAnalyticsAuditTab: React.FC<AdminGymAnalyticsAuditTabProps> = ({
  tenantId,
  gymEquipment,
}) => {
  const [loading, setLoading] = useState(true);
  const [summary, setSummary] = useState<GymAggregatedMetricsSummary | null>(null);
  const [equipmentMetrics, setEquipmentMetrics] = useState<GymEquipmentAggregatedMetric[]>([]);
  const [professionals, setProfessionals] = useState<GymProfessional[]>([]);
  const [auditLogs, setAuditLogs] = useState<TenantAuditLogRecord[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = async () => {
    setLoading(true);
    setError(null);
    try {
      const [agg, profs, logs] = await Promise.all([
        getGymAggregatedMetricsForMasterFromFirestore(tenantId),
        listAllGymProfessionalsForMasterFromFirestore(tenantId),
        listGymAuditLogsForMasterFromFirestore(tenantId),
      ]);
      setSummary(agg.summary);
      setEquipmentMetrics(agg.equipmentMetrics);
      setProfessionals(profs);
      setAuditLogs(logs);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível carregar os indicadores agregados da Academia Conecta.',
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAnalytics();
  }, [tenantId]);

  const equipmentStats = useMemo(() => {
    const total = gymEquipment.length;
    const published = gymEquipment.filter((e) => e.status === 'published').length;
    const disabled = gymEquipment.filter((e) => e.status === 'disabled').length;
    const withoutVideo = gymEquipment.filter(
      (e) => e.videoSourceType === 'none' || !e.videoUrl,
    ).length;
    return { total, published, disabled, withoutVideo };
  }, [gymEquipment]);

  const professionalStats = useMemo(() => {
    const total = professionals.length;
    const pending = professionals.filter((p) => p.approvalStatus === 'pending').length;
    const verified = professionals.filter(
      (p) => p.approvalStatus === 'approved' && p.verificationStatus === 'verified',
    ).length;
    const suspended = professionals.filter(
      (p) => p.approvalStatus === 'suspended' || p.approvalStatus === 'revoked',
    ).length;
    const todayKey = new Date().toISOString().slice(0, 10);
    const pendingVerifications = professionals.filter(
      (p) =>
        p.verificationStatus !== 'verified' ||
        p.approvalStatus === 'update_requested' ||
        (p.crefNextReviewAt && p.crefNextReviewAt.slice(0, 10) <= todayKey),
    ).length;
    return { total, pending, verified, suspended, pendingVerifications };
  }, [professionals]);

  const topViewedEquipment = useMemo(
    () =>
      [...equipmentMetrics]
        .filter((m) => m.viewsCount > 0)
        .sort((a, b) => b.viewsCount - a.viewsCount)
        .slice(0, 6),
    [equipmentMetrics],
  );

  const topViewedVideos = useMemo(
    () =>
      [...equipmentMetrics]
        .filter((m) => m.videoViewsCount > 0)
        .sort((a, b) => b.videoViewsCount - a.videoViewsCount)
        .slice(0, 6),
    [equipmentMetrics],
  );

  const safeSessions = formatPrivacySafeMetric(summary?.totalSessionsRecorded || 0);
  const safeLinks = formatPrivacySafeMetric(summary?.activeLinksDelta || 0);
  const safeEquipmentViews = formatPrivacySafeMetric(summary?.totalEquipmentViews || 0);
  const safeVideoViews = formatPrivacySafeMetric(summary?.totalVideoViews || 0);

  return (
    <div className="space-y-5">
      {/* Banner obrigatório de privacidade LGPD */}
      <div className="rounded-2xl bg-[#0B3B5A] text-white p-4 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 max-w-3xl">
          <Lock className="w-5 h-5 text-[#8BC34A] shrink-0 mt-0.5" />
          <div className="text-xs leading-relaxed">
            <p className="font-extrabold text-sm">
              Painel Master com Privacidade por Padrão (LGPD · k-anonimato ≥ {GYM_K_ANONYMITY_THRESHOLD})
            </p>
            <p className="text-white/80 mt-1">
              Este painel exibe exclusivamente indicadores consolidados e contadores anônimos. O
              Gestor Master <strong>não possui acesso</strong> a fichas privadas de treino, sessões
              individuais, cargas, conversas entre aluno e personal ou preferências individuais de
              notificação.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadAnalytics()}
          disabled={loading}
          className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold inline-flex items-center gap-1.5 transition"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Atualizar
        </button>
      </div>

      {error && (
        <div className="rounded-2xl bg-rose-50 border border-rose-200 p-3.5 text-xs text-rose-900">
          {error}
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-3xl border border-[#0B3B5A]/12 p-10 text-center text-xs text-[#0B3B5A]/70 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" />
          Carregando indicadores agregados e auditoria...
        </div>
      ) : (
        <>
          {/* Bloco 1: Equipamentos */}
          <div className="bg-white rounded-3xl border border-[#0B3B5A]/12 p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#0B3B5A] flex items-center gap-2">
              <Dumbbell className="w-4 h-4 text-[#2F7D24]" />
              Resumo de Equipamentos
            </h3>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl bg-[#F1F6F6]/70 p-3.5">
                <p className="text-[11px] font-bold uppercase text-[#0B3B5A]/60">Total cadastrados</p>
                <p className="text-2xl font-extrabold text-[#0B3B5A] mt-0.5">
                  {equipmentStats.total}
                </p>
              </div>
              <div className="rounded-2xl bg-emerald-50 p-3.5">
                <p className="text-[11px] font-bold uppercase text-emerald-800">Publicados</p>
                <p className="text-2xl font-extrabold text-emerald-900 mt-0.5">
                  {equipmentStats.published}
                </p>
              </div>
              <div className="rounded-2xl bg-amber-50 p-3.5">
                <p className="text-[11px] font-bold uppercase text-amber-800">Sem vídeo</p>
                <p className="text-2xl font-extrabold text-amber-900 mt-0.5">
                  {equipmentStats.withoutVideo}
                </p>
              </div>
              <div className="rounded-2xl bg-slate-100 p-3.5">
                <p className="text-[11px] font-bold uppercase text-slate-600">Desativados</p>
                <p className="text-2xl font-extrabold text-slate-800 mt-0.5">
                  {equipmentStats.disabled}
                </p>
              </div>
            </div>
          </div>

          {/* Bloco 2: Profissionais */}
          <div className="bg-white rounded-3xl border border-[#0B3B5A]/12 p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#0B3B5A] flex items-center gap-2">
              <Users className="w-4 h-4 text-[#2F7D24]" />
              Resumo de Personal Trainers (CREF)
            </h3>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="rounded-2xl bg-[#F1F6F6]/70 p-3.5">
                <p className="text-[11px] font-bold uppercase text-[#0B3B5A]/60">Total</p>
                <p className="text-2xl font-extrabold text-[#0B3B5A] mt-0.5">
                  {professionalStats.total}
                </p>
              </div>
              <div className="rounded-2xl bg-amber-50 p-3.5">
                <p className="text-[11px] font-bold uppercase text-amber-800">Pendentes</p>
                <p className="text-2xl font-extrabold text-amber-900 mt-0.5">
                  {professionalStats.pending}
                </p>
              </div>
              <div className="rounded-2xl bg-emerald-50 p-3.5">
                <p className="text-[11px] font-bold uppercase text-emerald-800">Verificados</p>
                <p className="text-2xl font-extrabold text-emerald-900 mt-0.5">
                  {professionalStats.verified}
                </p>
              </div>
              <div className="rounded-2xl bg-rose-50 p-3.5">
                <p className="text-[11px] font-bold uppercase text-rose-800">Suspensos/Revogados</p>
                <p className="text-2xl font-extrabold text-rose-900 mt-0.5">
                  {professionalStats.suspended}
                </p>
              </div>
              <div className="rounded-2xl bg-blue-50 p-3.5">
                <p className="text-[11px] font-bold uppercase text-blue-800">Revisões pendentes</p>
                <p className="text-2xl font-extrabold text-blue-900 mt-0.5">
                  {professionalStats.pendingVerifications}
                </p>
              </div>
            </div>
          </div>

          {/* Bloco 3: Indicadores Gerais Agregados (Zero exposição individual) */}
          <div className="bg-white rounded-3xl border border-[#0B3B5A]/12 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-[#0B3B5A] flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#2F7D24]" />
                Indicadores Gerais Agregados (Sem Exposição Individual)
              </h3>
              <span className="text-[11px] text-[#0B3B5A]/60">
                Valores entre 1 e {GYM_K_ANONYMITY_THRESHOLD - 1} são suprimidos por privacidade.
              </span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="rounded-2xl border border-[#0B3B5A]/12 p-4">
                <p className="text-[11px] font-bold uppercase text-[#2F7D24] flex items-center gap-1.5">
                  <Activity className="w-3.5 h-3.5" />
                  Treinos concluídos (agregado)
                </p>
                <p className="text-xl font-extrabold text-[#0B3B5A] mt-1">
                  {safeSessions.displayValue}
                </p>
              </div>
              <div className="rounded-2xl border border-[#0B3B5A]/12 p-4">
                <p className="text-[11px] font-bold uppercase text-[#2F7D24] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Vínculos profissionais ativados
                </p>
                <p className="text-xl font-extrabold text-[#0B3B5A] mt-1">
                  {safeLinks.displayValue}
                </p>
              </div>
              <div className="rounded-2xl border border-[#0B3B5A]/12 p-4">
                <p className="text-[11px] font-bold uppercase text-[#2F7D24] flex items-center gap-1.5">
                  <Eye className="w-3.5 h-3.5" />
                  Consultas a equipamentos
                </p>
                <p className="text-xl font-extrabold text-[#0B3B5A] mt-1">
                  {safeEquipmentViews.displayValue}
                </p>
              </div>
              <div className="rounded-2xl border border-[#0B3B5A]/12 p-4">
                <p className="text-[11px] font-bold uppercase text-[#2F7D24] flex items-center gap-1.5">
                  <Video className="w-3.5 h-3.5" />
                  Visualizações de vídeos
                </p>
                <p className="text-xl font-extrabold text-[#0B3B5A] mt-1">
                  {safeVideoViews.displayValue}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
              <div className="rounded-2xl bg-[#F1F6F6]/60 border border-[#0B3B5A]/10 p-4 space-y-2">
                <p className="text-xs font-extrabold text-[#0B3B5A]">
                  Equipamentos mais consultados (agregado)
                </p>
                {topViewedEquipment.length === 0 ? (
                  <p className="text-[11px] text-[#0B3B5A]/65">
                    Ainda não há consultas registradas aos equipamentos.
                  </p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {topViewedEquipment.map((item) => {
                      const safe = formatPrivacySafeMetric(item.viewsCount);
                      return (
                        <li
                          key={item.metricId}
                          className="flex items-center justify-between gap-2 bg-white rounded-xl px-3 py-2 border border-[#0B3B5A]/8"
                        >
                          <span className="font-semibold text-[#0B3B5A] truncate">
                            {item.equipmentName}
                          </span>
                          <span className="font-extrabold text-[#2F7D24] whitespace-nowrap">
                            {safe.displayValue}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl bg-[#F1F6F6]/60 border border-[#0B3B5A]/10 p-4 space-y-2">
                <p className="text-xs font-extrabold text-[#0B3B5A]">
                  Vídeos demonstrativos mais visualizados (agregado)
                </p>
                {topViewedVideos.length === 0 ? (
                  <p className="text-[11px] text-[#0B3B5A]/65">
                    Ainda não há visualizações registradas nos vídeos demonstrativos.
                  </p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {topViewedVideos.map((item) => {
                      const safe = formatPrivacySafeMetric(item.videoViewsCount);
                      return (
                        <li
                          key={item.metricId}
                          className="flex items-center justify-between gap-2 bg-white rounded-xl px-3 py-2 border border-[#0B3B5A]/8"
                        >
                          <span className="font-semibold text-[#0B3B5A] truncate">
                            {item.equipmentName}
                          </span>
                          <span className="font-extrabold text-[#2F7D24] whitespace-nowrap">
                            {safe.displayValue}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            </div>
          </div>

          {/* Bloco 4: Trilha de Auditoria Imutável (module == 'gym') */}
          <div className="bg-white rounded-3xl border border-[#0B3B5A]/12 p-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-extrabold text-[#0B3B5A] flex items-center gap-2">
                <ClipboardList className="w-4 h-4 text-[#2F7D24]" />
                Trilha de Auditoria da Academia Conecta ({auditLogs.length})
              </h3>
              <span className="text-[11px] font-semibold text-[#2F7D24] inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                Registros imutáveis (append-only)
              </span>
            </div>

            {auditLogs.length === 0 ? (
              <div className="rounded-2xl bg-[#F1F6F6]/70 p-6 text-center text-xs text-[#0B3B5A]/70">
                <ShieldAlert className="w-6 h-6 text-[#0B3B5A]/35 mx-auto mb-1.5" />
                Nenhum evento de auditoria registrado no módulo Academia Conecta até o momento.
              </div>
            ) : (
              <div className="overflow-x-auto max-h-96 overflow-y-auto">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-white border-b border-[#0B3B5A]/10">
                    <tr className="text-[11px] uppercase text-[#0B3B5A]/60">
                      <th className="py-2 pr-3">Data / Hora</th>
                      <th className="py-2 pr-3">Ação</th>
                      <th className="py-2 pr-3">Resumo</th>
                      <th className="py-2">Ator</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#0B3B5A]/8">
                    {auditLogs.map((log) => (
                      <tr key={log.logId} className="text-[#0B3B5A]">
                        <td className="py-2 pr-3 whitespace-nowrap text-[11px] text-[#0B3B5A]/70">
                          {formatIsoPtBr(log.createdAtIso)}
                        </td>
                        <td className="py-2 pr-3 font-mono text-[11px] font-bold text-[#2F7D24]">
                          {log.action}
                        </td>
                        <td className="py-2 pr-3">{log.summary}</td>
                        <td className="py-2 whitespace-nowrap text-[11px] font-semibold">
                          {log.actorDisplayName}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
};
