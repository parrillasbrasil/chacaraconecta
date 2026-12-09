/**
 * CHÁCARA CONECTA — INDICADORES OPERACIONAIS, AUDITORIA E SEGURANÇA (CICLO C11)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Restrito ao Gestor Geral / Super Admin (`canViewOperationalReports`).
 * - 100% indicadores operacionais e de participação comunitária (ZERO métricas financeiras)
 * - Consolidação de logs imutáveis (`/auditLogs` + `/passAuditLogs`)
 * - Exportação CSV de relatórios operacionais e trilha de auditoria
 * - Painel de governança RBAC (3 perfis), LGPD e isolamento multi-tenant
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  Award,
  BarChart3,
  Calendar,
  CheckCircle2,
  Compass,
  Download,
  FileSpreadsheet,
  Gift,
  History,
  Lock,
  PawPrint,
  Printer,
  RefreshCw,
  ShieldCheck,
  Truck,
  Users,
  Vote,
} from 'lucide-react';
import {
  canViewOperationalReports,
  CommunityPoll,
  CommunityRaffle,
  computeOperationalMetrics,
  PassAuditLog,
  PassCheckin,
  PassRewardRedemption,
  REGISTRATION_ROLES,
  ROLE_LABELS,
  TenantAuditLogRecord,
} from '../../domain/models';
import {
  listAllTenantPassCheckinsFromFirestore,
  listAllTenantPassRedemptionsFromFirestore,
  listPassAuditLogsFromFirestore,
} from '../../services/chacaraPassService';
import {
  listTenantAuditLogsFromFirestore,
  listTenantPollsFromFirestore,
  listTenantRafflesFromFirestore,
} from '../../services/communityEngageService';
import { DEMO_PASS_CHECKINS, DEMO_POLLS, DEMO_RAFFLES } from '../../data/demoData';
import { isDemoDataEnabled } from '../../services/firebaseConfig';
import { useTenant } from '../../context/TenantContext';

type ReportsTab = 'indicators' | 'audit' | 'security';

interface UnifiedAuditEntry {
  id: string;
  source: 'operacional' | 'chacara_pass';
  module: string;
  action: string;
  summary: string;
  actor: string;
  timestampIso: string;
}

function downloadCsvFile(filename: string, headers: string[], rows: Array<Array<string | number>>) {
  const escapeCell = (val: string | number) => {
    const s = String(val ?? '');
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const csvContent =
    '\uFEFF' +
    [headers.map(escapeCell).join(','), ...rows.map((r) => r.map(escapeCell).join(','))].join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export const AdminReportsAuditManager: React.FC = () => {
  const {
    activeTenant,
    activeRole,
    firebaseUser,
    residentDirectory,
    events,
    foodSchedules,
    sponsors,
    pets,
    announcements,
  } = useTenant();

  const canView = canViewOperationalReports(activeRole);
  const isLive = Boolean(firebaseUser && firebaseUser.emailVerified);

  const [tab, setTab] = useState<ReportsTab>('indicators');
  const [loading, setLoading] = useState(false);

  const allowDemo = isDemoDataEnabled();
  const [polls, setPolls] = useState<CommunityPoll[]>(() => (allowDemo ? DEMO_POLLS : []));
  const [raffles, setRaffles] = useState<CommunityRaffle[]>(() => (allowDemo ? DEMO_RAFFLES : []));
  const [passCheckins, setPassCheckins] = useState<PassCheckin[]>(() =>
    allowDemo ? DEMO_PASS_CHECKINS : [],
  );
  const [passRedemptions, setPassRedemptions] = useState<PassRewardRedemption[]>([]);
  const [tenantAuditLogs, setTenantAuditLogs] = useState<TenantAuditLogRecord[]>([]);
  const [passAuditLogs, setPassAuditLogs] = useState<PassAuditLog[]>([]);

  const [auditFilter, setAuditFilter] = useState<'all' | 'operacional' | 'chacara_pass'>('all');

  const loadOperationalData = useCallback(async () => {
    setLoading(true);
    try {
      if (isLive) {
        const [
          livePolls,
          liveRaffles,
          liveCheckins,
          liveRedemptions,
          liveAudit,
          livePassAudit,
        ] = await Promise.all([
          listTenantPollsFromFirestore(activeTenant.tenantId).catch(() => []),
          listTenantRafflesFromFirestore(activeTenant.tenantId).catch(() => []),
          listAllTenantPassCheckinsFromFirestore(activeTenant.tenantId).catch(() => []),
          listAllTenantPassRedemptionsFromFirestore(activeTenant.tenantId).catch(() => []),
          listTenantAuditLogsFromFirestore(activeTenant.tenantId).catch(() => []),
          listPassAuditLogsFromFirestore(activeTenant.tenantId).catch(() => []),
        ]);
        setPolls(livePolls.length > 0 || !allowDemo ? livePolls : DEMO_POLLS);
        setRaffles(liveRaffles.length > 0 || !allowDemo ? liveRaffles : DEMO_RAFFLES);
        setPassCheckins(liveCheckins.length > 0 || !allowDemo ? liveCheckins : DEMO_PASS_CHECKINS);
        setPassRedemptions(liveRedemptions);
        setTenantAuditLogs(liveAudit);
        setPassAuditLogs(livePassAudit);
      } else {
        setPolls(allowDemo ? DEMO_POLLS : []);
        setRaffles(allowDemo ? DEMO_RAFFLES : []);
        setPassCheckins(allowDemo ? DEMO_PASS_CHECKINS : []);
        setPassRedemptions([]);
        setTenantAuditLogs([]);
        setPassAuditLogs([]);
      }
    } finally {
      setLoading(false);
    }
  }, [activeTenant.tenantId, allowDemo, isLive]);

  useEffect(() => {
    void loadOperationalData();
  }, [loadOperationalData]);

  const metrics = useMemo(
    () =>
      computeOperationalMetrics({
        residents: residentDirectory,
        events,
        foodSchedules,
        sponsors,
        pets,
        announcements,
        polls,
        raffles,
        passCheckins,
        passRedemptions,
      }),
    [
      announcements,
      events,
      foodSchedules,
      passCheckins,
      passRedemptions,
      pets,
      polls,
      raffles,
      residentDirectory,
      sponsors,
    ],
  );

  const unifiedAudit = useMemo<UnifiedAuditEntry[]>(() => {
    const ops: UnifiedAuditEntry[] = tenantAuditLogs.map((l) => ({
      id: l.logId,
      source: 'operacional',
      module: l.module,
      action: l.action,
      summary: l.summary,
      actor: l.actorDisplayName,
      timestampIso: l.createdAtIso || '',
    }));
    const pass: UnifiedAuditEntry[] = passAuditLogs.map((l) => ({
      id: l.logId,
      source: 'chacara_pass',
      module: 'chacara_pass',
      action: l.action,
      summary: l.reason,
      actor: l.actorDisplayName,
      timestampIso: l.createdAtIso || '',
    }));
    return [...ops, ...pass]
      .filter((item) => auditFilter === 'all' || item.source === auditFilter)
      .sort((a, b) => b.timestampIso.localeCompare(a.timestampIso));
  }, [auditFilter, passAuditLogs, tenantAuditLogs]);

  const handleExportOperationalCsv = () => {
    downloadCsvFile(
      `chacara-conecta-operacional-${activeTenant.tenantId}-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Indicador Operacional', 'Categoria', 'Valor'],
      [
        ['Moradores Cadastrados (Total)', 'Comunidade', metrics.residentsTotal],
        ['Moradores Aprovados', 'Comunidade', metrics.residentsApproved],
        ['Moradores Aguardando Aprovação', 'Comunidade', metrics.residentsPending],
        ['Moradores Suspensos ou Rejeitados', 'Comunidade', metrics.residentsSuspendedOrRejected],
        ['Eventos Cadastrados', 'Eventos', metrics.eventsTotal],
        ['Eventos Publicados/Ativos', 'Eventos', metrics.eventsPublished],
        ['Eventos em Rascunho', 'Eventos', metrics.eventsDraft],
        ['Pessoas com RSVP Confirmado', 'Eventos', metrics.totalRsvpsPeople],
        ['Check-ins Validados no Chácara Pass', 'Chácara Pass', metrics.passValidCheckins],
        ['Participantes Únicos no Chácara Pass', 'Chácara Pass', metrics.passUniqueParticipants],
        ['Recompensas Resgatadas no Clube', 'Chácara Pass', metrics.passRewardsRedeemed],
        ['Datas de Food Trucks Confirmadas', 'Gastronomia', metrics.foodTruckScheduledDays],
        ['Patrocinadores Ativos (Operacional)', 'Patrocinadores', metrics.activeSponsorsCount],
        ['Pets Cadastrados (Pet do Chácara)', 'Pet do Chácara', metrics.petsRegisteredCount],
        ['Alertas de Pet Perdido Ativos', 'Pet do Chácara', metrics.petsLostAlertCount],
        ['Comunicados Publicados', 'Comunicação', metrics.announcementsCount],
        ['Enquetes Abertas', 'Engajamento', metrics.pollsOpenCount],
        ['Total de Votos em Enquetes', 'Engajamento', metrics.pollsTotalVotes],
        ['Sorteios Abertos', 'Engajamento', metrics.rafflesOpenCount],
        ['Sorteios Realizados e Selados', 'Engajamento', metrics.rafflesDrawnCount],
        ['Total de Inscrições em Sorteios', 'Engajamento', metrics.rafflesTotalEntries],
      ],
    );
  };

  const handleExportAuditCsv = () => {
    downloadCsvFile(
      `chacara-conecta-auditoria-${activeTenant.tenantId}-${new Date().toISOString().slice(0, 10)}.csv`,
      ['Data/Hora (ISO)', 'Origem', 'Módulo', 'Ação', 'Responsável', 'Resumo'],
      unifiedAudit.map((u) => [u.timestampIso, u.source, u.module, u.action, u.actor, u.summary]),
    );
  };

  if (!canView) {
    return (
      <div className="rounded-3xl bg-white border border-[#143D30]/10 p-8 text-center space-y-3">
        <Lock className="w-8 h-8 text-[#C8AD77] mx-auto" />
        <h2 className="font-editorial text-xl font-semibold text-[#143D30]">
          Relatórios restritos ao Gestor Geral
        </h2>
        <p className="text-xs text-[#242424]/70 max-w-md mx-auto">
          Indicadores operacionais e trilhas de auditoria imutáveis são acessíveis apenas ao Gestor Geral.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-white border border-[#143D30]/10 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-[#39775B]">
            Ciclo C11 · Governança Operacional, Segurança & LGPD (Zero Dados Financeiros)
          </div>
          <h2 className="font-editorial text-2xl font-semibold text-[#143D30]">
            Indicadores Operacionais, Auditoria & Segurança
          </h2>
          <p className="text-xs text-[#242424]/70 mt-1">
            Acompanhamento exclusivamente de participação comunitária, operação de eventos, auditoria imutável e postura de segurança.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void loadOperationalData()}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl border border-[#143D30]/20 text-xs font-semibold text-[#143D30] hover:bg-[#F5F2E9] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>
          <button
            type="button"
            onClick={tab === 'audit' ? handleExportAuditCsv : handleExportOperationalCsv}
            className="px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-[#C8AD77]" />
            <span>{tab === 'audit' ? 'Exportar Auditoria CSV' : 'Exportar Relatório CSV'}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="px-3.5 py-2 rounded-xl bg-[#C8AD77] text-[#143D30] text-xs font-semibold hover:bg-[#d4bc89] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Imprimir</span>
          </button>
        </div>
      </div>

      {/* Sub-abas */}
      <div className="flex flex-wrap gap-2">
        {[
          { id: 'indicators' as const, label: 'Indicadores Operacionais', icon: BarChart3 },
          {
            id: 'audit' as const,
            label: `Auditoria Imutável (${unifiedAudit.length})`,
            icon: History,
          },
          { id: 'security' as const, label: 'Segurança, RBAC & LGPD', icon: ShieldCheck },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
                tab === item.id
                  ? 'bg-[#143D30] text-[#F5F2E9]'
                  : 'bg-white border border-[#143D30]/15 text-[#143D30] hover:bg-[#F5F2E9]'
              }`}
            >
              <Icon className="w-4 h-4 text-[#C8AD77]" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* ABA 1: INDICADORES OPERACIONAIS */}
      {tab === 'indicators' && (
        <div className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              {
                label: 'Moradores Aprovados',
                value: metrics.residentsApproved,
                sub: `${metrics.residentsPending} pendentes · ${metrics.residentsTotal} total`,
                icon: Users,
              },
              {
                label: 'Eventos & RSVPs',
                value: metrics.eventsPublished,
                sub: `${metrics.totalRsvpsPeople} pessoas com presença prevista`,
                icon: Calendar,
              },
              {
                label: 'Check-ins Chácara Pass',
                value: metrics.passValidCheckins,
                sub: `${metrics.passUniqueParticipants} passaportes ativos · ${metrics.passRewardsRedeemed} resgates`,
                icon: Compass,
              },
              {
                label: 'Agenda de Food Trucks',
                value: metrics.foodTruckScheduledDays,
                sub: 'visitas confirmadas no bairro',
                icon: Truck,
              },
              {
                label: 'Votos em Enquetes',
                value: metrics.pollsTotalVotes,
                sub: `${metrics.pollsOpenCount} enquete(s) aberta(s)`,
                icon: Vote,
              },
              {
                label: 'Inscrições em Sorteios',
                value: metrics.rafflesTotalEntries,
                sub: `${metrics.rafflesOpenCount} abertos · ${metrics.rafflesDrawnCount} selados`,
                icon: Gift,
              },
              {
                label: 'Pet do Chácara',
                value: metrics.petsRegisteredCount,
                sub:
                  metrics.petsLostAlertCount > 0
                    ? `${metrics.petsLostAlertCount} alerta(s) de pet perdido`
                    : 'Todos em segurança',
                icon: PawPrint,
              },
              {
                label: 'Patrocinadores (Operacional)',
                value: metrics.activeSponsorsCount,
                sub: `${metrics.announcementsCount} comunicados oficiais ativos`,
                icon: Award,
              },
            ].map((kpi) => {
              const Icon = kpi.icon;
              return (
                <div
                  key={kpi.label}
                  className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs text-[#39775B] font-semibold">
                    <span>{kpi.label}</span>
                    <Icon className="w-4 h-4 text-[#C8AD77]" />
                  </div>
                  <div className="font-mono text-3xl font-bold text-[#143D30] tabular-nums">
                    {kpi.value}
                  </div>
                  <div className="text-[11px] text-[#242424]/65">{kpi.sub}</div>
                </div>
              );
            })}
          </div>

          <div className="rounded-3xl bg-white border border-[#143D30]/10 p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-[#143D30]/10 pb-3">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-5 h-5 text-[#39775B]" />
                <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
                  Resumo Operacional por Evento
                </h3>
              </div>
              <span className="text-[11px] text-[#242424]/60">
                Exclusivamente métricas de presença e engajamento
              </span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-[#242424]/60 border-b border-[#143D30]/10">
                    <th className="py-2.5 pr-4">Evento</th>
                    <th className="py-2.5 px-3">Data</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 px-3 text-right">Público Estimado</th>
                    <th className="py-2.5 px-3 text-right">RSVP Confirmado</th>
                    <th className="py-2.5 pl-3 text-right">Chácara Pass</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#143D30]/10">
                  {events.map((ev) => {
                    const rsvpPeople =
                      ev.confirmedAdults + ev.confirmedChildren + ev.confirmedGuests;
                    const passCount = passCheckins.filter(
                      (c) => c.eventId === ev.eventId && c.status === 'valid',
                    ).length;
                    return (
                      <tr key={ev.eventId}>
                        <td className="py-3 pr-4 font-semibold text-[#143D30]">{ev.title}</td>
                        <td className="py-3 px-3 font-mono text-[#242424]/70">{ev.startDate}</td>
                        <td className="py-3 px-3 text-[#39775B] font-medium">{ev.status}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {ev.estimatedAudience}
                        </td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums">
                          {rsvpPeople}
                        </td>
                        <td className="py-3 pl-3 text-right font-mono font-semibold text-[#143D30] tabular-nums">
                          {passCount}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* ABA 2: AUDITORIA IMUTÁVEL */}
      {tab === 'audit' && (
        <div className="rounded-3xl bg-white border border-[#143D30]/10 p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#143D30]/10 pb-3">
            <div>
              <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
                Trilha de Auditoria Imutável (Append-Only)
              </h3>
              <p className="text-xs text-[#242424]/65">
                Registros protegidos por regras Firestore (<code className="font-mono">allow update, delete: if false</code>) para transparência operacional.
              </p>
            </div>
            <div className="flex items-center gap-1.5 text-xs">
              {(
                [
                  { id: 'all', label: 'Todos' },
                  { id: 'operacional', label: 'Operacional' },
                  { id: 'chacara_pass', label: 'Chácara Pass' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setAuditFilter(f.id)}
                  className={`px-3 py-1.5 rounded-xl font-semibold cursor-pointer ${
                    auditFilter === f.id
                      ? 'bg-[#143D30] text-[#F5F2E9]'
                      : 'bg-[#F5F2E9] text-[#143D30]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          {unifiedAudit.length === 0 ? (
            <div className="py-10 text-center text-xs text-[#242424]/60">
              Nenhum registro de auditoria gravado ainda para este tenant. Ações administrativas de QR Code, sorteios, enquetes e ajustes manuais aparecem automaticamente aqui.
            </div>
          ) : (
            <div className="divide-y divide-[#143D30]/10">
              {unifiedAudit.map((entry) => (
                <div key={entry.id} className="py-3.5 flex flex-wrap items-start justify-between gap-3 text-xs">
                  <div className="space-y-1 max-w-2xl">
                    <div className="flex items-center gap-2 font-semibold text-[#143D30]">
                      <span className="font-mono text-[10px] px-2 py-0.5 rounded-lg bg-[#143D30]/10 text-[#143D30]">
                        {entry.module}
                      </span>
                      <span>{entry.action}</span>
                    </div>
                    <p className="text-[#242424]/80 leading-relaxed">{entry.summary}</p>
                    <div className="text-[11px] text-[#242424]/55">
                      Responsável: <strong>{entry.actor}</strong>
                    </div>
                  </div>
                  <div className="font-mono text-[11px] text-[#242424]/60 shrink-0">
                    {entry.timestampIso
                      ? new Date(entry.timestampIso).toLocaleString('pt-BR')
                      : 'Agora'}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ABA 3: SEGURANÇA, RBAC E LGPD */}
      {tab === 'security' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 text-xs">
          <div className="rounded-3xl bg-white border border-[#143D30]/10 p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#143D30]">
              <ShieldCheck className="w-5 h-5 text-[#39775B]" />
              <h3 className="font-editorial text-lg font-semibold">
                Postura de Segurança & Zero-Trust
              </h3>
            </div>
            <ul className="space-y-2.5 text-[#242424]/80">
              {[
                'Isolamento Multi-Tenant estrito por tenantId em todas as coleções e consultas.',
                'Isolamento LGPD de PII: dados cadastrais privados em residentsPrivate acessíveis apenas ao titular e ao Gestor Geral.',
                'Perfis de cadastro simplificados em exatamente 3 tipos oficiais (Morador, Gestor geral, Gestor agenda trucks).',
                'Check-in Chácara Pass com validação dupla (Guardião Express + request.time e token secreto nas Security Rules).',
                'Voto único anônimo em enquetes e inscrição única em sorteios com trava atômica (existsAfter) no Firestore.',
                'Trilha de auditoria append-only (auditLogs e passAuditLogs) sem permissão de edição ou exclusão.',
                'Exclusão definitiva de funcionalidades financeiras confirmada em todo o código e roadmap.',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#39775B] shrink-0 mt-0.5" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-3xl bg-white border border-[#143D30]/10 p-6 space-y-4">
            <div className="flex items-center gap-2 text-[#143D30]">
              <Activity className="w-5 h-5 text-[#C8AD77]" />
              <h3 className="font-editorial text-lg font-semibold">
                Distribuição de Perfis RBAC ({activeTenant.name})
              </h3>
            </div>
            <div className="space-y-3">
              {REGISTRATION_ROLES.map((role) => {
                const count = residentDirectory.filter((r) => r.membership.role === role).length;
                const pct =
                  residentDirectory.length > 0
                    ? Math.round((count / residentDirectory.length) * 100)
                    : 0;
                return (
                  <div key={role} className="space-y-1">
                    <div className="flex items-center justify-between font-medium text-[#143D30]">
                      <span>{ROLE_LABELS[role]}</span>
                      <span className="font-mono">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-[#ECE7DA] overflow-hidden">
                      <div className="h-full bg-[#143D30]" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="rounded-2xl bg-[#F5F2E9] p-4 text-[11px] text-[#242424]/75 leading-relaxed">
              Tenant ativo: <strong className="font-mono text-[#143D30]">{activeTenant.tenantId}</strong>.
              Todas as operações sensíveis exigem sessão autenticada com e-mail verificado no Firebase Authentication.
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
