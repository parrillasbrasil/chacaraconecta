/**
 * CHÁCARA CONECTA — GESTÃO DE PARTICIPAÇÃO, RSVP E SUGESTÕES (CICLO C08)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Consolida duas frentes operacionais sem ranking público de moradores (Seção 15 e 22):
 * 1. Confirmações de Presença (RSVP): estimativa de público, composição (adultos/crianças/convidados),
 *    observações operacionais e exportação CSV Zero-PII.
 * 2. Ouvidoria & Sugestões Comunitárias: triagem por status, resposta oficial e arquivamento.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Download,
  Lock,
  MessageSquare,
  RefreshCw,
  Send,
  ShieldCheck,
  Trash2,
  Users,
} from 'lucide-react';
import {
  canApproveResidents,
  canManageParticipation,
  ROLE_LABELS,
  SuggestionStatus,
} from '../../domain/models';
import { useTenant } from '../../context/TenantContext';
import {
  buildAttendanceCsv,
  computeEventAttendanceSummary,
} from '../../services/participationService';

const SUGGESTION_STATUS_LABELS: Record<SuggestionStatus, string> = {
  submitted: 'Recebida',
  in_review: 'Em análise',
  answered: 'Respondida',
  archived: 'Arquivada',
};

export const AdminParticipationManager: React.FC = () => {
  const {
    activeTenant,
    activeRole,
    firebaseUser,
    events,
    eventConfirmationsByEventId,
    loadEventConfirmations,
    adminSuggestions,
    refreshAdminSuggestions,
    replyToSuggestion,
    removeSuggestion,
  } = useTenant();

  const [subTab, setSubTab] = useState<'rsvp' | 'suggestions'>('rsvp');
  const [selectedEventId, setSelectedEventId] = useState<string>(events[0]?.eventId || '');
  const [statusFilter, setStatusFilter] = useState<'all' | SuggestionStatus>('all');

  const [syncing, setSyncing] = useState(false);
  const [busySuggestionId, setBusySuggestionId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [statusDrafts, setStatusDrafts] = useState<Record<string, SuggestionStatus>>({});
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const canManage = canManageParticipation(activeRole);
  const canDelete = canApproveResidents(activeRole);

  const selectedEvent = useMemo(
    () => events.find((e) => e.eventId === selectedEventId) || events[0] || null,
    [events, selectedEventId],
  );

  useEffect(() => {
    if (selectedEvent) {
      setSelectedEventId(selectedEvent.eventId);
      void loadEventConfirmations(selectedEvent.eventId, selectedEvent.isDemoData);
    }
  }, [loadEventConfirmations, selectedEvent]);

  const confirmations = selectedEvent
    ? eventConfirmationsByEventId[selectedEvent.eventId] || []
    : [];

  const summary = useMemo(
    () =>
      selectedEvent
        ? computeEventAttendanceSummary(selectedEvent, confirmations)
        : {
            eventId: '',
            confirmedRecordsCount: 0,
            cancelledRecordsCount: 0,
            adultsTotal: 0,
            childrenTotal: 0,
            guestsTotal: 0,
            totalPeople: 0,
            estimatedAudience: 0,
            occupancyPercent: 0,
          },
    [selectedEvent, confirmations],
  );

  const filteredSuggestions = useMemo(() => {
    return adminSuggestions.filter((s) =>
      statusFilter === 'all' ? true : s.status === statusFilter,
    );
  }, [adminSuggestions, statusFilter]);

  const pendingSuggestionsCount = adminSuggestions.filter(
    (s) => s.status === 'submitted' || s.status === 'in_review',
  ).length;
  const answeredSuggestionsCount = adminSuggestions.filter((s) => s.status === 'answered').length;
  const archivedSuggestionsCount = adminSuggestions.filter((s) => s.status === 'archived').length;

  const handleSync = async () => {
    setSyncing(true);
    setBanner(null);
    try {
      if (selectedEvent) {
        await loadEventConfirmations(selectedEvent.eventId, selectedEvent.isDemoData);
      }
      await refreshAdminSuggestions();
      setBanner({
        type: 'success',
        message: 'Dados de participação comunitária sincronizados com o Cloud Firestore.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const handleExportCsv = () => {
    if (!selectedEvent) return;
    const csv = buildAttendanceCsv(selectedEvent.title, confirmations);
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `rsvp-${selectedEvent.eventId}-zero-pii.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setBanner({
      type: 'success',
      message: 'Relatório operacional CSV (Zero PII) gerado para planejamento de público.',
    });
  };

  const handleReplySubmit = async (suggestionId: string, isDemoData?: boolean) => {
    const current = adminSuggestions.find((s) => s.suggestionId === suggestionId);
    if (!current) return;
    setBusySuggestionId(suggestionId);
    setBanner(null);
    try {
      const nextStatus = statusDrafts[suggestionId] || (current.status === 'submitted' ? 'answered' : current.status);
      const replyText = replyDrafts[suggestionId] ?? current.adminReply ?? '';
      const res = await replyToSuggestion(
        {
          suggestionId,
          tenantId: activeTenant.tenantId,
          status: nextStatus,
          adminReply: replyText,
          repliedByName: firebaseUser?.displayName || ROLE_LABELS[activeRole],
        },
        isDemoData,
      );
      setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
    } finally {
      setBusySuggestionId(null);
    }
  };

  const handleDeleteSuggestion = async (suggestionId: string, isDemoData?: boolean) => {
    setBusySuggestionId(suggestionId);
    setBanner(null);
    try {
      const res = await removeSuggestion(suggestionId, isDemoData);
      setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
      setConfirmDeleteId(null);
    } finally {
      setBusySuggestionId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Seletor de Sub-aba */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1.5 bg-white border border-[#143D30]/10 p-1.5 rounded-2xl">
          <button
            type="button"
            onClick={() => setSubTab('rsvp')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              subTab === 'rsvp'
                ? 'bg-[#143D30] text-[#F5F2E9]'
                : 'text-[#242424]/75 hover:text-[#143D30]'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>Confirmações de Presença (RSVP)</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('suggestions')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              subTab === 'suggestions'
                ? 'bg-[#143D30] text-[#F5F2E9]'
                : 'text-[#242424]/75 hover:text-[#143D30]'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span>Ouvidoria & Sugestões ({adminSuggestions.length})</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => void handleSync()}
          className="px-3.5 py-2 rounded-xl bg-white border border-[#143D30]/15 text-xs font-semibold text-[#143D30] hover:bg-[#F5F2E9] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
          <span>Sincronizar</span>
        </button>
      </div>

      {!canManage && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 flex items-start gap-3">
          <Lock className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
          <div>
            <strong>Modo Somente Leitura:</strong> Apenas o perfil <strong>Gestor geral</strong> pode responder ou gerenciar sugestões e confirmações operacionais.
          </div>
        </div>
      )}

      <div className="rounded-2xl bg-[#143D30]/5 border border-[#143D30]/15 p-3.5 text-xs text-[#143D30] flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-[#39775B] shrink-0 mt-0.5" />
        <span>
          <strong>Governança Comunitária & LGPD:</strong> As confirmações servem exclusivamente para dimensionamento de público e estrutura dos eventos. Nenhum ranking público de moradores ou dado sensível (telefone/e-mail/endereço) é exportado.
        </span>
      </div>

      {banner && (
        <div
          className={`rounded-2xl p-4 text-xs flex items-start gap-2.5 border ${
            banner.type === 'success'
              ? 'bg-[#143D30]/10 border-[#143D30]/25 text-[#143D30]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#39775B] shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      {/* =====================================================================
          SUB-ABA 1: CONFIRMAÇÕES DE PRESENÇA & ESTIMATIVA DE PÚBLICO
          ===================================================================== */}
      {subTab === 'rsvp' && (
        <div className="space-y-5">
          <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <label className="text-xs font-semibold text-[#143D30]">Evento:</label>
              <select
                value={selectedEvent?.eventId || ''}
                onChange={(e) => setSelectedEventId(e.target.value)}
                className="rounded-xl border border-[#143D30]/20 bg-[#F5F2E9] px-3.5 py-2 text-xs font-medium text-[#143D30]"
              >
                {events.map((evt) => (
                  <option key={evt.eventId} value={evt.eventId}>
                    {evt.title} ({evt.startDate})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={handleExportCsv}
              disabled={!selectedEvent}
              className="px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
            >
              <Download className="w-4 h-4 text-[#C8AD77]" />
              <span>Exportar CSV (Zero PII)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
              <div className="text-xs text-[#242424]/65">Total Confirmado</div>
              <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
                {summary.totalPeople} pessoas
              </div>
              <div className="text-[11px] text-[#39775B]">
                Soma de adultos, crianças e convidados
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
              <div className="text-xs text-[#242424]/65">Composição do Público</div>
              <div className="font-mono text-lg font-semibold text-[#143D30] tabular-nums">
                {summary.adultsTotal} ad · {summary.childrenTotal} cr · {summary.guestsTotal} conv
              </div>
              <div className="text-[11px] text-[#242424]/60">
                Apoio para espaço kids e alimentação
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
              <div className="text-xs text-[#242424]/65">Ocupação vs Estimativa</div>
              <div className="font-mono text-2xl font-semibold text-[#39775B] tabular-nums">
                {summary.occupancyPercent}%
              </div>
              <div className="text-[11px] text-[#242424]/60">
                Meta estimada: {summary.estimatedAudience} pessoas
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
              <div className="text-xs text-[#242424]/65">Registros RSVP</div>
              <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
                {summary.confirmedRecordsCount} / {summary.cancelledRecordsCount}
              </div>
              <div className="text-[11px] text-[#242424]/60">Confirmados / Cancelados</div>
            </div>
          </div>

          {/* Barra de Ocupação */}
          <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-2">
            <div className="flex items-center justify-between text-xs font-semibold text-[#143D30]">
              <span>Progresso de Público Confirmado</span>
              <span className="font-mono tabular-nums">
                {summary.totalPeople} / {summary.estimatedAudience || '—'}
              </span>
            </div>
            <div className="w-full h-3 rounded-full bg-[#F5F2E9] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#39775B] transition-all"
                style={{ width: `${Math.min(100, summary.occupancyPercent)}%` }}
              />
            </div>
          </div>

          {/* Tabela Operacional Zero-PII */}
          <div className="rounded-3xl bg-white border border-[#143D30]/10 overflow-hidden">
            <div className="px-5 py-4 border-b border-[#143D30]/10 flex items-center justify-between">
              <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
                Lista Operacional de Confirmações ({confirmations.length})
              </h3>
              <span className="text-[11px] font-mono text-[#39775B]">Zero PII · Sem Ranking</span>
            </div>

            {confirmations.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#242424]/70">
                Ainda não há confirmações registradas para este evento.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-[#F5F2E9] text-[#143D30] font-semibold">
                    <tr>
                      <th className="px-4 py-3">Participante</th>
                      <th className="px-4 py-3 text-center">Adultos</th>
                      <th className="px-4 py-3 text-center">Crianças</th>
                      <th className="px-4 py-3 text-center">Convidados</th>
                      <th className="px-4 py-3 text-center">Total</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Observações Operacionais</th>
                      <th className="px-4 py-3">Data</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#143D30]/10">
                    {confirmations.map((c) => {
                      const rowTotal =
                        c.status === 'confirmed'
                          ? c.adultsCount + c.childrenCount + c.guestsCount
                          : 0;
                      return (
                        <tr key={c.confirmationId} className="hover:bg-[#F5F2E9]/40">
                          <td className="px-4 py-3 font-medium text-[#143D30]">
                            {c.displayName || 'Morador Confirmado'}
                          </td>
                          <td className="px-4 py-3 text-center font-mono tabular-nums">
                            {c.adultsCount}
                          </td>
                          <td className="px-4 py-3 text-center font-mono tabular-nums">
                            {c.childrenCount}
                          </td>
                          <td className="px-4 py-3 text-center font-mono tabular-nums">
                            {c.guestsCount}
                          </td>
                          <td className="px-4 py-3 text-center font-mono font-semibold text-[#143D30] tabular-nums">
                            {rowTotal}
                          </td>
                          <td className="px-4 py-3">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                                c.status === 'confirmed'
                                  ? 'bg-[#39775B]/15 text-[#143D30]'
                                  : 'bg-red-50 text-red-700'
                              }`}
                            >
                              {c.status === 'confirmed' ? 'Confirmado' : 'Cancelado'}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-[#242424]/75 max-w-xs">
                            {c.notes || '—'}
                          </td>
                          <td className="px-4 py-3 font-mono text-[11px] text-[#242424]/65">
                            {c.confirmedAt}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-ABA 2: OUVIDORIA & SUGESTÕES COMUNITÁRIAS
          ===================================================================== */}
      {subTab === 'suggestions' && (
        <div className="space-y-5">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
              <div className="text-xs text-[#242424]/65">Total de Sugestões</div>
              <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
                {adminSuggestions.length}
              </div>
            </div>
            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
              <div className="text-xs text-[#242424]/65">Aguardando Resposta</div>
              <div className="font-mono text-2xl font-semibold text-amber-700 tabular-nums">
                {pendingSuggestionsCount}
              </div>
            </div>
            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
              <div className="text-xs text-[#242424]/65">Respondidas</div>
              <div className="font-mono text-2xl font-semibold text-[#39775B] tabular-nums">
                {answeredSuggestionsCount}
              </div>
            </div>
            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
              <div className="text-xs text-[#242424]/65">Arquivadas</div>
              <div className="font-mono text-2xl font-semibold text-[#242424]/70 tabular-nums">
                {archivedSuggestionsCount}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: `Todas (${adminSuggestions.length})` },
                { id: 'submitted', label: 'Recebidas' },
                { id: 'in_review', label: 'Em análise' },
                { id: 'answered', label: 'Respondidas' },
                { id: 'archived', label: 'Arquivadas' },
              ] as const
            ).map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setStatusFilter(st.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer ${
                  statusFilter === st.id
                    ? 'bg-[#143D30] text-[#F5F2E9]'
                    : 'bg-white border border-[#143D30]/10 text-[#242424]/75'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {filteredSuggestions.length === 0 ? (
            <div className="rounded-3xl bg-white border border-[#143D30]/10 p-10 text-center text-xs text-[#242424]/70">
              Nenhuma sugestão encontrada para o filtro selecionado.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredSuggestions.map((s) => {
                const isArchived = s.status === 'archived';
                const draftReply = replyDrafts[s.suggestionId] ?? s.adminReply ?? '';
                const draftStatus =
                  statusDrafts[s.suggestionId] ||
                  (s.status === 'submitted' ? 'answered' : s.status);
                const isBusy = busySuggestionId === s.suggestionId;

                return (
                  <div
                    key={s.suggestionId}
                    className="rounded-3xl bg-white border border-[#143D30]/10 p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs">
                          <span className="px-2.5 py-0.5 rounded-lg bg-[#143D30]/10 text-[#143D30] font-semibold">
                            {s.category}
                          </span>
                          <span className="font-semibold text-[#143D30]">
                            {s.authorDisplayName || 'Morador'}
                          </span>
                          <span className="text-[#242424]/55 font-mono text-[11px]">
                            · {s.createdAtLabel}
                          </span>
                        </div>
                        <p className="text-sm text-[#242424] leading-relaxed">{s.message}</p>
                      </div>

                      <div className="flex items-center gap-2">
                        <span
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold ${
                            s.status === 'answered'
                              ? 'bg-[#39775B] text-white'
                              : s.status === 'archived'
                                ? 'bg-zinc-200 text-zinc-700'
                                : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {SUGGESTION_STATUS_LABELS[s.status]}
                        </span>

                        {canDelete &&
                          (confirmDeleteId === s.suggestionId ? (
                            <div className="inline-flex items-center gap-1 text-[11px]">
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() =>
                                  void handleDeleteSuggestion(s.suggestionId, s.isDemoData)
                                }
                                className="px-2.5 py-1 rounded-lg bg-red-700 text-white font-semibold cursor-pointer"
                              >
                                Confirmar
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded-lg bg-[#F5F2E9] cursor-pointer"
                              >
                                Cancelar
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(s.suggestionId)}
                              className="p-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 cursor-pointer"
                              title="Excluir sugestão"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          ))}
                      </div>
                    </div>

                    {s.adminReply && (
                      <div className="rounded-2xl bg-[#F5F2E9] border border-[#143D30]/10 p-3.5 text-xs space-y-1">
                        <div className="font-semibold text-[#143D30]">
                          Resposta Oficial ({s.repliedByName || 'Gestor geral'}):
                        </div>
                        <p className="text-[#242424]/85">{s.adminReply}</p>
                      </div>
                    )}

                    {canManage && !isArchived && (
                      <div className="pt-2 border-t border-[#143D30]/10 space-y-2.5 text-xs">
                        <textarea
                          rows={2}
                          maxLength={1000}
                          value={draftReply}
                          onChange={(e) =>
                            setReplyDrafts((prev) => ({
                              ...prev,
                              [s.suggestionId]: e.target.value,
                            }))
                          }
                          placeholder="Escreva a resposta oficial para o morador..."
                          className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/70 px-3.5 py-2 text-[#242424]"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <select
                            value={draftStatus}
                            onChange={(e) =>
                              setStatusDrafts((prev) => ({
                                ...prev,
                                [s.suggestionId]: e.target.value as SuggestionStatus,
                              }))
                            }
                            className="rounded-xl border border-[#143D30]/20 bg-[#F5F2E9] px-3 py-1.5 text-xs text-[#143D30]"
                          >
                            <option value="in_review">Marcar Em análise</option>
                            <option value="answered">Marcar Respondida</option>
                            <option value="archived">Arquivar</option>
                          </select>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleReplySubmit(s.suggestionId, s.isDemoData)}
                            className="px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Send className="w-3.5 h-3.5 text-[#C8AD77]" />
                            <span>{isBusy ? 'Salvando...' : 'Salvar Resposta'}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
