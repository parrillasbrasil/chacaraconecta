/**
 * CHÁCARA CONECTA — GUIA DE PERSONAL TRAINERS MORADORES & CADASTRO GRATUITO (CICLO C23.1 & C23.3)
 * Desenvolvido por MODTRAX | Versão 1.2.0
 */

import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  BadgeCheck,
  CheckCircle2,
  Clock,
  Dumbbell,
  ExternalLink,
  Instagram,
  Loader2,
  MessageCircle,
  Search,
  Send,
  ShieldCheck,
  Upload,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import {
  BRAZILIAN_UFS,
  GYM_CREF_BADGE_DISCLAIMER,
  GYM_CREF_VERIFICATION_LABELS,
  GYM_PORTAL_INDEPENDENCE_NOTICE,
  GYM_PROFESSIONAL_APPROVAL_LABELS,
  GYM_PROFESSIONAL_SERVICE_MODES,
  GYM_PROFESSIONAL_SPECIALTIES_SUGGESTIONS,
  GymProfessional,
  isGymProfessionalActiveAndVerified,
  stripLotPrefix,
} from '../../domain/models';
import { compressGymPhotoFile } from '../../services/gymService';
import { ImageUploadSpecBadge, ResilientImage } from '../ui/DesignSystem';

function buildWhatsAppLink(rawPhone: string, professionalName: string): string | null {
  const digits = rawPhone.replace(/\D/g, '');
  if (digits.length < 10) return null;
  const full = digits.startsWith('55') ? digits : `55${digits}`;
  const text = encodeURIComponent(
    `Olá ${professionalName}! Vi seu perfil verificado na Academia Conecta do Chácara Conecta.`,
  );
  return `https://wa.me/${full}?text=${text}`;
}

