/**
 * CHÁCARA CONECTA — PORTAL DO PERSONAL TRAINER: COMUNICAÇÃO PRIVADA VINCULADA ÀS FICHAS (CICLO C24)
 * Complemento §9 | Desenvolvido por MODTRAX | Versão 1.3.0
 *
 * Funcionalidades:
 * - Mensagens privadas vinculadas às fichas de treino (/tenants/{tenantId}/gymWorkoutMessages).
 * - Acessíveis exclusivamente pelo aluno e pelo profissional autorizados (Master não acessa).
 * - O profissional pode responder, marcar como resolvido e abrir diretamente a prescrição para atualização.
 * - Aviso obrigatório: não constitui canal de atendimento médico, clínico ou emergencial.
 */

import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Edit3,
  Info,
  Loader2,
  MessageSquare,
  Send,
} from 'lucide-react';
import {
  GYM_COMMUNICATION_NON_MEDICAL_DISCLAIMER,
  GYM_WORKOUT_MESSAGE_CATEGORY_LABELS,
  GymWorkoutMessage,
  GymWorkoutPlan,
} from '../../domain/models';
import {
  sendGymWorkoutMessageInFirestore,
  updateGymWorkoutMessageStatusInFirestore,
} from '../../services/gymWorkoutService';

interface PersonalTrainerMessagesTabProps {
  tenantId: string;
  professionalUserId: string;
  professionalName: string;
  messages: GymWorkoutMessage[];
  plans: GymWorkoutPlan[];
  loading: boolean;
  onMessagesChanged: () => Promise<void>;
  onJumpToUpdatePlan: (plan: GymWorkoutPlan) => void;
  onFeedback: (fb: { type: 'success' | 'error'; text: string }) => void;
  onNotifyStudent?: (residentUserId: string, title: string, body: string) => Promise<void>;
}

