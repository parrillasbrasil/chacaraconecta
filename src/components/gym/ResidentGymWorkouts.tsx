/**
 * CHÁCARA CONECTA — ACADEMIA CONECTA: MEUS TREINOS, PRESCRIÇÕES VERSIONADAS,
 * COMUNICAÇÃO PRIVADA E TERMOS DE CIÊNCIA E RESPONSABILIDADE (CICLO C24)
 * C24.1, C24.2, C24.5 & Complemento §§5, 8, 9, 10 | Desenvolvido por MODTRAX | Versão 1.3.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  Bell,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Copy,
  Edit3,
  FileCheck2,
  History,
  Info,
  Loader2,
  MessageSquare,
  Play,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  computeVerifiableTermHash,
  DEFAULT_GYM_ADAPTED_COPY_TERM_TEXT,
  DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT,
  GYM_ADULT_ONLY_WORKOUT_NOTICE,
  GYM_AGENDA_ITEM_TYPE_LABELS,
  GYM_AGENDA_NO_RESERVATION_DISCLAIMER,
  GYM_COMMUNICATION_NON_MEDICAL_DISCLAIMER,
  GYM_LEGAL_REVIEW_PENDING_NOTICE,
  GYM_WEEKDAY_LABELS,
  GYM_WORKOUT_DIVISION_LABELS,
  GYM_WORKOUT_MESSAGE_CATEGORY_LABELS,
  GYM_WORKOUT_ORIGIN_LABELS,
  GYM_WORKOUT_PLAN_STATUS_LABELS,
  GymEquipment,
  GymLiabilityAcceptance,
  GymProfessionalAgendaItem,
  GymProfessionalLink,
  GymSettings,
  GymWeekday,
  GymWorkoutDivision,
  GymWorkoutExerciseItem,
  GymWorkoutMessage,
  GymWorkoutMessageCategory,
  GymWorkoutOrigin,
  GymWorkoutPlan,
  GymWorkoutPlanVersion,
} from '../../domain/models';
import {
  createAdaptedPersonalCopyFromPrescribedPlanInFirestore,
  createGymWorkoutPlanInFirestore,
  listWorkoutPlanVersionsFromFirestore,
  recordGymLiabilityAcceptanceInFirestore,
  sendGymWorkoutMessageInFirestore,
  updateGymWorkoutPlanStatusInFirestore,
  updateGymWorkoutPlanWithNewVersionInFirestore,
} from '../../services/gymWorkoutService';

interface ResidentGymWorkoutsProps {
  tenantId: string;
  residentUserId: string;
  residentName: string;
  residentUnitLabel?: string;
  gymSettings: GymSettings;
  gymEquipment: GymEquipment[];
  activeLinks: GymProfessionalLink[];
  plans: GymWorkoutPlan[];
  messages: GymWorkoutMessage[];
  notifiedAgenda: GymProfessionalAgendaItem[];
  acceptances: GymLiabilityAcceptance[];
  loading: boolean;
  onRefreshData: () => Promise<void>;
  onStartExecution: (plan: GymWorkoutPlan) => void;
  onOpenEquipmentDetail: (equipmentId: string) => void;
}

const ALL_WEEKDAYS: GymWeekday[] = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];

function createEmptyResidentExercise(order: number): GymWorkoutExerciseItem {
  return {
    exerciseId: `rex-${Date.now()}-${order}-${Math.random().toString(36).slice(2, 5)}`,
    order,
    name: '',
    equipmentId: '',
    equipmentName: '',
    equipmentVideoUrl: '',
    equipmentVideoSourceType: 'none',
    sets: 3,
    reps: '10',
    load: '',
    restSeconds: 60,
    durationMinutes: 0,
    notes: '',
  };
}

export const ResidentGymWorkouts: React.FC<ResidentGymWorkoutsProps> = ({
  tenantId,
  residentUserId,
  residentName,
  residentUnitLabel,
  gymSettings,
  gymEquipment,
  activeLinks,
  plans,
  messages,
  notifiedAgenda,
  acceptances,
  loading,
  onRefreshData,
  onStartExecution,
  onOpenEquipmentDetail,
}) => {
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [divisionFilter, setDivisionFilter] = useState<'all' | GymWorkoutDivision>('all');
  const [originFilter, setOriginFilter] = useState<'all' | GymWorkoutOrigin>('all');
  const [showArchived, setShowArchived] = useState(false);

  // C24.5 Termo de Ciência e Responsabilidade (checkbox desmarcado por padrão)
  const currentTermVersion = gymSettings.currentTermVersion || 'v1.0-c24';
  const practiceTermText =
    gymSettings.practiceTermText || DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT;
  const hasAcceptedCurrentPracticeTerm = useMemo(
    () =>
      acceptances.some(
        (a) =>
          a.termType === 'workout_practice' &&
          a.termVersion === currentTermVersion &&
          a.acceptedCheckbox,
      ),
    [acceptances, currentTermVersion],
  );
  const requireAdultConfirmation = gymSettings.requireAdultConfirmation !== false;
  const [termCheckboxChecked, setTermCheckboxChecked] = useState(false);
  const [adultConfirmationChecked, setAdultConfirmationChecked] = useState(false);
  const [termModality, setTermModality] = useState(
    'Treino autônomo / Acompanhamento na Academia Conecta',
  );
  const [acceptingTerm, setAcceptingTerm] = useState(false);
  const [showAcceptancesHistoryModal, setShowAcceptancesHistoryModal] = useState(false);

  // Modal de criação / edição de treino próprio ou com orientação externa (C24.1 & C24.2)
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<GymWorkoutPlan | null>(null);
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [division, setDivision] = useState<GymWorkoutDivision>('A');
  const [customDivisionLabel, setCustomDivisionLabel] = useState('');
  const [weekdays, setWeekdays] = useState<GymWeekday[]>(['seg', 'qua', 'sex']);
  const [origin, setOrigin] = useState<'resident_self' | 'resident_external'>('resident_self');
  const [externalDeclaration, setExternalDeclaration] = useState('');
  const [generalNotes, setGeneralNotes] = useState('');
  const [exercises, setExercises] = useState<GymWorkoutExerciseItem[]>([
    createEmptyResidentExercise(1),
  ]);
  const [changeSummary, setChangeSummary] = useState('');
  const [savingPlan, setSavingPlan] = useState(false);

  // Modal de Cópia Pessoal Adaptada a partir de ficha prescrita (Complemento §10)
  const [adaptingPlan, setAdaptingPlan] = useState<GymWorkoutPlan | null>(null);
  const [adaptedTitle, setAdaptedTitle] = useState('');
  const [adaptedTermCheckbox, setAdaptedTermCheckbox] = useState(false);
  const [creatingAdaptedCopy, setCreatingAdaptedCopy] = useState(false);

  // Modal de Histórico de Versões Imutável
  const [historyPlan, setHistoryPlan] = useState<GymWorkoutPlan | null>(null);
  const [versionsList, setVersionsList] = useState<GymWorkoutPlanVersion[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);

  // Modal de Comunicação Privada vinculada à ficha prescrita (Complemento §9)
  const [messagingPlan, setMessagingPlan] = useState<GymWorkoutPlan | null>(null);
  const [msgCategory, setMsgCategory] =
    useState<GymWorkoutMessageCategory>('duvida_exercicio');
  const [msgExerciseName, setMsgExerciseName] = useState('');
  const [msgText, setMsgText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);

  useEffect(() => {
    setTermCheckboxChecked(false);
  }, [currentTermVersion]);

  const activeLinkIdsSet = useMemo(
    () => new Set(activeLinks.map((l) => l.linkId)),
    [activeLinks],
  );

  const filteredPlans = useMemo(() => {
    return plans.filter((p) => {
      if (!showArchived && p.status === 'archived') return false;
      if (divisionFilter !== 'all' && p.division !== divisionFilter) return false;
      if (originFilter !== 'all' && p.origin !== originFilter) return false;
      return true;
    });
  }, [plans, showArchived, divisionFilter, originFilter]);

  const handleAcceptPracticeTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!termCheckboxChecked) {
      setFeedback({
        type: 'error',
        text: 'Marque a caixa de seleção confirmando a leitura e concordância com o Termo de Ciência.',
      });
      return;
    }
    if (requireAdultConfirmation && !adultConfirmationChecked) {
      setFeedback({
        type: 'error',
        text: 'Confirme que você possui 18 anos ou mais para registrar treinos próprios (Proteção LGPD C25.4).',
      });
      return;
    }
    setAcceptingTerm(true);
    setFeedback(null);
    try {
      await recordGymLiabilityAcceptanceInFirestore({
        tenantId,
        userId: residentUserId,
        userDisplayName: residentName,
        termType: 'workout_practice',
        termVersion: currentTermVersion,
        termText: practiceTermText,
        modality: termModality,
        acceptedCheckbox: termCheckboxChecked,
      });
      await onRefreshData();
      setFeedback({
        type: 'success',
        text: `Aceite do Termo de Ciência (${currentTermVersion}) registrado com hash verificável.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao registrar aceite do termo.',
      });
    } finally {
      setAcceptingTerm(false);
    }
  };

  const openNewResidentPlanModal = () => {
    setEditingPlan(null);
    setTitle('');
    setObjective('');
    setDivision('A');
    setCustomDivisionLabel('');
    setWeekdays(['seg', 'qua', 'sex']);
    setOrigin('resident_self');
    setExternalDeclaration('');
    setGeneralNotes('');
    setExercises([createEmptyResidentExercise(1)]);
    setChangeSummary('Ficha pessoal inicial criada pelo morador (v1).');
    setIsEditorOpen(true);
  };

  const openEditResidentPlanModal = (plan: GymWorkoutPlan) => {
    if (plan.origin === 'professional_prescribed') {
      // Complemento §10: Aluno não pode editar ficha profissional mantendo autoria do personal
      setAdaptingPlan(plan);
      setAdaptedTitle(`${plan.title} (Cópia Pessoal Adaptada)`);
      setAdaptedTermCheckbox(false);
      return;
    }
    setEditingPlan(plan);
    setTitle(plan.title);
    setObjective(plan.objective);
    setDivision(plan.division);
    setCustomDivisionLabel(plan.customDivisionLabel || '');
    setWeekdays(plan.weekdays);
    setOrigin(plan.origin === 'resident_external' ? 'resident_external' : 'resident_self');
    setExternalDeclaration(plan.externalProfessionalDeclaration || '');
    setGeneralNotes(plan.generalNotes || '');
    setExercises(
      plan.exercises.length > 0
        ? plan.exercises.map((ex, idx) => ({ ...ex, order: idx + 1 }))
        : [createEmptyResidentExercise(1)],
    );
    setChangeSummary('');
    setIsEditorOpen(true);
  };

  const handleDuplicateResidentPlan = async (plan: GymWorkoutPlan) => {
    if (plan.origin === 'professional_prescribed') {
      setAdaptingPlan(plan);
      setAdaptedTitle(`${plan.title} (Cópia Pessoal Adaptada)`);
      setAdaptedTermCheckbox(false);
      return;
    }
    try {
      const duplicated = await createGymWorkoutPlanInFirestore({
        tenantId,
        residentUserId,
        residentName,
        residentUnitLabel,
        title: `${plan.title} (Cópia)`.slice(0, 140),
        objective: plan.objective,
        division: plan.division,
        customDivisionLabel: plan.customDivisionLabel,
        weekdays: plan.weekdays,
        origin: plan.origin,
        status: 'active',
        generalNotes: plan.generalNotes,
        externalProfessionalDeclaration: plan.externalProfessionalDeclaration,
        exercises: plan.exercises,
        changeSummary: `Ficha duplicada a partir de "${plan.title}".`,
      });
      await onRefreshData();
      setFeedback({
        type: 'success',
        text: `Ficha duplicada como "${duplicated.title}" (v1).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao duplicar ficha.',
      });
    }
  };

  const toggleWeekday = (day: GymWeekday) => {
    setWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  };

  const handleExerciseFieldChange = (
    index: number,
    patch: Partial<GymWorkoutExerciseItem>,
  ) => {
    setExercises((prev) =>
      prev.map((ex, idx) => (idx === index ? { ...ex, ...patch } : ex)),
    );
  };

  const handleSelectEquipment = (index: number, equipmentId: string) => {
    if (!equipmentId) {
      handleExerciseFieldChange(index, {
        equipmentId: '',
        equipmentName: '',
        equipmentVideoUrl: '',
        equipmentVideoSourceType: 'none',
      });
      return;
    }
    const found = gymEquipment.find((eq) => eq.equipmentId === equipmentId);
    if (!found) return;
    const current = exercises[index];
    handleExerciseFieldChange(index, {
      equipmentId: found.equipmentId,
      equipmentName: found.name,
      equipmentVideoUrl: found.videoUrl || '',
      equipmentVideoSourceType: found.videoSourceType || 'none',
      name: current?.name?.trim() ? current.name : found.name,
    });
  };

  const handleMoveExercise = (index: number, direction: 'up' | 'down') => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= exercises.length) return;
    setExercises((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[targetIdx];
      copy[targetIdx] = temp;
      return copy.map((ex, idx) => ({ ...ex, order: idx + 1 }));
    });
  };

  const handleSaveResidentPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPlan(true);
    setFeedback(null);
    try {
      const normalizedExercises = exercises.map((ex, idx) => ({
        ...ex,
        order: idx + 1,
      }));

      if (editingPlan) {
        const updated = await updateGymWorkoutPlanWithNewVersionInFirestore({
          currentPlan: editingPlan,
          title,
          objective,
          division,
          customDivisionLabel: division === 'custom' ? customDivisionLabel : undefined,
          weekdays,
          status: editingPlan.status,
          generalNotes: generalNotes || undefined,
          externalProfessionalDeclaration:
            origin === 'resident_external' ? externalDeclaration : undefined,
          exercises: normalizedExercises,
          changeSummary:
            changeSummary.trim() ||
            `Ficha pessoal atualizada para versão v${editingPlan.versionNumber + 1}.`,
        });
        setFeedback({
          type: 'success',
          text: `Sua ficha "${updated.title}" foi atualizada para a versão v${updated.versionNumber}.`,
        });
      } else {
        const created = await createGymWorkoutPlanInFirestore({
          tenantId,
          residentUserId,
          residentName,
          residentUnitLabel,
          title,
          objective,
          division,
          customDivisionLabel: division === 'custom' ? customDivisionLabel : undefined,
          weekdays,
          origin,
          status: 'active',
          generalNotes: generalNotes || undefined,
          externalProfessionalDeclaration:
            origin === 'resident_external' ? externalDeclaration : undefined,
          exercises: normalizedExercises,
          changeSummary,
        });
        setFeedback({
          type: 'success',
          text: `Sua ficha "${created.title}" (v1) foi salva com sucesso.`,
        });
      }

      setIsEditorOpen(false);
      await onRefreshData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao salvar ficha de treino.',
      });
    } finally {
      setSavingPlan(false);
    }
  };

  const handleCreateAdaptedCopy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adaptingPlan) return;
    setCreatingAdaptedCopy(true);
    setFeedback(null);
    try {
      const { newPlan } = await createAdaptedPersonalCopyFromPrescribedPlanInFirestore({
        prescribedPlan: adaptingPlan,
        customTitle: adaptedTitle,
        termVersion: currentTermVersion,
        termText: DEFAULT_GYM_ADAPTED_COPY_TERM_TEXT,
        acceptedCheckbox: adaptedTermCheckbox,
      });
      setAdaptingPlan(null);
      await onRefreshData();
      setFeedback({
        type: 'success',
        text: `Cópia pessoal adaptada "${newPlan.title}" criada sob sua autoria (a prescrição original do profissional permanece intacta).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao criar cópia pessoal adaptada.',
      });
    } finally {
      setCreatingAdaptedCopy(false);
    }
  };

  const handleToggleArchive = async (plan: GymWorkoutPlan) => {
    if (plan.origin === 'professional_prescribed') return;
    const next = plan.status === 'archived' ? 'active' : 'archived';
    try {
      await updateGymWorkoutPlanStatusInFirestore(plan, next);
      await onRefreshData();
      setFeedback({
        type: 'success',
        text:
          next === 'archived'
            ? `Ficha "${plan.title}" arquivada.`
            : `Ficha "${plan.title}" reativada.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao alterar status da ficha.',
      });
    }
  };

  const handleOpenVersionHistory = async (plan: GymWorkoutPlan) => {
    setHistoryPlan(plan);
    setLoadingVersions(true);
    try {
      const list = await listWorkoutPlanVersionsFromFirestore(tenantId, plan.planId);
      setVersionsList(list);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao carregar histórico de versões.',
      });
    } finally {
      setLoadingVersions(false);
    }
  };

  const handleSendMessageOnPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!messagingPlan || !messagingPlan.linkId || !messagingPlan.professionalUserId) return;
    setSendingMsg(true);
    try {
      await sendGymWorkoutMessageInFirestore({
        tenantId,
        planId: messagingPlan.planId,
        planTitle: messagingPlan.title,
        planVersion: messagingPlan.versionNumber,
        linkId: messagingPlan.linkId,
        residentUserId,
        residentName,
        professionalUserId: messagingPlan.professionalUserId,
        professionalName: messagingPlan.professionalName || 'Personal Trainer',
        senderRole: 'resident',
        category: msgCategory,
        exerciseName: msgExerciseName || undefined,
        messageText: msgText,
      });
      setMsgText('');
      setMsgExerciseName('');
      await onRefreshData();
      setFeedback({
        type: 'success',
        text: `Mensagem enviada de forma privada para ${messagingPlan.professionalName || 'seu Personal Trainer'}.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao enviar mensagem.',
      });
    } finally {
      setSendingMsg(false);
    }
  };

  // Gate obrigatório do Termo de Ciência e Responsabilidade (C24.5)
  if (!hasAcceptedCurrentPracticeTerm) {
    const previewHash = computeVerifiableTermHash(practiceTermText, currentTermVersion);
    return (
      <section className="bg-white rounded-3xl border border-[#143D30]/15 p-6 sm:p-8 space-y-5 shadow-xs">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-[#143D30] text-[#C8AD77] flex items-center justify-center shrink-0">
            <FileCheck2 className="w-5 h-5" />
          </div>
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#39775B]">
              Requisito C24.5 · Aceite Obrigatório Versionado
            </span>
            <h2 className="text-lg sm:text-xl font-extrabold text-[#143D30]">
              Termo de Ciência e Responsabilidade — Prática de Exercícios Físicos
            </h2>
            <p className="text-xs text-[#143D30]/75 mt-1">
              Versão vigente: <strong className="font-mono">{currentTermVersion}</strong> · Hash do
              texto: <strong className="font-mono">{previewHash}</strong>
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-950 font-medium">
          {GYM_LEGAL_REVIEW_PENDING_NOTICE}
        </div>

        <div className="rounded-2xl bg-[#F5F2E9] border border-[#143D30]/15 p-5 text-xs sm:text-sm text-[#143D30] whitespace-pre-line leading-relaxed max-h-80 overflow-y-auto">
          {practiceTermText}
        </div>

        {feedback && (
          <div
            className={`rounded-xl p-3 text-xs font-semibold border ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            {feedback.text}
          </div>
        )}

        <form onSubmit={handleAcceptPracticeTerm} className="space-y-4">
          <div>
            <label className="block text-xs font-bold text-[#143D30] mb-1">
              Modalidade declarada para registro do aceite
            </label>
            <select
              value={termModality}
              onChange={(e) => setTermModality(e.target.value)}
              className="w-full sm:w-96 px-3.5 py-2 rounded-xl border border-[#143D30]/20 text-xs sm:text-sm bg-white"
            >
              <option value="Modalidade A — Uso autônomo pelo morador">
                Modalidade A — Uso autônomo pelo morador
              </option>
              <option value="Modalidade B — Acompanhamento com personal externo">
                Modalidade B — Acompanhamento com personal externo
              </option>
              <option value="Modalidade C — Acompanhamento com Personal Trainer da plataforma">
                Modalidade C — Acompanhamento com Personal Trainer da plataforma
              </option>
            </select>
          </div>

          <label className="flex items-start gap-2.5 text-xs sm:text-sm text-[#143D30] cursor-pointer">
            <input
              type="checkbox"
              checked={termCheckboxChecked}
              onChange={(e) => setTermCheckboxChecked(e.target.checked)}
              className="mt-1 rounded border-[#143D30]/35 text-[#39775B]"
            />
            <span className="font-semibold">
              Li integralmente e concordo com o Termo de Ciência — Prática de Exercícios Físicos
              (versão {currentTermVersion}), declarando estar ciente da responsabilidade pelo meu
              treino.
            </span>
          </label>

          {requireAdultConfirmation && (
            <div className="rounded-xl bg-[#F5F2E9] border border-[#143D30]/15 p-3.5 space-y-2">
              <p className="text-[11px] text-[#143D30]/80">{GYM_ADULT_ONLY_WORKOUT_NOTICE}</p>
              <label className="flex items-start gap-2.5 text-xs text-[#143D30] cursor-pointer">
                <input
                  type="checkbox"
                  checked={adultConfirmationChecked}
                  onChange={(e) => setAdultConfirmationChecked(e.target.checked)}
                  className="mt-0.5 rounded border-[#143D30]/35 text-[#39775B]"
                />
                <span className="font-semibold">
                  Confirmo ter 18 anos ou mais e que o módulo não será utilizado para coleta de
                  dados de crianças ou adolescentes.
                </span>
              </label>
            </div>
          )}

          <button
            type="submit"
            disabled={
              acceptingTerm ||
              !termCheckboxChecked ||
              (requireAdultConfirmation && !adultConfirmationChecked)
            }
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#143D30] text-white text-xs sm:text-sm font-bold hover:bg-[#1e5241] disabled:opacity-50"
          >
            {acceptingTerm ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <ShieldCheck className="w-4 h-4" />
            )}
            <span>Registrar Aceite Versionado e Liberar Meus Treinos</span>
          </button>
        </form>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-2xl p-4 text-xs sm:text-sm flex items-center justify-between gap-3 border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Compromissos agendados pelo Personal Trainer com notificação ao aluno (Complemento §8) */}
      {notifiedAgenda.filter((a) => a.status === 'scheduled').length > 0 && (
        <div className="rounded-2xl bg-white border border-[#C8AD77] p-4 sm:p-5 space-y-2.5">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h3 className="text-xs sm:text-sm font-extrabold text-[#143D30] flex items-center gap-2">
              <Bell className="w-4 h-4 text-[#8C6E36]" />
              <span>Compromissos de Acompanhamento Agendados pelo seu Personal Trainer</span>
            </h3>
            <span className="text-[11px] text-[#143D30]/65">
              {GYM_AGENDA_NO_RESERVATION_DISCLAIMER}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {notifiedAgenda
              .filter((a) => a.status === 'scheduled')
              .slice(0, 4)
              .map((ag) => (
                <div
                  key={ag.agendaId}
                  className="rounded-xl bg-[#F5F2E9] p-3 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-bold text-[#143D30]">{ag.title}</p>
                    <p className="text-[#143D30]/75">
                      {GYM_AGENDA_ITEM_TYPE_LABELS[ag.itemType]} · Prof. {ag.professionalName}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded bg-[#143D30] text-[#C8AD77] font-mono font-bold tabular-nums shrink-0">
                    {ag.scheduledDate}
                    {ag.scheduledTime ? ` ${ag.scheduledTime}` : ''}
                  </span>
                </div>
              ))}
          </div>
        </div>
      )}

      {/* Cabeçalho de Meus Treinos + Filtros + Botão Criar Ficha Pessoal */}
      <div className="bg-white rounded-3xl border border-[#143D30]/12 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-lg font-extrabold text-[#143D30] flex items-center gap-2">
              <ClipboardList className="w-5 h-5 text-[#39775B]" />
              <span>Meus Treinos e Prescrições ({filteredPlans.length})</span>
            </h2>
            <button
              type="button"
              onClick={() => setShowAcceptancesHistoryModal(true)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100"
            >
              <FileCheck2 className="w-3.5 h-3.5" />
              <span>Termo {currentTermVersion} aceito</span>
            </button>
          </div>
          <p className="text-xs text-[#143D30]/70 mt-1">
            Visualize clearly qual treino está vigente e quando foi atualizado. Crie seus próprios
            treinos (A, B, C, D ou personalizado) ou execute prescrições do seu Personal Trainer.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={divisionFilter}
            onChange={(e) => setDivisionFilter(e.target.value as 'all' | GymWorkoutDivision)}
            aria-label="Filtrar por divisão de treino"
            className="px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs bg-white font-semibold"
          >
            <option value="all">Todas as divisões</option>
            <option value="A">Treino A</option>
            <option value="B">Treino B</option>
            <option value="C">Treino C</option>
            <option value="D">Treino D</option>
            <option value="custom">Personalizado</option>
          </select>

          <select
            value={originFilter}
            onChange={(e) => setOriginFilter(e.target.value as 'all' | GymWorkoutOrigin)}
            aria-label="Filtrar por origem da ficha"
            className="px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs bg-white font-semibold"
          >
            <option value="all">Todas as origens</option>
            <option value="professional_prescribed">Prescrito por Personal Trainer</option>
            <option value="resident_self">Criado por mim</option>
            <option value="resident_external">Orientação externa declarada</option>
          </select>

          <label className="inline-flex items-center gap-1.5 px-2.5 py-2 text-xs text-[#143D30] cursor-pointer">
            <input
              type="checkbox"
              checked={showArchived}
              onChange={(e) => setShowArchived(e.target.checked)}
              className="rounded border-[#143D30]/30 text-[#39775B]"
            />
            <span>Ver arquivados</span>
          </label>

          <button
            type="button"
            onClick={openNewResidentPlanModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#143D30] text-white text-xs font-bold hover:bg-[#1e5241]"
          >
            <Plus className="w-4 h-4" />
            <span>Criar Meu Treino</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#39775B]" />
        </div>
      ) : filteredPlans.length === 0 ? (
        <div className="bg-white rounded-3xl border border-[#143D30]/12 p-10 text-center space-y-3">
          <ClipboardList className="w-8 h-8 text-[#143D30]/35 mx-auto" />
          <p className="text-sm font-bold text-[#143D30]">
            Nenhuma ficha de treino encontrada para o filtro selecionado
          </p>
          <p className="text-xs text-[#143D30]/65 max-w-md mx-auto">
            Crie sua própria ficha de treino selecionando equipamentos do catálogo da academia ou
            aguarde a prescrição do seu Personal Trainer vinculado.
          </p>
          <button
            type="button"
            onClick={openNewResidentPlanModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#39775B] text-white text-xs font-bold hover:bg-[#2d6149]"
          >
            <Plus className="w-4 h-4" />
            <span>Criar Minha Primeira Ficha</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredPlans.map((plan) => {
            const isPrescribed = plan.origin === 'professional_prescribed';
            const planMessages = messages.filter((m) => m.planId === plan.planId);
            const canMessageProfessional =
              isPrescribed && plan.linkId && activeLinkIdsSet.has(plan.linkId);

            return (
              <article
                key={plan.planId}
                className="bg-white rounded-3xl border border-[#143D30]/12 p-5 sm:p-6 space-y-4 shadow-2xs"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-[#143D30]/10 pb-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-md bg-[#143D30] text-[#C8AD77] text-xs font-extrabold">
                        {GYM_WORKOUT_DIVISION_LABELS[plan.division]}
                        {plan.division === 'custom' && plan.customDivisionLabel
                          ? ` · ${plan.customDivisionLabel}`
                          : ''}
                      </span>
                      <h3 className="text-base sm:text-lg font-extrabold text-[#143D30]">
                        {plan.title}
                      </h3>
                      <span className="px-2 py-0.5 rounded bg-[#F5F2E9] border border-[#143D30]/15 text-xs font-mono font-bold text-[#143D30]">
                        Versão v{plan.versionNumber}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded text-xs font-bold border ${
                          plan.status === 'active'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : plan.status === 'scheduled'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-stone-100 text-stone-700 border-stone-200'
                        }`}
                      >
                        {GYM_WORKOUT_PLAN_STATUS_LABELS[plan.status]}
                      </span>
                      <span className="px-2.5 py-0.5 rounded bg-[#F5F2E9] text-[#143D30]/80 text-[11px] font-semibold">
                        {GYM_WORKOUT_ORIGIN_LABELS[plan.origin]}
                      </span>
                    </div>

                    {plan.objective && (
                      <p className="text-xs text-[#143D30]/80">
                        <span className="font-bold">Objetivo:</span> {plan.objective}
                      </p>
                    )}

                    {/* Identificação obrigatória da prescrição profissional (Complemento §10) */}
                    {isPrescribed ? (
                      <div className="rounded-xl bg-emerald-50/80 border border-emerald-200 p-3 text-xs text-emerald-950 space-y-1">
                        <div className="flex items-center gap-1.5 font-bold">
                          <BadgeCheck className="w-4 h-4 text-emerald-700 shrink-0" />
                          <span>
                            Prescrição Profissional · {plan.professionalName} · CREF{' '}
                            {plan.professionalCrefNumber} ({plan.professionalCrefRegion})
                          </span>
                        </div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-emerald-900">
                          <span>Versão vigente: v{plan.versionNumber}</span>
                          {plan.publishedAtIso && (
                            <span>
                              Publicada em:{' '}
                              {new Date(plan.publishedAtIso).toLocaleDateString('pt-BR')}
                            </span>
                          )}
                          {plan.updatedAtIso && (
                            <span>
                              Última atualização:{' '}
                              {new Date(plan.updatedAtIso).toLocaleDateString('pt-BR')}
                            </span>
                          )}
                          {plan.startDate && <span>Início: {plan.startDate}</span>}
                          {plan.reviewDate && (
                            <span className="font-bold">Revisão prevista: {plan.reviewDate}</span>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#143D30]/65">
                        <span>Autor: {plan.createdByName || residentName}</span>
                        {plan.externalProfessionalDeclaration && (
                          <span>
                            Orientação externa declarada: {plan.externalProfessionalDeclaration}
                          </span>
                        )}
                        {plan.adaptedFromPlanId && (
                          <span className="font-semibold text-[#39775B]">
                            Cópia pessoal adaptada (a partir da v{plan.adaptedFromVersion} de{' '}
                            {plan.adaptedFromProfessionalName || 'prescrição anterior'})
                          </span>
                        )}
                        {plan.updatedAtIso && (
                          <span>
                            Atualizado em:{' '}
                            {new Date(plan.updatedAtIso).toLocaleDateString('pt-BR')}
                          </span>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Ações do morador */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {plan.status === 'active' && (
                      <button
                        type="button"
                        onClick={() => onStartExecution(plan)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#39775B] text-white text-xs font-extrabold hover:bg-[#2d6149]"
                      >
                        <Play className="w-3.5 h-3.5" />
                        <span>Iniciar Treino</span>
                      </button>
                    )}

                    {isPrescribed ? (
                      <>
                        {canMessageProfessional && (
                          <button
                            type="button"
                            onClick={() => setMessagingPlan(plan)}
                            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#143D30] text-white text-xs font-bold hover:bg-[#1e5241]"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>Comunicação ({planMessages.length})</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setAdaptingPlan(plan);
                            setAdaptedTitle(`${plan.title} (Cópia Pessoal)`);
                            setAdaptedTermCheckbox(false);
                          }}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#143D30]/20 text-[#143D30] text-xs font-bold hover:bg-[#F5F2E9]"
                          title="O aluno não pode alterar uma ficha profissional mantendo a autoria do personal. Crie uma cópia pessoal."
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Criar Cópia Pessoal</span>
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openEditResidentPlanModal(plan)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#143D30] text-white text-xs font-bold hover:bg-[#1e5241]"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Editar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDuplicateResidentPlan(plan)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#143D30]/20 text-[#143D30] text-xs font-bold hover:bg-[#F5F2E9]"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          <span>Duplicar</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleToggleArchive(plan)}
                          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#143D30]/20 text-[#143D30]/80 text-xs font-bold hover:bg-[#F5F2E9]"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          <span>{plan.status === 'archived' ? 'Reativar' : 'Arquivar'}</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      onClick={() => void handleOpenVersionHistory(plan)}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#143D30]/20 text-[#143D30] text-xs font-bold hover:bg-[#F5F2E9]"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Histórico (v{plan.versionNumber})</span>
                    </button>
                  </div>
                </div>

                {/* Dias da semana */}
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  <span className="font-bold text-[#143D30]/75 flex items-center gap-1 mr-1">
                    <Calendar className="w-3.5 h-3.5 text-[#39775B]" />
                    Dias da semana:
                  </span>
                  {plan.weekdays.map((w) => (
                    <span
                      key={w}
                      className="px-2 py-0.5 rounded bg-[#F5F2E9] text-[#143D30] font-semibold"
                    >
                      {GYM_WEEKDAY_LABELS[w]}
                    </span>
                  ))}
                </div>

                {plan.generalNotes && (
                  <div className="rounded-xl bg-[#F5F2E9] p-3 text-xs text-[#143D30]/85">
                    <span className="font-bold">Orientações gerais da ficha:</span>{' '}
                    {plan.generalNotes}
                  </div>
                )}

                {/* Lista de exercícios */}
                <div className="overflow-x-auto border border-[#143D30]/10 rounded-2xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F5F2E9] text-[#143D30]/75 border-b border-[#143D30]/10">
                        <th className="py-2.5 px-3 font-bold">#</th>
                        <th className="py-2.5 px-3 font-bold">Exercício</th>
                        <th className="py-2.5 px-3 font-bold">Equipamento / Vídeo</th>
                        <th className="py-2.5 px-3 font-bold">Séries × Reps</th>
                        <th className="py-2.5 px-3 font-bold">Carga</th>
                        <th className="py-2.5 px-3 font-bold">Intervalo</th>
                        <th className="py-2.5 px-3 font-bold">Observações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#143D30]/10">
                      {plan.exercises.map((ex, idx) => (
                        <tr key={ex.exerciseId || idx}>
                          <td className="py-2.5 px-3 font-mono font-bold text-[#143D30]/70">
                            {ex.order || idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-bold text-[#143D30]">{ex.name}</td>
                          <td className="py-2.5 px-3">
                            {ex.equipmentId && ex.equipmentName ? (
                              <button
                                type="button"
                                onClick={() => onOpenEquipmentDetail(ex.equipmentId!)}
                                className="inline-flex items-center gap-1 text-[#39775B] font-bold hover:underline"
                              >
                                <Video className="w-3.5 h-3.5" />
                                <span>{ex.equipmentName}</span>
                              </button>
                            ) : (
                              <span className="text-[#143D30]/50">Sem equipamento / Livre</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums">
                            {ex.sets} × {ex.reps}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums">
                            {ex.load || '—'}
                          </td>
                          <td className="py-2.5 px-3 font-mono tabular-nums">
                            {ex.restSeconds}s
                            {ex.durationMinutes ? ` · ${ex.durationMinutes}min` : ''}
                          </td>
                          <td className="py-2.5 px-3 text-[#143D30]/75">{ex.notes || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal: Criar / Editar Ficha Pessoal do Morador (C24.1 & C24.2 — Zero IA) */}
      {isEditorOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-7 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#143D30]/10 pb-3">
              <div>
                <h3 className="text-lg font-extrabold text-[#143D30]">
                  {editingPlan
                    ? `Editar Meu Treino (Salvar Versão v${editingPlan.versionNumber + 1})`
                    : 'Criar Meu Treino Pessoal'}
                </h3>
                <p className="text-xs text-[#143D30]/70">
                  Organize seus exercícios livremente ou escolha equipamentos do catálogo da
                  academia. O sistema não realiza recomendações automáticas de cargas ou séries.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="p-1 text-[#143D30]/60 hover:text-[#143D30]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveResidentPlan} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-[#143D30]/80 mb-1">
                    Nome do treino *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex.: Treino A — Peito, Ombros e Tríceps"
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#143D30]/80 mb-1">
                    Divisão *
                  </label>
                  <select
                    value={division}
                    onChange={(e) => setDivision(e.target.value as GymWorkoutDivision)}
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm bg-white"
                  >
                    <option value="A">Treino A</option>
                    <option value="B">Treino B</option>
                    <option value="C">Treino C</option>
                    <option value="D">Treino D</option>
                    <option value="custom">Personalizado</option>
                  </select>
                </div>
              </div>

              {division === 'custom' && (
                <div>
                  <label className="block text-xs font-bold text-[#143D30]/80 mb-1">
                    Rótulo da divisão personalizada
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={customDivisionLabel}
                    onChange={(e) => setCustomDivisionLabel(e.target.value)}
                    placeholder="Ex.: Cardio & Core"
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                  />
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-bold text-[#143D30]/80 mb-1">
                    Origem da ficha (C24.2) *
                  </label>
                  <select
                    value={origin}
                    onChange={(e) =>
                      setOrigin(e.target.value as 'resident_self' | 'resident_external')
                    }
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm bg-white"
                  >
                    <option value="resident_self">Criado pelo próprio morador (autônomo)</option>
                    <option value="resident_external">
                      Registrado pelo morador com orientação profissional externa
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#143D30]/80 mb-1">
                    Descrição ou objetivo pessoal
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={objective}
                    onChange={(e) => setObjective(e.target.value)}
                    placeholder="Ex.: Manutenção de condicionamento físico"
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                  />
                </div>
              </div>

              {origin === 'resident_external' && (
                <div>
                  <label className="block text-xs font-bold text-[#143D30]/80 mb-1">
                    Identificação declarada do profissional externo *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={300}
                    value={externalDeclaration}
                    onChange={(e) => setExternalDeclaration(e.target.value)}
                    placeholder="Ex.: Orientado por Prof. Carlos Mendes (CREF externo)"
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-bold text-[#143D30]/80 mb-1">
                  Dias da semana *
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_WEEKDAYS.map((day) => {
                    const active = weekdays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleWeekday(day)}
                        className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border ${
                          active
                            ? 'bg-[#143D30] text-white border-[#143D30]'
                            : 'bg-white text-[#143D30] border-[#143D30]/20'
                        }`}
                      >
                        {GYM_WEEKDAY_LABELS[day].slice(0, 3)}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#143D30]/80 mb-1">
                  Observações gerais do treino
                </label>
                <textarea
                  rows={2}
                  maxLength={1200}
                  value={generalNotes}
                  onChange={(e) => setGeneralNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                />
              </div>

              {/* Lista de exercícios */}
              <div className="space-y-3 border-t border-[#143D30]/10 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-[#143D30]">
                    Exercícios ({exercises.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setExercises((prev) => [
                        ...prev,
                        createEmptyResidentExercise(prev.length + 1),
                      ])
                    }
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[#39775B] text-white text-xs font-bold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar Exercício</span>
                  </button>
                </div>

                {exercises.map((ex, idx) => (
                  <div
                    key={ex.exerciseId || idx}
                    className="rounded-2xl border border-[#143D30]/15 bg-[#F5F2E9]/55 p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#143D30]">
                        Exercício #{idx + 1}
                      </span>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => handleMoveExercise(idx, 'up')}
                          className="p-1 rounded border border-[#143D30]/15 text-[#143D30] disabled:opacity-35"
                        >
                          <ArrowUp className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === exercises.length - 1}
                          onClick={() => handleMoveExercise(idx, 'down')}
                          className="p-1 rounded border border-[#143D30]/15 text-[#143D30] disabled:opacity-35"
                        >
                          <ArrowDown className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={exercises.length <= 1}
                          onClick={() =>
                            setExercises((prev) =>
                              prev
                                .filter((_, i) => i !== idx)
                                .map((item, i) => ({ ...item, order: i + 1 })),
                            )
                          }
                          className="p-1 rounded border border-red-200 text-red-700 disabled:opacity-35"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-bold text-[#143D30]/75 mb-1">
                          Equipamento do catálogo (opcional)
                        </label>
                        <select
                          value={ex.equipmentId || ''}
                          onChange={(e) => handleSelectEquipment(idx, e.target.value)}
                          className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs bg-white"
                        >
                          <option value="">Sem equipamento / Exercício livre</option>
                          {gymEquipment.map((eq) => (
                            <option key={eq.equipmentId} value={eq.equipmentId}>
                              {eq.name} ({eq.categoryName})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#143D30]/75 mb-1">
                          Nome do exercício *
                        </label>
                        <input
                          type="text"
                          required
                          maxLength={140}
                          value={ex.name}
                          onChange={(e) =>
                            handleExerciseFieldChange(idx, { name: e.target.value })
                          }
                          placeholder="Ex.: Agachamento / Leg Press"
                          className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs bg-white"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-[#143D30]/75 mb-1">
                          Séries *
                        </label>
                        <input
                          type="number"
                          min={1}
                          max={30}
                          value={ex.sets}
                          onChange={(e) =>
                            handleExerciseFieldChange(idx, {
                              sets: Math.max(1, Number(e.target.value) || 1),
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[#143D30]/20 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#143D30]/75 mb-1">
                          Repetições *
                        </label>
                        <input
                          type="text"
                          required
                          value={ex.reps}
                          onChange={(e) =>
                            handleExerciseFieldChange(idx, { reps: e.target.value })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[#143D30]/20 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#143D30]/75 mb-1">
                          Carga
                        </label>
                        <input
                          type="text"
                          value={ex.load}
                          onChange={(e) =>
                            handleExerciseFieldChange(idx, { load: e.target.value })
                          }
                          placeholder="Ex.: 15 kg"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[#143D30]/20 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#143D30]/75 mb-1">
                          Intervalo (seg)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={1800}
                          value={ex.restSeconds}
                          onChange={(e) =>
                            handleExerciseFieldChange(idx, {
                              restSeconds: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[#143D30]/20 text-xs bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-[#143D30]/75 mb-1">
                          Duração (min)
                        </label>
                        <input
                          type="number"
                          min={0}
                          max={300}
                          value={ex.durationMinutes || 0}
                          onChange={(e) =>
                            handleExerciseFieldChange(idx, {
                              durationMinutes: Math.max(0, Number(e.target.value) || 0),
                            })
                          }
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[#143D30]/20 text-xs bg-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-[#143D30]/75 mb-1">
                        Observações pessoais do exercício
                      </label>
                      <input
                        type="text"
                        maxLength={600}
                        value={ex.notes || ''}
                        onChange={(e) =>
                          handleExerciseFieldChange(idx, { notes: e.target.value })
                        }
                        placeholder="Ex.: Ajuste do assento no furo 4..."
                        className="w-full px-3 py-1.5 rounded-lg border border-[#143D30]/20 text-xs bg-white"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#143D30]/10">
                <button
                  type="button"
                  onClick={() => setIsEditorOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#143D30]/20 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingPlan}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#143D30] text-white text-xs font-bold hover:bg-[#1e5241] disabled:opacity-50"
                >
                  {savingPlan ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>Salvar Meu Treino</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Criar Cópia Pessoal Adaptada (Complemento §10) */}
      {adaptingPlan && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#143D30]/10 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#143D30]">
                  Criar Cópia Pessoal Adaptada (Complemento §10)
                </h3>
                <p className="text-xs text-[#143D30]/70 mt-0.5">
                  Uma ficha profissional não pode ser alterada mantendo a autoria do Personal
                  Trainer ({adaptingPlan.professionalName} · CREF{' '}
                  {adaptingPlan.professionalCrefNumber}).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setAdaptingPlan(null)}
                className="p-1 text-[#143D30]/60 hover:text-[#143D30]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreateAdaptedCopy} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[#143D30]/80 mb-1">
                  Nome da sua cópia pessoal *
                </label>
                <input
                  type="text"
                  required
                  maxLength={140}
                  value={adaptedTitle}
                  onChange={(e) => setAdaptedTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                />
              </div>

              <div className="rounded-2xl bg-[#F5F2E9] border border-[#143D30]/15 p-3.5 text-xs text-[#143D30] whitespace-pre-line leading-relaxed">
                {DEFAULT_GYM_ADAPTED_COPY_TERM_TEXT}
              </div>

              <label className="flex items-start gap-2.5 text-xs text-[#143D30] cursor-pointer">
                <input
                  type="checkbox"
                  checked={adaptedTermCheckbox}
                  onChange={(e) => setAdaptedTermCheckbox(e.target.checked)}
                  className="mt-0.5 rounded border-[#143D30]/35 text-[#39775B]"
                />
                <span className="font-semibold">
                  Declaro estar ciente de que esta cópia pessoal deixa de estar vinculada à
                  responsabilidade técnica do Personal Trainer prescritor.
                </span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setAdaptingPlan(null)}
                  className="px-4 py-2 rounded-xl border border-[#143D30]/20 text-xs font-bold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={creatingAdaptedCopy || !adaptedTermCheckbox}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#143D30] text-white text-xs font-bold hover:bg-[#1e5241] disabled:opacity-50"
                >
                  {creatingAdaptedCopy ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Copy className="w-4 h-4" />
                  )}
                  <span>Aceitar Termo e Criar Cópia Pessoal</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Comunicação Privada Vinculada à Ficha Prescrita (Complemento §9) */}
      {messagingPlan && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl max-w-2xl w-full max-h-[88vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#143D30]/10 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#143D30]">
                  Comunicação Privada · {messagingPlan.title} (v{messagingPlan.versionNumber})
                </h3>
                <p className="text-xs text-[#143D30]/70">
                  Conversa privada com <strong>{messagingPlan.professionalName}</strong> (CREF{' '}
                  {messagingPlan.professionalCrefNumber}).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMessagingPlan(null)}
                className="p-1 text-[#143D30]/60 hover:text-[#143D30]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 flex items-start gap-2 text-xs text-amber-950">
              <Info className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
              <p>{GYM_COMMUNICATION_NON_MEDICAL_DISCLAIMER}</p>
            </div>

            {/* Thread */}
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              {messages.filter((m) => m.planId === messagingPlan.planId).length === 0 ? (
                <p className="text-xs text-[#143D30]/60 py-4 text-center">
                  Nenhuma mensagem enviada nesta ficha até o momento.
                </p>
              ) : (
                messages
                  .filter((m) => m.planId === messagingPlan.planId)
                  .slice()
                  .reverse()
                  .map((m) => (
                    <div
                      key={m.messageId}
                      className={`rounded-xl p-3 text-xs space-y-1 border ${
                        m.senderRole === 'resident'
                          ? 'bg-[#143D30]/5 border-[#143D30]/15 ml-6'
                          : 'bg-emerald-50/70 border-emerald-200 mr-6'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-[#143D30]">
                          {m.senderName} · {GYM_WORKOUT_MESSAGE_CATEGORY_LABELS[m.category]}
                        </span>
                        {m.createdAtIso && (
                          <span className="text-[11px] text-[#143D30]/55 tabular-nums">
                            {new Date(m.createdAtIso).toLocaleString('pt-BR')}
                          </span>
                        )}
                      </div>
                      {m.exerciseName && (
                        <p className="text-[11px] font-semibold text-[#39775B]">
                          Exercício: {m.exerciseName}
                        </p>
                      )}
                      <p className="text-[#143D30]">{m.messageText}</p>
                    </div>
                  ))
              )}
            </div>

            <form
              onSubmit={handleSendMessageOnPlan}
              className="space-y-3 border-t border-[#143D30]/10 pt-3"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-[#143D30]/75 mb-1">
                    Motivo da mensagem *
                  </label>
                  <select
                    value={msgCategory}
                    onChange={(e) => setMsgCategory(e.target.value as GymWorkoutMessageCategory)}
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs bg-white"
                  >
                    <option value="duvida_exercicio">Registrar dúvida sobre exercício</option>
                    <option value="observacao_execucao">Enviar observação sobre a execução</option>
                    <option value="solicitar_revisao">Solicitar revisão do treino</option>
                    <option value="solicitar_substituicao">
                      Solicitar substituição de exercício
                    </option>
                    <option value="relatar_dificuldade">
                      Informar dificuldade durante a execução
                    </option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-[#143D30]/75 mb-1">
                    Exercício específico (opcional)
                  </label>
                  <select
                    value={msgExerciseName}
                    onChange={(e) => setMsgExerciseName(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs bg-white"
                  >
                    <option value="">Ficha geral</option>
                    {messagingPlan.exercises.map((ex, i) => (
                      <option key={ex.exerciseId || i} value={ex.name}>
                        {i + 1}. {ex.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <textarea
                  rows={2}
                  required
                  maxLength={1200}
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  placeholder="Escreva sua dúvida ou observação técnica para o Personal Trainer..."
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={sendingMsg || !msgText.trim()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#143D30] text-white text-xs font-bold hover:bg-[#1e5241] disabled:opacity-50"
                >
                  {sendingMsg ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>Enviar Mensagem Privada</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Histórico Imutável de Versões da Ficha */}
      {historyPlan && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl max-w-xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#143D30]/10 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#143D30]">
                  Histórico de Versões · {historyPlan.title}
                </h3>
                <p className="text-xs text-[#143D30]/70">
                  Versão vigente: <strong>v{historyPlan.versionNumber}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryPlan(null)}
                className="p-1 text-[#143D30]/60 hover:text-[#143D30]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingVersions ? (
              <div className="py-8 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#39775B]" />
              </div>
            ) : (
              <div className="space-y-2.5">
                {versionsList.map((ver) => (
                  <div
                    key={ver.versionId}
                    className="rounded-xl border border-[#143D30]/15 p-3.5 space-y-1.5 text-xs"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-[#143D30]">
                        Versão v{ver.versionNumber} · {ver.title}
                      </span>
                      {ver.versionNumber === historyPlan.versionNumber && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded">
                          <CheckCircle2 className="w-3 h-3" />
                          Vigente
                        </span>
                      )}
                    </div>
                    <p className="text-[#143D30]/80">{ver.changeSummary}</p>
                    <p className="text-[11px] text-[#143D30]/60">
                      {ver.exercises.length} exercício(s) · Por {ver.createdByName}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal: Registro de Aceites de Termos de Ciência e Responsabilidade (C24.5) */}
      {showAcceptancesHistoryModal && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-3xl max-w-xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#143D30]/10 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#143D30]">
                  Meus Aceites de Termos de Ciência e Responsabilidade (C24.5)
                </h3>
                <p className="text-xs text-[#143D30]/70">
                  Registros imutáveis vinculados à sua conta, com versão e hash criptográfico.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAcceptancesHistoryModal(false)}
                className="p-1 text-[#143D30]/60 hover:text-[#143D30]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2.5">
              {acceptances.map((acc) => (
                <div
                  key={acc.acceptanceId}
                  className="rounded-xl border border-[#143D30]/15 p-3.5 text-xs space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#143D30]">
                      Versão {acc.termVersion} · {acc.termType}
                    </span>
                    <span className="font-mono text-[11px] text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded">
                      {acc.termHash}
                    </span>
                  </div>
                  <p className="text-[#143D30]/75">Modalidade: {acc.modality}</p>
                  <p className="text-[11px] text-[#143D30]/60 tabular-nums">
                    Aceito em: {new Date(acc.acceptedAtIso).toLocaleString('pt-BR')}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