export const ResidentGymProfessionals: React.FC<{
  onOpenAccompaniment?: () => void;
}> = ({ onOpenAccompaniment }) => {
  const {
    firebaseUser,
    residentMembership,
    residentPrivateProfile,
    gymProfessionals,
    ownGymProfessional,
    residentGymLinks,
    gymProfessionalsLoading,
    submitOwnGymProfessionalApplication,
    requestProfessionalLink,
  } = useTenant();

  const [searchTerm, setSearchTerm] = useState('');
  const [selectedSpecialty, setSelectedSpecialty] = useState('all');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Modal solicitar acompanhamento
  const [requestTarget, setRequestTarget] = useState<GymProfessional | null>(null);
  const [requestMessage, setRequestMessage] = useState('');
  const [consentChecked, setConsentChecked] = useState(false);
  const [sendingRequest, setSendingRequest] = useState(false);

  // Modal cadastro gratuito de personal morador (C23.1)
  const [showApplyModal, setShowApplyModal] = useState(false);
  const [applyBusy, setApplyBusy] = useState(false);
  const [fullName, setFullName] = useState('');
  const [lotLabel, setLotLabel] = useState('');
  const [photoUrl, setPhotoUrl] = useState('');
  const [crefNumber, setCrefNumber] = useState('');
  const [regionalCouncil, setRegionalCouncil] = useState('');
  const [councilState, setCouncilState] = useState('SP');
  const [specialties, setSpecialties] = useState<string[]>(['Musculação']);
  const [customSpecialty, setCustomSpecialty] = useState('');
  const [bio, setBio] = useState('');
  const [additionalTraining, setAdditionalTraining] = useState('');
  const [experienceSummary, setExperienceSummary] = useState('');
  const [serviceModes, setServiceModes] = useState<string[]>(['Presencial na academia do bairro']);
  const [availabilityHours, setAvailabilityHours] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [instagram, setInstagram] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [publishAuthorized, setPublishAuthorized] = useState(true);

  const isOwnActivePortal = isGymProfessionalActiveAndVerified(ownGymProfessional);

  const allSpecialties = useMemo(() => {
    const set = new Set<string>();
    for (const prof of gymProfessionals) {
      for (const spec of prof.specialties) set.add(spec);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [gymProfessionals]);

  const filteredProfessionals = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return gymProfessionals.filter((prof) => {
      if (selectedSpecialty !== 'all' && !prof.specialties.includes(selectedSpecialty)) {
        return false;
      }
      if (!q) return true;
      const hay = `${prof.fullName} ${prof.crefNumber} ${prof.regionalCouncil} ${prof.specialties.join(' ')} ${prof.bio}`.toLowerCase();
      return hay.includes(q);
    });
  }, [gymProfessionals, searchTerm, selectedSpecialty]);

  const openApplyModal = () => {
    setFeedback(null);
    if (ownGymProfessional) {
      setFullName(ownGymProfessional.fullName);
      setLotLabel(ownGymProfessional.lotLabel || '');
      setPhotoUrl(ownGymProfessional.photoUrl || '');
      setCrefNumber(ownGymProfessional.crefNumber);
      setRegionalCouncil(ownGymProfessional.regionalCouncil);
      setCouncilState(ownGymProfessional.councilState || 'SP');
      setSpecialties(
        ownGymProfessional.specialties.length > 0 ? ownGymProfessional.specialties : ['Musculação'],
      );
      setBio(ownGymProfessional.bio);
      setAdditionalTraining(ownGymProfessional.additionalTraining || '');
      setExperienceSummary(ownGymProfessional.experienceSummary || '');
      setServiceModes(
        ownGymProfessional.serviceModes.length > 0
          ? ownGymProfessional.serviceModes
          : ['Presencial na academia do bairro'],
      );
      setAvailabilityHours(ownGymProfessional.availabilityHours || '');
      setWhatsapp(ownGymProfessional.whatsapp || '');
      setInstagram(ownGymProfessional.instagram || '');
      setWebsiteUrl(ownGymProfessional.websiteUrl || '');
      setPublishAuthorized(ownGymProfessional.publishAuthorized);
    } else {
      setFullName(
        residentPrivateProfile?.fullName ||
          residentMembership?.displayName ||
          firebaseUser?.displayName ||
          '',
      );
      setLotLabel(
        residentPrivateProfile?.houseNumber ? `Lote ${stripLotPrefix(residentPrivateProfile.houseNumber)}` : '',
      );
      setPhotoUrl('');
      setCrefNumber('');
      setRegionalCouncil('');
      setCouncilState('SP');
      setSpecialties(['Musculação']);
      setBio('');
      setAdditionalTraining('');
      setExperienceSummary('');
      setServiceModes(['Presencial na academia do bairro']);
      setAvailabilityHours('');
      setWhatsapp(residentPrivateProfile?.phone || '');
      setInstagram('');
      setWebsiteUrl('');
      setPublishAuthorized(true);
    }
    setShowApplyModal(true);
  };

  const handleUploadPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressGymPhotoFile(file);
      setPhotoUrl(compressed);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Erro ao processar foto.',
      });
    }
  };

  const handleSubmitApplication = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setApplyBusy(true);
    try {
      const res = await submitOwnGymProfessionalApplication({
        fullName,
        lotLabel,
        photoUrl,
        crefNumber,
        regionalCouncil,
        councilState,
        specialties,
        bio,
        additionalTraining,
        experienceSummary,
        serviceModes,
        availabilityHours,
        whatsapp,
        instagram,
        websiteUrl,
        publishAuthorized,
      });
      setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
      if (res.ok) setShowApplyModal(false);
    } finally {
      setApplyBusy(false);
    }
  };

  const handleSendLinkRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestTarget || !consentChecked) return;
    setFeedback(null);
    setSendingRequest(true);
    try {
      const res = await requestProfessionalLink(requestTarget, requestMessage.trim());
      setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
      if (res.ok) {
        setRequestTarget(null);
        setRequestMessage('');
        setConsentChecked(false);
      }
    } finally {
      setSendingRequest(false);
    }
  };

  const getExistingLinkForProf = (profUid: string) =>
    residentGymLinks.find(
      (l) =>
        l.professionalUserId === profUid &&
        ['active', 'requested', 'awaiting_acceptance'].includes(l.status),
    );

  return (
    <div className="space-y-5">
      {/* Banner superior: status do morador como profissional ou convite gratuito */}
      <section className="bg-white rounded-2xl border border-[#143D30]/12 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <h2 className="text-base sm:text-lg font-extrabold text-[#143D30] flex items-center gap-2">
            <Users className="w-5 h-5 text-[#39775B]" />
            <span>Guia de Personal Trainers Moradores</span>
          </h2>
          <p className="text-xs sm:text-sm text-[#143D30]/75 leading-relaxed">
            Profissionais de Educação Física moradores da comunidade, com divulgação gratuita e
            verificação manual do CREF registrada pelo Master (sem cobranças, comissões ou
            ranking).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {isOwnActivePortal ? (
            <Link
              to="/academia/personal"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#143D30] text-white text-xs sm:text-sm font-bold hover:bg-[#1e5241] transition"
            >
              <ShieldCheck className="w-4 h-4 text-[#C8AD77]" />
              <span>Abrir Portal do Personal Trainer</span>
              <ArrowUpRight className="w-4 h-4" />
            </Link>
          ) : (
            <>
              <button
                type="button"
                onClick={openApplyModal}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#143D30] text-white text-xs sm:text-sm font-bold hover:bg-[#1e5241] transition"
              >
                <UserPlus className="w-4 h-4 text-[#C8AD77]" />
                <span>
                  {ownGymProfessional
                    ? 'Ver / Atualizar meu cadastro profissional'
                    : 'Sou Personal morador (cadastro gratuito)'}
                </span>
              </button>
              <Link
                to="/academia/personal/login"
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl border border-[#143D30]/20 text-xs font-bold text-[#143D30] hover:bg-[#F5F2E9]"
              >
                <span>Login Profissional</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            </>
          )}
        </div>
      </section>

      {/* Status da solicitação própria (se o morador já submeteu cadastro) */}
      {ownGymProfessional && !isOwnActivePortal && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold">
              Seu cadastro profissional ({ownGymProfessional.crefNumber} ·{' '}
              {ownGymProfessional.regionalCouncil}/{ownGymProfessional.councilState})
            </p>
            <span className="font-semibold">
              Aprovação: {GYM_PROFESSIONAL_APPROVAL_LABELS[ownGymProfessional.approvalStatus]} ·
              CREF: {GYM_CREF_VERIFICATION_LABELS[ownGymProfessional.verificationStatus]}
            </span>
          </div>
          {ownGymProfessional.updateRequestNote && (
            <p className="bg-white/70 rounded-lg px-3 py-2 border border-amber-200">
              <strong>Solicitação do Master:</strong> {ownGymProfessional.updateRequestNote}
            </p>
          )}
          <p className="text-amber-900/80">
            A verificação do CREF e a liberação do Portal Profissional são realizadas manualmente
            pelo Master.
          </p>
        </div>
      )}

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

      {/* Filtros (busca por nome e filtro por especialidade — sem ranking) */}
      <div className="bg-white rounded-2xl border border-[#143D30]/12 p-4 grid grid-cols-1 md:grid-cols-12 gap-3">
        <div className="relative md:col-span-7">
          <Search className="w-4 h-4 text-[#143D30]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Buscar personal por nome, CREF ou área de atuação..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#143D30]/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#39775B]/30"
          />
        </div>
        <select
          value={selectedSpecialty}
          onChange={(e) => setSelectedSpecialty(e.target.value)}
          aria-label="Filtrar por especialidade"
          className="md:col-span-5 px-3 py-2.5 rounded-xl border border-[#143D30]/15 text-sm bg-white text-[#143D30]"
        >
          <option value="all">Todas as especialidades</option>
          {allSpecialties.map((spec) => (
            <option key={spec} value={spec}>
              {spec}
            </option>
          ))}
        </select>
      </div>

      {/* Lista de Personal Trainers verificados */}
      {gymProfessionalsLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2].map((n) => (
            <div
              key={n}
              className="h-56 rounded-2xl bg-white border border-[#143D30]/10 animate-pulse"
            />
          ))}
        </div>
      ) : filteredProfessionals.length === 0 ? (
        <div className="bg-white rounded-3xl border border-dashed border-[#143D30]/20 p-10 text-center space-y-2">
          <Users className="w-10 h-10 text-[#143D30]/35 mx-auto" />
          <h3 className="text-base font-extrabold text-[#143D30]">
            {gymProfessionals.length === 0
              ? 'Nenhum Personal Trainer publicado no momento'
              : 'Nenhum profissional encontrado para este filtro'}
          </h3>
          <p className="text-xs text-[#143D30]/70 max-w-md mx-auto">
            {gymProfessionals.length === 0
              ? 'Moradores formados em Educação Física com CREF ativo podem solicitar cadastro gratuito acima. A publicação ocorre após verificação manual do CREF pelo Master.'
              : 'Limpe os filtros de pesquisa ou especialidade para ver todos os profissionais verificados.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filteredProfessionals.map((prof) => {
            const waUrl = prof.whatsapp ? buildWhatsAppLink(prof.whatsapp, prof.fullName) : null;
            const isSelf = firebaseUser?.uid === prof.userId;
            const existingLink = getExistingLinkForProf(prof.userId);
            return (
              <article
                key={prof.professionalId}
                className="bg-white rounded-2xl border border-[#143D30]/12 p-5 flex flex-col justify-between gap-4 shadow-xs"
              >
                <div className="space-y-3.5">
                  <div className="flex items-start gap-3.5">
                    <div className="w-16 h-16 rounded-2xl bg-[#F5F2E9] border border-[#143D30]/12 overflow-hidden flex items-center justify-center shrink-0">
                      {prof.photoUrl ? (
                        <ResilientImage
                          src={prof.photoUrl}
                          alt={prof.fullName}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Dumbbell className="w-6 h-6 text-[#143D30]/35" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <h3 className="text-base font-extrabold text-[#143D30] truncate">
                          {prof.fullName}
                        </h3>
                        <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                          <BadgeCheck className="w-3.5 h-3.5 text-emerald-700" />
                          CREF verificado
                        </span>
                      </div>
                      <p className="text-xs font-mono tabular-nums text-[#143D30]/75 mt-0.5">
                        {prof.crefNumber} · {prof.regionalCouncil}/{prof.councilState}
                      </p>
                      {prof.availabilityHours && (
                        <p className="text-xs text-[#143D30]/65 mt-1 flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-[#39775B] shrink-0" />
                          <span>{prof.availabilityHours}</span>
                        </p>
                      )}
                    </div>
                  </div>

                  <p className="text-xs sm:text-sm text-[#143D30]/85 leading-relaxed">{prof.bio}</p>

                  <div className="space-y-1.5 text-xs text-[#143D30]/80">
                    <p>
                      <strong className="text-[#143D30]">Especialidades:</strong>{' '}
                      {prof.specialties.join(' · ')}
                    </p>
                    <p>
                      <strong className="text-[#143D30]">Modalidades:</strong>{' '}
                      {prof.serviceModes.join(' · ')}
                    </p>
                    {prof.experienceSummary && (
                      <p>
                        <strong className="text-[#143D30]">Experiência:</strong>{' '}
                        {prof.experienceSummary}
                      </p>
                    )}
                    {prof.additionalTraining && (
                      <p>
                        <strong className="text-[#143D30]">Formação complementar:</strong>{' '}
                        {prof.additionalTraining}
                      </p>
                    )}
                  </div>
                </div>

                <div className="space-y-2.5 pt-3 border-t border-[#143D30]/10">
                  <div className="flex flex-wrap gap-2">
                    {!isSelf && !existingLink && (
                      <button
                        type="button"
                        onClick={() => {
                          setRequestTarget(prof);
                          setRequestMessage('');
                          setConsentChecked(false);
                        }}
                        className="flex-1 min-w-[180px] py-2.5 px-3.5 rounded-xl bg-[#143D30] text-white text-xs font-bold hover:bg-[#1e5241] transition inline-flex items-center justify-center gap-1.5"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Solicitar acompanhamento</span>
                      </button>
                    )}
                    {existingLink && (
                      <button
                        type="button"
                        onClick={onOpenAccompaniment}
                        className="flex-1 min-w-[180px] py-2.5 px-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-bold hover:bg-emerald-100 transition"
                      >
                        {existingLink.status === 'active'
                          ? 'Acompanhamento ativo · Gerenciar'
                          : 'Solicitação/Convite pendente · Ver status'}
                      </button>
                    )}
                    {waUrl && (
                      <a
                        href={waUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-2.5 px-3 rounded-xl border border-[#39775B]/30 text-[#143D30] hover:bg-[#F5F2E9] text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <MessageCircle className="w-3.5 h-3.5 text-[#39775B]" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                    {prof.instagram && (
                      <span className="py-2.5 px-3 rounded-xl bg-[#F5F2E9] text-[#143D30] text-xs font-medium inline-flex items-center gap-1">
                        <Instagram className="w-3.5 h-3.5 text-[#143D30]/65" />
                        <span>{prof.instagram}</span>
                      </span>
                    )}
                    {prof.websiteUrl && (
                      <a
                        href={prof.websiteUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-2.5 px-3 rounded-xl border border-[#143D30]/15 text-[#143D30] hover:bg-[#F5F2E9] text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Site</span>
                      </a>
                    )}
                  </div>
                  <p className="text-[11px] text-[#143D30]/60 leading-relaxed">
                    {GYM_CREF_BADGE_DISCLAIMER}
                  </p>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Aviso de transparência e independência */}
      <div className="rounded-2xl bg-[#F5F2E9] border border-[#143D30]/12 p-4 text-xs text-[#143D30]/75 leading-relaxed">
        {GYM_PORTAL_INDEPENDENCE_NOTICE}
      </div>

      {/* Modal: Solicitar acompanhamento com autorização explícita LGPD */}
      {requestTarget && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSendLinkRequest}
            className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4 shadow-xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-extrabold text-[#143D30]">
                  Solicitar acompanhamento com {requestTarget.fullName}
                </h3>
                <p className="text-xs font-mono text-[#143D30]/65 mt-0.5">
                  {requestTarget.crefNumber} · {requestTarget.regionalCouncil}/
                  {requestTarget.councilState}
                </p>
              </div>
              <button type="button" onClick={() => setRequestTarget(null)}>
                <X className="w-5 h-5 text-[#143D30]/60" />
              </button>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                Mensagem de apresentação (opcional)
              </label>
              <textarea
                rows={3}
                maxLength={500}
                value={requestMessage}
                onChange={(e) => setRequestMessage(e.target.value)}
                placeholder="Ex.: Olá! Gostaria de acompanhamento para hipertrofia 3x por semana pela manhã."
                className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
              />
            </div>

            <label className="flex items-start gap-2.5 p-3.5 rounded-xl bg-[#F5F2E9] border border-[#143D30]/12 text-xs text-[#143D30] cursor-pointer">
              <input
                type="checkbox"
                required
                checked={consentChecked}
                onChange={(e) => setConsentChecked(e.target.checked)}
                className="mt-0.5 rounded border-[#143D30]/30 text-[#39775B]"
              />
              <span className="leading-relaxed">
                <strong>Autorização explícita (LGPD):</strong> autorizo o compartilhamento das
                minhas informações de treino na Academia Conecta com este profissional caso ele
                aceite minha solicitação. Sei que posso revogar esta autorização imediatamente a
                qualquer momento e que não há intermediação financeira pelo Chácara Conecta.
              </span>
            </label>

            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setRequestTarget(null)}
                className="px-4 py-2 rounded-xl border border-[#143D30]/20 text-xs font-bold text-[#143D30]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={sendingRequest || !consentChecked}
                className="px-4 py-2 rounded-xl bg-[#143D30] text-white text-xs font-bold hover:bg-[#1e5241] disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                {sendingRequest && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Enviar solicitação</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal: Cadastro gratuito de Personal Trainer morador (C23.1) */}
      {showApplyModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitApplication}
            className="bg-white rounded-2xl max-w-2xl w-full p-6 space-y-4 shadow-xl my-8 max-h-[90vh] overflow-y-auto"
          >
            <div className="flex items-start justify-between gap-3 border-b border-[#143D30]/10 pb-3">
              <div>
                <h3 className="text-base font-extrabold text-[#143D30]">
                  Cadastro Gratuito de Personal Trainer Morador
                </h3>
                <p className="text-xs text-[#143D30]/70 mt-0.5">
                  Sem custos, comissões ou cobranças. A aprovação e verificação manual do CREF são
                  realizadas exclusivamente pelo Master.
                </p>
              </div>
              <button type="button" onClick={() => setShowApplyModal(false)}>
                <X className="w-5 h-5 text-[#143D30]/60" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                  Nome completo *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                  Lote / identificação de morador
                </label>
                <input
                  type="text"
                  value={lotLabel}
                  onChange={(e) => setLotLabel(e.target.value)}
                  placeholder="Ex.: Lote 12"
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                  Número CREF *
                </label>
                <input
                  type="text"
                  required
                  value={crefNumber}
                  onChange={(e) => setCrefNumber(e.target.value)}
                  placeholder="000000-G/SP"
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                  Conselho Regional *
                </label>
                <input
                  type="text"
                  required
                  value={regionalCouncil}
                  onChange={(e) => setRegionalCouncil(e.target.value)}
                  placeholder="Ex.: CREF4/SP"
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">UF *</label>
                <select
                  value={councilState}
                  onChange={(e) => setCouncilState(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm bg-white"
                >
                  {BRAZILIAN_UFS.map((uf) => (
                    <option key={uf} value={uf}>
                      {uf}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-3.5">
              <div className="w-16 h-16 rounded-xl bg-[#F5F2E9] border border-[#143D30]/15 overflow-hidden flex items-center justify-center shrink-0">
                {photoUrl ? (
                  <img src={photoUrl} alt="Prévia" className="w-full h-full object-cover" />
                ) : (
                  <Dumbbell className="w-6 h-6 text-[#143D30]/30" />
                )}
              </div>
              <div className="space-y-2 flex-1">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs font-semibold text-[#143D30] hover:bg-[#F5F2E9] cursor-pointer">
                  <Upload className="w-3.5 h-3.5" />
                  <span>Enviar foto profissional (opcional)</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleUploadPhoto}
                    className="sr-only"
                  />
                </label>
                <ImageUploadSpecBadge specKey="personalPhoto" />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#143D30]/80 mb-1.5">
                Especialidades *
              </label>
              <div className="flex flex-wrap gap-1.5">
                {GYM_PROFESSIONAL_SPECIALTIES_SUGGESTIONS.map((spec) => {
                  const selected = specialties.includes(spec);
                  return (
                    <button
                      key={spec}
                      type="button"
                      onClick={() =>
                        setSpecialties((prev) =>
                          prev.includes(spec)
                            ? prev.filter((item) => item !== spec)
                            : [...prev, spec].slice(0, 10),
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                        selected
                          ? 'bg-[#143D30] text-white border-[#143D30]'
                          : 'bg-white text-[#143D30] border-[#143D30]/20'
                      }`}
                    >
                      {spec}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2 mt-2">
                <input
                  type="text"
                  value={customSpecialty}
                  onChange={(e) => setCustomSpecialty(e.target.value)}
                  placeholder="Adicionar outra especialidade..."
                  className="flex-1 px-3 py-1.5 rounded-lg border border-[#143D30]/20 text-xs"
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = customSpecialty.trim();
                    if (clean && !specialties.includes(clean)) {
                      setSpecialties((prev) => [...prev, clean].slice(0, 10));
                    }
                    setCustomSpecialty('');
                  }}
                  className="px-3 py-1.5 rounded-lg border border-[#143D30]/25 text-xs font-semibold"
                >
                  Adicionar
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#143D30]/80 mb-1.5">
                Modalidades de atendimento *
              </label>
              <div className="flex flex-wrap gap-1.5">
                {GYM_PROFESSIONAL_SERVICE_MODES.map((mode) => {
                  const selected = serviceModes.includes(mode);
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() =>
                        setServiceModes((prev) =>
                          prev.includes(mode)
                            ? prev.filter((item) => item !== mode)
                            : [...prev, mode].slice(0, 6),
                        )
                      }
                      className={`px-2.5 py-1 rounded-lg text-xs font-semibold border ${
                        selected
                          ? 'bg-[#39775B] text-white border-[#39775B]'
                          : 'bg-white text-[#143D30] border-[#143D30]/20'
                      }`}
                    >
                      {mode}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                Apresentação profissional *
              </label>
              <textarea
                required
                rows={3}
                maxLength={1200}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                placeholder="Descreva sua formação, metodologia e público atendido..."
                className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                  Formação complementar
                </label>
                <input
                  type="text"
                  value={additionalTraining}
                  onChange={(e) => setAdditionalTraining(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                  Resumo de experiência
                </label>
                <input
                  type="text"
                  value={experienceSummary}
                  onChange={(e) => setExperienceSummary(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                  Horários disponíveis
                </label>
                <input
                  type="text"
                  value={availabilityHours}
                  onChange={(e) => setAvailabilityHours(e.target.value)}
                  placeholder="Seg a Sex · 7h às 11h"
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                  WhatsApp
                </label>
                <input
                  type="text"
                  value={whatsapp}
                  onChange={(e) => setWhatsapp(e.target.value)}
                  placeholder="(11) 99999-9999"
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                  Instagram
                </label>
                <input
                  type="text"
                  value={instagram}
                  onChange={(e) => setInstagram(e.target.value)}
                  placeholder="@perfil"
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                  Site HTTPS
                </label>
                <input
                  type="url"
                  value={websiteUrl}
                  onChange={(e) => setWebsiteUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-xs"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#143D30] cursor-pointer">
              <input
                type="checkbox"
                checked={publishAuthorized}
                onChange={(e) => setPublishAuthorized(e.target.checked)}
                className="mt-0.5 rounded border-[#143D30]/30 text-[#39775B]"
              />
              <span>
                Autorizo a divulgação gratuita do meu perfil profissional no Guia de Personal
                Trainers da Academia Conecta após aprovação e verificação manual do CREF pelo
                Master.
              </span>
            </label>

            <div className="flex justify-end gap-2.5 pt-2 border-t border-[#143D30]/10">
              <button
                type="button"
                onClick={() => setShowApplyModal(false)}
                className="px-4 py-2 rounded-xl border border-[#143D30]/20 text-xs font-bold text-[#143D30]"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={applyBusy}
                className="px-5 py-2 rounded-xl bg-[#143D30] text-white text-xs font-bold hover:bg-[#1e5241] disabled:opacity-60 inline-flex items-center gap-1.5"
              >
                {applyBusy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>Enviar solicitação para análise</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
