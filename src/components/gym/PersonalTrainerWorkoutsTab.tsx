/**
 * CHÁCARA CONECTA — PORTAL DO PERSONAL TRAINER: CRIAÇÃO, TROCA E VERSIONAMENTO DE FICHAS (CICLO C24)
 * Complemento §§4, 5, 10 | Desenvolvido por MODTRAX | Versão 1.3.0
 *
 * Funcionalidades:
 * - Seleção de aluno com vínculo ativo e autorização bilateral vigente.
 * - Criação de ficha individualizada com equipamentos do catálogo (aproveitando vídeo demonstrativo)
 *   ou exercícios sem equipamento. Zero IA para prescrever exercícios, cargas ou séries.
 * - Atualização e publicação de nova versão (versionNumber + 1) preservando histórico imutável.
 * - Programação de entrada em vigor (status: 'scheduled', effectiveFrom), arquivamento e
 *   restauração de versão anterior como nova versão.
 * - Identificação completa do profissional responsável (Nome, CREF, Conselho/UF, versão, datas).
 * - Salvar qualquer ficha prescrita diretamente na Biblioteca Privada de Modelos do profissional.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowDown,
  ArrowUp,
  BadgeCheck,
  BookmarkPlus,
  Calendar,
  CheckCircle2,
  ClipboardList,
  Edit3,
  History,
  Loader2,
  PlayCircle,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import {
  GYM_WEEKDAY_LABELS,
  GYM_WORKOUT_DIVISION_LABELS,
  GYM_WORKOUT_PLAN_STATUS_LABELS,
  GymEquipment,
  GymProfessionalLink,
  GymWeekday,
  GymWorkoutDivision,
  GymWorkoutExerciseItem,
  GymWorkoutPlan,
  GymWorkoutPlanStatus,
  GymWorkoutPlanVersion,
  GymWorkoutTemplate,
} from '../../domain/models';
import {
  createGymWorkoutPlanInFirestore,
  listWorkoutPlanVersionsFromFirestore,
  restoreWorkoutPlanVersionAsNewVersionInFirestore,
  saveGymWorkoutTemplateInFirestore,
  updateGymWorkoutPlanStatusInFirestore,
  updateGymWorkoutPlanWithNewVersionInFirestore,
} from '../../services/gymWorkoutService';

interface PersonalTrainerWorkoutsTabProps {
  tenantId: string;
  professionalUserId: string;
  professionalName: string;
  professionalCrefNumber: string;
  professionalCrefRegion: string;
  activeLinks: GymProfessionalLink[];
  gymEquipment: GymEquipment[];
  plans: GymWorkoutPlan[];
  loading: boolean;
  initialStudentLinkId?: string;
  appliedTemplateDraft?: {
    template: GymWorkoutTemplate;
    targetLinkId?: string;
  } | null;
  onClearAppliedTemplateDraft?: () => void;
  onPlansChanged: () => Promise<void>;
  onTemplatesChanged: () => Promise<void>;
  onFeedback: (fb: { type: 'success' | 'error'; text: string }) => void;
  onNotifyStudent?: (residentUserId: string, title: string, body: string) => Promise<void>;
}

const ALL_WEEKDAYS: GymWeekday[] = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];

function createEmptyExercise(order: number): GymWorkoutExerciseItem {
  return {
    exerciseId: `ex-${Date.now()}-${order}-${Math.random().toString(36).slice(2, 5)}`,
    order,
    name: '',
    equipmentId: '',
    equipmentName: '',
    equipmentVideoUrl: '',
    equipmentVideoSourceType: 'none',
    sets: 3,
    reps: '12',
    load: '',
    restSeconds: 60,
    durationMinutes: 0,
    notes: '',
  };
}

export const PersonalTrainerWorkoutsTab: React.FC<PersonalTrainerWorkoutsTabProps> = ({
  tenantId,
  professionalUserId,
  professionalName,
  professionalCrefNumber,
  professionalCrefRegion,
  activeLinks,
  gymEquipment,
  plans,
  loading,
  initialStudentLinkId,
  appliedTemplateDraft,
  onClearAppliedTemplateDraft,
  onPlansChanged,
  onTemplatesChanged,
  onFeedback,
  onNotifyStudent,
}) => {
  const [selectedLinkId, setSelectedLinkId] = useState<string>(
    initialStudentLinkId || activeLinks[0]?.linkId || '',
  );
  const [statusFilter, setStatusFilter] = useState<'all' | GymWorkoutPlanStatus>('all');
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingPlan, setEditingPlan] = useState<GymWorkoutPlan | null>(null);

  // Form state
  const [formLinkId, setFormLinkId] = useState('');
  const [title, setTitle] = useState('');
  const [objective, setObjective] = useState('');
  const [division, setDivision] = useState<GymWorkoutDivision>('A');
  const [customDivisionLabel, setCustomDivisionLabel] = useState('');
  const [weekdays, setWeekdays] = useState<GymWeekday[]>(['seg', 'qua', 'sex']);
  const [status, setStatus] = useState<GymWorkoutPlanStatus>('active');
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [reviewDate, setReviewDate] = useState('');
  const [effectiveFrom, setEffectiveFrom] = useState('');
  const [generalNotes, setGeneralNotes] = useState('');
  const [exercises, setExercises] = useState<GymWorkoutExerciseItem[]>([createEmptyExercise(1)]);
  const [changeSummary, setChangeSummary] = useState('');
  const [replaceExistingActive, setReplaceExistingActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Histórico imutável de versões
  const [historyModalPlan, setHistoryModalPlan] = useState<GymWorkoutPlan | null>(null);
  const [versionsList, setVersionsList] = useState<GymWorkoutPlanVersion[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [restoringVersionId, setRestoringVersionId] = useState<string | null>(null);

  // Salvar ficha como modelo
  const [savingTemplatePlanId, setSavingTemplatePlanId] = useState<string | null>(null);

  useEffect(() => {
    if (initialStudentLinkId) {
      setSelectedLinkId(initialStudentLinkId);
    } else if (!selectedLinkId && activeLinks.length > 0) {
      setSelectedLinkId(activeLinks[0].linkId);
    }
  }, [initialStudentLinkId, activeLinks, selectedLinkId]);

  // Quando o profissional clica em "Aplicar modelo a um aluno" na Biblioteca de Modelos
  useEffect(() => {
    if (!appliedTemplateDraft) return;
    const { template, targetLinkId } = appliedTemplateDraft;
    const linkToUse = targetLinkId || selectedLinkId || activeLinks[0]?.linkId || '';
    setEditingPlan(null);
    setFormLinkId(linkToUse);
    setTitle(template.title);
    setObjective(template.objective);
    setDivision(template.division);
    setCustomDivisionLabel('');
    setWeekdays(template.weekdays.length > 0 ? template.weekdays : ['seg', 'qua', 'sex']);
    setStatus('active');
    setStartDate(new Date().toISOString().slice(0, 10));
    setReviewDate('');
    setEffectiveFrom('');
    setGeneralNotes(template.generalNotes || '');
    setExercises(
      template.exercises.map((ex, idx) => ({
        ...ex,
        exerciseId: `ex-${Date.now()}-${idx + 1}`,
        order: idx + 1,
      })),
    );
    setChangeSummary(`Prescrição individualizada criada a partir do modelo "${template.title}".`);
    setReplaceExistingActive(false);
    setIsEditorOpen(true);
    if (onClearAppliedTemplateDraft) {
      onClearAppliedTemplateDraft();
    }
  }, [appliedTemplateDraft, selectedLinkId, activeLinks, onClearAppliedTemplateDraft]);

  const activeLinkById = useMemo(() => {
    const map = new Map<string, GymProfessionalLink>();
    for (const l of activeLinks) {
      map.set(l.linkId, l);
    }
    return map;
  }, [activeLinks]);

  const filteredPlans = useMemo(() => {
    return plans.filter((p) => {
      if (selectedLinkId && p.linkId !== selectedLinkId) return false;
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      return true;
    });
  }, [plans, selectedLinkId, statusFilter]);

  const openNewPlanModal = (forLinkId?: string) => {
    const targetLink = forLinkId || selectedLinkId || activeLinks[0]?.linkId || '';
    setEditingPlan(null);
    setFormLinkId(targetLink);
    setTitle('');
    setObjective('');
    setDivision('A');
    setCustomDivisionLabel('');
    setWeekdays(['seg', 'qua', 'sex']);
    setStatus('active');
    setStartDate(new Date().toISOString().slice(0, 10));
    setReviewDate('');
    setEffectiveFrom('');
    setGeneralNotes('');
    setExercises([createEmptyExercise(1)]);
    setChangeSummary('Prescrição profissional inicial publicada (v1).');
    setReplaceExistingActive(false);
    setIsEditorOpen(true);
  };

  const openEditPlanModal = (plan: GymWorkoutPlan) => {
    setEditingPlan(plan);
    setFormLinkId(plan.linkId || '');
    setTitle(plan.title);
    setObjective(plan.objective);
    setDivision(plan.division);
    setCustomDivisionLabel(plan.customDivisionLabel || '');
    setWeekdays(plan.weekdays);
    setStatus(plan.status);
    setStartDate(plan.startDate || new Date().toISOString().slice(0, 10));
    setReviewDate(plan.reviewDate || '');
    setEffectiveFrom(plan.effectiveFrom || '');
    setGeneralNotes(plan.generalNotes || '');
    setExercises(
      plan.exercises.length > 0
        ? plan.exercises.map((ex, idx) => ({ ...ex, order: idx + 1 }))
        : [createEmptyExercise(1)],
    );
    setChangeSummary('');
    setReplaceExistingActive(false);
    setIsEditorOpen(true);
  };

  const toggleWeekday = (day: GymWeekday) => {
    setWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  };

  const handleAddExercise = () => {
    if (exercises.length >= 40) return;
    setExercises((prev) => [...prev, createEmptyExercise(prev.length + 1)]);
  };

  const handleRemoveExercise = (index: number) => {
    if (exercises.length <= 1) return;
    setExercises((prev) =>
      prev
        .filter((_, idx) => idx !== index)
        .map((ex, idx) => ({ ...ex, order: idx + 1 })),
    );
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

  const handleExerciseFieldChange = (
    index: number,
    patch: Partial<GymWorkoutExerciseItem>,
  ) => {
    setExercises((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    );
  };

  const handleSelectEquipmentForExercise = (index: number, equipmentId: string) => {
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
    const currentEx = exercises[index];
    handleExerciseFieldChange(index, {
      equipmentId: found.equipmentId,
      equipmentName: found.name,
      equipmentVideoUrl: found.videoUrl || '',
      equipmentVideoSourceType: found.videoSourceType || 'none',
      name: currentEx?.name?.trim() ? currentEx.name : found.name,
    });
  };

  const handleSaveWorkoutPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    const link = activeLinkById.get(formLinkId);
    if (!link) {
      onFeedback({
        type: 'error',
        text: 'Selecione um aluno com vínculo ativo e autorização bilateral vigente.',
      });
      return;
    }

    setSubmitting(true);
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
          status,
          startDate,
          reviewDate: reviewDate || undefined,
          effectiveFrom: status === 'scheduled' ? effectiveFrom || undefined : undefined,
          generalNotes: generalNotes || undefined,
          exercises: normalizedExercises,
          changeSummary:
            changeSummary.trim() ||
            `Prescrição atualizada pelo profissional para versão v${editingPlan.versionNumber + 1}.`,
        });

        if (onNotifyStudent) {
          await onNotifyStudent(
            link.residentUserId,
            `Ficha de treino atualizada (v${updated.versionNumber})`,
            `${professionalName} (${professionalCrefNumber}) publicou a versão v${updated.versionNumber} da ficha "${updated.title}".`,
          );
        }

        onFeedback({
          type: 'success',
          text: `Nova versão v${updated.versionNumber} da ficha "${updated.title}" publicada com sucesso (histórico anterior preservado).`,
        });
      } else {
        // Se marcou "Substituir integralmente fichas anteriores desta mesma divisão", arquiva as anteriores
        if (replaceExistingActive) {
          const toArchive = plans.filter(
            (p) =>
              p.linkId === link.linkId &&
              p.division === division &&
              p.status === 'active',
          );
          for (const oldPlan of toArchive) {
            await updateGymWorkoutPlanStatusInFirestore(oldPlan, 'archived');
          }
        }

        const created = await createGymWorkoutPlanInFirestore({
          tenantId,
          residentUserId: link.residentUserId,
          residentName: link.residentName,
          residentUnitLabel: link.residentLotLabel,
          title,
          objective,
          division,
          customDivisionLabel: division === 'custom' ? customDivisionLabel : undefined,
          weekdays,
          origin: 'professional_prescribed',
          status,
          startDate,
          reviewDate: reviewDate || undefined,
          effectiveFrom: status === 'scheduled' ? effectiveFrom || undefined : undefined,
          generalNotes: generalNotes || undefined,
          linkId: link.linkId,
          professionalUserId,
          professionalName,
          professionalCrefNumber,
          professionalCrefRegion,
          exercises: normalizedExercises,
          changeSummary,
        });

        if (onNotifyStudent) {
          await onNotifyStudent(
            link.residentUserId,
            `Nova prescrição de treino publicada: ${created.title}`,
            `${professionalName} (CREF ${professionalCrefNumber}) publicou sua ficha "${created.title}" (v1).`,
          );
        }

        onFeedback({
          type: 'success',
          text: `Ficha prescrita "${created.title}" (v1) publicada e aluno notificado.`,
        });
      }

      setIsEditorOpen(false);
      await onPlansChanged();
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao salvar ficha de treino.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleArchive = async (plan: GymWorkoutPlan) => {
    const nextStatus: GymWorkoutPlanStatus = plan.status === 'archived' ? 'active' : 'archived';
    try {
      await updateGymWorkoutPlanStatusInFirestore(plan, nextStatus);
      onFeedback({
        type: 'success',
        text:
          nextStatus === 'archived'
            ? `Ficha "${plan.title}" arquivada (histórico e versões preservados).`
            : `Ficha "${plan.title}" reativada como vigente.`,
      });
      await onPlansChanged();
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao alterar status da ficha.',
      });
    }
  };

  const handleOpenHistory = async (plan: GymWorkoutPlan) => {
    setHistoryModalPlan(plan);
    setLoadingVersions(true);
    try {
      const list = await listWorkoutPlanVersionsFromFirestore(tenantId, plan.planId);
      setVersionsList(list);
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao carregar histórico de versões.',
      });
    } finally {
      setLoadingVersions(false);
    }
  };

  const handleRestoreVersion = async (snapshot: GymWorkoutPlanVersion) => {
    if (!historyModalPlan) return;
    setRestoringVersionId(snapshot.versionId);
    try {
      const restored = await restoreWorkoutPlanVersionAsNewVersionInFirestore(
        historyModalPlan,
        snapshot,
      );
      onFeedback({
        type: 'success',
        text: `Versão v${snapshot.versionNumber} restaurada como nova versão vigente v${restored.versionNumber}.`,
      });
      setHistoryModalPlan(null);
      await onPlansChanged();
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao restaurar versão.',
      });
    } finally {
      setRestoringVersionId(null);
    }
  };

  const handleSavePlanAsTemplate = async (plan: GymWorkoutPlan) => {
    setSavingTemplatePlanId(plan.planId);
    try {
      await saveGymWorkoutTemplateInFirestore(
        {
          tenantId,
          professionalUserId,
          title: `${plan.title} (Modelo)`,
          category: `Treino ${GYM_WORKOUT_DIVISION_LABELS[plan.division]}`,
          objective: plan.objective,
          division: plan.division,
          weekdays: plan.weekdays,
          generalNotes: plan.generalNotes,
          exercises: plan.exercises,
        },
        false,
      );
      await onTemplatesChanged();
      onFeedback({
        type: 'success',
        text: `Ficha "${plan.title}" salva na sua Biblioteca Privada de Modelos.`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao salvar modelo.',
      });
    } finally {
      setSavingTemplatePlanId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Barra superior: filtro por aluno ativo, status e criação */}
      <div className="bg-white rounded-2xl border border-[#143D30]/12 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#143D30] flex items-center gap-2">
            <ClipboardList className="w-5 h-5 text-[#39775B]" />
            <span>Prescrições e Fichas de Treino Individualizadas</span>
          </h2>
          <p className="text-xs text-[#143D30]/70 mt-1">
            Crie, atualize, versione, programe ou arquive fichas para alunos com vínculo ativo.
            Toda alteração gera nova versão preservando o histórico original de execução.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={selectedLinkId}
            onChange={(e) => setSelectedLinkId(e.target.value)}
            aria-label="Filtrar por aluno ativo"
            className="px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs sm:text-sm bg-white text-[#143D30]"
          >
            <option value="">Todos os alunos vinculados ({activeLinks.length})</option>
            {activeLinks.map((l) => (
              <option key={l.linkId} value={l.linkId}>
                {l.residentName} {l.residentLotLabel ? `(${l.residentLotLabel})` : ''}
              </option>
            ))}
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | GymWorkoutPlanStatus)}
            aria-label="Filtrar por status da ficha"
            className="px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs sm:text-sm bg-white text-[#143D30]"
          >
            <option value="all">Todos os status</option>
            <option value="active">Vigentes</option>
            <option value="scheduled">Programadas</option>
            <option value="archived">Arquivadas</option>
          </select>

          <button
            type="button"
            disabled={activeLinks.length === 0}
            onClick={() => openNewPlanModal(selectedLinkId)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#143D30] text-white text-xs sm:text-sm font-semibold hover:bg-[#1e5241] disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            <span>Nova Ficha de Treino</span>
          </button>
        </div>
      </div>

      {activeLinks.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#143D30]/12 p-8 text-center space-y-2">
          <p className="text-sm font-bold text-[#143D30]">
            Nenhum aluno com vínculo bilateral ativo no momento
          </p>
          <p className="text-xs text-[#143D30]/65 max-w-md mx-auto">
            Por segurança e privacidade (Complemento §3), prescrições profissionais exigem vínculo
            ativo autorizado pelo morador e pelo profissional.
          </p>
        </div>
      ) : loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#39775B]" />
        </div>
      ) : filteredPlans.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#143D30]/12 p-10 text-center space-y-3">
          <ClipboardList className="w-8 h-8 text-[#143D30]/35 mx-auto" />
          <p className="text-sm font-bold text-[#143D30]">
            Nenhuma ficha prescrita encontrada para o filtro selecionado
          </p>
          <button
            type="button"
            onClick={() => openNewPlanModal(selectedLinkId)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#39775B] text-white text-xs font-semibold hover:bg-[#2d6149]"
          >
            <Plus className="w-4 h-4" />
            <span>Criar primeira ficha para este aluno</span>
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredPlans.map((plan) => {
            const isNearReview =
              plan.reviewDate &&
              plan.status === 'active' &&
              new Date(plan.reviewDate).getTime() - Date.now() <= 7 * 86400000;

            return (
              <article
                key={plan.planId}
                className="bg-white rounded-2xl border border-[#143D30]/12 p-5 sm:p-6 space-y-4"
              >
                <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 border-b border-[#143D30]/10 pb-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2.5 py-0.5 rounded-md bg-[#143D30] text-[#C8AD77] text-xs font-bold">
                        {GYM_WORKOUT_DIVISION_LABELS[plan.division]}
                        {plan.division === 'custom' && plan.customDivisionLabel
                          ? ` · ${plan.customDivisionLabel}`
                          : ''}
                      </span>
                      <h3 className="text-base font-bold text-[#143D30]">{plan.title}</h3>
                      <span className="px-2 py-0.5 rounded bg-[#F5F2E9] border border-[#143D30]/15 text-xs font-mono font-bold text-[#143D30]">
                        Versão v{plan.versionNumber}
                      </span>
                      <span
                        className={`px-2.5 py-0.5 rounded text-xs font-semibold border ${
                          plan.status === 'active'
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                            : plan.status === 'scheduled'
                              ? 'bg-amber-50 text-amber-800 border-amber-200'
                              : 'bg-stone-100 text-stone-700 border-stone-200'
                        }`}
                      >
                        {GYM_WORKOUT_PLAN_STATUS_LABELS[plan.status]}
                      </span>
                      {isNearReview && (
                        <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-[11px] font-semibold">
                          Próximo da revisão ({plan.reviewDate})
                        </span>
                      )}
                    </div>

                    <p className="text-xs text-[#143D30]/80">
                      <span className="font-semibold">Aluno:</span> {plan.residentName}{' '}
                      {plan.residentUnitLabel ? `(${plan.residentUnitLabel})` : ''} ·{' '}
                      <span className="font-semibold">Objetivo:</span>{' '}
                      {plan.objective || 'Treinamento personalizado'}
                    </p>

                    {/* Identificação obrigatória da prescrição profissional (Complemento §10) */}
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#143D30]/70 pt-1">
                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-800">
                        <BadgeCheck className="w-3.5 h-3.5" />
                        Prescrito por {plan.professionalName || professionalName} · CREF{' '}
                        {plan.professionalCrefNumber || professionalCrefNumber} (
                        {plan.professionalCrefRegion || professionalCrefRegion})
                      </span>
                      {plan.startDate && <span>Início: {plan.startDate}</span>}
                      {plan.reviewDate && <span>Revisão prevista: {plan.reviewDate}</span>}
                      {plan.effectiveFrom && (
                        <span>Entrada em vigor programada: {plan.effectiveFrom}</span>
                      )}
                      {plan.updatedAtIso && (
                        <span>
                          Última atualização:{' '}
                          {new Date(plan.updatedAtIso).toLocaleDateString('pt-BR')}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditPlanModal(plan)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#143D30] text-white text-xs font-semibold hover:bg-[#1e5241]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Atualizar / Nova Versão</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleOpenHistory(plan)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#143D30]/20 text-[#143D30] text-xs font-semibold hover:bg-[#F5F2E9]"
                    >
                      <History className="w-3.5 h-3.5" />
                      <span>Versões (v{plan.versionNumber})</span>
                    </button>
                    <button
                      type="button"
                      disabled={savingTemplatePlanId === plan.planId}
                      onClick={() => void handleSavePlanAsTemplate(plan)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#39775B]/30 text-[#39775B] text-xs font-semibold hover:bg-[#39775B]/10 disabled:opacity-50"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                      <span>Salvar como Modelo</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleToggleArchive(plan)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#143D30]/20 text-[#143D30]/80 text-xs font-semibold hover:bg-[#F5F2E9]"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>{plan.status === 'archived' ? 'Reativar' : 'Arquivar'}</span>
                    </button>
                  </div>
                </div>

                {/* Dias da semana e orientações gerais */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-semibold text-[#143D30]/75 flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-[#39775B]" />
                    Dias:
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
                    <span className="font-semibold">Orientações profissionais da ficha:</span>{' '}
                    {plan.generalNotes}
                  </div>
                )}

                {/* Tabela de exercícios prescritos */}
                <div className="overflow-x-auto border border-[#143D30]/10 rounded-xl">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#F5F2E9] text-[#143D30]/75 border-b border-[#143D30]/10">
                        <th className="py-2 px-3 font-semibold">#</th>
                        <th className="py-2 px-3 font-semibold">Exercício</th>
                        <th className="py-2 px-3 font-semibold">Equipamento do Catálogo</th>
                        <th className="py-2 px-3 font-semibold">Séries × Reps</th>
                        <th className="py-2 px-3 font-semibold">Carga</th>
                        <th className="py-2 px-3 font-semibold">Intervalo</th>
                        <th className="py-2 px-3 font-semibold">Observações</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#143D30]/10">
                      {plan.exercises.map((ex, idx) => (
                        <tr key={ex.exerciseId || idx}>
                          <td className="py-2.5 px-3 font-mono font-bold text-[#143D30]/70">
                            {ex.order || idx + 1}
                          </td>
                          <td className="py-2.5 px-3 font-semibold text-[#143D30]">{ex.name}</td>
                          <td className="py-2.5 px-3 text-[#143D30]/80">
                            {ex.equipmentName ? (
                              <span className="inline-flex items-center gap-1">
                                <span>{ex.equipmentName}</span>
                                {ex.equipmentVideoUrl && (
                                  <span
                                    className="inline-flex items-center gap-0.5 text-[11px] text-[#39775B] font-semibold"
                                    title="Vídeo demonstrativo vinculado automaticamente do catálogo"
                                  >
                                    <Video className="w-3.5 h-3.5" />
                                    Vídeo
                                  </span>
                                )}
                              </span>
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

      {/* Modal de criação / atualização versionada de ficha */}
      {isEditorOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] overflow-y-auto p-5 sm:p-7 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#143D30]/10 pb-4">
              <div>
                <h3 className="text-lg font-bold text-[#143D30]">
                  {editingPlan
                    ? `Atualizar Prescrição (Publicar Versão v${editingPlan.versionNumber + 1})`
                    : 'Nova Prescrição de Treino Individualizada'}
                </h3>
                <p className="text-xs text-[#143D30]/70 mt-0.5">
                  Profissional responsável: <strong>{professionalName}</strong> · CREF{' '}
                  <strong>{professionalCrefNumber}</strong> ({professionalCrefRegion}) · Zero IA
                  prescritiva.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="p-1.5 rounded-lg text-[#143D30]/60 hover:text-[#143D30]"
                aria-label="Fechar editor"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveWorkoutPlan} className="space-y-5">
              {/* Aluno e cabeçalho da ficha */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                    Aluno vinculado *
                  </label>
                  <select
                    required
                    disabled={Boolean(editingPlan)}
                    value={formLinkId}
                    onChange={(e) => setFormLinkId(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm bg-white disabled:bg-stone-100"
                  >
                    <option value="">Selecione o aluno...</option>
                    {activeLinks.map((l) => (
                      <option key={l.linkId} value={l.linkId}>
                        {l.residentName} {l.residentLotLabel ? `(${l.residentLotLabel})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                    Nome do treino *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex.: Treino A — Membros Superiores e Core"
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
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

                {division === 'custom' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                      Rótulo personalizado
                    </label>
                    <input
                      type="text"
                      maxLength={80}
                      value={customDivisionLabel}
                      onChange={(e) => setCustomDivisionLabel(e.target.value)}
                      placeholder="Ex.: Funcional / Mobilidade"
                      className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                    />
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                    Data de início *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                    Data prevista para revisão
                  </label>
                  <input
                    type="date"
                    value={reviewDate}
                    onChange={(e) => setReviewDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                    Vigência / Programação
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as GymWorkoutPlanStatus)}
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm bg-white"
                  >
                    <option value="active">Vigente imediatamente</option>
                    <option value="scheduled">Programar entrada em vigor</option>
                    <option value="archived">Arquivado</option>
                  </select>
                </div>

                {status === 'scheduled' && (
                  <div>
                    <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                      Entra em vigor em
                    </label>
                    <input
                      type="date"
                      required
                      value={effectiveFrom}
                      onChange={(e) => setEffectiveFrom(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                    />
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                    Objetivo informado pelo profissional
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={objective}
                    onChange={(e) => setObjective(e.target.value)}
                    placeholder="Ex.: Fortalecimento articular e hipertrofia progressiva"
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                    Dias da semana *
                  </label>
                  <div className="flex flex-wrap gap-1.5 pt-0.5">
                    {ALL_WEEKDAYS.map((day) => {
                      const active = weekdays.includes(day);
                      return (
                        <button
                          key={day}
                          type="button"
                          onClick={() => toggleWeekday(day)}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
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
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                  Orientações gerais individuais da ficha
                </label>
                <textarea
                  rows={2}
                  maxLength={1200}
                  value={generalNotes}
                  onChange={(e) => setGeneralNotes(e.target.value)}
                  placeholder="Ex.: Realizar 8 minutos de aquecimento articular antes do primeiro exercício..."
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                />
              </div>

              {!editingPlan && (
                <label className="flex items-center gap-2 text-xs text-[#143D30] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={replaceExistingActive}
                    onChange={(e) => setReplaceExistingActive(e.target.checked)}
                    className="rounded border-[#143D30]/30 text-[#39775B]"
                  />
                  <span>
                    Substituir integralmente fichas anteriores ativas desta mesma divisão (arquiva a
                    ficha anterior preservando seu histórico).
                  </span>
                </label>
              )}

              {/* Lista de exercícios */}
              <div className="space-y-3 border-t border-[#143D30]/10 pt-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-bold text-[#143D30]">
                      Exercícios da Ficha ({exercises.length})
                    </h4>
                    <p className="text-[11px] text-[#143D30]/65">
                      Selecione um equipamento do catálogo da academia (vincula automaticamente o
                      vídeo demonstrativo) ou cadastre exercício sem equipamento.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleAddExercise}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#39775B] text-white text-xs font-semibold hover:bg-[#2d6149]"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar Exercício</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {exercises.map((ex, idx) => (
                    <div
                      key={ex.exerciseId || idx}
                      className="rounded-xl border border-[#143D30]/15 bg-[#F5F2E9]/55 p-4 space-y-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-[#143D30]">
                          Exercício #{idx + 1}
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveExercise(idx, 'up')}
                            className="p-1 rounded border border-[#143D30]/15 text-[#143D30] disabled:opacity-35"
                            title="Mover para cima"
                          >
                            <ArrowUp className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === exercises.length - 1}
                            onClick={() => handleMoveExercise(idx, 'down')}
                            className="p-1 rounded border border-[#143D30]/15 text-[#143D30] disabled:opacity-35"
                            title="Mover para baixo"
                          >
                            <ArrowDown className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={exercises.length <= 1}
                            onClick={() => handleRemoveExercise(idx)}
                            className="p-1 rounded border border-red-200 text-red-700 disabled:opacity-35"
                            title="Remover exercício"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#143D30]/75 mb-1">
                            Equipamento do catálogo (opcional)
                          </label>
                          <select
                            value={ex.equipmentId || ''}
                            onChange={(e) =>
                              handleSelectEquipmentForExercise(idx, e.target.value)
                            }
                            className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs bg-white"
                          >
                            <option value="">Sem equipamento / Exercício livre</option>
                            {gymEquipment.map((eq) => (
                              <option key={eq.equipmentId} value={eq.equipmentId}>
                                {eq.name} ({eq.categoryName})
                                {eq.videoUrl ? ' · [Vídeo disponível]' : ''}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label className="block text-[11px] font-semibold text-[#143D30]/75 mb-1">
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
                            placeholder="Ex.: Supino Reto / Flexão de Braços"
                            className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs bg-white"
                          />
                        </div>
                      </div>

                      {ex.equipmentVideoUrl && (
                        <div className="flex items-center gap-1.5 text-[11px] text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                          <PlayCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Vídeo demonstrativo do equipamento <strong>{ex.equipmentName}</strong>{' '}
                            vinculado automaticamente para o aluno.
                          </span>
                        </div>
                      )}

                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                        <div>
                          <label className="block text-[11px] font-semibold text-[#143D30]/75 mb-1">
                            Séries *
                          </label>
                          <input
                            type="number"
                            min={1}
                            max={30}
                            required
                            value={ex.sets}
                            onChange={(e) =>
                              handleExerciseFieldChange(idx, {
                                sets: Math.max(1, Math.min(30, Number(e.target.value) || 1)),
                              })
                            }
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#143D30]/20 text-xs bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#143D30]/75 mb-1">
                            Repetições *
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={60}
                            value={ex.reps}
                            onChange={(e) =>
                              handleExerciseFieldChange(idx, { reps: e.target.value })
                            }
                            placeholder="10 a 12"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#143D30]/20 text-xs bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#143D30]/75 mb-1">
                            Carga
                          </label>
                          <input
                            type="text"
                            maxLength={60}
                            value={ex.load}
                            onChange={(e) =>
                              handleExerciseFieldChange(idx, { load: e.target.value })
                            }
                            placeholder="Ex.: 20 kg"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[#143D30]/20 text-xs bg-white"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[#143D30]/75 mb-1">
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
                          <label className="block text-[11px] font-semibold text-[#143D30]/75 mb-1">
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
                        <label className="block text-[11px] font-semibold text-[#143D30]/75 mb-1">
                          Observações por exercício / Cadência / Ajuste do aparelho
                        </label>
                        <input
                          type="text"
                          maxLength={600}
                          value={ex.notes || ''}
                          onChange={(e) =>
                            handleExerciseFieldChange(idx, { notes: e.target.value })
                          }
                          placeholder="Ex.: Banco na posição 3, escápulas retraídas, cadência controlada..."
                          className="w-full px-3 py-1.5 rounded-lg border border-[#143D30]/20 text-xs bg-white"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Resumo da versão */}
              <div>
                <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                  Resumo desta versão (registrado no histórico imutável) *
                </label>
                <input
                  type="text"
                  required
                  maxLength={400}
                  value={changeSummary}
                  onChange={(e) => setChangeSummary(e.target.value)}
                  placeholder={
                    editingPlan
                      ? 'Ex.: Ajuste de cargas e substituição do exercício 2 por solicitação do aluno.'
                      : 'Ex.: Prescrição inicial de adaptação.'
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-[#143D30]/10">
                <button
                  type="button"
                  onClick={() => setIsEditorOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#143D30]/20 text-xs font-semibold text-[#143D30]"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#143D30] text-white text-xs sm:text-sm font-semibold hover:bg-[#1e5241] disabled:opacity-60"
                >
                  {submitting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>
                    {editingPlan
                      ? `Publicar Nova Versão (v${editingPlan.versionNumber + 1})`
                      : 'Publicar Prescrição (v1)'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal de Histórico Imutável de Versões e Restauração */}
      {historyModalPlan && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[88vh] overflow-y-auto p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#143D30]/10 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#143D30]">
                  Histórico Imutável de Versões · {historyModalPlan.title}
                </h3>
                <p className="text-xs text-[#143D30]/70">
                  Versão vigente atual: <strong>v{historyModalPlan.versionNumber}</strong>. Os
                  registros de execução anteriores permanecem associados à versão utilizada naquela
                  sessão.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryModalPlan(null)}
                className="p-1 text-[#143D30]/60 hover:text-[#143D30]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {loadingVersions ? (
              <div className="py-10 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#39775B]" />
              </div>
            ) : versionsList.length === 0 ? (
              <p className="text-xs text-[#143D30]/65 py-4">
                Nenhuma versão histórica encontrada.
              </p>
            ) : (
              <div className="space-y-3">
                {versionsList.map((ver) => {
                  const isCurrent = ver.versionNumber === historyModalPlan.versionNumber;
                  return (
                    <div
                      key={ver.versionId}
                      className="rounded-xl border border-[#143D30]/15 p-4 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded bg-[#143D30] text-[#C8AD77] text-xs font-mono font-bold">
                            v{ver.versionNumber}
                          </span>
                          <span className="text-xs font-bold text-[#143D30]">{ver.title}</span>
                          {isCurrent && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                              <CheckCircle2 className="w-3 h-3" />
                              Vigente
                            </span>
                          )}
                        </div>
                        {!isCurrent && (
                          <button
                            type="button"
                            disabled={restoringVersionId === ver.versionId}
                            onClick={() => void handleRestoreVersion(ver)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#39775B] text-[#39775B] text-xs font-semibold hover:bg-[#39775B]/10 disabled:opacity-50"
                          >
                            {restoringVersionId === ver.versionId ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5" />
                            )}
                            <span>
                              Restaurar como v{historyModalPlan.versionNumber + 1}
                            </span>
                          </button>
                        )}
                      </div>
                      <p className="text-xs text-[#143D30]/80">{ver.changeSummary}</p>
                      <p className="text-[11px] text-[#143D30]/60">
                        {ver.exercises.length} exercício(s) · Publicado por {ver.createdByName}{' '}
                        {ver.createdAtIso
                          ? `em ${new Date(ver.createdAtIso).toLocaleString('pt-BR')}`
                          : ''}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
