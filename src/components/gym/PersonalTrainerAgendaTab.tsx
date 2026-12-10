/**
 * CHÁCARA CONECTA — PORTAL DO PERSONAL TRAINER: AGENDA PRIVADA (CICLO C24)
 * Complemento §8 | Desenvolvido por MODTRAX | Versão 1.3.0
 *
 * Funcionalidades:
 * - Agenda privada do Personal Trainer (/tenants/{tenantId}/gymProfessionalAgenda) para organizar:
 *   atendimentos, revisões de treino, datas de atualização de fichas, acompanhamentos presenciais e lembretes.
 * - Permite notificar o aluno vinculado quando houver compromisso relacionado ao acompanhamento.
 * - Aviso institucional explícito: não representa reserva da academia ou de equipamentos.
 */

import React, { useMemo, useState } from 'react';
import {
  Bell,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Info,
  Loader2,
  Plus,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import {
  GYM_AGENDA_ITEM_STATUS_LABELS,
  GYM_AGENDA_ITEM_TYPE_LABELS,
  GYM_AGENDA_NO_RESERVATION_DISCLAIMER,
  GymAgendaItemStatus,
  GymAgendaItemType,
  GymProfessionalAgendaItem,
  GymProfessionalLink,
  GymWorkoutPlan,
} from '../../domain/models';
import {
  deleteGymProfessionalAgendaItemInFirestore,
  saveGymProfessionalAgendaItemInFirestore,
} from '../../services/gymWorkoutService';

interface PersonalTrainerAgendaTabProps {
  tenantId: string;
  professionalUserId: string;
  professionalName: string;
  agendaItems: GymProfessionalAgendaItem[];
  activeLinks: GymProfessionalLink[];
  plans: GymWorkoutPlan[];
  loading: boolean;
  onAgendaChanged: () => Promise<void>;
  onFeedback: (fb: { type: 'success' | 'error'; text: string }) => void;
  onNotifyStudent?: (residentUserId: string, title: string, body: string) => Promise<void>;
}

export const PersonalTrainerAgendaTab: React.FC<PersonalTrainerAgendaTabProps> = ({
  tenantId,
  professionalUserId,
  professionalName,
  agendaItems,
  activeLinks,
  plans,
  loading,
  onAgendaChanged,
  onFeedback,
  onNotifyStudent,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | GymAgendaItemStatus>('all');
  const [typeFilter, setTypeFilter] = useState<'all' | GymAgendaItemType>('all');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<GymProfessionalAgendaItem | null>(null);
  const [itemType, setItemType] = useState<GymAgendaItemType>('atendimento');
  const [title, setTitle] = useState('');
  const [selectedLinkId, setSelectedLinkId] = useState('');
  const [selectedPlanId, setSelectedPlanId] = useState('');
  const [scheduledDate, setScheduledDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [scheduledTime, setScheduledTime] = useState('08:00');
  const [notes, setNotes] = useState('');
  const [notifyResident, setNotifyResident] = useState(true);
  const [status, setStatus] = useState<GymAgendaItemStatus>('scheduled');
  const [saving, setSaving] = useState(false);
  const [busyAgendaId, setBusyAgendaId] = useState<string | null>(null);

  const filteredItems = useMemo(() => {
    return agendaItems.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (typeFilter !== 'all' && item.itemType !== typeFilter) return false;
      return true;
    });
  }, [agendaItems, statusFilter, typeFilter]);

  const studentPlans = useMemo(() => {
    if (!selectedLinkId) return [];
    return plans.filter((p) => p.linkId === selectedLinkId);
  }, [plans, selectedLinkId]);

  const openNewAgendaModal = () => {
    setEditingItem(null);
    setItemType('atendimento');
    setTitle('');
    setSelectedLinkId(activeLinks[0]?.linkId || '');
    setSelectedPlanId('');
    setScheduledDate(new Date().toISOString().slice(0, 10));
    setScheduledTime('08:00');
    setNotes('');
    setNotifyResident(true);
    setStatus('scheduled');
    setIsModalOpen(true);
  };

  const openEditAgendaModal = (item: GymProfessionalAgendaItem) => {
    setEditingItem(item);
    setItemType(item.itemType);
    setTitle(item.title);
    setSelectedLinkId(item.linkId || '');
    setSelectedPlanId(item.planId || '');
    setScheduledDate(item.scheduledDate);
    setScheduledTime(item.scheduledTime || '');
    setNotes(item.notes || '');
    setNotifyResident(item.notifyResident);
    setStatus(item.status);
    setIsModalOpen(true);
  };

  const handleSaveAgendaItem = async (e: React.FormEvent) => {
    e.preventDefault();
    const link = activeLinks.find((l) => l.linkId === selectedLinkId);
    setSaving(true);
    try {
      const saved = await saveGymProfessionalAgendaItemInFirestore(
        {
          agendaId: editingItem?.agendaId,
          tenantId,
          professionalUserId,
          professionalName,
          residentUserId: link?.residentUserId,
          residentName: link?.residentName,
          linkId: link?.linkId,
          planId: selectedPlanId || undefined,
          itemType,
          title,
          scheduledDate,
          scheduledTime: scheduledTime || undefined,
          notes: notes || undefined,
          notifyResident: Boolean(notifyResident && link),
          status,
        },
        Boolean(editingItem),
      );

      if (saved.notifyResident && link && onNotifyStudent && !editingItem) {
        await onNotifyStudent(
          link.residentUserId,
          `Compromisso de acompanhamento: ${saved.title}`,
          `${professionalName} agendou ${GYM_AGENDA_ITEM_TYPE_LABELS[saved.itemType]} para ${saved.scheduledDate}${saved.scheduledTime ? ` às ${saved.scheduledTime}` : ''}.`,
        );
      }

      setIsModalOpen(false);
      await onAgendaChanged();
      onFeedback({
        type: 'success',
        text: editingItem
          ? `Compromisso "${saved.title}" atualizado na sua agenda privada.`
          : `Compromisso "${saved.title}" registrado${saved.notifyResident ? ' e aluno notificado' : ''}.`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao salvar item na agenda.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleMarkCompleted = async (item: GymProfessionalAgendaItem) => {
    setBusyAgendaId(item.agendaId);
    try {
      await saveGymProfessionalAgendaItemInFirestore(
        {
          agendaId: item.agendaId,
          tenantId: item.tenantId,
          professionalUserId: item.professionalUserId,
          professionalName: item.professionalName,
          residentUserId: item.residentUserId,
          residentName: item.residentName,
          linkId: item.linkId,
          planId: item.planId,
          itemType: item.itemType,
          title: item.title,
          scheduledDate: item.scheduledDate,
          scheduledTime: item.scheduledTime,
          notes: item.notes,
          notifyResident: item.notifyResident,
          status: 'completed',
        },
        true,
      );
      await onAgendaChanged();
      onFeedback({
        type: 'success',
        text: `Compromisso "${item.title}" marcado como concluído.`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao atualizar compromisso.',
      });
    } finally {
      setBusyAgendaId(null);
    }
  };

  const handleDelete = async (item: GymProfessionalAgendaItem) => {
    setBusyAgendaId(item.agendaId);
    try {
      await deleteGymProfessionalAgendaItemInFirestore(tenantId, item.agendaId, item.title);
      await onAgendaChanged();
      onFeedback({
        type: 'success',
        text: `Compromisso "${item.title}" removido da agenda.`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao remover compromisso.',
      });
    } finally {
      setBusyAgendaId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Aviso institucional obrigatório do Complemento §8 */}
      <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3 text-xs text-amber-950">
        <Info className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
        <p className="leading-relaxed font-medium">{GYM_AGENDA_NO_RESERVATION_DISCLAIMER}</p>
      </div>

      <div className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0B3B5A] flex items-center gap-2">
            <CalendarClock className="w-5 h-5 text-[#2F7D24]" />
            <span>Agenda Privada do Personal Trainer ({agendaItems.length})</span>
          </h2>
          <p className="text-xs text-[#0B3B5A]/70 mt-1">
            Organize atendimentos, revisões de treino, atualizações de fichas, acompanhamentos
            presenciais e lembretes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as 'all' | GymAgendaItemType)}
            aria-label="Filtrar tipo de compromisso"
            className="px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-xs sm:text-sm bg-white"
          >
            <option value="all">Todos os tipos</option>
            <option value="atendimento">Atendimentos</option>
            <option value="revisao_treino">Revisões de treino</option>
            <option value="atualizacao_ficha">Atualizações de fichas</option>
            <option value="acompanhamento_presencial">Acompanhamentos presenciais</option>
            <option value="lembrete">Lembretes personalizados</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | GymAgendaItemStatus)}
            aria-label="Filtrar status de compromisso"
            className="px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-xs sm:text-sm bg-white"
          >
            <option value="all">Todos os status</option>
            <option value="scheduled">Agendados</option>
            <option value="completed">Concluídos</option>
            <option value="cancelled">Cancelados</option>
          </select>

          <button
            type="button"
            onClick={openNewAgendaModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B3B5A] text-white text-xs sm:text-sm font-semibold hover:bg-[#134E73]"
          >
            <Plus className="w-4 h-4" />
            <span>Novo Compromisso</span>
          </button>
        </div>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#2F7D24]" />
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-10 text-center space-y-3">
          <CalendarClock className="w-8 h-8 text-[#0B3B5A]/35 mx-auto" />
          <p className="text-sm font-bold text-[#0B3B5A]">
            Nenhum compromisso registrado na sua agenda privada
          </p>
          <button
            type="button"
            onClick={openNewAgendaModal}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#2F7D24] text-white text-xs font-semibold hover:bg-[#1A5F86]"
          >
            <Plus className="w-4 h-4" />
            <span>Adicionar Primeiro Compromisso</span>
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((item) => (
            <article
              key={item.agendaId}
              className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="px-2.5 py-0.5 rounded bg-[#0B3B5A] text-[#8BC34A] text-xs font-mono font-bold tabular-nums">
                    {item.scheduledDate}
                    {item.scheduledTime ? ` · ${item.scheduledTime}` : ''}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold border border-[#0B3B5A]/15">
                    {GYM_AGENDA_ITEM_TYPE_LABELS[item.itemType]}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded text-xs font-semibold ${
                      item.status === 'completed'
                        ? 'bg-emerald-50 text-emerald-800'
                        : item.status === 'cancelled'
                          ? 'bg-red-50 text-red-800'
                          : 'bg-amber-50 text-amber-900'
                    }`}
                  >
                    {GYM_AGENDA_ITEM_STATUS_LABELS[item.status]}
                  </span>
                  {item.notifyResident && item.residentName && (
                    <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#2F7D24]">
                      <Bell className="w-3 h-3" />
                      Visível para {item.residentName}
                    </span>
                  )}
                </div>

                <h3 className="text-sm sm:text-base font-bold text-[#0B3B5A]">{item.title}</h3>
                {item.residentName && (
                  <p className="text-xs text-[#0B3B5A]/75">
                    <span className="font-semibold">Aluno vinculado:</span> {item.residentName}
                  </p>
                )}
                {item.notes && <p className="text-xs text-[#0B3B5A]/70">{item.notes}</p>}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {item.status === 'scheduled' && (
                  <button
                    type="button"
                    disabled={busyAgendaId === item.agendaId}
                    onClick={() => void handleMarkCompleted(item)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Concluir</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => openEditAgendaModal(item)}
                  className="p-2 rounded-xl border border-[#0B3B5A]/20 text-[#0B3B5A] hover:bg-[#F1F6F6]"
                  title="Editar compromisso"
                >
                  <Edit3 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={busyAgendaId === item.agendaId}
                  onClick={() => void handleDelete(item)}
                  className="p-2 rounded-xl border border-red-200 text-red-700 hover:bg-red-50"
                  title="Remover compromisso"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Modal de criação / edição de item na agenda */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/55 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-3 border-b border-[#0B3B5A]/10 pb-3">
              <div>
                <h3 className="text-base font-bold text-[#0B3B5A]">
                  {editingItem ? 'Editar Compromisso na Agenda' : 'Novo Compromisso na Agenda'}
                </h3>
                <p className="text-xs text-[#0B3B5A]/70">
                  Organização privada (não representa reserva física da academia).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 text-[#0B3B5A]/60 hover:text-[#0B3B5A]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveAgendaItem} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                    Tipo de compromisso *
                  </label>
                  <select
                    value={itemType}
                    onChange={(e) => setItemType(e.target.value as GymAgendaItemType)}
                    className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-xs sm:text-sm bg-white"
                  >
                    <option value="atendimento">Atendimento</option>
                    <option value="revisao_treino">Revisão de treino</option>
                    <option value="atualizacao_ficha">Data de atualização de ficha</option>
                    <option value="acompanhamento_presencial">Acompanhamento presencial</option>
                    <option value="lembrete">Lembrete personalizado</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                    Status
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as GymAgendaItemStatus)}
                    className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-xs sm:text-sm bg-white"
                  >
                    <option value="scheduled">Agendado</option>
                    <option value="completed">Concluído</option>
                    <option value="cancelled">Cancelado</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Título do compromisso *
                </label>
                <input
                  type="text"
                  required
                  maxLength={160}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex.: Revisão mensal da Ficha A e ajuste de cargas"
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                    Data *
                  </label>
                  <input
                    type="date"
                    required
                    value={scheduledDate}
                    onChange={(e) => setScheduledDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                    Horário (opcional)
                  </label>
                  <input
                    type="time"
                    value={scheduledTime}
                    onChange={(e) => setScheduledTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                    Aluno vinculado (opcional)
                  </label>
                  <select
                    value={selectedLinkId}
                    onChange={(e) => {
                      setSelectedLinkId(e.target.value);
                      setSelectedPlanId('');
                    }}
                    className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-xs sm:text-sm bg-white"
                  >
                    <option value="">Sem vínculo com aluno específico</option>
                    {activeLinks.map((l) => (
                      <option key={l.linkId} value={l.linkId}>
                        {l.residentName}
                      </option>
                    ))}
                  </select>
                </div>

                {selectedLinkId && studentPlans.length > 0 && (
                  <div>
                    <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                      Ficha relacionada (opcional)
                    </label>
                    <select
                      value={selectedPlanId}
                      onChange={(e) => setSelectedPlanId(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-xs sm:text-sm bg-white"
                    >
                      <option value="">Nenhuma ficha específica</option>
                      {studentPlans.map((p) => (
                        <option key={p.planId} value={p.planId}>
                          {p.title} (v{p.versionNumber})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Observações privadas
                </label>
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                />
              </div>

              {selectedLinkId && (
                <label className="flex items-center gap-2 text-xs text-[#0B3B5A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={notifyResident}
                    onChange={(e) => setNotifyResident(e.target.checked)}
                    className="rounded border-[#0B3B5A]/30 text-[#2F7D24]"
                  />
                  <span>
                    Enviar notificação ao aluno vinculado sobre este compromisso de acompanhamento.
                  </span>
                </label>
              )}

              <div className="flex justify-end gap-2 pt-2 border-t border-[#0B3B5A]/10">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#0B3B5A]/20 text-xs font-semibold"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-[#0B3B5A] text-white text-xs font-semibold hover:bg-[#134E73] disabled:opacity-60"
                >
                  {saving ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Save className="w-4 h-4" />
                  )}
                  <span>Salvar Compromisso</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
