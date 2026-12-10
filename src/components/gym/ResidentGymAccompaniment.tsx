/**
 * CHÁCARA CONECTA — MEU ACOMPANHAMENTO & MODALIDADES A, B, C (CICLO C23.4 & C23.5)
 * Desenvolvido por MODTRAX | Versão 1.2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  Check,
  CheckCircle2,
  History,
  Loader2,
  Save,
  ShieldCheck,
  UserCheck,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import {
  BRAZILIAN_UFS,
  GYM_EXTERNAL_PROFESSIONAL_DISCLAIMER,
  GYM_PROFESSIONAL_LINK_STATUS_LABELS,
  GYM_SELF_GUIDED_TERM_TEXT,
  GYM_TRAINING_MODALITY_LABELS,
  GymProfessionalLink,
  GymTrainingModality,
} from '../../domain/models';

export const ResidentGymAccompaniment: React.FC<{
  onOpenProfessionalsGuide?: () => void;
}> = ({ onOpenProfessionalsGuide }) => {
  const {
    ownGymResidentProfile,
    residentGymLinks,
    saveOwnGymResidentProfile,
    respondToGymLink,
  } = useTenant();

  const [modality, setModality] = useState<GymTrainingModality>('self_guided');
  const [selfGuidedAccepted, setSelfGuidedAccepted] = useState(false);

  // Modalidade B — Profissional externo (declaratório)
  const [externalName, setExternalName] = useState('');
  const [externalCref, setExternalCref] = useState('');
  const [externalCouncil, setExternalCouncil] = useState('');
  const [externalUf, setExternalUf] = useState('SP');
  const [externalContact, setExternalContact] = useState('');
  const [externalStartDate, setExternalStartDate] = useState('');
  const [externalNotes, setExternalNotes] = useState('');

  const [saving, setSaving] = useState(false);
  const [busyLinkId, setBusyLinkId] = useState<string | null>(null);
  const [consentByInviteId, setConsentByInviteId] = useState<Record<string, boolean>>({});
  const [revokingLink, setRevokingLink] = useState<GymProfessionalLink | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (!ownGymResidentProfile) return;
    setModality(ownGymResidentProfile.modality);
    setSelfGuidedAccepted(ownGymResidentProfile.selfGuidedTermAccepted);
    setExternalName(ownGymResidentProfile.externalProfessionalName || '');
    setExternalCref(ownGymResidentProfile.externalCrefNumber || '');
    setExternalCouncil(ownGymResidentProfile.externalRegionalCouncil || '');
    setExternalUf(ownGymResidentProfile.externalCouncilState || 'SP');
    setExternalContact(ownGymResidentProfile.externalContact || '');
    setExternalStartDate(ownGymResidentProfile.externalStartDate || '');
    setExternalNotes(ownGymResidentProfile.externalNotes || '');
  }, [ownGymResidentProfile]);

  const activeLinks = useMemo(
    () =>
      residentGymLinks.filter(
        (l) => l.status === 'active' && l.residentAuthorizedDataShare && l.professionalAccepted,
      ),
    [residentGymLinks],
  );
  const incomingInvites = useMemo(
    () => residentGymLinks.filter((l) => l.status === 'awaiting_acceptance'),
    [residentGymLinks],
  );
  const outgoingRequests = useMemo(
    () => residentGymLinks.filter((l) => l.status === 'requested'),
    [residentGymLinks],
  );
  const historicalLinks = useMemo(
    () =>
      residentGymLinks.filter((l) => ['ended', 'revoked', 'declined'].includes(l.status)),
    [residentGymLinks],
  );

  const handleSaveModality = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSaving(true);
    try {
      const res = await saveOwnGymResidentProfile({
        modality,
        selfGuidedTermAccepted: selfGuidedAccepted,
        externalProfessionalName: externalName,
        externalCrefNumber: externalCref,
        externalRegionalCouncil: externalCouncil,
        externalCouncilState: externalUf,
        externalContact,
        externalStartDate,
        externalNotes,
        activeLinkId: activeLinks[0]?.linkId || '',
        activeProfessionalUserId: activeLinks[0]?.professionalUserId || '',
      });
      setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
    } finally {
      setSaving(false);
    }
  };

  const handleLinkDecision = async (
    link: GymProfessionalLink,
    decision: 'accept' | 'decline' | 'revoke',
    reason?: string,
  ) => {
    setFeedback(null);
    setBusyLinkId(link.linkId);
    try {
      const res = await respondToGymLink({
        link,
        actorRole: 'resident',
        decision,
        reason,
      });
      setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
      if (res.ok && decision === 'revoke') {
        setRevokingLink(null);
        setRevokeReason('');
      }
    } finally {
      setBusyLinkId(null);
    }
  };

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          role="status"
          className={`rounded-xl p-3.5 text-xs font-semibold flex items-start justify-between gap-3 border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-700" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 text-red-700" />
            )}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Convites pendentes enviados por Personal Trainers (destaque prioritário) */}
      {incomingInvites.length > 0 && (
        <section className="bg-white rounded-2xl border-2 border-[#2F7D24] p-5 space-y-4">
          <div>
            <h2 className="text-base font-extrabold text-[#0B3B5A]">
              Convites de acompanhamento recebidos ({incomingInvites.length})
            </h2>
            <p className="text-xs text-[#0B3B5A]/75 mt-0.5">
              Nenhum profissional tem acesso aos seus dados sem sua autorização expressa.
            </p>
          </div>
          <div className="space-y-3">
            {incomingInvites.map((inv) => (
              <div
                key={inv.linkId}
                className="rounded-xl bg-[#F1F6F6] border border-[#0B3B5A]/12 p-4 space-y-3"
              >
                <div>
                  <p className="text-sm font-bold text-[#0B3B5A]">{inv.professionalName}</p>
                  <p className="text-xs font-mono text-[#0B3B5A]/70">{inv.professionalCref}</p>
                  {inv.requestMessage && (
                    <p className="mt-2 text-xs text-[#0B3B5A]/85 bg-white rounded-lg p-2.5 border border-[#0B3B5A]/10">
                      “{inv.requestMessage}”
                    </p>
                  )}
                </div>

                <label className="flex items-start gap-2 text-xs text-[#0B3B5A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(consentByInviteId[inv.linkId])}
                    onChange={(e) =>
                      setConsentByInviteId((prev) => ({
                        ...prev,
                        [inv.linkId]: e.target.checked,
                      }))
                    }
                    className="mt-0.5 rounded border-[#0B3B5A]/30 text-[#2F7D24]"
                  />
                  <span>
                    Autorizo o compartilhamento das minhas informações de treino na Academia
                    Conecta com este profissional verificado. Posso revogar imediatamente a qualquer
                    momento.
                  </span>
                </label>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyLinkId === inv.linkId || !consentByInviteId[inv.linkId]}
                    onClick={() => void handleLinkDecision(inv, 'accept')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73] disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>Aceitar e autorizar acompanhamento</span>
                  </button>
                  <button
                    type="button"
                    disabled={busyLinkId === inv.linkId}
                    onClick={() => void handleLinkDecision(inv, 'decline')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-red-200 text-red-700 text-xs font-bold hover:bg-red-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Recusar convite</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Seleção da Modalidade de Acompanhamento (C23.4 — A, B, C) */}
      <form
        onSubmit={handleSaveModality}
        className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-5 sm:p-6 space-y-5"
      >
        <div>
          <h2 className="text-base sm:text-lg font-extrabold text-[#0B3B5A] flex items-center gap-2">
            <UserCheck className="w-5 h-5 text-[#2F7D24]" />
            <span>Minha Modalidade de Acompanhamento</span>
          </h2>
          <p className="text-xs text-[#0B3B5A]/70 mt-1">
            Informe como você prefere treinar na academia do bairro. Esta configuração é estritamente
            privada da sua conta.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(
            [
              {
                id: 'self_guided' as const,
                badge: 'Modalidade A',
                title: GYM_TRAINING_MODALITY_LABELS.self_guided,
                desc: 'Treino autônomo com aceite obrigatório do termo de ciência e responsabilidade.',
              },
              {
                id: 'external_professional' as const,
                badge: 'Modalidade B',
                title: GYM_TRAINING_MODALITY_LABELS.external_professional,
                desc: 'Registro meramente declaratório do seu profissional externo (sem acesso à plataforma).',
              },
              {
                id: 'community_professional' as const,
                badge: 'Modalidade C',
                title: GYM_TRAINING_MODALITY_LABELS.community_professional,
                desc: 'Acompanhamento bilateral com personal morador aprovado e CREF verificado.',
              },
            ] as const
          ).map((opt) => {
            const selected = modality === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setModality(opt.id)}
                className={`text-left p-4 rounded-2xl border transition ${
                  selected
                    ? 'bg-[#F1F6F6] border-[#0B3B5A] shadow-xs'
                    : 'bg-white border-[#0B3B5A]/15 hover:border-[#2F7D24]'
                }`}
              >
                <p className="text-[11px] font-bold uppercase tracking-wider text-[#2F7D24]">
                  {opt.badge}
                </p>
                <p className="text-sm font-extrabold text-[#0B3B5A] mt-1">{opt.title}</p>
                <p className="text-xs text-[#0B3B5A]/70 mt-1 leading-relaxed">{opt.desc}</p>
              </button>
            );
          })}
        </div>

        {/* Detalhes da Modalidade A */}
        {modality === 'self_guided' && (
          <div className="rounded-2xl bg-[#F1F6F6] border border-[#8BC34A]/50 p-4 space-y-3">
            <div className="flex items-start gap-2 text-xs text-[#0B3B5A]">
              <ShieldCheck className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
              <div className="space-y-1">
                <p className="font-bold">Termo de Ciência e Responsabilidade (Modalidade A)</p>
                <p className="leading-relaxed text-[#0B3B5A]/85">{GYM_SELF_GUIDED_TERM_TEXT}</p>
              </div>
            </div>
            <label className="flex items-start gap-2.5 text-xs font-semibold text-[#0B3B5A] cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={selfGuidedAccepted}
                onChange={(e) => setSelfGuidedAccepted(e.target.checked)}
                className="mt-0.5 rounded border-[#0B3B5A]/30 text-[#2F7D24]"
              />
              <span>
                Li e aceito integralmente o Termo de Ciência e Responsabilidade para treinar por
                conta própria.
              </span>
            </label>
          </div>
        )}

        {/* Detalhes da Modalidade B */}
        {modality === 'external_professional' && (
          <div className="space-y-4">
            <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <p>{GYM_EXTERNAL_PROFESSIONAL_DISCLAIMER}</p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Nome do profissional externo *
                </label>
                <input
                  type="text"
                  required
                  value={externalName}
                  onChange={(e) => setExternalName(e.target.value)}
                  placeholder="Nome completo do profissional"
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  CREF informado (opcional)
                </label>
                <input
                  type="text"
                  value={externalCref}
                  onChange={(e) => setExternalCref(e.target.value)}
                  placeholder="Ex.: 000000-G/SP"
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Conselho Regional (opcional)
                </label>
                <input
                  type="text"
                  value={externalCouncil}
                  onChange={(e) => setExternalCouncil(e.target.value)}
                  placeholder="Ex.: CREF4/SP"
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">UF</label>
                  <select
                    value={externalUf}
                    onChange={(e) => setExternalUf(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm bg-white"
                  >
                    {BRAZILIAN_UFS.map((uf) => (
                      <option key={uf} value={uf}>
                        {uf}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                    Início
                  </label>
                  <input
                    type="date"
                    value={externalStartDate}
                    onChange={(e) => setExternalStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Contato (opcional)
                </label>
                <input
                  type="text"
                  value={externalContact}
                  onChange={(e) => setExternalContact(e.target.value)}
                  placeholder="Telefone, WhatsApp ou e-mail"
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Observações pessoais (opcional)
                </label>
                <input
                  type="text"
                  maxLength={500}
                  value={externalNotes}
                  onChange={(e) => setExternalNotes(e.target.value)}
                  placeholder="Frequência ou notas próprias"
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                />
              </div>
            </div>
          </div>
        )}

        {/* Detalhes da Modalidade C */}
        {modality === 'community_professional' && (
          <div className="rounded-2xl bg-[#F1F6F6] border border-[#0B3B5A]/12 p-4 space-y-3">
            <p className="text-xs text-[#0B3B5A]/85 leading-relaxed">
              Na Modalidade C, você escolhe um Personal Trainer morador com CREF verificado no Guia
              da Academia Conecta. O acompanhamento só fica ativo quando ambas as partes aceitam.
            </p>
            {onOpenProfessionalsGuide && (
              <button
                type="button"
                onClick={onOpenProfessionalsGuide}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73]"
              >
                <Users className="w-3.5 h-3.5" />
                <span>Explorar Guia de Personal Trainers</span>
              </button>
            )}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving || (modality === 'self_guided' && !selfGuidedAccepted)}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#0B3B5A] text-white text-xs sm:text-sm font-bold hover:bg-[#134E73] disabled:opacity-50"
          >
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
            <span>Salvar modalidade</span>
          </button>
        </div>
      </form>

      {/* Vínculos bilaterais ativos e solicitações enviadas (C23.5) */}
      <section className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-5 sm:p-6 space-y-4">
        <div>
          <h2 className="text-base font-extrabold text-[#0B3B5A]">
            Meus Vínculos Profissionais no Chácara Conecta
          </h2>
          <p className="text-xs text-[#0B3B5A]/70 mt-0.5">
            Você tem controle total para revogar o compartilhamento de dados imediatamente, a
            qualquer momento, preservando seu histórico.
          </p>
        </div>

        {activeLinks.length === 0 && outgoingRequests.length === 0 ? (
          <p className="text-xs text-[#0B3B5A]/65 py-2">
            Você ainda não possui vínculos ativos ou solicitações pendentes com personal trainers da
            comunidade.
          </p>
        ) : (
          <div className="space-y-3">
            {activeLinks.map((link) => (
              <div
                key={link.linkId}
                className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="text-sm font-extrabold text-[#0B3B5A]">{link.professionalName}</p>
                    <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded">
                      <BadgeCheck className="w-3.5 h-3.5" />
                      Vínculo ativo
                    </span>
                  </div>
                  <p className="text-xs font-mono text-[#0B3B5A]/70 mt-0.5">
                    {link.professionalCref}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setRevokingLink(link);
                    setRevokeReason('');
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 bg-white text-red-700 text-xs font-bold hover:bg-red-50 self-start sm:self-center"
                >
                  <XCircle className="w-3.5 h-3.5" />
                  <span>Revogar / Encerrar agora</span>
                </button>
              </div>
            ))}

            {outgoingRequests.map((req) => (
              <div
                key={req.linkId}
                className="rounded-xl border border-[#0B3B5A]/12 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div>
                  <p className="text-sm font-bold text-[#0B3B5A]">{req.professionalName}</p>
                  <p className="text-xs text-[#0B3B5A]/65">
                    Solicitação enviada · Aguardando aceite do profissional
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busyLinkId === req.linkId}
                  onClick={() => void handleLinkDecision(req, 'decline')}
                  className="text-xs font-bold text-red-700 hover:underline self-start sm:self-center"
                >
                  Cancelar solicitação
                </button>
              </div>
            ))}
          </div>
        )}

        {historicalLinks.length > 0 && (
          <div className="pt-3 border-t border-[#0B3B5A]/10 space-y-2">
            <p className="text-xs font-bold text-[#0B3B5A]/75 flex items-center gap-1.5">
              <History className="w-3.5 h-3.5" />
              <span>Histórico preservado ({historicalLinks.length})</span>
            </p>
            <div className="divide-y divide-[#0B3B5A]/10">
              {historicalLinks.map((item) => (
                <div
                  key={item.linkId}
                  className="py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div>
                    <span className="font-semibold text-[#0B3B5A]">{item.professionalName}</span>
                    {item.endedReason && (
                      <span className="text-[#0B3B5A]/60"> · {item.endedReason}</span>
                    )}
                  </div>
                  <span className="font-semibold text-[#0B3B5A]/70">
                    {GYM_PROFESSIONAL_LINK_STATUS_LABELS[item.status]}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Modal confirmação de revogação imediata */}
      {revokingLink && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-extrabold text-[#0B3B5A]">
              Revogar acompanhamento com {revokingLink.professionalName}?
            </h3>
            <p className="text-xs text-[#0B3B5A]/75 leading-relaxed">
              O acesso do profissional aos seus dados será revogado imediatamente. Seus registros
              históricos continuarão preservados.
            </p>
            <div>
              <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                Motivo (opcional)
              </label>
              <textarea
                rows={2}
                maxLength={400}
                value={revokeReason}
                onChange={(e) => setRevokeReason(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRevokingLink(null)}
                className="px-4 py-2 rounded-xl border border-[#0B3B5A]/20 text-xs font-bold text-[#0B3B5A]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busyLinkId === revokingLink.linkId}
                onClick={() => void handleLinkDecision(revokingLink, 'revoke', revokeReason)}
                className="px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-bold hover:bg-red-800"
              >
                Revogar imediatamente
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
