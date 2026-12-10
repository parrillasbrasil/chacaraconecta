/**
 * CHÁCARA CONECTA — PAINEL MASTER: PERSONAL TRAINERS & VERIFICAÇÃO CREF (CICLO C23.1, C23.2 & COMPLEMENTO §11)
 * Desenvolvido por MODTRAX | Versão 1.2.0
 *
 * Exclusivo para Gestor Master (COMMUNITY_ADMIN) e Super Admin MODTRAX:
 * - Cadastrar profissionais moradores (selecionando morador aprovado)
 * - Analisar solicitações e registrar verificação manual de CREF (nunca simular CONFEF/CREF)
 * - Manter observações internas de verificação isoladas em gymProfessionalVerifications
 * - Ativar, suspender ou revogar acesso ao Portal do Personal Trainer (efeito imediato)
 * - Solicitar atualização cadastral
 * - Sem acesso indiscriminado a conversas, fichas ou dados privados dos alunos
 */

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  BadgeCheck,
  CheckCircle2,
  Loader2,
  Plus,
  Search,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import {
  BRAZILIAN_UFS,
  GYM_CREF_BADGE_DISCLAIMER,
  GYM_CREF_VERIFICATION_LABELS,
  GYM_PROFESSIONAL_APPROVAL_LABELS,
  GYM_PROFESSIONAL_SERVICE_MODES,
  GYM_PROFESSIONAL_SPECIALTIES_SUGGESTIONS,
  GymCrefVerificationStatus,
  GymProfessional,
  GymProfessionalApprovalStatus,
  isGymProfessionalActiveAndVerified,
} from '../../domain/models';

