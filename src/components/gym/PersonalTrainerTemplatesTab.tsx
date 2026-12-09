/**
 * CHÁCARA CONECTA — PORTAL DO PERSONAL TRAINER: BIBLIOTECA PRIVADA DE MODELOS (CICLO C24)
 * Complemento §6 | Desenvolvido por MODTRAX | Versão 1.3.0
 *
 * Funcionalidades:
 * - Biblioteca estritamente privada de cada Personal Trainer (/tenants/{tenantId}/gymWorkoutTemplates).
 * - Criar modelos personalizados, organizar por categoria, pesquisar, duplicar e excluir.
 * - Aplicar um modelo a um aluno ativo: abre o editor de ficha individualizada com o modelo pré-preenchido
 *   para personalização e publicação individual (nunca altera automaticamente as fichas de outros alunos).
 */

import React, { useMemo, useState } from 'react';
import {
  BookMarked,
  Copy,
  Edit3,
  Loader2,
  Plus,
  Save,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import {
  GYM_WEEKDAY_LABELS,
  GYM_WORKOUT_DIVISION_LABELS,
  GymEquipment,
  GymProfessionalLink,
  GymWeekday,
  GymWorkoutDivision,
  GymWorkoutExerciseItem,
  GymWorkoutTemplate,
} from '../../domain/models';
import {
  deleteGymWorkoutTemplateInFirestore,
  duplicateGymWorkoutTemplateInFirestore,
  saveGymWorkoutTemplateInFirestore,
} from '../../services/gymWorkoutService';

interface PersonalTrainerTemplatesTabProps {
  tenantId: string;
  professionalUserId: string;
  templates: GymWorkoutTemplate[];
  activeLinks: GymProfessionalLink[];
  gymEquipment: GymEquipment[];
  loading: boolean;
  onTemplatesChanged: () => Promise<void>;
  onApplyTemplateToStudent: (template: GymWorkoutTemplate, targetLinkId?: string) => void;
  onFeedback: (fb: { type: 'success' | 'error'; text: string }) => void;
}

const ALL_WEEKDAYS: GymWeekday[] = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];