export const PersonalTrainerMessagesTab: React.FC<PersonalTrainerMessagesTabProps> = ({
  tenantId,
  professionalUserId,
  professionalName,
  messages,
  plans,
  loading,
  onMessagesChanged,
  onJumpToUpdatePlan,
  onFeedback,
  onNotifyStudent,
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | 'open' | 'resolved'>('all');
  const [replyTextByPlanId, setReplyTextByPlanId] = useState<Record<string, string>>({});
  const [sendingPlanId, setSendingPlanId] = useState<string | null>(null);
  const [updatingMsgId, setUpdatingMsgId] = useState<string | null>(null);

  const planById = useMemo(() => {
    const map = new Map<string, GymWorkoutPlan>();
    for (const p of plans) {
      map.set(p.planId, p);
    }
    return map;
  }, [plans]);

  const groupedByPlan = useMemo(() => {
    const filtered = messages.filter((m) => {
      if (statusFilter !== 'all' && m.status !== statusFilter) return false;
      return true;
    });

    const groups = new Map<
      string,
      {
        planId: string;
        planTitle: string;
        planVersion: number;
        linkId: string;
        residentUserId: string;
        residentName: string;
        items: GymWorkoutMessage[];
      }
    >();

    for (const msg of filtered) {
      const existing = groups.get(msg.planId);
      if (existing) {
        existing.items.push(msg);
      } else {
        groups.set(msg.planId, {
          planId: msg.planId,
          planTitle: msg.planTitle,
          planVersion: msg.planVersion,
          linkId: msg.linkId,
          residentUserId: msg.residentUserId,
          residentName: msg.residentName,
          items: [msg],
        });
      }
    }

    return Array.from(groups.values());
  }, [messages, statusFilter]);

  const handleSendReply = async (group: {
    planId: string;
    planTitle: string;
    planVersion: number;
    linkId: string;
    residentUserId: string;
    residentName: string;
  }) => {
    const text = (replyTextByPlanId[group.planId] || '').trim();
    if (!text) return;
    setSendingPlanId(group.planId);
    try {
      await sendGymWorkoutMessageInFirestore({
        tenantId,
        planId: group.planId,
        planTitle: group.planTitle,
        planVersion: group.planVersion,
        linkId: group.linkId,
        residentUserId: group.residentUserId,
        residentName: group.residentName,
        professionalUserId,
        professionalName,
        senderRole: 'professional',
        category: 'resposta_profissional',
        messageText: text,
      });

      if (onNotifyStudent) {
        await onNotifyStudent(
          group.residentUserId,
          `Nova resposta na ficha "${group.planTitle}"`,
          `${professionalName} respondeu sua mensagem sobre a ficha "${group.planTitle}".`,
        );
      }

      setReplyTextByPlanId((prev) => ({ ...prev, [group.planId]: '' }));
      await onMessagesChanged();
      onFeedback({
        type: 'success',
        text: `Resposta enviada de forma privada para ${group.residentName}.`,
      });
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao enviar resposta.',
      });
    } finally {
      setSendingPlanId(null);
    }
  };

  const handleToggleStatus = async (msg: GymWorkoutMessage) => {
    const nextStatus = msg.status === 'open' ? 'resolved' : 'open';
    setUpdatingMsgId(msg.messageId);
    try {
      await updateGymWorkoutMessageStatusInFirestore(tenantId, msg.messageId, nextStatus);
      await onMessagesChanged();
    } catch (err) {
      onFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao atualizar status da mensagem.',
      });
    } finally {
      setUpdatingMsgId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* Aviso institucional obrigatório do Complemento §9 */}
      <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex items-start gap-3 text-xs text-amber-950">
        <Info className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
        <p className="leading-relaxed font-medium">{GYM_COMMUNICATION_NON_MEDICAL_DISCLAIMER}</p>
      </div>

      <div className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-[#0B3B5A] flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-[#2F7D24]" />
            <span>Comunicação Privada Vinculada às Fichas ({messages.length})</span>
          </h2>
          <p className="text-xs text-[#0B3B5A]/70 mt-1">
            Acompanhe dúvidas sobre exercícios, observações de execução, solicitações de revisão ou
            substituição enviadas pelos seus alunos vinculados.
          </p>
        </div>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value as 'all' | 'open' | 'resolved')}
          aria-label="Filtrar mensagens por status"
          className="px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-xs sm:text-sm bg-white"
        >
          <option value="all">Todas as mensagens</option>
          <option value="open">Pendentes / Em aberto</option>
          <option value="resolved">Resolvidas</option>
        </select>
      </div>

      {loading ? (
        <div className="py-12 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[#2F7D24]" />
        </div>
      ) : groupedByPlan.length === 0 ? (
        <div className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-10 text-center space-y-2">
          <MessageSquare className="w-8 h-8 text-[#0B3B5A]/35 mx-auto" />
          <p className="text-sm font-bold text-[#0B3B5A]">
            Nenhuma mensagem vinculada às fichas no momento
          </p>
          <p className="text-xs text-[#0B3B5A]/65 max-w-md mx-auto">
            Quando um aluno vinculado registrar uma dúvida ou solicitar revisão em uma ficha
            prescrita, a conversa privada aparecerá aqui.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {groupedByPlan.map((group) => {
            const matchedPlan = planById.get(group.planId);
            return (
              <section
                key={group.planId}
                className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#0B3B5A]/10 pb-3">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-base font-bold text-[#0B3B5A]">{group.planTitle}</h3>
                      <span className="px-2 py-0.5 rounded bg-[#F1F6F6] text-xs font-mono font-bold text-[#0B3B5A]">
                        v{group.planVersion}
                      </span>
                    </div>
                    <p className="text-xs text-[#0B3B5A]/75 mt-0.5">
                      Aluno: <strong>{group.residentName}</strong> · Conversa privada bilateral
                    </p>
                  </div>

                  {matchedPlan && (
                    <button
                      type="button"
                      onClick={() => onJumpToUpdatePlan(matchedPlan)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0B3B5A] text-white text-xs font-semibold hover:bg-[#134E73]"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Atualizar Prescrição da Ficha</span>
                    </button>
                  )}
                </div>

                {/* Thread de mensagens */}
                <div className="space-y-2.5">
                  {group.items
                    .slice()
                    .reverse()
                    .map((msg) => {
                      const isProf = msg.senderRole === 'professional';
                      return (
                        <div
                          key={msg.messageId}
                          className={`rounded-xl p-3.5 text-xs space-y-1.5 border ${
                            isProf
                              ? 'bg-[#0B3B5A]/5 border-[#0B3B5A]/15 ml-4 sm:ml-10'
                              : 'bg-[#F1F6F6] border-[#0B3B5A]/15 mr-4 sm:mr-10'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-[#0B3B5A]">{msg.senderName}</span>
                              <span className="px-2 py-0.5 rounded bg-white border border-[#0B3B5A]/15 text-[11px] font-semibold text-[#2F7D24]">
                                {GYM_WORKOUT_MESSAGE_CATEGORY_LABELS[msg.category]}
                              </span>
                              {msg.exerciseName && (
                                <span className="text-[11px] text-[#0B3B5A]/75 font-semibold">
                                  · Exercício: {msg.exerciseName}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-2">
                              {msg.createdAtIso && (
                                <span className="text-[11px] text-[#0B3B5A]/55 tabular-nums">
                                  {new Date(msg.createdAtIso).toLocaleString('pt-BR')}
                                </span>
                              )}
                              {!isProf && (
                                <button
                                  type="button"
                                  disabled={updatingMsgId === msg.messageId}
                                  onClick={() => void handleToggleStatus(msg)}
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-semibold border ${
                                    msg.status === 'resolved'
                                      ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                                      : 'bg-amber-50 text-amber-900 border-amber-200'
                                  }`}
                                >
                                  <CheckCircle2 className="w-3 h-3" />
                                  <span>
                                    {msg.status === 'resolved' ? 'Resolvido' : 'Marcar resolvido'}
                                  </span>
                                </button>
                              )}
                            </div>
                          </div>

                          <p className="text-xs text-[#0B3B5A] leading-relaxed">
                            {msg.messageText}
                          </p>
                        </div>
                      );
                    })}
                </div>

                {/* Formulário de resposta do profissional */}
                <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-[#0B3B5A]/10">
                  <input
                    type="text"
                    maxLength={1200}
                    value={replyTextByPlanId[group.planId] || ''}
                    onChange={(e) =>
                      setReplyTextByPlanId((prev) => ({
                        ...prev,
                        [group.planId]: e.target.value,
                      }))
                    }
                    placeholder={`Responder de forma privada para ${group.residentName}...`}
                    className="flex-1 px-3.5 py-2 rounded-xl border border-[#0B3B5A]/20 text-xs sm:text-sm"
                  />
                  <button
                    type="button"
                    disabled={
                      sendingPlanId === group.planId ||
                      !(replyTextByPlanId[group.planId] || '').trim()
                    }
                    onClick={() => void handleSendReply(group)}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#2F7D24] text-white text-xs font-semibold hover:bg-[#1A5F86] disabled:opacity-50"
                  >
                    {sendingPlanId === group.planId ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Send className="w-3.5 h-3.5" />
                    )}
                    <span>Responder</span>
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
};
