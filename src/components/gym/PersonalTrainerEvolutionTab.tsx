/**
 * CHÁCARA CONECTA — PORTAL DO PERSONAL TRAINER: EVOLUÇÃO DE ALUNOS AUTORIZADOS
 * E CENTRAL DE NOTIFICAÇÕES PROFISSIONAIS (CICLO C25)
 * Desenvolvido por MODTRAX | Versão 1.4.0
 *
 * Isolamento rigoroso:
 * - Exibe exclusivamente dados de alunos com vínculo bilateral ATIVO e
 *   autorização explícita de compartilhamento (`residentAuthorizedDataShare === true`).
 * - Zero diagnóstico clínico, zero prescrição automática por IA.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Activity,
  BarChart3,
  Bell,
  Calendar,
  Check,
  CheckCheck,
  Clock,
  Dumbbell,
  Info,
  Lock,
  Trash2,
  TrendingUp,
  Users,
} from 'lucide-react';
import {
  buildGymExerciseProgression,
  computeGymEvolutionMetrics,
  GYM_EVOLUTION_NON_CLINICAL_DISCLAIMER,
  GYM_NOTIFICATION_EVENT_LABELS,
  GYM_WORKOUT_PLAN_STATUS_LABELS,
  GYM_WORKOUT_SESSION_STATUS_LABELS,
  GymEvolutionDateRangePreset,
  GymNotificationRecord,
  GymProfessionalLink,
  GymWorkoutPlan,
  GymWorkoutSession,
} from '../../domain/models';
import {
  deleteGymNotificationInFirestore,
  listUserGymNotificationsFromFirestore,
  markAllGymNotificationsReadInFirestore,
  markGymNotificationReadInFirestore,
} from '../../services/gymEvolutionService';

interface PersonalTrainerEvolutionTabProps {
  tenantId: string;
  professionalUserId: string;
  activeLinks: GymProfessionalLink[];
  plans: GymWorkoutPlan[];
  authorizedSessions: GymWorkoutSession[];
  onUnreadCountChange?: (count: number) => void;
}

function formatDatePtBr(dateKeyOrIso?: string): string {
  if (!dateKeyOrIso) return '—';
  const d = dateKeyOrIso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return dateKeyOrIso;
  const [y, m, day] = d.split('-');
  return `${day}/${m}/${y}`;
}

export const PersonalTrainerEvolutionTab: React.FC<PersonalTrainerEvolutionTabProps> = ({
  tenantId,
  professionalUserId,
  activeLinks,
  plans,
  authorizedSessions,
  onUnreadCountChange,
}) => {
  const authorizedLinks = useMemo(
    () =>
      activeLinks.filter(
        (l) => l.status === 'active' && l.residentAuthorizedDataShare && l.professionalAccepted,
      ),
    [activeLinks],
  );

  const [selectedResidentId, setSelectedResidentId] = useState<string>(
    authorizedLinks[0]?.residentUserId || '',
  );
  const [preset, setPreset] = useState<GymEvolutionDateRangePreset>('30d');
  const [selectedExercise, setSelectedExercise] = useState<string>('');
  const [notifications, setNotifications] = useState<GymNotificationRecord[]>([]);

  useEffect(() => {
    if (
      authorizedLinks.length > 0 &&
      !authorizedLinks.some((l) => l.residentUserId === selectedResidentId)
    ) {
      setSelectedResidentId(authorizedLinks[0].residentUserId);
    } else if (authorizedLinks.length === 0) {
      setSelectedResidentId('');
    }
  }, [authorizedLinks, selectedResidentId]);

  useEffect(() => {
    let active = true;
    const loadNotifs = async () => {
      try {
        const list = await listUserGymNotificationsFromFirestore(tenantId, professionalUserId);
        if (!active) return;
        setNotifications(list);
        onUnreadCountChange?.(list.filter((n) => !n.read).length);
      } catch {
        // Silencioso
      }
    };
    void loadNotifs();
    return () => {
      active = false;
    };
  }, [tenantId, professionalUserId]);

  const studentSessions = useMemo(
    () =>
      selectedResidentId
        ? authorizedSessions.filter((s) => s.residentUserId === selectedResidentId)
        : [],
    [authorizedSessions, selectedResidentId],
  );

  const studentPlans = useMemo(
    () =>
      selectedResidentId
        ? plans.filter((p) => p.residentUserId === selectedResidentId)
        : [],
    [plans, selectedResidentId],
  );

  const evolution = useMemo(
    () => computeGymEvolutionMetrics(studentSessions, { preset }),
    [studentSessions, preset],
  );

  useEffect(() => {
    if (
      evolution.distinctExercises.length > 0 &&
      !evolution.distinctExercises.includes(selectedExercise)
    ) {
      setSelectedExercise(evolution.distinctExercises[0]);
    } else if (evolution.distinctExercises.length === 0) {
      setSelectedExercise('');
    }
  }, [evolution.distinctExercises, selectedExercise]);

  const progression = useMemo(
    () =>
      selectedExercise
        ? buildGymExerciseProgression(studentSessions, selectedExercise, { preset })
        : [],
    [studentSessions, selectedExercise, preset],
  );

  const maxWeekly = Math.max(1, ...evolution.weeklyBuckets.map((b) => b.sessionsCount));
  const unreadCount = notifications.filter((n) => !n.read).length;

  const handleMarkRead = async (id: string) => {
    await markGymNotificationReadInFirestore(tenantId, id);
    setNotifications((prev) => {
      const next = prev.map((n) => (n.notificationId === id ? { ...n, read: true } : n));
      onUnreadCountChange?.(next.filter((n) => !n.read).length);
      return next;
    });
  };

  const handleMarkAllRead = async () => {
    await markAllGymNotificationsReadInFirestore(tenantId, notifications);
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    onUnreadCountChange?.(0);
  };

  const handleDeleteNotification = async (id: string) => {
    await deleteGymNotificationInFirestore(tenantId, id);
    setNotifications((prev) => {
      const next = prev.filter((n) => n.notificationId !== id);
      onUnreadCountChange?.(next.filter((n) => !n.read).length);
      return next;
    });
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl bg-[#F5F2E9] border border-[#C8AD77]/50 p-3.5 text-xs text-[#143D30] flex items-start gap-2.5">
        <Lock className="w-4 h-4 text-[#39775B] shrink-0 mt-0.5" />
        <p>
          <strong>Acesso estritamente autorizado:</strong> você visualiza exclusivamente os
          registros reais de execução de alunos com vínculo bilateral ativo e consentimento válido.{' '}
          {GYM_EVOLUTION_NON_CLINICAL_DISCLAIMER}
        </p>
      </div>

      {/* Seletor de Aluno Autorizado + Período */}
      <div className="bg-white rounded-3xl border border-[#143D30]/12 p-5 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-[240px] flex-1">
          <label className="block text-[11px] font-bold uppercase tracking-wider text-[#143D30]/60 mb-1">
            Aluno com vínculo bilateral ativo
          </label>
          {authorizedLinks.length === 0 ? (
            <p className="text-xs text-[#143D30]/70">
              Nenhum aluno com vínculo bilateral ativo no momento.
            </p>
          ) : (
            <select
              value={selectedResidentId}
              onChange={(e) => setSelectedResidentId(e.target.value)}
              className="w-full max-w-md px-3.5 py-2 rounded-xl border border-[#143D30]/20 text-xs font-bold text-[#143D30] bg-[#F5F2E9]/50"
            >
              {authorizedLinks.map((link) => (
                <option key={link.linkId} value={link.residentUserId}>
                  {link.residentName}
                  {link.residentLotLabel ? ` · ${link.residentLotLabel}` : ''}
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: '7d', label: '7 dias' },
              { id: '30d', label: '30 dias' },
              { id: '90d', label: '90 dias' },
            ] as const
          ).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setPreset(opt.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold ${
                preset === opt.id
                  ? 'bg-[#143D30] text-white'
                  : 'bg-[#F5F2E9] text-[#143D30] hover:bg-[#EAE5D6]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {selectedResidentId && (
        <>
          {/* KPIs do aluno autorizado */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-2xl border border-[#143D30]/12 p-4">
              <p className="text-[11px] font-bold uppercase text-[#39775B] flex items-center gap-1.5">
                <Activity className="w-3.5 h-3.5" />
                Sessões registradas
              </p>
              <p className="text-2xl font-extrabold text-[#143D30] mt-1">
                {evolution.totalSessions}
              </p>
              <p className="text-[11px] text-[#143D30]/65">
                {evolution.completedSessions} concluída(s) · {evolution.interruptedSessions}{' '}
                interrompida(s)
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-[#143D30]/12 p-4">
              <p className="text-[11px] font-bold uppercase text-[#39775B] flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5" />
                Frequência semanal
              </p>
              <p className="text-2xl font-extrabold text-[#143D30] mt-1">
                {evolution.weeklyFrequency}x
              </p>
              <p className="text-[11px] text-[#143D30]/65">
                {evolution.distinctActiveDays} dia(s) com treino
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-[#143D30]/12 p-4">
              <p className="text-[11px] font-bold uppercase text-[#39775B] flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                Tempo acumulado
              </p>
              <p className="text-2xl font-extrabold text-[#143D30] mt-1">
                {evolution.totalDurationMinutes} min
              </p>
              <p className="text-[11px] text-[#143D30]/65">
                Média {evolution.averageDurationMinutes} min/sessão
              </p>
            </div>
            <div className="bg-white rounded-2xl border border-[#143D30]/12 p-4">
              <p className="text-[11px] font-bold uppercase text-[#39775B] flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5" />
                Fichas vinculadas
              </p>
              <p className="text-2xl font-extrabold text-[#143D30] mt-1">{studentPlans.length}</p>
              <p className="text-[11px] text-[#143D30]/65">
                {studentPlans.filter((p) => p.status === 'active').length} ativa(s)
              </p>
            </div>
          </div>

          {/* Frequência semanal + Cargas por exercício */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            <div className="lg:col-span-5 bg-white rounded-3xl border border-[#143D30]/12 p-5 space-y-3">
              <h3 className="text-sm font-extrabold text-[#143D30] flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-[#39775B]" />
                Frequência semanal do aluno
              </h3>
              {evolution.weeklyBuckets.length === 0 ? (
                <p className="text-xs text-[#143D30]/65 py-6 text-center bg-[#F5F2E9]/60 rounded-2xl">
                  Nenhuma execução registrada no período.
                </p>
              ) : (
                <div className="flex items-end gap-2 h-36 pt-3">
                  {evolution.weeklyBuckets.map((b) => (
                    <div
                      key={b.weekKey}
                      className="flex-1 flex flex-col items-center justify-end gap-1 h-full"
                    >
                      <span className="text-[11px] font-extrabold text-[#143D30]">
                        {b.sessionsCount}
                      </span>
                      <div className="w-full max-w-[36px] bg-[#F5F2E9] rounded-lg h-24 flex items-end overflow-hidden border border-[#143D30]/10">
                        <div
                          className="w-full bg-[#39775B] rounded-t-md"
                          style={{
                            height: `${Math.max(15, Math.round((b.sessionsCount / maxWeekly) * 100))}%`,
                          }}
                        />
                      </div>
                      <span className="text-[10px] text-[#143D30]/70">{b.label}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="lg:col-span-7 bg-white rounded-3xl border border-[#143D30]/12 p-5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-extrabold text-[#143D30] flex items-center gap-2">
                  <Dumbbell className="w-4 h-4 text-[#39775B]" />
                  Histórico de cargas por exercício
                </h3>
                {evolution.distinctExercises.length > 0 && (
                  <select
                    value={selectedExercise}
                    onChange={(e) => setSelectedExercise(e.target.value)}
                    className="px-3 py-1.5 rounded-xl border border-[#143D30]/20 text-xs font-bold text-[#143D30] bg-[#F5F2E9]/60"
                  >
                    {evolution.distinctExercises.map((ex) => (
                      <option key={ex} value={ex}>
                        {ex}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {progression.length === 0 ? (
                <p className="text-xs text-[#143D30]/65 py-6 text-center bg-[#F5F2E9]/60 rounded-2xl">
                  Sem execuções registradas para o exercício selecionado.
                </p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[#143D30]/10 text-[11px] uppercase text-[#143D30]/60">
                        <th className="py-1.5 pr-3">Data</th>
                        <th className="py-1.5 pr-3">Séries</th>
                        <th className="py-1.5 pr-3">Reps</th>
                        <th className="py-1.5 pr-3">Carga</th>
                        <th className="py-1.5">Obs. aluno</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#143D30]/8">
                      {[...progression].reverse().slice(0, 12).map((p, i) => (
                        <tr key={`${p.sessionId}-${i}`} className="text-[#143D30]">
                          <td className="py-1.5 pr-3 font-semibold">{formatDatePtBr(p.dateKey)}</td>
                          <td className="py-1.5 pr-3">{p.completedSets}</td>
                          <td className="py-1.5 pr-3">{p.repsRecorded || '—'}</td>
                          <td className="py-1.5 pr-3 font-bold text-[#39775B]">
                            {p.rawLoad || '—'}
                          </td>
                          <td className="py-1.5 text-[#143D30]/75">{p.notes || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>

          {/* Últimas sessões e observações do aluno */}
          <div className="bg-white rounded-3xl border border-[#143D30]/12 p-5 space-y-3">
            <h3 className="text-sm font-extrabold text-[#143D30] flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-[#39775B]" />
              Últimas execuções e observações do aluno
            </h3>
            {evolution.filteredSessions.length === 0 ? (
              <p className="text-xs text-[#143D30]/65">
                Nenhuma sessão registrada pelo aluno no período selecionado.
              </p>
            ) : (
              <div className="space-y-2">
                {evolution.filteredSessions.slice(0, 8).map((s) => (
                  <div
                    key={s.sessionId}
                    className="rounded-xl bg-[#F5F2E9]/50 border border-[#143D30]/10 p-3 text-xs text-[#143D30]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold">
                        {s.planTitle} (v{s.planVersion}) —{' '}
                        {GYM_WORKOUT_SESSION_STATUS_LABELS[s.status]}
                      </span>
                      <span className="text-[11px] text-[#143D30]/65">
                        {formatDatePtBr(s.endedAtIso || s.startedAtIso)} ·{' '}
                        {Math.round((s.durationSeconds || 0) / 60)} min
                      </span>
                    </div>
                    {s.residentNotes && (
                      <p className="text-[11px] text-[#143D30]/80 mt-1 italic">
                        Nota do aluno: &ldquo;{s.residentNotes}&rdquo;
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}

            {studentPlans.length > 0 && (
              <div className="pt-2 border-t border-[#143D30]/10">
                <p className="text-[11px] font-bold uppercase text-[#143D30]/60 mb-1.5">
                  Fichas prescritas ao aluno
                </p>
                <div className="flex flex-wrap gap-2">
                  {studentPlans.map((pl) => (
                    <span
                      key={pl.planId}
                      className="px-2.5 py-1 rounded-lg bg-[#F5F2E9] text-[11px] font-bold text-[#143D30]"
                    >
                      {pl.title} · v{pl.versionNumber} ({GYM_WORKOUT_PLAN_STATUS_LABELS[pl.status]})
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </>
      )}

      {/* Central de Notificações do Personal Trainer (C25.3) */}
      <div className="bg-white rounded-3xl border border-[#143D30]/12 p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-[#143D30] flex items-center gap-2">
            <Bell className="w-4 h-4 text-[#39775B]" />
            Notificações do Portal Profissional ({notifications.length})
          </h3>
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={() => void handleMarkAllRead()}
              className="px-3 py-1.5 rounded-lg bg-[#F5F2E9] text-[11px] font-bold text-[#143D30] inline-flex items-center gap-1"
            >
              <CheckCheck className="w-3.5 h-3.5 text-[#39775B]" />
              Marcar todas como lidas
            </button>
          )}
        </div>

        {notifications.length === 0 ? (
          <p className="text-xs text-[#143D30]/65 flex items-center gap-2">
            <Info className="w-4 h-4 text-[#39775B]" />
            Nenhuma notificação pendente para sua conta profissional.
          </p>
        ) : (
          <div className="space-y-2">
            {notifications.slice(0, 15).map((n) => (
              <div
                key={n.notificationId}
                className={`rounded-xl border p-3 text-xs flex items-start justify-between gap-2 ${
                  n.read ? 'bg-white border-[#143D30]/10' : 'bg-emerald-50/50 border-[#39775B]/30'
                }`}
              >
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#39775B]">
                    {GYM_NOTIFICATION_EVENT_LABELS[n.eventType]}
                  </span>
                  <p className="font-bold text-[#143D30]">{n.title}</p>
                  <p className="text-[#143D30]/75 mt-0.5">{n.body}</p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  {!n.read && (
                    <button
                      type="button"
                      onClick={() => void handleMarkRead(n.notificationId)}
                      className="p-1.5 rounded-lg bg-white border border-[#143D30]/15 text-[#39775B]"
                      title="Marcar como lida"
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDeleteNotification(n.notificationId)}
                    className="p-1.5 rounded-lg text-rose-700 hover:bg-rose-50"
                    title="Remover"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