export const AdminGymProfessionalsTab: React.FC = () => {
  const {
    adminGymProfessionals,
    adminGymVerifications,
    approvedMembersDirectory,
    registerGymProfessionalByMaster,
    saveGymCrefVerificationByMaster,
  } = useTenant();

  const [searchTerm, setSearchTerm] = useState('');
  const [filterApproval, setFilterApproval] = useState<'all' | GymProfessionalApprovalStatus>('all');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Modal cadastrar profissional morador pelo Master
  const [showRegisterModal, setShowRegisterModal] = useState(false);
  const [selectedUserId, setSelectedUserId] = useState('');
  const [regFullName, setRegFullName] = useState('');
  const [regLotLabel, setRegLotLabel] = useState('');
  const [regCrefNumber, setRegCrefNumber] = useState('');
  const [regRegionalCouncil, setRegRegionalCouncil] = useState('');
  const [regCouncilState, setRegCouncilState] = useState('SP');
  const [regSpecialties, setRegSpecialties] = useState<string[]>(['Musculação']);
  const [regServiceModes, setRegServiceModes] = useState<string[]>([
    'Presencial na academia do bairro',
  ]);
  const [regBio, setRegBio] = useState('');
  const [regWhatsapp, setRegWhatsapp] = useState('');
  const [regPublishAuthorized, setRegPublishAuthorized] = useState(true);

  // Modal verificação manual CREF & controle Master
  const [verifyingProf, setVerifyingProf] = useState<GymProfessional | null>(null);
  const [verCrefNumber, setVerCrefNumber] = useState('');
  const [verCouncil, setVerCouncil] = useState('');
  const [verUf, setVerUf] = useState('SP');
  const [verOfficialSource, setVerOfficialSource] = useState('');
  const [verDate, setVerDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [verResult, setVerResult] = useState<GymCrefVerificationStatus>('verified');
  const [verApproval, setVerApproval] = useState<GymProfessionalApprovalStatus>('approved');
  const [verPortalEnabled, setVerPortalEnabled] = useState(true);
  const [verNextReview, setVerNextReview] = useState('');
  const [verInternalNotes, setVerInternalNotes] = useState('');
  const [verUpdateRequestNote, setVerUpdateRequestNote] = useState('');

  const metrics = useMemo(() => {
    const total = adminGymProfessionals.length;
    const activeVerified = adminGymProfessionals.filter((p) =>
      isGymProfessionalActiveAndVerified(p),
    ).length;
    const pending = adminGymProfessionals.filter((p) =>
      ['pending', 'update_requested'].includes(p.approvalStatus),
    ).length;
    const suspendedOrRevoked = adminGymProfessionals.filter((p) =>
      ['suspended', 'revoked', 'rejected'].includes(p.approvalStatus),
    ).length;
    return { total, activeVerified, pending, suspendedOrRevoked };
  }, [adminGymProfessionals]);

  const filteredProfessionals = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return adminGymProfessionals.filter((p) => {
      if (filterApproval !== 'all' && p.approvalStatus !== filterApproval) return false;
      if (!q) return true;
      const hay = `${p.fullName} ${p.crefNumber} ${p.regionalCouncil} ${p.councilState} ${p.specialties.join(' ')}`.toLowerCase();
      return hay.includes(q);
    });
  }, [adminGymProfessionals, filterApproval, searchTerm]);

  const openVerificationModal = (prof: GymProfessional) => {
    const dossier = adminGymVerifications[prof.userId];
    setVerifyingProf(prof);
    setVerCrefNumber(dossier?.crefNumber || prof.crefNumber);
    setVerCouncil(dossier?.regionalCouncil || prof.regionalCouncil);
    setVerUf(dossier?.councilState || prof.councilState || 'SP');
    setVerOfficialSource(
      dossier?.officialSource ||
        prof.crefOfficialSource ||
        'Consulta pública oficial CONFEF/CREF',
    );
    setVerDate(
      dossier?.verifiedAt || prof.crefVerifiedAt || new Date().toISOString().slice(0, 10),
    );
    setVerResult(dossier?.result || prof.verificationStatus);
    setVerApproval(prof.approvalStatus);
    setVerPortalEnabled(prof.professionalPortalEnabled);
    setVerNextReview(dossier?.nextReviewDate || prof.crefNextReviewAt || '');
    setVerInternalNotes(dossier?.internalNotes || '');
    setVerUpdateRequestNote(prof.updateRequestNote || '');
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    if (!selectedUserId) {
      setFeedback({ type: 'error', text: 'Selecione um morador aprovado.' });
      return;
    }
    setBusy(true);
    try {
      const res = await registerGymProfessionalByMaster({
        userId: selectedUserId,
        fullName: regFullName,
        lotLabel: regLotLabel,
        crefNumber: regCrefNumber,
        regionalCouncil: regRegionalCouncil,
        councilState: regCouncilState,
        specialties: regSpecialties,
        bio: regBio,
        serviceModes: regServiceModes,
        whatsapp: regWhatsapp,
        publishAuthorized: regPublishAuthorized,
      });
      setFeedback({ type: res.ok ? 'ok' : 'error', text: res.message });
      if (res.ok) {
        setShowRegisterModal(false);
        setSelectedUserId('');
        setRegFullName('');
        setRegCrefNumber('');
        setRegRegionalCouncil('');
        setRegBio('');
      }
    } finally {
      setBusy(false);
    }
  };

  const handleSaveVerification = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!verifyingProf) return;
    setFeedback(null);
    setBusy(true);
    try {
      const canEnablePortal = verApproval === 'approved' && verResult === 'verified';
      const res = await saveGymCrefVerificationByMaster({
        userId: verifyingProf.userId,
        crefNumber: verCrefNumber,
        regionalCouncil: verCouncil,
        councilState: verUf,
        officialSource: verOfficialSource,
        verifiedAt: verDate,
        result: verResult,
        approvalStatus: verApproval,
        professionalPortalEnabled: canEnablePortal && verPortalEnabled,
        internalNotes: verInternalNotes,
        nextReviewDate: verNextReview,
        updateRequestNote: verUpdateRequestNote,
      });
      setFeedback({ type: res.ok ? 'ok' : 'error', text: res.message });
      if (res.ok) setVerifyingProf(null);
    } finally {
      setBusy(false);
    }
  };

  const handleImmediateSuspend = async (prof: GymProfessional) => {
    setFeedback(null);
    setBusy(true);
    try {
      const dossier = adminGymVerifications[prof.userId];
      const res = await saveGymCrefVerificationByMaster({
        userId: prof.userId,
        crefNumber: prof.crefNumber,
        regionalCouncil: prof.regionalCouncil,
        councilState: prof.councilState,
        officialSource:
          dossier?.officialSource || prof.crefOfficialSource || 'Revisão administrativa Master',
        verifiedAt: new Date().toISOString().slice(0, 10),
        result: 'suspended',
        approvalStatus: 'suspended',
        professionalPortalEnabled: false,
        internalNotes: `${dossier?.internalNotes ? `${dossier.internalNotes}\n` : ''}[Suspensão imediata aplicada em ${new Date().toISOString().slice(0, 10)}]`.trim(),
        nextReviewDate: dossier?.nextReviewDate || '',
        updateRequestNote: 'Permissão profissional suspensa pelo Master.',
      });
      setFeedback({ type: res.ok ? 'ok' : 'error', text: res.message });
    } finally {
      setBusy(false);
    }
  };

  const canEnablePortalNow = verApproval === 'approved' && verResult === 'verified';

  return (
    <div className="space-y-5">
      {/* Indicadores agregados (sem exposição de dados privados de alunos) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white rounded-xl border border-[#0B3B5A]/12 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#0B3B5A]/60">
            Total de profissionais
          </p>
          <p className="text-2xl font-extrabold text-[#0B3B5A] mt-1 tabular-nums">
            {metrics.total}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-[#2F7D24]/25 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#2F7D24]">
            CREF verificado & Portal ativo
          </p>
          <p className="text-2xl font-extrabold text-[#2F7D24] mt-1 tabular-nums">
            {metrics.activeVerified}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-amber-200 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-800">
            Aguardando análise / atualização
          </p>
          <p className="text-2xl font-extrabold text-amber-800 mt-1 tabular-nums">
            {metrics.pending}
          </p>
        </div>
        <div className="bg-white rounded-xl border border-slate-200 p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
            Suspensos / Revogados
          </p>
          <p className="text-2xl font-extrabold text-slate-700 mt-1 tabular-nums">
            {metrics.suspendedOrRevoked}
          </p>
        </div>
      </div>

      {/* Governança LGPD e regra de verificação manual CREF */}
      <div className="rounded-xl bg-[#F1F6F6] border border-[#8BC34A]/50 px-4 py-3 text-xs text-[#0B3B5A] flex items-start gap-2.5">
        <ShieldCheck className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
        <p className="leading-relaxed">
          <strong>Verificação Manual CREF & Privacidade (LGPD):</strong> consulte a fonte pública
          oficial do CONFEF/CREF antes de marcar como <em>Verificado</em> (o sistema não realiza
          integração automática com o conselho). O Master controla cadastros, status de CREF e
          indicadores agregados sem acessar conversas, fichas ou registros privados dos alunos. A
          suspensão bloqueia imediatamente o Portal Profissional, preservando o histórico.
        </p>
      </div>

      {feedback && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-3 border ${
            feedback.type === 'ok'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-800'
          }`}
        >
          <span className="flex items-center gap-2">
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
            )}
            {feedback.text}
          </span>
          <button type="button" onClick={() => setFeedback(null)}>
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Barra de busca + botão cadastrar personal morador */}
      <div className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-4 flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex flex-1 flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#0B3B5A]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Buscar por nome, número CREF ou conselho..."
              className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#0B3B5A]/15 text-sm"
            />
          </div>
          <select
            value={filterApproval}
            onChange={(e) =>
              setFilterApproval(e.target.value as 'all' | GymProfessionalApprovalStatus)
            }
            className="px-3 py-2 rounded-xl border border-[#0B3B5A]/15 text-sm bg-white text-[#0B3B5A]"
          >
            <option value="all">Todos os status</option>
            <option value="pending">Aguardando aprovação</option>
            <option value="approved">Aprovados</option>
            <option value="update_requested">Atualização solicitada</option>
            <option value="suspended">Suspensos</option>
            <option value="revoked">Revogados</option>
            <option value="rejected">Reprovados</option>
          </select>
        </div>

        <button
          type="button"
          onClick={() => setShowRegisterModal(true)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73] shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Cadastrar Personal Morador</span>
        </button>
      </div>

      {/* Lista de profissionais */}
      {filteredProfessionals.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-[#0B3B5A]/20 p-10 text-center space-y-2">
          <UserCheck className="w-9 h-9 text-[#0B3B5A]/35 mx-auto" />
          <p className="text-sm font-bold text-[#0B3B5A]">Nenhum profissional encontrado</p>
          <p className="text-xs text-[#0B3B5A]/65 max-w-md mx-auto">
            Cadastre um morador profissional de Educação Física acima ou aguarde novas solicitações
            enviadas pelo aplicativo dos moradores.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredProfessionals.map((prof) => {
            const activePortal = isGymProfessionalActiveAndVerified(prof);
            const dossier = adminGymVerifications[prof.userId];
            return (
              <article
                key={prof.userId}
                className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="text-base font-extrabold text-[#0B3B5A]">{prof.fullName}</h3>
                    {prof.lotLabel && (
                      <span className="text-xs text-[#0B3B5A]/65">· {prof.lotLabel}</span>
                    )}
                    <span
                      className={`text-[11px] font-bold px-2 py-0.5 rounded border ${
                        activePortal
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                          : prof.approvalStatus === 'suspended' || prof.approvalStatus === 'revoked'
                            ? 'bg-red-50 border-red-200 text-red-800'
                            : 'bg-amber-50 border-amber-200 text-amber-900'
                      }`}
                    >
                      {GYM_PROFESSIONAL_APPROVAL_LABELS[prof.approvalStatus]} · CREF:{' '}
                      {GYM_CREF_VERIFICATION_LABELS[prof.verificationStatus]}
                    </span>
                  </div>

                  <p className="text-xs font-mono tabular-nums text-[#0B3B5A]/80">
                    CREF: <strong>{prof.crefNumber}</strong> · {prof.regionalCouncil}/
                    {prof.councilState} · Portal:{' '}
                    <strong>{prof.professionalPortalEnabled ? 'Ativo' : 'Bloqueado'}</strong> ·
                    Guia: <strong>{prof.publishAuthorized ? 'Autorizado' : 'Oculto'}</strong>
                  </p>

                  <p className="text-xs text-[#0B3B5A]/70">
                    Especialidades: {prof.specialties.join(', ')}
                  </p>

                  {dossier && (
                    <p className="text-[11px] text-[#0B3B5A]/60">
                      Última verificação: {dossier.verifiedAt} por {dossier.verifiedByName} (Fonte:{' '}
                      {dossier.officialSource})
                      {dossier.nextReviewDate ? ` · Próxima revisão: ${dossier.nextReviewDate}` : ''}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => openVerificationModal(prof)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73]"
                  >
                    <BadgeCheck className="w-4 h-4 text-[#8BC34A]" />
                    <span>Verificar CREF / Gerenciar</span>
                  </button>
                  {activePortal && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleImmediateSuspend(prof)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 text-red-700 text-xs font-bold hover:bg-red-50"
                    >
                      <ShieldAlert className="w-4 h-4" />
                      <span>Suspender agora</span>
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal: Cadastrar Personal Morador pelo Master */}
      {showRegisterModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleRegisterSubmit}
            className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-xl my-8 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#0B3B5A]/10 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#0B3B5A]">
                  Cadastrar Personal Trainer Morador (Master)
                </h3>
                <p className="text-xs text-[#0B3B5A]/70">
                  O cadastro nasce como pendente até que a verificação manual do CREF seja
                  registrada.
                </p>
              </div>
              <button type="button" onClick={() => setShowRegisterModal(false)}>
                <X className="w-5 h-5 text-[#0B3B5A]/60" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Morador aprovado *
                </label>
                <select
                  required
                  value={selectedUserId}
                  onChange={(e) => {
                    const uid = e.target.value;
                    setSelectedUserId(uid);
                    const member = approvedMembersDirectory.find((m) => m.userId === uid);
                    if (member && !regFullName) setRegFullName(member.displayName);
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm bg-white"
                >
                  <option value="">Selecione o morador...</option>
                  {approvedMembersDirectory.map((m) => (
                    <option key={m.userId} value={m.userId}>
                      {m.displayName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Nome profissional *
                </label>
                <input
                  type="text"
                  required
                  value={regFullName}
                  onChange={(e) => setRegFullName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">Lote</label>
                <input
                  type="text"
                  value={regLotLabel}
                  onChange={(e) => setRegLotLabel(e.target.value)}
                  placeholder="Lote 12"
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Número CREF *
                </label>
                <input
                  type="text"
                  required
                  value={regCrefNumber}
                  onChange={(e) => setRegCrefNumber(e.target.value)}
                  placeholder="000000-G/SP"
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Conselho *
                </label>
                <input
                  type="text"
                  required
                  value={regRegionalCouncil}
                  onChange={(e) => setRegRegionalCouncil(e.target.value)}
                  placeholder="CREF4/SP"
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">UF *</label>
                <select
                  value={regCouncilState}
                  onChange={(e) => setRegCouncilState(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm bg-white"
                >
                  {BRAZILIAN_UFS.map((uf) => (
                    <option key={uf} value={uf}>
                      {uf}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                Especialidades *
              </label>
              <div className="flex flex-wrap gap-1.5">
                {GYM_PROFESSIONAL_SPECIALTIES_SUGGESTIONS.slice(0, 8).map((spec) => {
                  const sel = regSpecialties.includes(spec);
                  return (
                    <button
                      key={spec}
                      type="button"
                      onClick={() =>
                        setRegSpecialties((prev) =>
                          prev.includes(spec) ? prev.filter((x) => x !== spec) : [...prev, spec],
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                        sel
                          ? 'bg-[#0B3B5A] text-white border-[#0B3B5A]'
                          : 'bg-white text-[#0B3B5A] border-[#0B3B5A]/20'
                      }`}
                    >
                      {spec}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                Modalidades *
              </label>
              <div className="flex flex-wrap gap-1.5">
                {GYM_PROFESSIONAL_SERVICE_MODES.map((mode) => {
                  const sel = regServiceModes.includes(mode);
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() =>
                        setRegServiceModes((prev) =>
                          prev.includes(mode) ? prev.filter((x) => x !== mode) : [...prev, mode],
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                        sel
                          ? 'bg-[#2F7D24] text-white border-[#2F7D24]'
                          : 'bg-white text-[#0B3B5A] border-[#0B3B5A]/20'
                      }`}
                    >
                      {mode}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Apresentação *
                </label>
                <textarea
                  required
                  rows={2}
                  value={regBio}
                  onChange={(e) => setRegBio(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  WhatsApp
                </label>
                <input
                  type="text"
                  value={regWhatsapp}
                  onChange={(e) => setRegWhatsapp(e.target.value)}
                  placeholder="(11) 99999-9999"
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs text-[#0B3B5A]">
              <input
                type="checkbox"
                checked={regPublishAuthorized}
                onChange={(e) => setRegPublishAuthorized(e.target.checked)}
              />
              <span>Morador autorizou divulgação no Guia de Personal Trainers</span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#0B3B5A]/10">
              <button
                type="button"
                onClick={() => setShowRegisterModal(false)}
                className="px-4 py-2 rounded-xl border border-[#0B3B5A]/20 text-xs font-bold text-[#0B3B5A]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73] disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Salvar cadastro</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Verificação Manual de CREF e Controle Master (C23.2 & Complemento §11) */}
      {verifyingProf && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveVerification}
            className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-xl my-8 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-2 border-b border-[#0B3B5A]/10 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#0B3B5A]">
                  Verificação Manual CREF & Controle de Acesso · {verifyingProf.fullName}
                </h3>
                <p className="text-xs text-[#0B3B5A]/70 mt-0.5">{GYM_CREF_BADGE_DISCLAIMER}</p>
              </div>
              <button type="button" onClick={() => setVerifyingProf(null)}>
                <X className="w-5 h-5 text-[#0B3B5A]/60" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Número CREF *
                </label>
                <input
                  type="text"
                  required
                  value={verCrefNumber}
                  onChange={(e) => setVerCrefNumber(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Conselho Regional *
                </label>
                <input
                  type="text"
                  required
                  value={verCouncil}
                  onChange={(e) => setVerCouncil(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">UF *</label>
                <select
                  value={verUf}
                  onChange={(e) => setVerUf(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm bg-white"
                >
                  {BRAZILIAN_UFS.map((uf) => (
                    <option key={uf} value={uf}>
                      {uf}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Fonte oficial consultada (CONFEF / CREF) *
                </label>
                <input
                  type="text"
                  required
                  value={verOfficialSource}
                  onChange={(e) => setVerOfficialSource(e.target.value)}
                  placeholder="Ex.: Consulta pública CONFEF / Portal CREF4-SP"
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Data da verificação *
                </label>
                <input
                  type="date"
                  required
                  value={verDate}
                  onChange={(e) => setVerDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Resultado da verificação CREF *
                </label>
                <select
                  value={verResult}
                  onChange={(e) => setVerResult(e.target.value as GymCrefVerificationStatus)}
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm bg-white"
                >
                  <option value="incomplete">Cadastro incompleto</option>
                  <option value="pending_review">Aguardando análise</option>
                  <option value="in_verification">Em verificação</option>
                  <option value="verified">Verificado</option>
                  <option value="rejected">Reprovado</option>
                  <option value="suspended">Suspenso</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Status de aprovação Master *
                </label>
                <select
                  value={verApproval}
                  onChange={(e) =>
                    setVerApproval(e.target.value as GymProfessionalApprovalStatus)
                  }
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm bg-white"
                >
                  <option value="pending">Aguardando aprovação</option>
                  <option value="approved">Aprovado</option>
                  <option value="update_requested">Atualização cadastral solicitada</option>
                  <option value="suspended">Suspenso</option>
                  <option value="revoked">Acesso revogado</option>
                  <option value="rejected">Reprovado</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                  Próxima verificação prevista
                </label>
                <input
                  type="date"
                  value={verNextReview}
                  onChange={(e) => setVerNextReview(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
                />
              </div>
            </div>

            <label
              className={`flex items-start gap-2.5 p-3.5 rounded-xl border text-xs ${
                canEnablePortalNow
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-950 cursor-pointer'
                  : 'bg-slate-50 border-slate-200 text-slate-600'
              }`}
            >
              <input
                type="checkbox"
                disabled={!canEnablePortalNow}
                checked={canEnablePortalNow && verPortalEnabled}
                onChange={(e) => setVerPortalEnabled(e.target.checked)}
                className="mt-0.5"
              />
              <span>
                <strong>Ativar Portal Exclusivo do Personal Trainer (/academia/personal)</strong>
                <br />
                Só pode ser ativado quando Aprovação = <em>Aprovado</em> e CREF ={' '}
                <em>Verificado</em>. Suspender ou revogar desativa o portal imediatamente.
              </span>
            </label>

            <div>
              <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1">
                Solicitação de atualização cadastral (visível ao profissional quando aplicável)
              </label>
              <input
                type="text"
                maxLength={500}
                value={verUpdateRequestNote}
                onChange={(e) => setVerUpdateRequestNote(e.target.value)}
                placeholder="Ex.: Confirme o número completo com dígito verificador do CREF."
                className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#0B3B5A]/80 mb-1 flex items-center gap-1">
                <AlertTriangle className="w-3.5 h-3.5 text-amber-700" />
                <span>Observações internas restritas ao Master (nunca visíveis a moradores)</span>
              </label>
              <textarea
                rows={3}
                maxLength={1500}
                value={verInternalNotes}
                onChange={(e) => setVerInternalNotes(e.target.value)}
                placeholder="Protocolo de consulta, conferência documental ou motivo interno de suspensão..."
                className="w-full px-3 py-2 rounded-xl border border-[#0B3B5A]/20 text-sm"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#0B3B5A]/10">
              <button
                type="button"
                onClick={() => setVerifyingProf(null)}
                className="px-4 py-2 rounded-xl border border-[#0B3B5A]/20 text-xs font-bold text-[#0B3B5A]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={busy}
                className="px-5 py-2 rounded-xl bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73] disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Registrar verificação e salvar</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