function createEmptyTemplateExercise(order: number): GymWorkoutExerciseItem {
  return {
    exerciseId: `tpl-ex-${Date.now()}-${order}`,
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

export const PersonalTrainerTemplatesTab: React.FC<PersonalTrainerTemplatesTabProps> = ({
  tenantId,
  professionalUserId,
  templates,
  activeLinks,
  gymEquipment,
  loading,
  onTemplatesChanged,
  onApplyTemplateToStudent,
  onFeedback,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [targetLinkByTemplateId, setTargetLinkByTemplateId] = useState<Record<string, string>>({});

  // Modal de criação / edição de modelo
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<GymWorkoutTemplate | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Hipertrofia');
  const [objective, setObjective] = useState('');
  const [division, setDivision] = useState<GymWorkoutDivision>('A');
  const [weekdays, setWeekdays] = useState<GymWeekday[]>(['seg', 'qua', 'sex']);
  const [generalNotes, setGeneralNotes] = useState('');
  const [exercises, setExercises] = useState<GymWorkoutExerciseItem[]>([
    createEmptyTemplateExercise(1),
  ]);
  const [saving, setSaving] = useState(false);
  const [busyTemplateId, setBusyTemplateId] = useState<string | null>(null);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const t of templates) {
      if (t.category) set.add(t.category);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [templates]);

  const filteredTemplates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return templates.filter((t) => {
      if (categoryFilter !== 'all' && t.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.category.toLowerCase().includes(q) ||
        t.objective.toLowerCase().includes(q)
      );
    });
  }, [templates, categoryFilter, searchQuery]);

  const openNewTemplateModal = () => {
    setEditingTemplate(null);
    setTitle('');
    setCategory('Hipertrofia');
    setObjective('');
    setDivision('A');
    setWeekdays(['seg', 'qua', 'sex']);
    setGeneralNotes('');
    setExercises([createEmptyTemplateExercise(1)]);
    setIsEditorOpen(true);
  };

  const openEditTemplateModal = (tpl: GymWorkoutTemplate) => {
    setEditingTemplate(tpl);
    setTitle(tpl.title);
    setCategory(tpl.category);
    setObjective(tpl.objective);
    setDivision(tpl.division);
    setWeekdays(tpl.weekdays);
    setGeneralNotes(tpl.generalNotes || '');
    setExercises(
      tpl.exercises.length > 0
        ? tpl.exercises.map((ex, idx) => ({ ...ex, order: idx + 1 }))
        : [createEmptyTemplateExercise(1)],
    );
    setIsEditorOpen(true);
  };

  const toggleWeekday = (day: GymWeekday) => {
    setWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day],
    );
  };

  const handleExerciseChange = (index: number, patch: Partial<GymWorkoutExerciseItem>) => {
    setExercises((prev) =>
      prev.map((ex, idx) => (idx === index ? { ...ex, ...patch } : ex)),
    );
  };

  const handleSelectEquipment = (index: number, equipmentId: string) => {
    if (!equipmentId) {
      handleExerciseChange(index, {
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
    handleExerciseChange(index, {
      equipmentId: found.equipmentId,
      equipmentName: found.name,
      equipmentVideoUrl: found.videoUrl || '',
      equipmentVideoSourceType: found.videoSourceType || 'none',
      name: current?.name?.trim() ? current.name : found.name,
    });
  };

  const handleSaveTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await saveGymWorkoutTemplateInFirestore(
        {
          templateId: editingTemplate?.templateId,
          tenantId,
          professionalUserId,
          title,
          category,
          objective,
          division,
          weekdays,
          generalNotes: generalNotes || undefined,
          exercises: exercises.map((ex, idx) => ({ ...ex, order: idx + 1 })),
        },
        Boolean(editingTemplate),
      );
      setIsEditorOpen(false);
      await onTemplatesChanged();
      onFeedback({
        type: 'success',
        text: editingTemplate
          ? `Modelo "${title}" atualizado na sua biblioteca privada.`
          : `Modelo "${title}" adicionado à sua biblioteca privada.`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao salvar modelo.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (tpl: GymWorkoutTemplate) => {
    setBusyTemplateId(tpl.templateId);
    try {
      const dup = await duplicateGymWorkoutTemplateInFirestore(tpl);
      await onTemplatesChanged();
      onFeedback({
        type: 'success',
        text: `Modelo duplicado como "${dup.title}".`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao duplicar modelo.',
      });
    } finally {
      setBusyTemplateId(null);
    }
  };

  const handleDelete = async (tpl: GymWorkoutTemplate) => {
    setBusyTemplateId(tpl.templateId);
    try {
      await deleteGymWorkoutTemplateInFirestore(tenantId, tpl.templateId, tpl.title);
      await onTemplatesChanged();
      onFeedback({
        type: 'success',
        text: `Modelo "${tpl.title}" removido da biblioteca privada.`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao remover modelo.',
      });
    } finally {
      setBusyTemplateId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-[#143D30]/12 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#143D30] flex items-center gap-2">
            <BookMarked className="w-5 h-5 text-[#39775B]" />
            <span>Minha Biblioteca Privada de Modelos de Treino ({templates.length})</span>
          </h2>
          <p className="text-xs text-[#143D30]/70 mt-1">
            Modelos privados exclusivos da sua conta profissional. Ao aplicar um modelo a um aluno,
            você revisa, personaliza e publica uma ficha independente (sem afetar outros alunos).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-full sm:w-56">
            <Search className="w-4 h-4 text-[#143D30]/45 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Pesquisar modelo..."
              className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#143D30]/20 text-xs sm:text-sm"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            aria-label="Filtrar categoria de modelo"
            className="px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs sm:text-sm bg-white"
          >
            <option value="all">Todas as categorias</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={openNewTemplateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#143D30] text-white text-xs sm:text-sm font-semibold hover:bg-[#1e5241]"
          >
            <Plus className="w-4 h-4" />
            <span>Novo Modelo Privado</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#39775B]" />
        </div>
      ) : filteredTemplates.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#143D30]/12 p-10 text-center space-y-3">
          <BookMarked className="w-8 h-8 text-[#143D30]/35 mx-auto" />
          <p className="text-sm font-bold text-[#143D30]">
            Sua biblioteca privada de modelos ainda está vazia
          </p>
          <p className="text-xs text-[#143D30]/65 max-w-md mx-auto">
            Crie um modelo do zero ou clique em &ldquo;Salvar como Modelo&rdquo; em qualquer ficha
            prescrita na aba Fichas de Treino.
          </p>
          <button
            type="button"
            onClick={openNewTemplateModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#39775B] text-white text-xs font-semibold hover:bg-[#2d6149]"
          >
            <Plus className="w-4 h-4" />
            <span>Criar Primeiro Modelo</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredTemplates.map((tpl) => (
            <article
              key={tpl.templateId}
              className="bg-white rounded-2xl border border-[#143D30]/12 p-5 space-y-4 flex flex-col justify-between"
            >
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="px-2 py-0.5 rounded bg-[#143D30] text-[#C8AD77] text-[11px] font-bold">
                        {GYM_WORKOUT_DIVISION_LABELS[tpl.division]}
                      </span>
                      <span className="px-2 py-0.5 rounded bg-[#F5F2E9] text-[#143D30] text-[11px] font-semibold border border-[#143D30]/15">
                        {tpl.category}
                      </span>
                    </div>
                    <h3 className="text-base font-bold text-[#143D30] mt-1.5">{tpl.title}</h3>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEditTemplateModal(tpl)}
                      className="p-1.5 rounded-lg border border-[#143D30]/15 text-[#143D30] hover:bg-[#F5F2E9]"
                      title="Editar modelo"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busyTemplateId === tpl.templateId}
                      onClick={() => void handleDuplicate(tpl)}
                      className="p-1.5 rounded-lg border border-[#143D30]/15 text-[#143D30] hover:bg-[#F5F2E9]"
                      title="Duplicar modelo"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={busyTemplateId === tpl.templateId}
                      onClick={() => void handleDelete(tpl)}
                      className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50"
                      title="Excluir modelo"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {tpl.objective && (
                  <p className="text-xs text-[#143D30]/75">
                    <span className="font-semibold">Objetivo:</span> {tpl.objective}
                  </p>
                )}

                <div className="flex flex-wrap gap-1.5 text-[11px] text-[#143D30]/70">
                  {tpl.weekdays.map((w) => (
                    <span key={w} className="px-2 py-0.5 rounded bg-[#F5F2E9]">
                      {GYM_WEEKDAY_LABELS[w].slice(0, 3)}
                    </span>
                  ))}
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-semibold">
                    {tpl.exercises.length} exercício(s)
                  </span>
                </div>

                <ul className="text-xs text-[#143D30]/80 space-y-1 border-t border-[#143D30]/10 pt-2.5">
                  {tpl.exercises.slice(0, 4).map((ex, i) => (
                    <li key={ex.exerciseId || i} className="flex items-center justify-between gap-2">
                      <span className="truncate">
                        {i + 1}. {ex.name}{' '}
                        {ex.equipmentName ? `(${ex.equipmentName})` : '(Livre)'}
                      </span>
                      <span className="font-mono text-[11px] text-[#143D30]/65 shrink-0">
                        {ex.sets}×{ex.reps}
                      </span>
                    </li>
                  ))}
                  {tpl.exercises.length > 4 && (
                    <li className="text-[11px] text-[#143D30]/55">
                      + {tpl.exercises.length - 4} exercício(s)...
                    </li>
                  )}
                </ul>
              </div>

              {/* Aplicar modelo a um aluno com personalização prévia */}
              <div className="pt-3 border-t border-[#143D30]/10 flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
                <select
                  value={targetLinkByTemplateId[tpl.templateId] || activeLinks[0]?.linkId || ''}
                  onChange={(e) =>
                    setTargetLinkByTemplateId((prev) => ({
                      ...prev,
                      [tpl.templateId]: e.target.value,
                    }))
                  }
                  disabled={activeLinks.length === 0}
                  className="flex-1 px-3 py-1.5 rounded-xl border border-[#143D30]/20 text-xs bg-white"
                >
                  {activeLinks.length === 0 ? (
                    <option value="">Sem alunos ativos</option>
                  ) : (
                    activeLinks.map((l) => (
                      <option key={l.linkId} value={l.linkId}>
                        Aplicar para: {l.residentName}
                      </option>
                    ))
                  )}
                </select>

                <button
                  type="button"
                  disabled={activeLinks.length === 0}
                  onClick={() =>
                    onApplyTemplateToStudent(
                      tpl,
                      targetLinkByTemplateId[tpl.templateId] || activeLinks[0]?.linkId,
                    )
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#39775B] text-white text-xs font-semibold hover:bg-[#2d6149] disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Personalizar e Aplicar</span>
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal de criação / edição de modelo */}
      {isEditorOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-3 sm:p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-5 sm:p-7 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#143D30]/10 pb-3">
              <div>
                <h3 className="text-lg font-bold text-[#143D30]">
                  {editingTemplate ? 'Editar Modelo Privado' : 'Novo Modelo de Treino Privado'}
                </h3>
                <p className="text-xs text-[#143D30]/70">
                  Acessível exclusivamente por você no Portal do Personal Trainer.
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

            <form onSubmit={handleSaveTemplate} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                    Nome do modelo *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={140}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex.: Adaptação Full Body — Iniciante"
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                    Categoria *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    placeholder="Ex.: Hipertrofia / Funcional"
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                    Divisão sugerida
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
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                    Objetivo padrão
                  </label>
                  <input
                    type="text"
                    maxLength={400}
                    value={objective}
                    onChange={(e) => setObjective(e.target.value)}
                    placeholder="Ex.: Condicionamento geral e fortalecimento"
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                  Dias sugeridos *
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {ALL_WEEKDAYS.map((day) => {
                    const active = weekdays.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        onClick={() => toggleWeekday(day)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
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
                <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                  Orientações gerais do modelo
                </label>
                <textarea
                  rows={2}
                  maxLength={1200}
                  value={generalNotes}
                  onChange={(e) => setGeneralNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                />
              </div>

              <div className="space-y-3 border-t border-[#143D30]/10 pt-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[#143D30]">
                    Exercícios do Modelo ({exercises.length})
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setExercises((prev) => [
                        ...prev,
                        createEmptyTemplateExercise(prev.length + 1),
                      ])
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#39775B] text-white text-xs font-semibold"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Adicionar Exercício</span>
                  </button>
                </div>

                {exercises.map((ex, idx) => (
                  <div
                    key={ex.exerciseId || idx}
                    className="rounded-xl border border-[#143D30]/15 bg-[#F5F2E9]/50 p-3.5 space-y-2.5"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#143D30]">#{idx + 1}</span>
                      {exercises.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExercises((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-xs text-red-700 hover:underline"
                        >
                          Remover
                        </button>
                      )}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <select
                        value={ex.equipmentId || ''}
                        onChange={(e) => handleSelectEquipment(idx, e.target.value)}
                        className="px-2.5 py-1.5 rounded-lg border border-[#143D30]/20 text-xs bg-white"
                      >
                        <option value="">Sem equipamento / Livre</option>
                        {gymEquipment.map((eq) => (
                          <option key={eq.equipmentId} value={eq.equipmentId}>
                            {eq.name}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        required
                        placeholder="Nome do exercício *"
                        value={ex.name}
                        onChange={(e) =>
                          handleExerciseChange(idx, { name: e.target.value })
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-[#143D30]/20 text-xs bg-white"
                      />
                    </div>
                    <div className="grid grid-cols-4 gap-2">
                      <input
                        type="number"
                        min={1}
                        max={30}
                        value={ex.sets}
                        onChange={(e) =>
                          handleExerciseChange(idx, { sets: Number(e.target.value) || 3 })
                        }
                        placeholder="Séries"
                        className="px-2 py-1 rounded border border-[#143D30]/20 text-xs bg-white"
                      />
                      <input
                        type="text"
                        value={ex.reps}
                        onChange={(e) =>
                          handleExerciseChange(idx, { reps: e.target.value })
                        }
                        placeholder="Reps"
                        className="px-2 py-1 rounded border border-[#143D30]/20 text-xs bg-white"
                      />
                      <input
                        type="text"
                        value={ex.load}
                        onChange={(e) =>
                          handleExerciseChange(idx, { load: e.target.value })
                        }
                        placeholder="Carga"
                        className="px-2 py-1 rounded border border-[#143D30]/20 text-xs bg-white"
                      />
                      <input
                        type="number"
                        min={0}
                        max={1800}
                        value={ex.restSeconds}
                        onChange={(e) =>
                          handleExerciseChange(idx, {
                            restSeconds: Number(e.target.value) || 0,
                          })
                        }
                        placeholder="Descanso(s)"
                        className="px-2 py-1 rounded border border-[#143D30]/20 text-xs bg-white"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#143D30]/10">
                <button
                  type="button"
                  onClick={() => setIsEditorOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#143D30]/20 text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#143D30] text-white text-xs font-semibold hover:bg-[#1e5241] disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>Salvar Modelo</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
