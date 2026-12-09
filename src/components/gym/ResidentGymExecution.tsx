/**
 * CHÁCARA CONECTA — ACADEMIA CONECTA: MODO DE EXECUÇÃO GUIADA DO TREINO (CICLO C24)
 * C24.3 | Desenvolvido por MODTRAX | Versão 1.3.0
 *
 * Funcionalidades:
 * - Interface dedicada para execução do treino selecionado (associada à versão exata v{N} da ficha).
 * - Visualizar exercício atual, abrir vídeo demonstrativo do equipamento diretamente, marcar como concluído,
 *   registrar séries/repetições/carga reais, cronômetro de descanso (usando o intervalo definido na ficha),
 *   avançar/voltar, pausar/retomar, registrar observações da sessão e finalizar.
 * - Recuperação automática de sessão interrompida via localStorage + sincronização confirmada no Firestore.
 * - Resumo completo ao finalizar e histórico de sessões recentes.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Dumbbell,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Square,
  Timer,
  Video,
  X,
} from 'lucide-react';
import {
  GYM_DEMO_VIDEO_DISCLAIMER,
  GYM_WORKOUT_DIVISION_LABELS,
  GYM_WORKOUT_SESSION_STATUS_LABELS,
  GymProfessionalLink,
  GymWorkoutExerciseExecutionRecord,
  GymWorkoutPlan,
  GymWorkoutSession,
  InterruptedWorkoutSessionLocalDraft,
  validateAndResolveGymVideoUrl,
} from '../../domain/models';
import {
  clearInterruptedWorkoutSessionDraft,
  finalizeOrUpdateGymWorkoutSessionInFirestore,
  getInterruptedWorkoutSessionDraft,
  saveInterruptedWorkoutSessionDraft,
  startGymWorkoutSessionInFirestore,
} from '../../services/gymWorkoutService';

interface ResidentGymExecutionProps {
  tenantId: string;
  residentUserId: string;
  residentName: string;
  plans: GymWorkoutPlan[];
  sessions: GymWorkoutSession[];
  activeLinks: GymProfessionalLink[];
  initialPlan?: GymWorkoutPlan | null;
  onClearInitialPlan?: () => void;
  onSessionsChanged: () => Promise<void>;
  onOpenEquipmentDetail: (equipmentId: string) => void;
}

function formatDuration(totalSeconds: number): string {
  const safe = Math.max(0, Math.trunc(totalSeconds));
  const hrs = Math.floor(safe / 3600);
  const mins = Math.floor((safe % 3600) / 60);
  const secs = safe % 60;
  if (hrs > 0) {
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export const ResidentGymExecution: React.FC<ResidentGymExecutionProps> = ({
  tenantId,
  residentUserId,
  residentName,
  plans,
  sessions,
  activeLinks,
  initialPlan,
  onClearInitialPlan,
  onSessionsChanged,
  onOpenEquipmentDetail,
}) => {
  const activePlans = useMemo(
    () => plans.filter((p) => p.status === 'active'),
    [plans],
  );

  const [selectedPlanId, setSelectedPlanId] = useState<string>(
    initialPlan?.planId || activePlans[0]?.planId || '',
  );

  // Estado da sessão em execução
  const [activeSession, setActiveSession] = useState<GymWorkoutSession | null>(null);
  const [activePlan, setActivePlan] = useState<GymWorkoutPlan | null>(null);
  const [currentExerciseIdx, setCurrentExerciseIdx] = useState(0);
  const [executedRecords, setExecutedRecords] = useState<GymWorkoutExerciseExecutionRecord[]>([]);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [sessionNotes, setSessionNotes] = useState('');

  // Cronômetro de descanso (usa o intervalo definido pelo morador ou profissional na ficha)
  const [restRemainingSeconds, setRestRemainingSeconds] = useState<number | null>(null);

  // Vídeo demonstrativo direto durante o treino
  const [videoModalExercise, setVideoModalExercise] = useState<{
    exerciseName: string;
    equipmentId?: string;
    equipmentName?: string;
    videoUrl: string;
    videoSourceType: 'youtube' | 'vimeo' | 'https_url' | 'none';
  } | null>(null);

  // Recuperação de sessão interrompida (localStorage)
  const [interruptedDraft, setInterruptedDraft] =
    useState<InterruptedWorkoutSessionLocalDraft | null>(null);

  // Resumo pós-treino (apenas após confirmação real no Firestore)
  const [completedSummarySession, setCompletedSummarySession] =
    useState<GymWorkoutSession | null>(null);
  const [starting, setStarting] = useState(false);
  const [savingToCloud, setSavingToCloud] = useState(false);
  const [cloudError, setCloudError] = useState<string | null>(null);

  useEffect(() => {
    const draft = getInterruptedWorkoutSessionDraft(tenantId, residentUserId);
    if (draft) {
      setInterruptedDraft(draft);
    }
  }, [tenantId, residentUserId]);

  useEffect(() => {
    if (initialPlan) {
      setSelectedPlanId(initialPlan.planId);
      if (onClearInitialPlan) {
        onClearInitialPlan();
      }
    } else if (!selectedPlanId && activePlans.length > 0) {
      setSelectedPlanId(activePlans[0].planId);
    }
  }, [initialPlan, activePlans, selectedPlanId, onClearInitialPlan]);

  // Relógio principal da sessão
  useEffect(() => {
    if (!activeSession || isPaused) return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeSession, isPaused]);

  // Cronômetro de descanso entre séries
  useEffect(() => {
    if (restRemainingSeconds === null || restRemainingSeconds <= 0 || isPaused) return;
    const timer = window.setInterval(() => {
      setRestRemainingSeconds((prev) => {
        if (prev === null || prev <= 1) return 0;
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [restRemainingSeconds, isPaused]);

  // Persistência contínua do rascunho local para recuperação automática em caso de fechamento ou queda de conexão
  useEffect(() => {
    if (!activeSession || !activePlan) return;
    saveInterruptedWorkoutSessionDraft({
      sessionId: activeSession.sessionId,
      tenantId,
      residentUserId,
      residentName,
      planId: activePlan.planId,
      planTitle: activePlan.title,
      planVersion: activePlan.versionNumber,
      division: activePlan.division,
      origin: activePlan.origin,
      linkId: activeSession.linkId,
      professionalUserId: activeSession.professionalUserId,
      startedAtIso: activeSession.startedAtIso,
      elapsedSeconds,
      currentExerciseIndex: currentExerciseIdx,
      isPaused,
      executedExercises: executedRecords,
      residentNotes: sessionNotes,
      updatedAtIso: new Date().toISOString(),
    });
  }, [
    activeSession,
    activePlan,
    tenantId,
    residentUserId,
    residentName,
    elapsedSeconds,
    currentExerciseIdx,
    isPaused,
    executedRecords,
    sessionNotes,
  ]);

  const handleStartNewSession = async (planToRun?: GymWorkoutPlan) => {
    const plan = planToRun || activePlans.find((p) => p.planId === selectedPlanId);
    if (!plan) return;
    setStarting(true);
    setCloudError(null);
    setCompletedSummarySession(null);
    try {
      const activeLink = activeLinks[0];
      const session = await startGymWorkoutSessionInFirestore({
        tenantId,
        residentUserId,
        residentName,
        plan,
        activeLinkId: activeLink?.linkId,
        activeProfessionalUserId: activeLink?.professionalUserId,
      });
      setActivePlan(plan);
      setActiveSession(session);
      setExecutedRecords(session.executedExercises);
      setCurrentExerciseIdx(0);
      setElapsedSeconds(0);
      setIsPaused(false);
      setSessionNotes('');
      setRestRemainingSeconds(null);
      setInterruptedDraft(null);
    } catch (err) {
      setCloudError(
        err instanceof Error ? err.message : 'Não foi possível iniciar a sessão no servidor.',
      );
    } finally {
      setStarting(false);
    }
  };

  const handleResumeInterruptedDraft = () => {
    if (!interruptedDraft) return;
    const matchedPlan =
      plans.find((p) => p.planId === interruptedDraft.planId) || activePlans[0] || null;

    const resumedSession: GymWorkoutSession = {
      sessionId: interruptedDraft.sessionId,
      tenantId: interruptedDraft.tenantId,
      residentUserId: interruptedDraft.residentUserId,
      residentName: interruptedDraft.residentName,
      planId: interruptedDraft.planId,
      planTitle: interruptedDraft.planTitle,
      planVersion: interruptedDraft.planVersion,
      division: interruptedDraft.division,
      origin: interruptedDraft.origin,
      linkId: interruptedDraft.linkId,
      professionalUserId: interruptedDraft.professionalUserId,
      status: 'in_progress',
      startedAtIso: interruptedDraft.startedAtIso,
      durationSeconds: interruptedDraft.elapsedSeconds,
      totalExercisesPlanned: Math.max(1, interruptedDraft.executedExercises.length),
      completedExercisesCount: interruptedDraft.executedExercises.filter((e) => e.completed)
        .length,
      totalSetsRecorded: interruptedDraft.executedExercises.reduce(
        (acc, e) => acc + (e.completedSets || 0),
        0,
      ),
      executedExercises: interruptedDraft.executedExercises,
      residentNotes: interruptedDraft.residentNotes,
    };

    setActivePlan(matchedPlan);
    setActiveSession(resumedSession);
    setExecutedRecords(interruptedDraft.executedExercises);
    setCurrentExerciseIdx(
      Math.min(
        interruptedDraft.currentExerciseIndex,
        Math.max(0, interruptedDraft.executedExercises.length - 1),
      ),
    );
    setElapsedSeconds(interruptedDraft.elapsedSeconds);
    setIsPaused(false);
    setSessionNotes(interruptedDraft.residentNotes || '');
    setInterruptedDraft(null);
    setCompletedSummarySession(null);
  };

  const handleDiscardInterruptedDraft = () => {
    clearInterruptedWorkoutSessionDraft(tenantId, residentUserId);
    setInterruptedDraft(null);
  };

  const updateCurrentRecord = (patch: Partial<GymWorkoutExerciseExecutionRecord>) => {
    setExecutedRecords((prev) =>
      prev.map((rec, idx) => (idx === currentExerciseIdx ? { ...rec, ...patch } : rec)),
    );
  };

  const handleCompleteSetAndStartRest = () => {
    const currentRec = executedRecords[currentExerciseIdx];
    const currentPlanEx = activePlan?.exercises[currentExerciseIdx];
    if (!currentRec) return;
    const nextSets = Math.min(30, (currentRec.completedSets || 0) + 1);
    const isNowComplete = nextSets >= currentRec.plannedSets;
    updateCurrentRecord({
      completedSets: nextSets,
      completed: isNowComplete ? true : currentRec.completed,
    });
    const restSec = currentPlanEx?.restSeconds ?? 60;
    if (restSec > 0) {
      setRestRemainingSeconds(restSec);
    }
  };

  const handleFinishWorkout = async (finalStatus: 'completed' | 'interrupted') => {
    if (!activeSession) return;
    setSavingToCloud(true);
    setCloudError(null);
    try {
      const saved = await finalizeOrUpdateGymWorkoutSessionInFirestore({
        session: activeSession,
        status: finalStatus,
        durationSeconds: elapsedSeconds,
        executedExercises: executedRecords,
        residentNotes: sessionNotes,
      });

      // Somente limpa o rascunho local e exibe confirmação após a escrita no Firestore concluir com sucesso
      clearInterruptedWorkoutSessionDraft(tenantId, residentUserId);
      setActiveSession(null);
      setActivePlan(null);
      setRestRemainingSeconds(null);
      setCompletedSummarySession(saved);
      await onSessionsChanged();
    } catch (err) {
      setCloudError(
        err instanceof Error
          ? `Falha ao sincronizar com a nuvem (seu progresso permanece salvo localmente no dispositivo): ${err.message}`
          : 'Sem conexão com o servidor. Seu progresso permanece protegido localmente no dispositivo.',
      );
    } finally {
      setSavingToCloud(false);
    }
  };

  const currentRecord = executedRecords[currentExerciseIdx];
  const currentPlanExercise = activePlan?.exercises[currentExerciseIdx];

  return (
    <div className="space-y-6">
      {cloudError && (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-xs sm:text-sm text-red-900 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          <span>{cloudError}</span>
        </div>
      )}

      {/* Banner de recuperação automática de sessão interrompida (C24.3) */}
      {!activeSession && interruptedDraft && (
        <div className="rounded-3xl bg-amber-50 border border-amber-300 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-900">
              Recuperação Automática de Sessão (C24.3)
            </span>
            <h3 className="text-base font-extrabold text-[#143D30]">
              Sessão em andamento encontrada: {interruptedDraft.planTitle} (v
              {interruptedDraft.planVersion})
            </h3>
            <p className="text-xs text-[#143D30]/80">
              Tempo decorrido: <strong>{formatDuration(interruptedDraft.elapsedSeconds)}</strong> ·
              Parou no exercício #{interruptedDraft.currentExerciseIndex + 1}. Deseja retomar de
              onde parou?
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleResumeInterruptedDraft}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#143D30] text-white text-xs font-bold hover:bg-[#1e5241]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Retomar Treino</span>
            </button>
            <button
              type="button"
              onClick={handleDiscardInterruptedDraft}
              className="px-3 py-2 rounded-xl border border-amber-400 text-amber-950 text-xs font-bold hover:bg-amber-100"
            >
              Descartar rascunho
            </button>
          </div>
        </div>
      )}

      {/* Resumo pós-treino confirmado no Cloud Firestore */}
      {!activeSession && completedSummarySession && (
        <section className="bg-white rounded-3xl border border-emerald-300 p-6 space-y-4 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div>
                <span className="text-[11px] font-extrabold uppercase tracking-wider text-emerald-800">
                  Treino Salvo no Cloud Firestore
                </span>
                <h3 className="text-lg font-extrabold text-[#143D30]">
                  Resumo da Sessão · {completedSummarySession.planTitle} (v
                  {completedSummarySession.planVersion})
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setCompletedSummarySession(null)}
              className="text-xs font-bold text-[#143D30]/60 hover:text-[#143D30]"
            >
              Fechar resumo
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="rounded-2xl bg-[#F5F2E9] p-3.5">
              <p className="text-[11px] font-bold text-[#143D30]/65">Exercícios concluídos</p>
              <p className="text-xl font-extrabold text-[#143D30] tabular-nums mt-0.5">
                {completedSummarySession.completedExercisesCount}/
                {completedSummarySession.totalExercisesPlanned}
              </p>
            </div>
            <div className="rounded-2xl bg-[#F5F2E9] p-3.5">
              <p className="text-[11px] font-bold text-[#143D30]/65">Séries registradas</p>
              <p className="text-xl font-extrabold text-[#143D30] tabular-nums mt-0.5">
                {completedSummarySession.totalSetsRecorded}
              </p>
            </div>
            <div className="rounded-2xl bg-[#F5F2E9] p-3.5">
              <p className="text-[11px] font-bold text-[#143D30]/65">Duração total</p>
              <p className="text-xl font-extrabold text-[#143D30] font-mono tabular-nums mt-0.5">
                {formatDuration(completedSummarySession.durationSeconds)}
              </p>
            </div>
            <div className="rounded-2xl bg-[#F5F2E9] p-3.5">
              <p className="text-[11px] font-bold text-[#143D30]/65">Data e hora</p>
              <p className="text-xs font-extrabold text-[#143D30] tabular-nums mt-1">
                {new Date(completedSummarySession.startedAtIso).toLocaleString('pt-BR')}
              </p>
            </div>
          </div>

          {completedSummarySession.residentNotes && (
            <div className="rounded-2xl bg-[#F5F2E9] p-3.5 text-xs text-[#143D30]">
              <strong>Observações registradas:</strong> {completedSummarySession.residentNotes}
            </div>
          )}
        </section>
      )}

      {/* TELA DE SELEÇÃO DE TREINO (QUANDO NÃO HÁ SESSÃO ATIVA) */}
      {!activeSession ? (
        <div className="space-y-6">
          <section className="bg-white rounded-3xl border border-[#143D30]/12 p-6 space-y-4">
            <div>
              <h2 className="text-lg font-extrabold text-[#143D30] flex items-center gap-2">
                <Play className="w-5 h-5 text-[#39775B]" />
                <span>Iniciar Execução Guiada de Treino</span>
              </h2>
              <p className="text-xs text-[#143D30]/70 mt-1">
                Selecione uma ficha vigente para iniciar o cronômetro, consultar vídeos
                demonstrativos dos aparelhos e registrar suas séries e cargas.
              </p>
            </div>

            {activePlans.length === 0 ? (
              <div className="rounded-2xl bg-[#F5F2E9] p-6 text-center space-y-2">
                <Dumbbell className="w-7 h-7 text-[#143D30]/40 mx-auto" />
                <p className="text-sm font-bold text-[#143D30]">
                  Você ainda não possui nenhuma ficha de treino vigente
                </p>
                <p className="text-xs text-[#143D30]/70">
                  Acesse a aba &ldquo;Meus treinos&rdquo; para criar sua ficha pessoal ou consultar
                  prescrições do seu Personal Trainer.
                </p>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <select
                  value={selectedPlanId}
                  onChange={(e) => setSelectedPlanId(e.target.value)}
                  className="flex-1 px-4 py-2.5 rounded-2xl border border-[#143D30]/20 text-sm font-bold bg-white text-[#143D30]"
                >
                  {activePlans.map((p) => (
                    <option key={p.planId} value={p.planId}>
                      {GYM_WORKOUT_DIVISION_LABELS[p.division]} — {p.title} (Versão v
                      {p.versionNumber} · {p.exercises.length} exercícios)
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  disabled={starting || !selectedPlanId}
                  onClick={() => void handleStartNewSession()}
                  className="inline-flex items-center justify-center gap-2 px-6 py-2.5 rounded-2xl bg-[#143D30] text-white text-sm font-extrabold hover:bg-[#1e5241] disabled:opacity-50"
                >
                  {starting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                  <span>Começar Treino Agora</span>
                </button>
              </div>
            )}
          </section>

          {/* Histórico recente de sessões executadas */}
          {sessions.length > 0 && (
            <section className="bg-white rounded-3xl border border-[#143D30]/12 p-6 space-y-3">
              <h3 className="text-sm font-extrabold text-[#143D30] flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#39775B]" />
                <span>Minhas Sessões de Treino Recentes ({sessions.length})</span>
              </h3>
              <div className="divide-y divide-[#143D30]/10">
                {sessions.slice(0, 8).map((sess) => (
                  <div
                    key={sess.sessionId}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-[#143D30]">{sess.planTitle}</span>
                        <span className="px-2 py-0.5 rounded bg-[#F5F2E9] font-mono font-bold text-[#143D30]">
                          Ficha v{sess.planVersion}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded font-bold ${
                            sess.status === 'completed'
                              ? 'bg-emerald-50 text-emerald-800'
                              : 'bg-amber-50 text-amber-800'
                          }`}
                        >
                          {GYM_WORKOUT_SESSION_STATUS_LABELS[sess.status]}
                        </span>
                      </div>
                      <p className="text-[#143D30]/70 mt-0.5">
                        {sess.completedExercisesCount}/{sess.totalExercisesPlanned} exercícios ·{' '}
                        {sess.totalSetsRecorded} séries · Duração:{' '}
                        <span className="font-mono">{formatDuration(sess.durationSeconds)}</span>
                      </p>
                    </div>
                    <span className="text-[11px] text-[#143D30]/60 tabular-nums">
                      {new Date(sess.startedAtIso).toLocaleString('pt-BR')}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      ) : (
        /* INTERFACE DEDICADA DE EXECUÇÃO DO TREINO (C24.3) */
        <section className="bg-white rounded-3xl border-2 border-[#143D30] p-5 sm:p-7 space-y-6 shadow-md">
          {/* Cabeçalho da sessão ativa */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-[#143D30]/12 pb-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2.5 py-0.5 rounded bg-[#143D30] text-[#C8AD77] text-xs font-extrabold">
                  {GYM_WORKOUT_DIVISION_LABELS[activeSession.division]} · Versão v
                  {activeSession.planVersion}
                </span>
                <h2 className="text-lg font-extrabold text-[#143D30]">{activeSession.planTitle}</h2>
              </div>
              <p className="text-xs text-[#143D30]/70 mt-1">
                Exercício {currentExerciseIdx + 1} de {executedRecords.length} · Progresso salvo
                automaticamente no dispositivo
              </p>
            </div>

            <div className="flex items-center gap-2">
              <div className="px-3.5 py-2 rounded-2xl bg-[#F5F2E9] border border-[#143D30]/15 flex items-center gap-2">
                <Clock className="w-4 h-4 text-[#39775B]" />
                <span className="font-mono text-base font-extrabold text-[#143D30] tabular-nums">
                  {formatDuration(elapsedSeconds)}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setIsPaused((p) => !p)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-2xl border border-[#143D30]/20 text-xs font-bold text-[#143D30] hover:bg-[#F5F2E9]"
              >
                {isPaused ? <Play className="w-4 h-4" /> : <Pause className="w-4 h-4" />}
                <span>{isPaused ? 'Retomar' : 'Pausar'}</span>
              </button>
            </div>
          </div>

          {/* Barra de navegação rápida entre exercícios */}
          <div className="flex flex-wrap gap-1.5">
            {executedRecords.map((rec, idx) => {
              const isCurr = idx === currentExerciseIdx;
              return (
                <button
                  key={rec.exerciseId || idx}
                  type="button"
                  onClick={() => setCurrentExerciseIdx(idx)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                    isCurr
                      ? 'bg-[#143D30] text-white border-[#143D30]'
                      : rec.completed
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-[#F5F2E9] text-[#143D30] border-[#143D30]/15'
                  }`}
                >
                  {idx + 1}. {rec.name.slice(0, 18)}
                  {rec.completed ? ' ✓' : ''}
                </button>
              );
            })}
          </div>

          {/* Cronômetro de descanso ativo */}
          {restRemainingSeconds !== null && (
            <div className="rounded-2xl bg-[#143D30] text-white p-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <Timer className="w-5 h-5 text-[#C8AD77]" />
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-[#C8AD77]">
                    Cronômetro de Descanso
                  </p>
                  <p className="text-sm font-semibold">
                    {restRemainingSeconds > 0
                      ? `Descansando: ${restRemainingSeconds}s restantes`
                      : 'Intervalo concluído! Pronto para a próxima série.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRestRemainingSeconds(null)}
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-xs font-bold"
              >
                Encerrar descanso
              </button>
            </div>
          )}

          {/* Card do Exercício Atual */}
          {currentRecord && (
            <div className="rounded-3xl bg-[#F5F2E9] border border-[#143D30]/15 p-5 sm:p-6 space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div>
                  <span className="text-xs font-extrabold uppercase tracking-wider text-[#39775B]">
                    Exercício #{currentExerciseIdx + 1}
                  </span>
                  <h3 className="text-xl font-extrabold text-[#143D30] mt-0.5">
                    {currentRecord.name}
                  </h3>
                  {currentRecord.equipmentName ? (
                    <p className="text-xs text-[#143D30]/75 mt-0.5">
                      Equipamento: <strong>{currentRecord.equipmentName}</strong>
                    </p>
                  ) : (
                    <p className="text-xs text-[#143D30]/60 mt-0.5">
                      Exercício livre / Sem equipamento
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {currentPlanExercise?.equipmentVideoUrl && (
                    <button
                      type="button"
                      onClick={() =>
                        setVideoModalExercise({
                          exerciseName: currentRecord.name,
                          equipmentId: currentRecord.equipmentId,
                          equipmentName: currentRecord.equipmentName,
                          videoUrl: currentPlanExercise.equipmentVideoUrl!,
                          videoSourceType:
                            currentPlanExercise.equipmentVideoSourceType || 'https_url',
                        })
                      }
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#143D30] text-[#C8AD77] text-xs font-extrabold hover:bg-[#1e5241]"
                    >
                      <Video className="w-4 h-4" />
                      <span>Ver Vídeo Demonstrativo</span>
                    </button>
                  )}

                  {currentRecord.equipmentId && (
                    <button
                      type="button"
                      onClick={() => onOpenEquipmentDetail(currentRecord.equipmentId!)}
                      className="px-3 py-2 rounded-xl border border-[#143D30]/20 bg-white text-xs font-bold text-[#143D30]"
                    >
                      Ficha do Aparelho
                    </button>
                  )}
                </div>
              </div>

              {currentPlanExercise?.notes && (
                <div className="rounded-2xl bg-white border border-[#143D30]/12 p-3.5 text-xs text-[#143D30]">
                  <strong>Orientações do exercício:</strong> {currentPlanExercise.notes}
                </div>
              )}

              {/* Parâmetros planejados e registro real */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="rounded-2xl bg-white p-3.5 border border-[#143D30]/10">
                  <label className="block text-[11px] font-bold text-[#143D30]/70 mb-1">
                    Séries concluídas (Meta: {currentRecord.plannedSets})
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={0}
                      max={30}
                      value={currentRecord.completedSets}
                      onChange={(e) =>
                        updateCurrentRecord({
                          completedSets: Math.max(0, Number(e.target.value) || 0),
                        })
                      }
                      className="w-20 px-2.5 py-1.5 rounded-lg border border-[#143D30]/20 text-sm font-mono font-bold"
                    />
                    <button
                      type="button"
                      onClick={handleCompleteSetAndStartRest}
                      className="px-2.5 py-1.5 rounded-lg bg-[#39775B] text-white text-xs font-bold hover:bg-[#2d6149]"
                    >
                      +1 Série & Descansar ({currentPlanExercise?.restSeconds ?? 60}s)
                    </button>
                  </div>
                </div>

                <div className="rounded-2xl bg-white p-3.5 border border-[#143D30]/10">
                  <label className="block text-[11px] font-bold text-[#143D30]/70 mb-1">
                    Repetições realizadas (Meta: {currentRecord.plannedReps})
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={currentRecord.recordedReps}
                    onChange={(e) => updateCurrentRecord({ recordedReps: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg border border-[#143D30]/20 text-sm font-mono"
                  />
                </div>

                <div className="rounded-2xl bg-white p-3.5 border border-[#143D30]/10">
                  <label className="block text-[11px] font-bold text-[#143D30]/70 mb-1">
                    Carga utilizada (Meta: {currentRecord.plannedLoad || 'Livre'})
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={currentRecord.recordedLoad}
                    onChange={(e) => updateCurrentRecord({ recordedLoad: e.target.value })}
                    placeholder="Ex.: 20 kg"
                    className="w-full px-3 py-1.5 rounded-lg border border-[#143D30]/20 text-sm font-mono"
                  />
                </div>

                <div className="rounded-2xl bg-white p-3.5 border border-[#143D30]/10 flex flex-col justify-center">
                  <label className="flex items-center gap-2 text-xs font-extrabold text-[#143D30] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={currentRecord.completed}
                      onChange={(e) =>
                        updateCurrentRecord({
                          completed: e.target.checked,
                          completedSets:
                            e.target.checked && currentRecord.completedSets === 0
                              ? currentRecord.plannedSets
                              : currentRecord.completedSets,
                        })
                      }
                      className="w-4 h-4 rounded border-[#143D30]/35 text-[#39775B]"
                    />
                    <span>Marcar exercício como concluído</span>
                  </label>
                </div>
              </div>

              {/* Botões Anterior / Próximo exercício */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  disabled={currentExerciseIdx === 0}
                  onClick={() => setCurrentExerciseIdx((i) => Math.max(0, i - 1))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#143D30]/20 bg-white text-xs font-bold text-[#143D30] disabled:opacity-40"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Exercício Anterior</span>
                </button>

                <button
                  type="button"
                  disabled={currentExerciseIdx >= executedRecords.length - 1}
                  onClick={() =>
                    setCurrentExerciseIdx((i) => Math.min(executedRecords.length - 1, i + 1))
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#143D30] text-white text-xs font-bold disabled:opacity-40"
                >
                  <span>Próximo Exercício</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Observações da sessão e finalização */}
          <div className="space-y-4 border-t border-[#143D30]/12 pt-4">
            <div>
              <label className="block text-xs font-bold text-[#143D30]/80 mb-1">
                Observações sobre esta sessão de treino (opcional)
              </label>
              <textarea
                rows={2}
                maxLength={1000}
                value={sessionNotes}
                onChange={(e) => setSessionNotes(e.target.value)}
                placeholder="Ex.: Boa execução no supino; ajustar altura do banco na próxima sessão..."
                className="w-full px-3.5 py-2 rounded-2xl border border-[#143D30]/20 text-xs sm:text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                disabled={savingToCloud}
                onClick={() => void handleFinishWorkout('interrupted')}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-2xl border border-red-200 text-red-700 text-xs font-bold hover:bg-red-50 disabled:opacity-50"
              >
                <Square className="w-3.5 h-3.5" />
                <span>Encerrar como Interrompido</span>
              </button>

              <button
                type="button"
                disabled={savingToCloud}
                onClick={() => void handleFinishWorkout('completed')}
                className="inline-flex items-center gap-2 px-6 py-2.5 rounded-2xl bg-[#39775B] text-white text-sm font-extrabold hover:bg-[#2d6149] disabled:opacity-50"
              >
                {savingToCloud ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>Finalizar Treino e Salvar no Histórico</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* Modal de Vídeo Demonstrativo Direto durante o Treino */}
      {videoModalExercise && (
        <div
          className="fixed inset-0 z-50 bg-black/65 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl max-w-2xl w-full p-5 sm:p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-base font-extrabold text-[#143D30]">
                  Vídeo Demonstrativo · {videoModalExercise.exerciseName}
                </h3>
                {videoModalExercise.equipmentName && (
                  <p className="text-xs text-[#143D30]/70">
                    Aparelho: {videoModalExercise.equipmentName}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setVideoModalExercise(null)}
                className="p-1 text-[#143D30]/60 hover:text-[#143D30]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {(() => {
              const resolved = validateAndResolveGymVideoUrl(
                videoModalExercise.videoUrl,
                videoModalExercise.videoSourceType,
              );
              if (resolved.valid && resolved.embedUrl) {
                return (
                  <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black">
                    <iframe
                      src={resolved.embedUrl}
                      title={videoModalExercise.exerciseName}
                      className="w-full h-full"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                  </div>
                );
              }
              return (
                <div className="rounded-2xl bg-[#F5F2E9] p-6 text-center space-y-2">
                  <p className="text-xs text-[#143D30]">
                    Vídeo externo verificado disponível no link abaixo:
                  </p>
                  <a
                    href={videoModalExercise.videoUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#143D30] text-white text-xs font-bold"
                  >
                    Abrir vídeo demonstrativo
                  </a>
                </div>
              );
            })()}

            <p className="text-[11px] text-[#143D30]/70 bg-[#F5F2E9] rounded-xl p-3">
              {GYM_DEMO_VIDEO_DISCLAIMER}
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
