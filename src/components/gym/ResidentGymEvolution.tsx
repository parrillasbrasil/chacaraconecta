/**
 * CHÁCARA CONECTA — ACADEMIA CONECTA: MINHA EVOLUÇÃO, HISTÓRICO INDIVIDUAL,
 * NOTIFICAÇÕES PRIVADAS E CONTROLES LGPD (CICLO C25)
 * C25.1, C25.2, C25.3, C25.4 | Desenvolvido por MODTRAX | Versão 1.4.0
 *
 * Princípios obrigatórios:
 * - Indicadores gerados exclusivamente a partir de registros reais do titular.
 * - Zero interpretações clínicas, zero recomendações automáticas, zero IA.
 * - Zero ranking físico entre moradores e zero integração com Chácara Pass.
 * - Exportação LGPD estruturada (JSON + CSV) e exclusão pelo próprio titular.
 * - Notificações privadas com modo discreto obrigatório na tela bloqueada.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart3,
  Bell,
  BellOff,
  Calendar,
  Check,
  CheckCheck,
  Clock,
  Download,
  Dumbbell,
  FileSpreadsheet,
  FileText,
  History,
  Info,
  Loader2,
  Lock,
  Save,
  ShieldCheck,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import {
  ALL_GYM_NOTIFICATION_EVENT_TYPES,
  buildDefaultGymNotificationPreferences,
  buildGymExerciseProgression,
  buildNeutralLockScreenNotificationCopy,
  buildResidentGymLgpdExportPayload,
  computeGymEvolutionMetrics,
  convertGymSessionsToCsv,
  GYM_ADULT_ONLY_WORKOUT_NOTICE,
  GYM_DATA_RETENTION_POLICY_SUMMARY,
  GYM_EVOLUTION_NON_CLINICAL_DISCLAIMER,
  GYM_NOTIFICATION_EVENT_LABELS,
  GYM_PROHIBITED_CLINICAL_DATA_CATEGORIES,
  GYM_WEEKDAY_LABELS,
  GYM_WORKOUT_DIVISION_LABELS,
  GYM_WORKOUT_ORIGIN_LABELS,
  GYM_WORKOUT_PLAN_STATUS_LABELS,
  GYM_WORKOUT_SESSION_STATUS_LABELS,
  GymEvolutionDateRangePreset,
  GymLiabilityAcceptance,
  GymNotificationEventType,
  GymNotificationPreferences,
  GymNotificationRecord,
  GymProfessionalLink,
  GymResidentProfile,
  GymWeekday,
  GymWorkoutPlan,
  GymWorkoutSession,
} from '../../domain/models';
import {
  deleteGymNotificationInFirestore,
  deleteOwnGymWorkoutSessionInFirestore,
  deleteOwnSelfWorkoutPlanInFirestore,
  getGymNotificationPreferencesFromFirestore,
  listUserGymNotificationsFromFirestore,
  markAllGymNotificationsReadInFirestore,
  markGymNotificationReadInFirestore,
  recordGymLgpdExportAuditInFirestore,
  saveGymNotificationPreferencesInFirestore,
  sendGymNotificationInFirestore,
} from '../../services/gymEvolutionService';

interface ResidentGymEvolutionProps {
  tenantId: string;
  residentUserId: string;
  residentName: string;
  residentProfile: GymResidentProfile | null;
  links: GymProfessionalLink[];
  plans: GymWorkoutPlan[];
  sessions: GymWorkoutSession[];
  acceptances: GymLiabilityAcceptance[];
  onRefreshData: () => Promise<void>;
  onUnreadCountChange?: (count: number) => void;
}

type EvolutionSubTab = 'overview' | 'history' | 'notifications' | 'privacy';

const ALL_WEEKDAYS: GymWeekday[] = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];

function triggerLocalFileDownload(content: string, fileName: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function formatDatePtBr(dateKeyOrIso?: string): string {
  if (!dateKeyOrIso) return '—';
  const d = dateKeyOrIso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return dateKeyOrIso;
  const [y, m, day] = d.split('-');
  return `${day}/${m}/${y}`;
}

export const ResidentGymEvolution: React.FC<ResidentGymEvolutionProps> = ({
  tenantId,
  residentUserId,
  residentName,
  residentProfile,
  links,
  plans,
  sessions,
  acceptances,
  onRefreshData,
  onUnreadCountChange,
}) => {
  const [subTab, setSubTab] = useState<EvolutionSubTab>('overview');
  const [preset, setPreset] = useState<GymEvolutionDateRangePreset>('30d');
  const [customStartDate, setCustomStartDate] = useState<string>(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [customEndDate, setCustomEndDate] = useState<string>(() =>
    new Date().toISOString().slice(0, 10),
  );
  const [selectedExercise, setSelectedExercise] = useState<string>('');

  // Notificações e preferências C25.3
  const [notifications, setNotifications] = useState<GymNotificationRecord[]>([]);
  const [notifPrefs, setNotifPrefs] = useState<GymNotificationPreferences>(() =>
    buildDefaultGymNotificationPreferences(tenantId, residentUserId),
  );
  const [loadingNotif, setLoadingNotif] = useState(false);
  const [savingPrefs, setSavingPrefs] = useState(false);

  // Confirmações inline LGPD (sem window.confirm)
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<string | null>(null);
  const [confirmDeletePlanId, setConfirmDeletePlanId] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  const loadNotificationsAndPrefs = async () => {
    if (!tenantId || !residentUserId) return;
    setLoadingNotif(true);
    try {
      const [notifs, prefs] = await Promise.all([
        listUserGymNotificationsFromFirestore(tenantId, residentUserId),
        getGymNotificationPreferencesFromFirestore(tenantId, residentUserId),
      ]);
      setNotifications(notifs);
      setNotifPrefs(prefs);
      onUnreadCountChange?.(notifs.filter((n) => !n.read).length);
    } catch {
      // Silencioso caso usuário esteja offline ou ainda sem documentos
    } finally {
      setLoadingNotif(false);
    }
  };

  useEffect(() => {
    void loadNotificationsAndPrefs();
  }, [tenantId, residentUserId]);

  const dateFilter = useMemo(
    () => ({
      preset,
      customStartDate: preset === 'custom' ? customStartDate : undefined,
      customEndDate: preset === 'custom' ? customEndDate : undefined,
    }),
    [preset, customStartDate, customEndDate],
  );

  const evolution = useMemo(
    () => computeGymEvolutionMetrics(sessions, dateFilter),
    [sessions, dateFilter],
  );

  useEffect(() => {
    if (evolution.distinctExercises.length > 0 && !evolution.distinctExercises.includes(selectedExercise)) {
      setSelectedExercise(evolution.distinctExercises[0]);
    } else if (evolution.distinctExercises.length === 0) {
      setSelectedExercise('');
    }
  }, [evolution.distinctExercises, selectedExercise]);

  const exerciseProgression = useMemo(
    () =>
      selectedExercise ? buildGymExerciseProgression(sessions, selectedExercise, dateFilter) : [],
    [sessions, selectedExercise, dateFilter],
  );

  const maxWeeklySessions = useMemo(
    () => Math.max(1, ...evolution.weeklyBuckets.map((b) => b.sessionsCount)),
    [evolution.weeklyBuckets],
  );

  const maxLoadKg = useMemo(() => {
    const numericLoads = exerciseProgression
      .map((p) => p.numericLoadKg)
      .filter((n): n is number => n !== null && n > 0);
    return numericLoads.length > 0 ? Math.max(...numericLoads) : 0;
  }, [exerciseProgression]);

  // Calendário visual dos últimos 28 dias até o endDateKey
  const calendarGridDays = useMemo(() => {
    const byDate = new Map(evolution.calendarDays.map((d) => [d.dateKey, d]));
    const endMs = Date.parse(`${evolution.endDateKey}T00:00:00Z`);
    const cells: Array<{
      dateKey: string;
      dayNum: string;
      weekdayLabel: string;
      sessionsCount: number;
      completedCount: number;
      totalMinutes: number;
    }> = [];
    const weekdayShorts = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
    for (let i = 27; i >= 0; i -= 1) {
      const d = new Date(endMs - i * 86400000);
      const key = d.toISOString().slice(0, 10);
      const hit = byDate.get(key);
      cells.push({
        dateKey: key,
        dayNum: key.slice(8, 10),
        weekdayLabel: weekdayShorts[d.getUTCDay()],
        sessionsCount: hit?.sessionsCount || 0,
        completedCount: hit?.completedCount || 0,
        totalMinutes: hit?.totalMinutes || 0,
      });
    }
    return cells;
  }, [evolution.calendarDays, evolution.endDateKey]);

  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => !n.read).length,
    [notifications],
  );

  const handleExportJson = async () => {
    try {
      const payload = buildResidentGymLgpdExportPayload({
        tenantId,
        residentUserId,
        residentName,
        residentProfile,
        notificationPreferences: notifPrefs,
        professionalLinks: links,
        workoutPlans: plans,
        workoutSessions: sessions,
        liabilityAcceptances: acceptances,
      });
      triggerLocalFileDownload(
        JSON.stringify(payload, null, 2),
        `academia-conecta-meus-dados-${new Date().toISOString().slice(0, 10)}.json`,
        'application/json;charset=utf-8',
      );
      await recordGymLgpdExportAuditInFirestore(tenantId, 'json');
      setFeedback({
        type: 'success',
        text: 'Exportação JSON concluída! O arquivo contém exclusivamente seus próprios registros da Academia Conecta.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível exportar o arquivo JSON.',
      });
    }
  };

  const handleExportCsv = async () => {
    try {
      const csv = convertGymSessionsToCsv(sessions, residentUserId);
      triggerLocalFileDownload(
        `\uFEFF${csv}`,
        `academia-conecta-historico-treinos-${new Date().toISOString().slice(0, 10)}.csv`,
        'text/csv;charset=utf-8',
      );
      await recordGymLgpdExportAuditInFirestore(tenantId, 'csv');
      setFeedback({
        type: 'success',
        text: 'Exportação CSV concluída! Abra a planilha no Excel ou Google Sheets.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível exportar o arquivo CSV.',
      });
    }
  };

  const handleDeleteSession = async (sessionId: string) => {
    setDeletingId(sessionId);
    setFeedback(null);
    try {
      await deleteOwnGymWorkoutSessionInFirestore(tenantId, sessionId);
      setConfirmDeleteSessionId(null);
      await onRefreshData();
      setFeedback({
        type: 'success',
        text: 'Registro de sessão excluído definitivamente conforme sua solicitação LGPD.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao excluir sessão de treino.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleDeleteSelfPlan = async (plan: GymWorkoutPlan) => {
    setDeletingId(plan.planId);
    setFeedback(null);
    try {
      await deleteOwnSelfWorkoutPlanInFirestore(tenantId, plan);
      setConfirmDeletePlanId(null);
      await onRefreshData();
      setFeedback({
        type: 'success',
        text: `Ficha pessoal "${plan.title}" excluída conforme sua solicitação LGPD.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao excluir ficha pessoal.',
      });
    } finally {
      setDeletingId(null);
    }
  };

  const handleSaveNotifPrefs = async () => {
    setSavingPrefs(true);
    setFeedback(null);
    try {
      const saved = await saveGymNotificationPreferencesInFirestore({
        ...notifPrefs,
        lockScreenPrivateMode: true,
      });
      setNotifPrefs(saved);
      setFeedback({
        type: 'success',
        text: 'Preferências de notificações e lembretes salvas com privacidade discreta ativa.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao salvar preferências de notificação.',
      });
    } finally {
      setSavingPrefs(false);
    }
  };

  const handleCreatePersonalReminderTest = async () => {
    setFeedback(null);
    try {
      await sendGymNotificationInFirestore({
        tenantId,
        recipientUserId: residentUserId,
        eventType: 'workout_reminder',
        title: 'Lembrete pessoal de treino registrado',
        body: `Lembrete configurado para ${notifPrefs.reminderTime} (${notifPrefs.reminderDays.map((d) => GYM_WEEKDAY_LABELS[d]).join(', ') || 'dias livres'}).`,
        relatedEntityId: residentUserId,
      });
      await loadNotificationsAndPrefs();
      setFeedback({
        type: 'success',
        text: 'Lembrete pessoal registrado na sua caixa privada da Academia Conecta.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Não foi possível criar o lembrete.',
      });
    }
  };

  const handleMarkRead = async (notificationId: string) => {
    try {
      await markGymNotificationReadInFirestore(tenantId, notificationId);
      setNotifications((prev) => {
        const next = prev.map((n) => (n.notificationId === notificationId ? { ...n, read: true } : n));
        onUnreadCountChange?.(next.filter((n) => !n.read).length);
        return next;
      });
    } catch {
      // Silencioso
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await markAllGymNotificationsReadInFirestore(tenantId, notifications);
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
      onUnreadCountChange?.(0);
    } catch {
      // Silencioso
    }
  };

  const handleDeleteNotification = async (notificationId: string) => {
    try {
      await deleteGymNotificationInFirestore(tenantId, notificationId);
      setNotifications((prev) => {
        const next = prev.filter((n) => n.notificationId !== notificationId);
        onUnreadCountChange?.(next.filter((n) => !n.read).length);
        return next;
      });
    } catch {
      // Silencioso
    }
  };

  const toggleEventPref = (eventType: GymNotificationEventType) => {
    setNotifPrefs((prev) => ({
      ...prev,
      enabledEvents: {
        ...prev.enabledEvents,
        [eventType]: !prev.enabledEvents[eventType],
      },
    }));
  };

  const toggleReminderDay = (day: GymWeekday) => {
    setNotifPrefs((prev) => {
      const exists = prev.reminderDays.includes(day);
      return {
        ...prev,
        reminderDays: exists
          ? prev.reminderDays.filter((d) => d !== day)
          : [...prev.reminderDays, day],
      };
    });
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho e Sub-navegação C25 */}
      <div className="bg-white rounded-3xl border border-[#0B3B5A]/12 p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-[#2F7D24]">
              Academia Conecta · Privado ao Titular
            </p>
            <h2 className="text-xl font-extrabold text-[#0B3B5A] mt-0.5 flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-[#2F7D24]" />
              Minha Evolução, Histórico e Privacidade
            </h2>
            <p className="text-xs text-[#0B3B5A]/75 mt-1 max-w-2xl">
              Acompanhe seus registros reais de execução, histórico de cargas, notificações privadas
              e controles completos da LGPD.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void handleExportJson()}
              className="px-3 py-2 rounded-xl bg-[#F1F6F6] border border-[#0B3B5A]/15 text-xs font-bold text-[#0B3B5A] hover:bg-[#E1ECEC] transition inline-flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5 text-[#2F7D24]" />
              Exportar JSON
            </button>
            <button
              type="button"
              onClick={() => void handleExportCsv()}
              className="px-3 py-2 rounded-xl bg-[#F1F6F6] border border-[#0B3B5A]/15 text-xs font-bold text-[#0B3B5A] hover:bg-[#E1ECEC] transition inline-flex items-center gap-1.5"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-[#2F7D24]" />
              Exportar CSV
            </button>
          </div>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-[#0B3B5A]/10 pt-3">
          {[
            { id: 'overview' as const, label: 'Indicadores & Gráficos', icon: BarChart3 },
            { id: 'history' as const, label: `Histórico (${sessions.length})`, icon: History },
            {
              id: 'notifications' as const,
              label:
                unreadNotificationsCount > 0
                  ? `Notificações (${unreadNotificationsCount})`
                  : 'Notificações & Lembretes',
              icon: Bell,
            },
            { id: 'privacy' as const, label: 'Privacidade & LGPD', icon: ShieldCheck },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = subTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSubTab(tab.id)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 ${
                  active
                    ? 'bg-[#0B3B5A] text-white shadow-xs'
                    : 'bg-[#F1F6F6] text-[#0B3B5A] hover:bg-[#E1ECEC]'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl border p-3.5 text-xs font-medium flex items-start gap-2.5 ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <Info className="w-4 h-4 shrink-0 mt-0.5" />
          <p>{feedback.text}</p>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-ABA 1: INDICADORES E GRÁFICOS DE EVOLUÇÃO (C25.1)             */}
      {/* ================================================================= */}
      {subTab === 'overview' && (
        <div className="space-y-5">
          {/* Aviso obrigatório: Zero IA, Zero diagnóstico clínico, Zero ranking, Zero Chácara Pass */}
          <div className="rounded-2xl bg-[#F1F6F6] border border-[#8BC34A]/50 p-3.5 text-xs text-[#0B3B5A] flex items-start gap-2.5">
            <Info className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
            <p>{GYM_EVOLUTION_NON_CLINICAL_DISCLAIMER}</p>
          </div>

          {/* Filtros de Período */}
          <div className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0B3B5A]/60 mb-1.5">
                Período de análise
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { id: '7d', label: 'Últimos 7 dias' },
                    { id: '30d', label: 'Últimos 30 dias' },
                    { id: '90d', label: 'Últimos 90 dias' },
                    { id: 'custom', label: 'Personalizado' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setPreset(opt.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                      preset === opt.id
                        ? 'bg-[#0B3B5A] text-white'
                        : 'bg-[#F1F6F6] text-[#0B3B5A] hover:bg-[#E1ECEC]'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            {preset === 'custom' && (
              <div className="flex flex-wrap items-center gap-2">
                <label className="text-xs text-[#0B3B5A]">
                  <span className="block text-[10px] font-bold uppercase text-[#0B3B5A]/60">
                    De
                  </span>
                  <input
                    type="date"
                    value={customStartDate}
                    onChange={(e) => setCustomStartDate(e.target.value)}
                    className="mt-0.5 px-2.5 py-1.5 rounded-lg border border-[#0B3B5A]/20 text-xs bg-white"
                  />
                </label>
                <label className="text-xs text-[#0B3B5A]">
                  <span className="block text-[10px] font-bold uppercase text-[#0B3B5A]/60">
                    Até
                  </span>
                  <input
                    type="date"
                    value={customEndDate}
                    onChange={(e) => setCustomEndDate(e.target.value)}
                    className="mt-0.5 px-2.5 py-1.5 rounded-lg border border-[#0B3B5A]/20 text-xs bg-white"
                  />
                </label>
              </div>
            )}

            <p className="text-[11px] text-[#0B3B5A]/65">
              Intervalo: <strong>{formatDatePtBr(evolution.startDateKey)}</strong> até{' '}
              <strong>{formatDatePtBr(evolution.endDateKey)}</strong>
            </p>
          </div>

          {/* KPIs Reais */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-4">
              <div className="flex items-center justify-between text-[#2F7D24]">
                <span className="text-[11px] font-bold uppercase tracking-wider">
                  Treinos realizados
                </span>
                <Activity className="w-4 h-4" />
              </div>
              <p className="text-2xl font-extrabold text-[#0B3B5A] mt-1">
                {evolution.totalSessions}
              </p>
              <p className="text-[11px] text-[#0B3B5A]/65 mt-0.5">
                {evolution.completedSessions} concluído(s) · {evolution.interruptedSessions}{' '}
                interrompido(s)
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-4">
              <div className="flex items-center justify-between text-[#2F7D24]">
                <span className="text-[11px] font-bold uppercase tracking-wider">
                  Frequência semanal
                </span>
                <Calendar className="w-4 h-4" />
              </div>
              <p className="text-2xl font-extrabold text-[#0B3B5A] mt-1">
                {evolution.weeklyFrequency}x
              </p>
              <p className="text-[11px] text-[#0B3B5A]/65 mt-0.5">
                Média mensal: {evolution.monthlyFrequency} treinos/mês
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-4">
              <div className="flex items-center justify-between text-[#2F7D24]">
                <span className="text-[11px] font-bold uppercase tracking-wider">
                  Tempo total
                </span>
                <Clock className="w-4 h-4" />
              </div>
              <p className="text-2xl font-extrabold text-[#0B3B5A] mt-1">
                {evolution.totalDurationMinutes >= 60
                  ? `${Math.floor(evolution.totalDurationMinutes / 60)}h ${evolution.totalDurationMinutes % 60}m`
                  : `${evolution.totalDurationMinutes} min`}
              </p>
              <p className="text-[11px] text-[#0B3B5A]/65 mt-0.5">
                Média de {evolution.averageDurationMinutes} min por sessão
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-4">
              <div className="flex items-center justify-between text-[#2F7D24]">
                <span className="text-[11px] font-bold uppercase tracking-wider">
                  Dias ativos
                </span>
                <Dumbbell className="w-4 h-4" />
              </div>
              <p className="text-2xl font-extrabold text-[#0B3B5A] mt-1">
                {evolution.distinctActiveDays}
              </p>
              <p className="text-[11px] text-[#0B3B5A]/65 mt-0.5">
                {evolution.distinctExercises.length} exercício(s) distintos registrados
              </p>
            </div>
          </div>

          {/* Gráficos: Frequência Semanal + Calendário Visual */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Gráfico de barras: Frequência por semana */}
            <div className="lg:col-span-7 bg-white rounded-3xl border border-[#0B3B5A]/12 p-5 space-y-4">
              <div>
                <h3 className="text-sm font-extrabold text-[#0B3B5A] flex items-center gap-2">
                  <BarChart3 className="w-4 h-4 text-[#2F7D24]" />
                  Frequência semanal de treinos
                </h3>
                <p className="text-[11px] text-[#0B3B5A]/65">
                  Quantidade de sessões registradas por semana no período selecionado.
                </p>
              </div>

              {evolution.weeklyBuckets.length === 0 ? (
                <div className="rounded-2xl bg-[#F1F6F6]/70 border border-dashed border-[#0B3B5A]/15 p-8 text-center">
                  <Activity className="w-8 h-8 text-[#0B3B5A]/35 mx-auto mb-2" />
                  <p className="text-xs font-bold text-[#0B3B5A]">
                    Nenhuma sessão registrada neste período
                  </p>
                  <p className="text-[11px] text-[#0B3B5A]/65 mt-1">
                    Inicie e finalize treinos na aba Execução para visualizar sua linha de
                    frequência real.
                  </p>
                </div>
              ) : (
                <div className="flex items-end gap-2 h-44 pt-4 px-2 overflow-x-auto">
                  {evolution.weeklyBuckets.map((bucket) => {
                    const heightPct = Math.max(
                      12,
                      Math.round((bucket.sessionsCount / maxWeeklySessions) * 100),
                    );
                    return (
                      <div
                        key={bucket.weekKey}
                        className="flex-1 min-w-[44px] flex flex-col items-center justify-end gap-1.5 h-full"
                      >
                        <span className="text-[11px] font-extrabold text-[#0B3B5A]">
                          {bucket.sessionsCount}
                        </span>
                        <div className="w-full max-w-[42px] bg-[#F1F6F6] rounded-xl h-28 flex items-end overflow-hidden border border-[#0B3B5A]/10">
                          <div
                            className="w-full bg-gradient-to-t from-[#0B3B5A] to-[#2F7D24] rounded-t-lg transition-all"
                            style={{ height: `${heightPct}%` }}
                            title={`Semana ${bucket.label}: ${bucket.sessionsCount} sessão(ões), ${bucket.totalMinutes} min`}
                          />
                        </div>
                        <span className="text-[10px] font-semibold text-[#0B3B5A]/70">
                          {bucket.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Calendário Visual (Últimos 28 dias) */}
            <div className="lg:col-span-5 bg-white rounded-3xl border border-[#0B3B5A]/12 p-5 space-y-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#0B3B5A] flex items-center gap-2">
                  <Calendar className="w-4 h-4 text-[#2F7D24]" />
                  Calendário visual de atividades (28 dias)
                </h3>
                <p className="text-[11px] text-[#0B3B5A]/65">
                  Dias em verde escuro indicam treinos concluídos registrados por você.
                </p>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
                {calendarGridDays.map((cell) => {
                  const hasCompleted = cell.completedCount > 0;
                  const hasAny = cell.sessionsCount > 0;
                  return (
                    <div
                      key={cell.dateKey}
                      title={`${formatDatePtBr(cell.dateKey)}: ${cell.sessionsCount} sessão(ões), ${cell.totalMinutes} min`}
                      className={`rounded-xl p-1.5 text-center border transition ${
                        hasCompleted
                          ? 'bg-[#0B3B5A] text-white border-[#0B3B5A]'
                          : hasAny
                            ? 'bg-[#2F7D24]/20 text-[#0B3B5A] border-[#2F7D24]/40'
                            : 'bg-[#F1F6F6]/70 text-[#0B3B5A]/55 border-[#0B3B5A]/10'
                      }`}
                    >
                      <span className="block text-[9px] uppercase opacity-75">
                        {cell.weekdayLabel}
                      </span>
                      <span className="block text-xs font-extrabold">{cell.dayNum}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Evolução de Cargas, Séries e Repetições por Exercício */}
          <div className="bg-white rounded-3xl border border-[#0B3B5A]/12 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-extrabold text-[#0B3B5A] flex items-center gap-2">
                  <Dumbbell className="w-4 h-4 text-[#2F7D24]" />
                  Evolução de cargas e repetições por exercício
                </h3>
                <p className="text-[11px] text-[#0B3B5A]/65">
                  Selecione um exercício executado para consultar seu histórico cronológico real.
                </p>
              </div>
              {evolution.distinctExercises.length > 0 && (
                <select
                  value={selectedExercise}
                  onChange={(e) => setSelectedExercise(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-xs font-bold text-[#0B3B5A] bg-[#F1F6F6]/60 max-w-xs"
                >
                  {evolution.distinctExercises.map((exName) => (
                    <option key={exName} value={exName}>
                      {exName}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {exerciseProgression.length === 0 ? (
              <div className="rounded-2xl bg-[#F1F6F6]/60 border border-dashed border-[#0B3B5A]/15 p-6 text-center text-xs text-[#0B3B5A]/70">
                Ainda não há execuções registradas para exibir progressão de carga neste período.
              </div>
            ) : (
              <div className="space-y-4">
                {maxLoadKg > 0 && (
                  <div className="flex items-end gap-2 h-36 pt-3 px-2 overflow-x-auto bg-[#F1F6F6]/50 rounded-2xl border border-[#0B3B5A]/10">
                    {exerciseProgression.slice(-12).map((pt, idx) => {
                      const pct =
                        pt.numericLoadKg !== null && maxLoadKg > 0
                          ? Math.max(15, Math.round((pt.numericLoadKg / maxLoadKg) * 100))
                          : 15;
                      return (
                        <div
                          key={`${pt.sessionId}-${idx}`}
                          className="flex-1 min-w-[52px] flex flex-col items-center justify-end gap-1 h-full pb-2"
                        >
                          <span className="text-[10px] font-extrabold text-[#0B3B5A]">
                            {pt.numericLoadKg !== null ? `${pt.numericLoadKg}kg` : pt.rawLoad || '—'}
                          </span>
                          <div className="w-full max-w-[36px] bg-white rounded-lg h-20 flex items-end overflow-hidden border border-[#0B3B5A]/15">
                            <div
                              className="w-full bg-[#2F7D24] rounded-t-md"
                              style={{ height: `${pct}%` }}
                            />
                          </div>
                          <span className="text-[9px] text-[#0B3B5A]/70">
                            {pt.dateKey.slice(8, 10)}/{pt.dateKey.slice(5, 7)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#0B3B5A]/10 text-[11px] uppercase text-[#0B3B5A]/60">
                        <th className="py-2 pr-3">Data</th>
                        <th className="py-2 pr-3">Ficha</th>
                        <th className="py-2 pr-3">Séries</th>
                        <th className="py-2 pr-3">Repetições</th>
                        <th className="py-2 pr-3">Carga registrada</th>
                        <th className="py-2">Observações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#0B3B5A]/8">
                      {[...exerciseProgression].reverse().map((pt, i) => (
                        <tr key={`${pt.sessionId}-${i}`} className="text-[#0B3B5A]">
                          <td className="py-2 pr-3 font-semibold whitespace-nowrap">
                            {formatDatePtBr(pt.dateKey)}
                          </td>
                          <td className="py-2 pr-3">{pt.planTitle}</td>
                          <td className="py-2 pr-3 font-bold">{pt.completedSets}</td>
                          <td className="py-2 pr-3">{pt.repsRecorded || '—'}</td>
                          <td className="py-2 pr-3 font-bold text-[#2F7D24]">
                            {pt.rawLoad || '—'}
                          </td>
                          <td className="py-2 text-[#0B3B5A]/75">{pt.notes || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-ABA 2: HISTÓRICO INDIVIDUAL COMPLETO (C25.2)                  */}
      {/* ================================================================= */}
      {subTab === 'history' && (
        <div className="space-y-5">
          {/* Sessões executadas */}
          <div className="bg-white rounded-3xl border border-[#0B3B5A]/12 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#0B3B5A]">
                  Histórico de sessões executadas ({sessions.length})
                </h3>
                <p className="text-[11px] text-[#0B3B5A]/65">
                  Cada sessão preserva a versão exata da ficha utilizada, exercícios, cargas e
                  observações. Você pode excluir qualquer sessão pessoal (LGPD).
                </p>
              </div>
            </div>

            {sessions.length === 0 ? (
              <p className="text-xs text-[#0B3B5A]/65 bg-[#F1F6F6]/70 rounded-2xl p-6 text-center">
                Nenhuma sessão de treino registrada até o momento.
              </p>
            ) : (
              <div className="space-y-3">
                {sessions.map((session) => (
                  <div
                    key={session.sessionId}
                    className="rounded-2xl border border-[#0B3B5A]/12 p-4 bg-[#F1F6F6]/40 space-y-2.5"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-extrabold text-[#0B3B5A]">
                            {session.planTitle}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-[#0B3B5A]/10 text-[#0B3B5A] text-[10px] font-bold">
                            v{session.planVersion} · {GYM_WORKOUT_DIVISION_LABELS[session.division]}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                            {GYM_WORKOUT_SESSION_STATUS_LABELS[session.status]}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#0B3B5A]/70 mt-1">
                          {formatDatePtBr(session.endedAtIso || session.startedAtIso)} ·{' '}
                          {Math.round((session.durationSeconds || 0) / 60)} min ·{' '}
                          {session.completedExercisesCount}/{session.totalExercisesPlanned}{' '}
                          exercícios · {session.totalSetsRecorded} séries ·{' '}
                          {GYM_WORKOUT_ORIGIN_LABELS[session.origin]}
                        </p>
                      </div>

                      {confirmDeleteSessionId === session.sessionId ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingId === session.sessionId}
                            onClick={() => void handleDeleteSession(session.sessionId)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-700"
                          >
                            {deletingId === session.sessionId ? 'Excluindo...' : 'Confirmar exclusão'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteSessionId(null)}
                            className="px-2.5 py-1 rounded-lg bg-white border border-[#0B3B5A]/15 text-[11px] font-bold text-[#0B3B5A]"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSessionId(session.sessionId)}
                          className="px-2.5 py-1 rounded-lg text-[11px] font-bold text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Excluir sessão
                        </button>
                      )}
                    </div>

                    {session.executedExercises.length > 0 && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                        {session.executedExercises.map((ex, idx) => (
                          <div
                            key={`${session.sessionId}-${ex.exerciseId}-${idx}`}
                            className="rounded-xl bg-white border border-[#0B3B5A]/10 px-3 py-2 text-[11px] text-[#0B3B5A]"
                          >
                            <p className="font-bold">
                              {ex.name}{' '}
                              {ex.completed ? (
                                <span className="text-emerald-700">✓</span>
                              ) : (
                                <span className="text-[#0B3B5A]/45">(parcial)</span>
                              )}
                            </p>
                            <p className="text-[#0B3B5A]/70">
                              {ex.completedSets} séries · {ex.recordedReps || ex.plannedReps} reps ·{' '}
                              Carga: <strong>{ex.recordedLoad || ex.plannedLoad || '—'}</strong>
                            </p>
                          </div>
                        ))}
                      </div>
                    )}

                    {session.residentNotes && (
                      <p className="text-[11px] text-[#0B3B5A]/80 italic bg-white rounded-xl px-3 py-2 border border-[#0B3B5A]/10">
                        Observação registrada: {session.residentNotes}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Fichas anteriores, arquivadas e prescrições profissionais */}
          <div className="bg-white rounded-3xl border border-[#0B3B5A]/12 p-5 space-y-4">
            <div>
              <h3 className="text-sm font-extrabold text-[#0B3B5A]">
                Histórico de fichas e prescrições ({plans.length})
              </h3>
              <p className="text-[11px] text-[#0B3B5A]/65">
                Fichas próprias podem ser excluídas pelo titular; prescrições assinadas por
                Personal Trainer (CREF) preservam autoria e histórico (somente arquivamento).
              </p>
            </div>

            {plans.length === 0 ? (
              <p className="text-xs text-[#0B3B5A]/65 bg-[#F1F6F6]/70 rounded-2xl p-6 text-center">
                Nenhuma ficha de treino encontrada no histórico.
              </p>
            ) : (
              <div className="space-y-2.5">
                {plans.map((plan) => (
                  <div
                    key={plan.planId}
                    className="rounded-2xl border border-[#0B3B5A]/12 p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-extrabold text-[#0B3B5A]">{plan.title}</span>
                        <span className="px-2 py-0.5 rounded-md bg-[#F1F6F6] text-[#0B3B5A] text-[10px] font-bold">
                          v{plan.versionNumber} · {GYM_WORKOUT_PLAN_STATUS_LABELS[plan.status]}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-[#2F7D24]/10 text-[#0B3B5A] text-[10px] font-bold">
                          {GYM_WORKOUT_ORIGIN_LABELS[plan.origin]}
                        </span>
                      </div>
                      <p className="text-[11px] text-[#0B3B5A]/70 mt-1">
                        Objetivo: {plan.objective || '—'} · {plan.exercises.length} exercício(s)
                        {plan.professionalName
                          ? ` · Prescrito por ${plan.professionalName} (CREF ${plan.professionalCrefNumber || '—'})`
                          : ''}
                      </p>
                    </div>

                    {plan.origin !== 'professional_prescribed' ? (
                      confirmDeletePlanId === plan.planId ? (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={deletingId === plan.planId}
                            onClick={() => void handleDeleteSelfPlan(plan)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                          >
                            {deletingId === plan.planId ? 'Excluindo...' : 'Confirmar exclusão'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePlanId(null)}
                            className="px-2.5 py-1 rounded-lg bg-white border border-[#0B3B5A]/15 text-[11px] font-bold text-[#0B3B5A]"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeletePlanId(plan.planId)}
                          className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          Excluir ficha própria
                        </button>
                      )
                    ) : (
                      <span className="text-[11px] font-semibold text-[#0B3B5A]/60 inline-flex items-center gap-1">
                        <Lock className="w-3.5 h-3.5" />
                        Autoria CREF preservada
                      </span>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-ABA 3: NOTIFICAÇÕES E PREFERÊNCIAS PRIVADAS (C25.3)           */}
      {/* ================================================================= */}
      {subTab === 'notifications' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Caixa de notificações */}
          <div className="lg:col-span-7 bg-white rounded-3xl border border-[#0B3B5A]/12 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[#0B3B5A] flex items-center gap-2">
                  <Bell className="w-4 h-4 text-[#2F7D24]" />
                  Minhas notificações da Academia ({notifications.length})
                </h3>
                <p className="text-[11px] text-[#0B3B5A]/65">
                  Acesso restrito exclusivamente a você. Nenhum detalhe privado aparece na tela
                  bloqueada.
                </p>
              </div>
              {unreadNotificationsCount > 0 && (
                <button
                  type="button"
                  onClick={() => void handleMarkAllRead()}
                  className="px-3 py-1.5 rounded-lg bg-[#F1F6F6] text-[11px] font-bold text-[#0B3B5A] hover:bg-[#E1ECEC] inline-flex items-center gap-1"
                >
                  <CheckCheck className="w-3.5 h-3.5 text-[#2F7D24]" />
                  Marcar todas como lidas
                </button>
              )}
            </div>

            {loadingNotif ? (
              <div className="py-10 text-center text-xs text-[#0B3B5A]/65 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Carregando notificações...
              </div>
            ) : notifications.length === 0 ? (
              <div className="rounded-2xl bg-[#F1F6F6]/70 border border-dashed border-[#0B3B5A]/15 p-8 text-center">
                <BellOff className="w-8 h-8 text-[#0B3B5A]/35 mx-auto mb-2" />
                <p className="text-xs font-bold text-[#0B3B5A]">
                  Nenhuma notificação registrada até o momento
                </p>
                <p className="text-[11px] text-[#0B3B5A]/65 mt-1">
                  Solicitações de acompanhamento, novas fichas prescritas, atualizações de termos e
                  seus lembretes aparecerão aqui.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {notifications.map((n) => (
                  <div
                    key={n.notificationId}
                    className={`rounded-2xl border p-3.5 transition ${
                      n.read
                        ? 'bg-white border-[#0B3B5A]/10'
                        : 'bg-emerald-50/50 border-[#2F7D24]/35'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[#2F7D24]">
                          {GYM_NOTIFICATION_EVENT_LABELS[n.eventType]}
                        </span>
                        <p className="text-xs font-extrabold text-[#0B3B5A] mt-0.5">{n.title}</p>
                        <p className="text-xs text-[#0B3B5A]/80 mt-1">{n.body}</p>
                        <p className="text-[10px] text-[#0B3B5A]/55 mt-1.5">
                          Prévia discreta na tela bloqueada: &ldquo;{n.lockScreenPreview}&rdquo; ·{' '}
                          {formatDatePtBr(n.createdAtIso)}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {!n.read && (
                          <button
                            type="button"
                            onClick={() => void handleMarkRead(n.notificationId)}
                            title="Marcar como lida"
                            className="p-1.5 rounded-lg bg-white border border-[#0B3B5A]/15 text-[#2F7D24] hover:bg-emerald-50"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => void handleDeleteNotification(n.notificationId)}
                          title="Excluir notificação"
                          className="p-1.5 rounded-lg text-rose-700 hover:bg-rose-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Preferências individuais e lembretes */}
          <div className="lg:col-span-5 bg-white rounded-3xl border border-[#0B3B5A]/12 p-5 space-y-4">
            <div>
              <h3 className="text-sm font-extrabold text-[#0B3B5A]">
                Preferências e lembretes pessoais
              </h3>
              <p className="text-[11px] text-[#0B3B5A]/65">
                Escolha quais eventos deseja receber. O modo discreto de tela bloqueada permanece
                sempre ativado por privacidade.
              </p>
            </div>

            <div className="rounded-xl bg-[#F1F6F6] border border-[#0B3B5A]/12 p-3 text-[11px] text-[#0B3B5A] flex items-start gap-2">
              <Lock className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Proteção obrigatória de tela bloqueada ativa</p>
                <p className="text-[#0B3B5A]/75 mt-0.5">
                  Exemplo na tela bloqueada:{' '}
                  <em>
                    &ldquo;{buildNeutralLockScreenNotificationCopy('workout_plan_published').lockScreenBody}&rdquo;
                  </em>
                </p>
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 text-xs font-bold text-[#0B3B5A] py-1">
              <span>Receber notificações da Academia Conecta</span>
              <input
                type="checkbox"
                checked={notifPrefs.enabled}
                onChange={(e) => setNotifPrefs((p) => ({ ...p, enabled: e.target.checked }))}
                className="w-4 h-4 accent-[#0B3B5A]"
              />
            </label>

            <div className="space-y-1.5 border-t border-[#0B3B5A]/10 pt-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0B3B5A]/60">
                Eventos habilitados
              </p>
              {ALL_GYM_NOTIFICATION_EVENT_TYPES.map((evt) => (
                <label
                  key={evt}
                  className="flex items-center justify-between gap-2 text-xs text-[#0B3B5A] py-1"
                >
                  <span>{GYM_NOTIFICATION_EVENT_LABELS[evt]}</span>
                  <input
                    type="checkbox"
                    disabled={!notifPrefs.enabled}
                    checked={Boolean(notifPrefs.enabledEvents[evt])}
                    onChange={() => toggleEventPref(evt)}
                    className="w-4 h-4 accent-[#0B3B5A]"
                  />
                </label>
              ))}
            </div>

            <div className="space-y-2.5 border-t border-[#0B3B5A]/10 pt-3">
              <label className="flex items-center justify-between gap-2 text-xs font-bold text-[#0B3B5A]">
                <span>Ativar lembrete pessoal de treino</span>
                <input
                  type="checkbox"
                  checked={notifPrefs.reminderEnabled}
                  onChange={(e) =>
                    setNotifPrefs((p) => ({ ...p, reminderEnabled: e.target.checked }))
                  }
                  className="w-4 h-4 accent-[#0B3B5A]"
                />
              </label>

              {notifPrefs.reminderEnabled && (
                <div className="space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_WEEKDAYS.map((day) => {
                      const active = notifPrefs.reminderDays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => toggleReminderDay(day)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${
                            active
                              ? 'bg-[#0B3B5A] text-white'
                              : 'bg-[#F1F6F6] text-[#0B3B5A]'
                          }`}
                        >
                          {GYM_WEEKDAY_LABELS[day]}
                        </button>
                      );
                    })}
                  </div>
                  <label className="block text-xs text-[#0B3B5A]">
                    <span className="text-[11px] font-bold">Horário preferido</span>
                    <input
                      type="time"
                      value={notifPrefs.reminderTime}
                      onChange={(e) =>
                        setNotifPrefs((p) => ({ ...p, reminderTime: e.target.value }))
                      }
                      className="mt-1 block w-36 px-3 py-1.5 rounded-xl border border-[#0B3B5A]/20 text-xs"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button
                type="button"
                disabled={savingPrefs}
                onClick={() => void handleSaveNotifPrefs()}
                className="flex-1 px-4 py-2.5 rounded-xl bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73] transition inline-flex items-center justify-center gap-1.5"
              >
                {savingPrefs ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                Salvar preferências
              </button>
              <button
                type="button"
                onClick={() => void handleCreatePersonalReminderTest()}
                className="px-3 py-2.5 rounded-xl bg-[#F1F6F6] border border-[#0B3B5A]/15 text-xs font-bold text-[#0B3B5A] hover:bg-[#E1ECEC]"
              >
                Testar lembrete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ================================================================= */}
      {/* SUB-ABA 4: PRIVACIDADE E LGPD REFORÇADA (C25.4)                   */}
      {/* ================================================================= */}
      {subTab === 'privacy' && (
        <div className="space-y-4">
          <div className="bg-white rounded-3xl border border-[#0B3B5A]/12 p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#0B3B5A] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[#2F7D24]" />
              Privacidade por padrão e Política de Retenção (LGPD)
            </h3>
            <p className="text-xs text-[#0B3B5A]/80 leading-relaxed">
              {GYM_DATA_RETENTION_POLICY_SUMMARY}
            </p>
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-950 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <p>{GYM_ADULT_ONLY_WORKOUT_NOTICE}</p>
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-[#0B3B5A]/12 p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#0B3B5A] flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#2F7D24]" />
              Dados clínicos e sensíveis NÃO coletados nesta plataforma
            </h3>
            <p className="text-xs text-[#0B3B5A]/75">
              Para proteger sua saúde e privacidade, a Academia Conecta proíbe expressamente a
              coleta e o armazenamento de:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {GYM_PROHIBITED_CLINICAL_DATA_CATEGORIES.map((item) => (
                <div
                  key={item}
                  className="rounded-xl bg-[#F1F6F6]/75 border border-[#0B3B5A]/10 px-3 py-2 text-xs text-[#0B3B5A] font-medium"
                >
                  ✕ {item}
                </div>
              ))}
            </div>
          </div>

          <div className="bg-white rounded-3xl border border-[#0B3B5A]/12 p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#0B3B5A]">
              Portabilidade e Controle dos Seus Dados (Art. 18 da LGPD)
            </h3>
            <p className="text-xs text-[#0B3B5A]/75">
              Baixe uma cópia completa dos seus registros da Academia Conecta em formato estruturado
              (JSON ou CSV). Para excluir sessões individuais ou fichas criadas por conta própria,
              acesse a aba <strong>Histórico</strong> acima.
            </p>
            <div className="flex flex-wrap gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void handleExportJson()}
                className="px-4 py-2.5 rounded-xl bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73] inline-flex items-center gap-2"
              >
                <Download className="w-4 h-4 text-[#8BC34A]" />
                Baixar meus dados completos (JSON)
              </button>
              <button
                type="button"
                onClick={() => void handleExportCsv()}
                className="px-4 py-2.5 rounded-xl bg-[#F1F6F6] border border-[#0B3B5A]/15 text-xs font-bold text-[#0B3B5A] hover:bg-[#E1ECEC] inline-flex items-center gap-2"
              >
                <FileSpreadsheet className="w-4 h-4 text-[#2F7D24]" />
                Baixar histórico de treinos (CSV)
              </button>
            </div>
            <p className="text-[11px] text-[#0B3B5A]/60 pt-1">
              Termos de responsabilidade registrados na sua conta:{' '}
              <strong>{acceptances.length}</strong> aceite(s) versionado(s) com hash verificável.
              Nem o Gestor Master nem outros moradores possuem acesso às suas fichas, sessões ou
              conversas privadas.
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
