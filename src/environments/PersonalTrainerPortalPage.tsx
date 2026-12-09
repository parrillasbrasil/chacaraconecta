/**
 * CHÁCARA CONECTA — PORTAL EXCLUSIVO DO PERSONAL TRAINER (CICLOS C23 & C24)
 * Rota: /academia/personal
 * Desenvolvido por MODTRAX | Versão 1.3.0
 *
 * Protegido por validação autoritativa no backend (POST /api/v1/gym/personal/verify-session)
 * e por Firestore Security Rules.
 *
 * Ciclo C24 (Complemento §§2, 4, 5, 6, 8, 9, 10):
 * - Dashboard Profissional completo (alunos ativos, solicitações pendentes, alunos com treinos ativos,
 *   treinos próximos da revisão, treinos aguardando atualização, últimas atividades autorizadas,
 *   agenda de acompanhamento, notificações/mensagens e atalhos rápidos).
 * - Criação, atualização e troca versionada imutável de fichas individualizadas (Zero IA).
 * - Biblioteca privada de modelos de treino por profissional.
 * - Agenda privada do profissional com notificação opcional ao aluno (sem reserva física da academia).
 * - Comunicação privada vinculada às fichas de treino (não constitui canal médico/emergencial).
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  BadgeCheck,
  Bell,
  BookMarked,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Dumbbell,
  History,
  Loader2,
  LogOut,
  MessageSquare,
  MessageSquareText,
  Plus,
  RefreshCw,
  Save,
  Search,
  Send,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Upload,
  UserCheck,
  UserPlus,
  Users,
  X,
  XCircle,
} from 'lucide-react';
import { useTenant } from '../context/TenantContext';
import {
  APP_VERSION,
  GYM_AGENDA_ITEM_TYPE_LABELS,
  GYM_CREF_BADGE_DISCLAIMER,
  GYM_PORTAL_INDEPENDENCE_NOTICE,
  GYM_PROFESSIONAL_LINK_STATUS_LABELS,
  GYM_PROFESSIONAL_SERVICE_MODES,
  GYM_PROFESSIONAL_SPECIALTIES_SUGGESTIONS,
  GYM_WORKOUT_DIVISION_LABELS,
  GYM_WORKOUT_MESSAGE_CATEGORY_LABELS,
  GymPersonalBackendVerification,
  GymProfessionalAgendaItem,
  GymProfessionalLink,
  GymWorkoutMessage,
  GymWorkoutPlan,
  GymWorkoutSession,
  GymWorkoutTemplate,
} from '../domain/models';
import { compressGymPhotoFile } from '../services/gymService';
import {
  listProfessionalAgendaFromFirestore,
  listProfessionalAuthorizedSessionsFromFirestore,
  listProfessionalWorkoutMessagesFromFirestore,
  listProfessionalWorkoutPlansFromFirestore,
  listProfessionalWorkoutTemplatesFromFirestore,
} from '../services/gymWorkoutService';
import { listUserGymNotificationsFromFirestore } from '../services/gymEvolutionService';
import { PersonalTrainerAgendaTab } from '../components/gym/PersonalTrainerAgendaTab';
import { PersonalTrainerEvolutionTab } from '../components/gym/PersonalTrainerEvolutionTab';
import { PersonalTrainerMessagesTab } from '../components/gym/PersonalTrainerMessagesTab';
import { PersonalTrainerTemplatesTab } from '../components/gym/PersonalTrainerTemplatesTab';
import { PersonalTrainerWorkoutsTab } from '../components/gym/PersonalTrainerWorkoutsTab';
import { ImageUploadSpecBadge } from '../components/ui/DesignSystem';

type PortalTab =
  | 'overview'
  | 'workouts'
  | 'evolution'
  | 'templates'
  | 'agenda'
  | 'messages'
  | 'students'
  | 'requests'
  | 'profile';

export const PersonalTrainerPortalPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    activeTenant,
    firebaseUser,
    authReady,
    ownGymProfessional,
    professionalGymLinks,
    approvedMembersDirectory,
    gymEquipment,
    gymProfessionalsLoading,
    verifyPersonalPortalSession,
    refreshGymProfessionals,
    inviteResidentToGymLink,
    respondToGymLink,
    updateProfessionalLinkNotes,
    submitOwnGymProfessionalApplication,
    logout,
  } = useTenant();

  const [verifying, setVerifying] = useState(true);
  const [backendAuth, setBackendAuth] = useState<GymPersonalBackendVerification | null>(null);
  const [activeTab, setActiveTab] = useState<PortalTab>('overview');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  // Dados C24 do Portal do Personal Trainer
  const [plans, setPlans] = useState<GymWorkoutPlan[]>([]);
  const [templates, setTemplates] = useState<GymWorkoutTemplate[]>([]);
  const [agendaItems, setAgendaItems] = useState<GymProfessionalAgendaItem[]>([]);
  const [messages, setMessages] = useState<GymWorkoutMessage[]>([]);
  const [authorizedSessions, setAuthorizedSessions] = useState<GymWorkoutSession[]>([]);
  const [unreadProNotificationsCount, setUnreadProNotificationsCount] = useState(0);
  const [c24Loading, setC24Loading] = useState(false);

  // Integração entre Biblioteca de Modelos / Mensagens -> Aba Fichas de Treino
  const [selectedWorkoutStudentLinkId, setSelectedWorkoutStudentLinkId] = useState<string>('');
  const [appliedTemplateDraft, setAppliedTemplateDraft] = useState<{
    template: GymWorkoutTemplate;
    targetLinkId?: string;
  } | null>(null);

  // Busca de alunos ativos e notas profissionais (C23)
  const [studentQuery, setStudentQuery] = useState('');
  const [notesDraftByLinkId, setNotesDraftByLinkId] = useState<Record<string, string>>({});
  const [savingNotesLinkId, setSavingNotesLinkId] = useState<string | null>(null);
  const [endingLink, setEndingLink] = useState<GymProfessionalLink | null>(null);
  const [endReason, setEndReason] = useState('');
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);

  // Convite para morador aprovado (Zero PII)
  const [memberSearch, setMemberSearch] = useState('');
  const [selectedResidentId, setSelectedResidentId] = useState('');
  const [inviteMessage, setInviteMessage] = useState('');
  const [inviting, setInviting] = useState(false);

  // Edição do perfil profissional permitido (CREF bloqueado após aprovação)
  const [profilePhotoUrl, setProfilePhotoUrl] = useState('');
  const [profileBio, setProfileBio] = useState('');
  const [profileAdditionalTraining, setProfileAdditionalTraining] = useState('');
  const [profileExperience, setProfileExperience] = useState('');
  const [profileSpecialties, setProfileSpecialties] = useState<string[]>([]);
  const [customSpecialty, setCustomSpecialty] = useState('');
  const [profileServiceModes, setProfileServiceModes] = useState<string[]>([]);
  const [profileAvailability, setProfileAvailability] = useState('');
  const [profileWhatsapp, setProfileWhatsapp] = useState('');
  const [profileInstagram, setProfileInstagram] = useState('');
  const [profileWebsiteUrl, setProfileWebsiteUrl] = useState('');
  const [profilePublishAuthorized, setProfilePublishAuthorized] = useState(true);
  const [savingProfile, setSavingProfile] = useState(false);

  const loadC24PortalData = useCallback(async () => {
    if (!firebaseUser) return;
    setC24Loading(true);
    try {
      const [
        loadedPlans,
        loadedTemplates,
        loadedAgenda,
        loadedMessages,
        loadedSessions,
        loadedNotifications,
      ] = await Promise.all([
        listProfessionalWorkoutPlansFromFirestore(activeTenant.tenantId, firebaseUser.uid),
        listProfessionalWorkoutTemplatesFromFirestore(activeTenant.tenantId, firebaseUser.uid),
        listProfessionalAgendaFromFirestore(activeTenant.tenantId, firebaseUser.uid),
        listProfessionalWorkoutMessagesFromFirestore(activeTenant.tenantId, firebaseUser.uid),
        listProfessionalAuthorizedSessionsFromFirestore(activeTenant.tenantId, firebaseUser.uid),
        listUserGymNotificationsFromFirestore(activeTenant.tenantId, firebaseUser.uid).catch(
          () => [],
        ),
      ]);
      setPlans(loadedPlans);
      setTemplates(loadedTemplates);
      setAgendaItems(loadedAgenda);
      setMessages(loadedMessages);
      setAuthorizedSessions(loadedSessions);
      setUnreadProNotificationsCount(loadedNotifications.filter((n) => !n.readAtIso).length);
    } catch {
      // Erros individuais já reportados ao console seguro
    } finally {
      setC24Loading(false);
    }
  }, [activeTenant.tenantId, firebaseUser]);

  useEffect(() => {
    if (!authReady) return;
    if (!firebaseUser) {
      navigate('/academia/personal/login', { replace: true });
      return;
    }
    let mounted = true;
    setVerifying(true);
    verifyPersonalPortalSession()
      .then((res) => {
        if (!mounted) return;
        setBackendAuth(res);
        if (res.authorized) {
          void refreshGymProfessionals();
          void loadC24PortalData();
        }
      })
      .finally(() => {
        if (mounted) setVerifying(false);
      });
    return () => {
      mounted = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, firebaseUser?.uid, firebaseUser?.emailVerified, activeTenant.tenantId]);

  useEffect(() => {
    if (!ownGymProfessional) return;
    setProfilePhotoUrl(ownGymProfessional.photoUrl || '');
    setProfileBio(ownGymProfessional.bio || '');
    setProfileAdditionalTraining(ownGymProfessional.additionalTraining || '');
    setProfileExperience(ownGymProfessional.experienceSummary || '');
    setProfileSpecialties(ownGymProfessional.specialties || []);
    setProfileServiceModes(ownGymProfessional.serviceModes || []);
    setProfileAvailability(ownGymProfessional.availabilityHours || '');
    setProfileWhatsapp(ownGymProfessional.whatsapp || '');
    setProfileInstagram(ownGymProfessional.instagram || '');
    setProfileWebsiteUrl(ownGymProfessional.websiteUrl || '');
    setProfilePublishAuthorized(ownGymProfessional.publishAuthorized);
  }, [ownGymProfessional]);

  useEffect(() => {
    setNotesDraftByLinkId((prev) => {
      const next = { ...prev };
      for (const link of professionalGymLinks) {
        if (next[link.linkId] === undefined) {
          next[link.linkId] = link.professionalNotes || '';
        }
      }
      return next;
    });
  }, [professionalGymLinks]);

  const activeLinks = useMemo(
    () =>
      professionalGymLinks.filter(
        (l) => l.status === 'active' && l.residentAuthorizedDataShare && l.professionalAccepted,
      ),
    [professionalGymLinks],
  );

  const activeLinkIdsSet = useMemo(
    () => new Set(activeLinks.map((l) => l.linkId)),
    [activeLinks],
  );

  const incomingRequests = useMemo(
    () => professionalGymLinks.filter((l) => l.status === 'requested'),
    [professionalGymLinks],
  );

  const outgoingInvites = useMemo(
    () => professionalGymLinks.filter((l) => l.status === 'awaiting_acceptance'),
    [professionalGymLinks],
  );

  const historicalLinks = useMemo(
    () =>
      professionalGymLinks.filter((l) =>
        ['ended', 'revoked', 'declined'].includes(l.status),
      ),
    [professionalGymLinks],
  );

  // Indicadores do Dashboard Profissional (Complemento §2)
  const activePlans = useMemo(
    () =>
      plans.filter(
        (p) => p.status === 'active' && (!p.linkId || activeLinkIdsSet.has(p.linkId)),
      ),
    [plans, activeLinkIdsSet],
  );

  const studentsWithActiveWorkoutsCount = useMemo(() => {
    const set = new Set<string>();
    for (const p of activePlans) {
      set.add(p.residentUserId);
    }
    return set.size;
  }, [activePlans]);

  const workoutsNearReview = useMemo(() => {
    const now = Date.now();
    const limitMs = 7 * 86400000;
    return activePlans.filter((p) => {
      if (!p.reviewDate) return false;
      const diff = new Date(p.reviewDate).getTime() - now;
      return diff >= -86400000 && diff <= limitMs;
    });
  }, [activePlans]);

  const openStudentMessages = useMemo(
    () =>
      messages.filter(
        (m) =>
          m.status === 'open' &&
          m.senderRole === 'resident' &&
          activeLinkIdsSet.has(m.linkId),
      ),
    [messages, activeLinkIdsSet],
  );

  const workoutsAwaitingUpdate = useMemo(() => {
    const now = Date.now();
    const planIdsWithRevisionRequest = new Set(
      openStudentMessages
        .filter((m) =>
          ['solicitar_revisao', 'solicitar_substituicao', 'relatar_dificuldade'].includes(
            m.category,
          ),
        )
        .map((m) => m.planId),
    );
    return activePlans.filter((p) => {
      if (planIdsWithRevisionRequest.has(p.planId)) return true;
      if (p.reviewDate && new Date(p.reviewDate).getTime() < now - 86400000) return true;
      return false;
    });
  }, [activePlans, openStudentMessages]);

  const upcomingAgendaItems = useMemo(
    () => agendaItems.filter((a) => a.status === 'scheduled').slice(0, 6),
    [agendaItems],
  );

  const recentAuthorizedActivities = useMemo(
    () =>
      authorizedSessions
        .filter((s) => !s.linkId || activeLinkIdsSet.has(s.linkId))
        .slice(0, 6),
    [authorizedSessions, activeLinkIdsSet],
  );

  const filteredActiveLinks = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q) return activeLinks;
    return activeLinks.filter(
      (l) =>
        l.residentName.toLowerCase().includes(q) ||
        (l.residentLotLabel || '').toLowerCase().includes(q) ||
        (l.professionalNotes || '').toLowerCase().includes(q),
    );
  }, [activeLinks, studentQuery]);

  const invitableMembers = useMemo(() => {
    const busyResidentIds = new Set(
      professionalGymLinks
        .filter((l) => ['active', 'requested', 'awaiting_acceptance'].includes(l.status))
        .map((l) => l.residentUserId),
    );
    const q = memberSearch.trim().toLowerCase();
    return approvedMembersDirectory.filter((m) => {
      if (firebaseUser && m.userId === firebaseUser.uid) return false;
      if (busyResidentIds.has(m.userId)) return false;
      if (!q) return true;
      return m.displayName.toLowerCase().includes(q);
    });
  }, [approvedMembersDirectory, firebaseUser, memberSearch, professionalGymLinks]);

  const handleDecision = async (
    link: GymProfessionalLink,
    decision: 'accept' | 'decline' | 'end',
    reason?: string,
  ) => {
    setFeedback(null);
    setActionBusyId(link.linkId);
    try {
      const res = await respondToGymLink({
        link,
        actorRole: 'professional',
        decision,
        reason,
      });
      setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
      if (res.ok && decision === 'end') {
        setEndingLink(null);
        setEndReason('');
      }
      await loadC24PortalData();
    } finally {
      setActionBusyId(null);
    }
  };

  const handleSaveNotes = async (linkId: string) => {
    setFeedback(null);
    setSavingNotesLinkId(linkId);
    try {
      const res = await updateProfessionalLinkNotes(linkId, notesDraftByLinkId[linkId] || '');
      setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
    } finally {
      setSavingNotesLinkId(null);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    const member = approvedMembersDirectory.find((m) => m.userId === selectedResidentId);
    if (!member) {
      setFeedback({ type: 'error', text: 'Selecione um morador aprovado para enviar o convite.' });
      return;
    }
    setInviting(true);
    try {
      const res = await inviteResidentToGymLink(
        member.userId,
        member.displayName,
        inviteMessage.trim(),
      );
      setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
      if (res.ok) {
        setSelectedResidentId('');
        setInviteMessage('');
        setMemberSearch('');
      }
    } finally {
      setInviting(false);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await compressGymPhotoFile(file);
      setProfilePhotoUrl(dataUrl);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao processar imagem.',
      });
    }
  };

  const toggleSpecialty = (spec: string) => {
    setProfileSpecialties((prev) =>
      prev.includes(spec) ? prev.filter((item) => item !== spec) : [...prev, spec].slice(0, 10),
    );
  };

  const addCustomSpecialty = () => {
    const clean = customSpecialty.trim();
    if (!clean) return;
    if (!profileSpecialties.includes(clean)) {
      setProfileSpecialties((prev) => [...prev, clean].slice(0, 10));
    }
    setCustomSpecialty('');
  };

  const toggleServiceMode = (mode: string) => {
    setProfileServiceModes((prev) =>
      prev.includes(mode) ? prev.filter((item) => item !== mode) : [...prev, mode].slice(0, 6),
    );
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownGymProfessional) return;
    setFeedback(null);
    setSavingProfile(true);
    try {
      const res = await submitOwnGymProfessionalApplication({
        fullName: ownGymProfessional.fullName,
        lotLabel: ownGymProfessional.lotLabel || '',
        photoUrl: profilePhotoUrl,
        crefNumber: ownGymProfessional.crefNumber,
        regionalCouncil: ownGymProfessional.regionalCouncil,
        councilState: ownGymProfessional.councilState,
        specialties: profileSpecialties,
        bio: profileBio,
        additionalTraining: profileAdditionalTraining,
        experienceSummary: profileExperience,
        serviceModes: profileServiceModes,
        availabilityHours: profileAvailability,
        whatsapp: profileWhatsapp,
        instagram: profileInstagram,
        websiteUrl: profileWebsiteUrl,
        publishAuthorized: profilePublishAuthorized,
      });
      setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
    } finally {
      setSavingProfile(false);
    }
  };

  if (!authReady || verifying) {
    return (
      <div className="min-h-screen bg-[#F5F2E9] flex flex-col items-center justify-center gap-3 px-4 text-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#39775B]" />
        <p className="text-sm font-medium text-[#143D30]">
          Validando permissão profissional e CREF no servidor...
        </p>
      </div>
    );
  }

  if (!backendAuth?.authorized) {
    return (
      <div className="min-h-screen bg-[#F5F2E9] flex items-center justify-center px-4 py-10">
        <div className="max-w-lg w-full bg-white rounded-2xl border border-[#143D30]/15 p-6 sm:p-8 space-y-5 shadow-sm">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <ShieldAlert className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-[#143D30]">
                Acesso ao Portal Profissional bloqueado
              </h1>
              <p className="text-sm text-[#143D30]/75 mt-1 leading-relaxed">
                {backendAuth?.message ||
                  'Sua conta não possui habilitação profissional ativa ou CREF verificado pelo Master.'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5 pt-2">
            <Link
              to="/academia/personal/login"
              className="px-4 py-2.5 rounded-xl bg-[#143D30] text-white text-sm font-semibold hover:bg-[#1e5241]"
            >
              Voltar ao Login Profissional
            </Link>
            <Link
              to="/"
              className="px-4 py-2.5 rounded-xl border border-[#143D30]/20 text-sm font-semibold text-[#143D30] hover:bg-[#F5F2E9]"
            >
              Ir para Área do Morador
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const profDisplayName =
    ownGymProfessional?.fullName || firebaseUser?.displayName || 'Personal Trainer';
  const profCref = ownGymProfessional?.crefNumber || backendAuth.crefNumber || '';
  const profCouncil =
    ownGymProfessional?.regionalCouncil || backendAuth.regionalCouncil || '';
  const profUf = ownGymProfessional?.councilState || backendAuth.councilState || '';
  const profCrefRegionLabel = `${profCouncil}/${profUf}`.replace(/^\/|\/$/g, '') || 'CONFEF';

  return (
    <div className="min-h-screen bg-[#F5F2E9] text-[#143D30] flex flex-col">
      {/* Cabeçalho profissional com alternância de ambiente */}
      <header className="bg-[#143D30] text-white border-b border-[#39775B]/40 sticky top-0 z-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-[#C8AD77] text-[#143D30] flex items-center justify-center shrink-0">
              <Dumbbell className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] uppercase tracking-[0.14em] text-[#C8AD77] font-semibold truncate">
                Portal do Personal Trainer · {activeTenant.name}
              </p>
              <div className="flex items-center gap-2 min-w-0">
                <h1 className="text-sm sm:text-base font-bold truncate">{profDisplayName}</h1>
                <span className="hidden sm:inline text-xs text-[#F5F2E9]/75 font-mono tabular-nums shrink-0">
                  · {profCref} ({profCrefRegionLabel})
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void loadC24PortalData()}
              className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-[#F5F2E9] transition-colors"
              title="Atualizar indicadores do portal"
            >
              <RefreshCw className={`w-4 h-4 ${c24Loading ? 'animate-spin' : ''}`} />
            </button>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs sm:text-sm font-medium text-[#F5F2E9] transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span className="hidden sm:inline">Área do Morador</span>
              <span className="sm:hidden">Morador</span>
            </Link>
            <button
              type="button"
              onClick={() => void logout()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/20 hover:bg-white/10 text-xs sm:text-sm font-medium text-[#F5F2E9] transition-colors"
              title="Encerrar sessão"
            >
              <LogOut className="w-4 h-4" />
              <span className="hidden md:inline">Sair</span>
            </button>
          </div>
        </div>

        {/* Navegação secundária do Portal (C23 + C24) */}
        <div className="bg-[#0f2f25] border-t border-white/10">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto">
            {(
              [
                { id: 'overview', label: 'Dashboard Profissional', icon: ShieldCheck },
                {
                  id: 'workouts',
                  label: `Fichas de Treino (${activePlans.length})`,
                  icon: ClipboardList,
                },
                {
                  id: 'evolution',
                  label: `Evolução & Alertas${unreadProNotificationsCount > 0 ? ` (${unreadProNotificationsCount})` : ''}`,
                  icon: TrendingUp,
                },
                {
                  id: 'templates',
                  label: `Biblioteca de Modelos (${templates.length})`,
                  icon: BookMarked,
                },
                {
                  id: 'agenda',
                  label: `Agenda (${upcomingAgendaItems.length})`,
                  icon: CalendarClock,
                },
                {
                  id: 'messages',
                  label: `Comunicação (${openStudentMessages.length})`,
                  icon: MessageSquare,
                },
                {
                  id: 'students',
                  label: `Alunos Ativos (${activeLinks.length})`,
                  icon: Users,
                },
                {
                  id: 'requests',
                  label: `Solicitações (${incomingRequests.length + outgoingInvites.length})`,
                  icon: UserPlus,
                },
                { id: 'profile', label: 'Meu Perfil', icon: BadgeCheck },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const isCurrent = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setFeedback(null);
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-3 text-xs sm:text-sm font-semibold border-b-2 whitespace-nowrap transition-colors ${
                    isCurrent
                      ? 'border-[#C8AD77] text-[#C8AD77]'
                      : 'border-transparent text-[#F5F2E9]/75 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
        {feedback && (
          <div
            role="status"
            className={`rounded-xl p-4 text-sm flex items-start justify-between gap-3 border ${
              feedback.type === 'success'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-red-50 border-red-200 text-red-900'
            }`}
          >
            <div className="flex items-start gap-2.5">
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-700" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              )}
              <span>{feedback.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setFeedback(null)}
              className="text-current opacity-60 hover:opacity-100"
              aria-label="Fechar aviso"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* TAB 1: DASHBOARD PROFISSIONAL (COMPLEMENTO §2) */}
        {activeTab === 'overview' && (
          <div className="space-y-6">
            {/* Barra de atalhos rápidos para criação e atualização de fichas */}
            <div className="bg-white rounded-2xl border border-[#143D30]/12 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-[#143D30]">
                  Painel Operacional do Personal Trainer
                </h2>
                <p className="text-xs text-[#143D30]/70 mt-0.5">
                  Acesso rápido às prescrições individualizadas, biblioteca de modelos, agenda de
                  acompanhamento e notificações dos alunos autorizados.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('workouts')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#143D30] text-white text-xs sm:text-sm font-semibold hover:bg-[#1e5241]"
                >
                  <Plus className="w-4 h-4" />
                  <span>Criar / Atualizar Ficha de Treino</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('templates')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#143D30]/20 text-[#143D30] text-xs sm:text-sm font-semibold hover:bg-[#F5F2E9]"
                >
                  <BookMarked className="w-4 h-4 text-[#39775B]" />
                  <span>Biblioteca de Modelos</span>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('agenda')}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#143D30]/20 text-[#143D30] text-xs sm:text-sm font-semibold hover:bg-[#F5F2E9]"
                >
                  <CalendarClock className="w-4 h-4 text-[#C8AD77]" />
                  <span>Agenda</span>
                </button>
              </div>
            </div>

            {/* Indicadores principais exigidos pelo Complemento §2 */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3.5">
              <div className="bg-white rounded-2xl border border-[#143D30]/12 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#143D30]/60">
                  Total de alunos ativos
                </p>
                <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-[#143D30] tabular-nums">
                  {activeLinks.length}
                </p>
                <p className="mt-1 text-[11px] text-[#39775B]">Vínculo bilateral autorizado</p>
              </div>

              <div className="bg-white rounded-2xl border border-[#143D30]/12 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#143D30]/60">
                  Solicitações pendentes
                </p>
                <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-[#143D30] tabular-nums">
                  {incomingRequests.length}
                </p>
                <p className="mt-1 text-[11px] text-[#143D30]/65">
                  +{outgoingInvites.length} convite(s) enviado(s)
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-[#143D30]/12 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#143D30]/60">
                  Alunos c/ treinos ativos
                </p>
                <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-[#143D30] tabular-nums">
                  {studentsWithActiveWorkoutsCount}
                </p>
                <p className="mt-1 text-[11px] text-[#39775B]">
                  {activePlans.length} ficha(s) vigente(s)
                </p>
              </div>

              <div className="bg-white rounded-2xl border border-[#143D30]/12 p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#143D30]/60">
                  Próximos da revisão
                </p>
                <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-amber-800 tabular-nums">
                  {workoutsNearReview.length}
                </p>
                <p className="mt-1 text-[11px] text-[#143D30]/65">Revisão nos próximos 7 dias</p>
              </div>

              <div className="bg-white rounded-2xl border border-[#143D30]/12 p-4 col-span-2 sm:col-span-1">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#143D30]/60">
                  Aguardando atualização
                </p>
                <p className="mt-1.5 text-2xl sm:text-3xl font-bold text-[#143D30] tabular-nums">
                  {workoutsAwaitingUpdate.length}
                </p>
                <p className="mt-1 text-[11px] text-[#143D30]/65">
                  Revisão solicitada ou vencida
                </p>
              </div>
            </div>

            {/* Grade do Dashboard: Treinos próximos de revisão / aguardando atualização + Últimas atividades dos alunos autorizados */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Treinos próximos da revisão & aguardando atualização */}
              <section className="lg:col-span-6 bg-white rounded-2xl border border-[#143D30]/12 p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-[#143D30] flex items-center gap-2">
                    <Clock className="w-4 h-4 text-amber-700" />
                    <span>Fichas próximas da revisão ou aguardando atualização</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('workouts')}
                    className="text-xs font-semibold text-[#39775B] hover:underline"
                  >
                    Ver todas
                  </button>
                </div>

                {workoutsNearReview.length === 0 && workoutsAwaitingUpdate.length === 0 ? (
                  <p className="text-xs text-[#143D30]/65 py-3">
                    Nenhuma ficha prescrita com revisão pendente nos próximos 7 dias.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {Array.from(
                      new Map(
                        [...workoutsAwaitingUpdate, ...workoutsNearReview].map((p) => [
                          p.planId,
                          p,
                        ]),
                      ).values(),
                    )
                      .slice(0, 5)
                      .map((plan) => (
                        <div
                          key={plan.planId}
                          className="rounded-xl border border-[#143D30]/12 p-3.5 flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <p className="text-xs sm:text-sm font-bold text-[#143D30] truncate">
                              {plan.title} (v{plan.versionNumber})
                            </p>
                            <p className="text-xs text-[#143D30]/70">
                              Aluno: {plan.residentName} · Revisão:{' '}
                              <strong>{plan.reviewDate || 'Solicitada pelo aluno'}</strong>
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (plan.linkId) setSelectedWorkoutStudentLinkId(plan.linkId);
                              setActiveTab('workouts');
                            }}
                            className="px-3 py-1.5 rounded-lg bg-[#143D30] text-white text-xs font-semibold hover:bg-[#1e5241] shrink-0"
                          >
                            Atualizar
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </section>

              {/* Últimas atividades dos alunos autorizados */}
              <section className="lg:col-span-6 bg-white rounded-2xl border border-[#143D30]/12 p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-[#143D30] flex items-center gap-2">
                    <Activity className="w-4 h-4 text-[#39775B]" />
                    <span>Últimas atividades dos alunos autorizados</span>
                  </h3>
                  <span className="text-[11px] font-semibold text-[#143D30]/60">
                    Sessões executadas
                  </span>
                </div>

                {recentAuthorizedActivities.length === 0 ? (
                  <p className="text-xs text-[#143D30]/65 py-3">
                    Nenhuma sessão de treino registrada pelos alunos autorizados até o momento.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {recentAuthorizedActivities.map((sess) => (
                      <div
                        key={sess.sessionId}
                        className="rounded-xl border border-[#143D30]/12 p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-[#143D30]">
                              {sess.residentName}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-[#F5F2E9] text-[11px] font-semibold text-[#143D30]">
                              {GYM_WORKOUT_DIVISION_LABELS[sess.division]} · v{sess.planVersion}
                            </span>
                          </div>
                          <p className="text-xs text-[#143D30]/75 truncate mt-0.5">
                            {sess.planTitle} · {sess.completedExercisesCount}/
                            {sess.totalExercisesPlanned} exercícios ({sess.totalSetsRecorded} séries)
                          </p>
                        </div>
                        <span className="text-[11px] text-[#143D30]/60 tabular-nums shrink-0">
                          {sess.startedAtIso
                            ? new Date(sess.startedAtIso).toLocaleDateString('pt-BR')
                            : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Grade secundária: Agenda de acompanhamento + Notificações e mensagens dos alunos */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              {/* Agenda de acompanhamento */}
              <section className="lg:col-span-6 bg-white rounded-2xl border border-[#143D30]/12 p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-[#143D30] flex items-center gap-2">
                    <CalendarClock className="w-4 h-4 text-[#C8AD77]" />
                    <span>Agenda de acompanhamento</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('agenda')}
                    className="text-xs font-semibold text-[#39775B] hover:underline"
                  >
                    Abrir agenda
                  </button>
                </div>

                {upcomingAgendaItems.length === 0 ? (
                  <p className="text-xs text-[#143D30]/65 py-3">
                    Nenhum atendimento ou revisão agendado na sua agenda privada.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {upcomingAgendaItems.map((ag) => (
                      <div
                        key={ag.agendaId}
                        className="rounded-xl border border-[#143D30]/12 p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs sm:text-sm font-bold text-[#143D30] truncate">
                            {ag.title}
                          </p>
                          <p className="text-xs text-[#143D30]/70">
                            {GYM_AGENDA_ITEM_TYPE_LABELS[ag.itemType]}
                            {ag.residentName ? ` · Aluno: ${ag.residentName}` : ''}
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded bg-[#F5F2E9] text-xs font-mono font-bold text-[#143D30] tabular-nums shrink-0">
                          {ag.scheduledDate}
                          {ag.scheduledTime ? ` ${ag.scheduledTime}` : ''}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {/* Notificações & Comunicação dos Alunos */}
              <section className="lg:col-span-6 bg-white rounded-2xl border border-[#143D30]/12 p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm sm:text-base font-bold text-[#143D30] flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[#39775B]" />
                    <span>Notificações e comunicações pendentes</span>
                  </h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab('messages')}
                    className="text-xs font-semibold text-[#39775B] hover:underline"
                  >
                    Ver comunicação
                  </button>
                </div>

                {openStudentMessages.length === 0 && incomingRequests.length === 0 ? (
                  <p className="text-xs text-[#143D30]/65 py-3">
                    Nenhuma dúvida de exercício ou solicitação pendente no momento.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {incomingRequests.map((req) => (
                      <div
                        key={req.linkId}
                        className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-3 flex items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-xs font-bold text-emerald-950">
                            Nova solicitação de acompanhamento: {req.residentName}
                          </p>
                          <p className="text-[11px] text-emerald-800">
                            Autorização de compartilhamento concedida pelo morador
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('requests')}
                          className="px-2.5 py-1 rounded-lg bg-emerald-800 text-white text-xs font-semibold"
                        >
                          Analisar
                        </button>
                      </div>
                    ))}

                    {openStudentMessages.slice(0, 4).map((msg) => (
                      <div
                        key={msg.messageId}
                        className="rounded-xl border border-[#143D30]/12 p-3 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[#143D30] truncate">
                            {msg.residentName} · {GYM_WORKOUT_MESSAGE_CATEGORY_LABELS[msg.category]}
                          </p>
                          <p className="text-xs text-[#143D30]/75 truncate">{msg.messageText}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setActiveTab('messages')}
                          className="px-2.5 py-1 rounded-lg border border-[#143D30]/20 text-xs font-semibold text-[#143D30] shrink-0"
                        >
                          Responder
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            </div>

            {/* Identificação institucional e CREF */}
            <section className="bg-white rounded-2xl border border-[#143D30]/12 p-5 sm:p-6 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <BadgeCheck className="w-5 h-5 text-emerald-700" />
                  <h3 className="text-sm font-bold text-[#143D30]">
                    Credencial Profissional Verificada · {profDisplayName} (CREF {profCref} ·{' '}
                    {profCrefRegionLabel})
                  </h3>
                </div>
                <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 rounded-md">
                  Habilitação Profissional Ativa
                </span>
              </div>
              <div className="rounded-xl bg-[#F5F2E9] p-3.5 text-xs text-[#143D30]/80 leading-relaxed space-y-1">
                <p>{GYM_CREF_BADGE_DISCLAIMER}</p>
                <p>{GYM_PORTAL_INDEPENDENCE_NOTICE}</p>
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: FICHAS DE TREINO INDIVIDUALIZADAS E VERSIONAMENTO (COMPLEMENTO §§4, 5, 10) */}
        {activeTab === 'workouts' && firebaseUser && (
          <PersonalTrainerWorkoutsTab
            tenantId={activeTenant.tenantId}
            professionalUserId={firebaseUser.uid}
            professionalName={profDisplayName}
            professionalCrefNumber={profCref}
            professionalCrefRegion={profCrefRegionLabel}
            activeLinks={activeLinks}
            gymEquipment={gymEquipment}
            plans={plans}
            loading={c24Loading}
            initialStudentLinkId={selectedWorkoutStudentLinkId}
            appliedTemplateDraft={appliedTemplateDraft}
            onClearAppliedTemplateDraft={() => setAppliedTemplateDraft(null)}
            onPlansChanged={loadC24PortalData}
            onTemplatesChanged={loadC24PortalData}
            onFeedback={setFeedback}
          />
        )}

        {/* TAB 2B: EVOLUÇÃO DE ALUNOS AUTORIZADOS E NOTIFICAÇÕES (CICLO C25) */}
        {activeTab === 'evolution' && firebaseUser && (
          <PersonalTrainerEvolutionTab
            tenantId={activeTenant.tenantId}
            professionalUserId={firebaseUser.uid}
            activeLinks={activeLinks}
            plans={plans}
            authorizedSessions={authorizedSessions}
            onUnreadCountChange={setUnreadProNotificationsCount}
          />
        )}

        {/* TAB 3: BIBLIOTECA PRIVADA DE MODELOS (COMPLEMENTO §6) */}
        {activeTab === 'templates' && firebaseUser && (
          <PersonalTrainerTemplatesTab
            tenantId={activeTenant.tenantId}
            professionalUserId={firebaseUser.uid}
            templates={templates}
            activeLinks={activeLinks}
            gymEquipment={gymEquipment}
            loading={c24Loading}
            onTemplatesChanged={loadC24PortalData}
            onApplyTemplateToStudent={(template, targetLinkId) => {
              if (targetLinkId) {
                setSelectedWorkoutStudentLinkId(targetLinkId);
              }
              setAppliedTemplateDraft({ template, targetLinkId });
              setActiveTab('workouts');
            }}
            onFeedback={setFeedback}
          />
        )}

        {/* TAB 4: AGENDA PRIVADA DO PROFISSIONAL (COMPLEMENTO §8) */}
        {activeTab === 'agenda' && firebaseUser && (
          <PersonalTrainerAgendaTab
            tenantId={activeTenant.tenantId}
            professionalUserId={firebaseUser.uid}
            professionalName={profDisplayName}
            agendaItems={agendaItems}
            activeLinks={activeLinks}
            plans={plans}
            loading={c24Loading}
            onAgendaChanged={loadC24PortalData}
            onFeedback={setFeedback}
          />
        )}

        {/* TAB 5: COMUNICAÇÃO PRIVADA VINCULADA ÀS FICHAS (COMPLEMENTO §9) */}
        {activeTab === 'messages' && firebaseUser && (
          <PersonalTrainerMessagesTab
            tenantId={activeTenant.tenantId}
            professionalUserId={firebaseUser.uid}
            professionalName={profDisplayName}
            messages={messages}
            plans={plans}
            loading={c24Loading}
            onMessagesChanged={loadC24PortalData}
            onJumpToUpdatePlan={(plan) => {
              if (plan.linkId) {
                setSelectedWorkoutStudentLinkId(plan.linkId);
              }
              setActiveTab('workouts');
            }}
            onFeedback={setFeedback}
          />
        )}

        {/* TAB 6: MEUS ALUNOS ATIVOS (C23 + ATALHO DIRETO PARA FICHAS C24) */}
        {activeTab === 'students' && (
          <div className="space-y-5">
            <div className="bg-white rounded-2xl border border-[#143D30]/12 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-bold text-[#143D30]">
                  Alunos com acompanhamento ativo ({activeLinks.length})
                </h2>
                <p className="text-xs text-[#143D30]/70 mt-0.5">
                  Acesso restrito exclusivamente a moradores com vínculo ativo e autorização
                  bilateral vigente.
                </p>
              </div>
              <div className="relative w-full sm:w-72">
                <Search className="w-4 h-4 text-[#143D30]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={studentQuery}
                  onChange={(e) => setStudentQuery(e.target.value)}
                  placeholder="Pesquisar aluno ou observação..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-[#143D30]/20 text-sm focus:outline-none focus:ring-2 focus:ring-[#39775B]"
                />
              </div>
            </div>

            {gymProfessionalsLoading ? (
              <div className="py-10 flex justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-[#39775B]" />
              </div>
            ) : filteredActiveLinks.length === 0 ? (
              <div className="bg-white rounded-2xl border border-[#143D30]/12 p-10 text-center space-y-2">
                <Users className="w-8 h-8 text-[#143D30]/35 mx-auto" />
                <p className="text-sm font-semibold text-[#143D30]">
                  Nenhum aluno ativo encontrado
                </p>
                <p className="text-xs text-[#143D30]/65 max-w-md mx-auto">
                  Aceite solicitações de moradores ou envie convites na aba &ldquo;Solicitações&rdquo;
                  para iniciar um acompanhamento autorizado.
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {filteredActiveLinks.map((link) => {
                  const studentPlansCount = plans.filter(
                    (p) => p.linkId === link.linkId && p.status === 'active',
                  ).length;

                  return (
                    <article
                      key={link.linkId}
                      className="bg-white rounded-2xl border border-[#143D30]/12 p-5 sm:p-6 space-y-4"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-[#143D30]/10 pb-4">
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h3 className="text-base font-bold text-[#143D30]">
                              {link.residentName}
                            </h3>
                            {link.residentLotLabel && (
                              <span className="text-xs font-medium text-[#143D30]/65">
                                · {link.residentLotLabel}
                              </span>
                            )}
                            <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded">
                              Autorização ativa
                            </span>
                            <span className="text-[11px] font-semibold text-[#143D30] bg-[#F5F2E9] border border-[#143D30]/15 px-2 py-0.5 rounded">
                              {studentPlansCount} ficha(s) vigente(s)
                            </span>
                          </div>
                          <p className="text-xs text-[#143D30]/60 mt-1 tabular-nums">
                            Autorizado pelo morador em:{' '}
                            {link.residentAuthorizedAt
                              ? new Date(link.residentAuthorizedAt).toLocaleDateString('pt-BR')
                              : 'Registrado'}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedWorkoutStudentLinkId(link.linkId);
                              setActiveTab('workouts');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#143D30] text-white text-xs font-semibold hover:bg-[#1e5241]"
                          >
                            <ClipboardList className="w-3.5 h-3.5" />
                            <span>Gerenciar Fichas de Treino</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEndingLink(link);
                              setEndReason('');
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 text-xs font-semibold text-red-700 hover:bg-red-50"
                          >
                            <XCircle className="w-3.5 h-3.5" />
                            <span>Encerrar acompanhamento</span>
                          </button>
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label
                          htmlFor={`notes-${link.linkId}`}
                          className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-[#143D30]/75"
                        >
                          <MessageSquareText className="w-3.5 h-3.5 text-[#39775B]" />
                          <span>Observações profissionais relacionadas ao treino</span>
                        </label>
                        <textarea
                          id={`notes-${link.linkId}`}
                          rows={3}
                          maxLength={1000}
                          value={notesDraftByLinkId[link.linkId] ?? ''}
                          onChange={(e) =>
                            setNotesDraftByLinkId((prev) => ({
                              ...prev,
                              [link.linkId]: e.target.value,
                            }))
                          }
                          placeholder="Registre objetivos gerais de treino, preferências de horário, foco de acompanhamento (sem diagnósticos clínicos)..."
                          className="w-full px-3.5 py-2.5 rounded-xl border border-[#143D30]/20 text-sm focus:outline-none focus:ring-2 focus:ring-[#39775B]"
                        />
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-[11px] text-[#143D30]/55 tabular-nums">
                            {(notesDraftByLinkId[link.linkId] || '').length}/1000 caracteres
                          </span>
                          <button
                            type="button"
                            disabled={savingNotesLinkId === link.linkId}
                            onClick={() => void handleSaveNotes(link.linkId)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#39775B] text-white text-xs font-semibold hover:bg-[#2d6149] disabled:opacity-60"
                          >
                            {savingNotesLinkId === link.linkId ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Save className="w-3.5 h-3.5" />
                            )}
                            <span>Salvar observações</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 7: SOLICITAÇÕES, CONVITES E HISTÓRICO */}
        {activeTab === 'requests' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            <section className="lg:col-span-7 space-y-5">
              <div className="bg-white rounded-2xl border border-[#143D30]/12 p-5 sm:p-6 space-y-4">
                <h2 className="text-base font-bold text-[#143D30] flex items-center gap-2">
                  <UserCheck className="w-4 h-4 text-[#39775B]" />
                  <span>Solicitações recebidas de moradores ({incomingRequests.length})</span>
                </h2>

                {incomingRequests.length === 0 ? (
                  <p className="text-xs text-[#143D30]/65 py-3">
                    Nenhuma solicitação pendente de análise no momento.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {incomingRequests.map((req) => (
                      <div
                        key={req.linkId}
                        className="rounded-xl border border-[#143D30]/12 p-4 space-y-3"
                      >
                        <div>
                          <p className="text-sm font-bold text-[#143D30]">
                            {req.residentName}{' '}
                            {req.residentLotLabel && (
                              <span className="font-normal text-xs text-[#143D30]/65">
                                · {req.residentLotLabel}
                              </span>
                            )}
                          </p>
                          <p className="text-xs text-emerald-800 mt-0.5">
                            O morador autorizou o compartilhamento de dados de treino para iniciar o
                            acompanhamento.
                          </p>
                          {req.requestMessage && (
                            <p className="mt-2 text-xs text-[#143D30]/80 bg-[#F5F2E9] rounded-lg p-2.5">
                              “{req.requestMessage}”
                            </p>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={actionBusyId === req.linkId}
                            onClick={() => void handleDecision(req, 'accept')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#143D30] text-white text-xs font-semibold hover:bg-[#1e5241] disabled:opacity-60"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Aceitar acompanhamento</span>
                          </button>
                          <button
                            type="button"
                            disabled={actionBusyId === req.linkId}
                            onClick={() => void handleDecision(req, 'decline')}
                            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-red-200 text-red-700 text-xs font-semibold hover:bg-red-50 disabled:opacity-60"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Recusar</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-2xl border border-[#143D30]/12 p-5 sm:p-6 space-y-4">
                <h2 className="text-base font-bold text-[#143D30]">
                  Convites enviados aguardando aceite ({outgoingInvites.length})
                </h2>
                {outgoingInvites.length === 0 ? (
                  <p className="text-xs text-[#143D30]/65">
                    Nenhum convite pendente de resposta no momento.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {outgoingInvites.map((inv) => (
                      <div
                        key={inv.linkId}
                        className="rounded-xl border border-[#143D30]/12 p-3.5 flex items-center justify-between gap-3"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-[#143D30] truncate">
                            {inv.residentName}
                          </p>
                          <p className="text-xs text-[#143D30]/65">
                            Aguardando aceite bilateral e autorização do morador.
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={actionBusyId === inv.linkId}
                          onClick={() => void handleDecision(inv, 'decline')}
                          className="text-xs font-semibold text-red-700 hover:underline shrink-0"
                        >
                          Cancelar convite
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {historicalLinks.length > 0 && (
                <div className="bg-white rounded-2xl border border-[#143D30]/12 p-5 sm:p-6 space-y-3">
                  <h2 className="text-sm font-bold text-[#143D30] flex items-center gap-2">
                    <History className="w-4 h-4 text-[#143D30]/60" />
                    <span>Histórico de vínculos encerrados/recusados ({historicalLinks.length})</span>
                  </h2>
                  <div className="divide-y divide-[#143D30]/10">
                    {historicalLinks.map((item) => (
                      <div
                        key={item.linkId}
                        className="py-2.5 flex items-center justify-between gap-3 text-xs"
                      >
                        <div>
                          <p className="font-semibold text-[#143D30]">{item.residentName}</p>
                          {item.endedReason && (
                            <p className="text-[#143D30]/65">Motivo: {item.endedReason}</p>
                          )}
                        </div>
                        <span className="font-semibold text-[#143D30]/70">
                          {GYM_PROFESSIONAL_LINK_STATUS_LABELS[item.status]}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>

            {/* Convidar morador aprovado (Zero PII) */}
            <section className="lg:col-span-5 bg-white rounded-2xl border border-[#143D30]/12 p-5 sm:p-6 space-y-4 self-start">
              <div>
                <h2 className="text-base font-bold text-[#143D30] flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-[#39775B]" />
                  <span>Convidar morador aprovado</span>
                </h2>
                <p className="text-xs text-[#143D30]/70 mt-1 leading-relaxed">
                  Pesquise pelo nome público de moradores aprovados. Por privacidade (LGPD), dados
                  pessoais não são exibidos; o acompanhamento só inicia após aceite explícito do
                  morador.
                </p>
              </div>

              <form onSubmit={handleSendInvite} className="space-y-3.5">
                <div>
                  <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                    Filtrar morador aprovado
                  </label>
                  <input
                    type="search"
                    value={memberSearch}
                    onChange={(e) => setMemberSearch(e.target.value)}
                    placeholder="Digite o nome do morador..."
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm focus:outline-none focus:ring-2 focus:ring-[#39775B]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                    Selecionar morador
                  </label>
                  <select
                    required
                    value={selectedResidentId}
                    onChange={(e) => setSelectedResidentId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl border border-[#143D30]/20 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#39775B]"
                  >
                    <option value="">Selecione um morador aprovado...</option>
                    {invitableMembers.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.displayName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                    Mensagem de convite (opcional)
                  </label>
                  <textarea
                    rows={3}
                    maxLength={500}
                    value={inviteMessage}
                    onChange={(e) => setInviteMessage(e.target.value)}
                    placeholder="Ex.: Olá! Conforme conversamos, envio o convite para iniciarmos seu acompanhamento pela Academia Conecta."
                    className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm focus:outline-none focus:ring-2 focus:ring-[#39775B]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={inviting || !selectedResidentId}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#143D30] text-white text-sm font-semibold hover:bg-[#1e5241] disabled:opacity-60 flex items-center justify-center gap-2"
                >
                  {inviting ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Send className="w-4 h-4" />
                  )}
                  <span>Enviar convite bilateral</span>
                </button>
              </form>
            </section>
          </div>
        )}

        {/* TAB 8: MEU PERFIL PROFISSIONAL */}
        {activeTab === 'profile' && ownGymProfessional && (
          <form
            onSubmit={handleSaveProfile}
            className="bg-white rounded-2xl border border-[#143D30]/12 p-6 sm:p-8 space-y-6"
          >
            <div className="border-b border-[#143D30]/10 pb-4">
              <h2 className="text-lg font-bold text-[#143D30]">
                Meu Perfil Profissional no Guia da Academia Conecta
              </h2>
              <p className="text-xs text-[#143D30]/70 mt-1">
                Seus dados de CREF verificados são gerenciados exclusivamente pelo Master. Você pode
                atualizar sua foto, apresentação, especialidades, modalidades, horários e canais de
                contato.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 rounded-xl bg-[#F5F2E9] p-4 border border-[#143D30]/10">
              <div>
                <p className="text-[11px] uppercase font-semibold text-[#143D30]/60">
                  Número CREF (verificado)
                </p>
                <p className="text-sm font-bold font-mono tabular-nums text-[#143D30] mt-0.5">
                  {ownGymProfessional.crefNumber}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase font-semibold text-[#143D30]/60">
                  Conselho Regional / UF
                </p>
                <p className="text-sm font-bold text-[#143D30] mt-0.5">
                  {ownGymProfessional.regionalCouncil} / {ownGymProfessional.councilState}
                </p>
              </div>
              <div>
                <p className="text-[11px] uppercase font-semibold text-[#143D30]/60">
                  Status de Verificação
                </p>
                <p className="text-sm font-bold text-emerald-800 mt-0.5">Verificado pelo Master</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
              <div className="md:col-span-4 space-y-2.5">
                <label className="block text-xs font-semibold uppercase tracking-wide text-[#143D30]/75">
                  Foto profissional
                </label>
                <div className="w-28 h-28 rounded-2xl bg-[#F5F2E9] border border-[#143D30]/15 overflow-hidden flex items-center justify-center">
                  {profilePhotoUrl ? (
                    <img
                      src={profilePhotoUrl}
                      alt={ownGymProfessional.fullName}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Dumbbell className="w-8 h-8 text-[#143D30]/35" />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#143D30]/20 text-xs font-semibold text-[#143D30] hover:bg-[#F5F2E9] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>Alterar foto</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handlePhotoUpload}
                      className="sr-only"
                    />
                  </label>
                </div>
                <ImageUploadSpecBadge specKey="personalPhoto" />
              </div>

              <div className="md:col-span-8 space-y-4">
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wide text-[#143D30]/75 mb-1">
                    Apresentação profissional *
                  </label>
                  <textarea
                    required
                    rows={4}
                    maxLength={1200}
                    value={profileBio}
                    onChange={(e) => setProfileBio(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#143D30]/20 text-sm focus:outline-none focus:ring-2 focus:ring-[#39775B]"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-[#143D30]/75 mb-1">
                      Formação complementar
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={profileAdditionalTraining}
                      onChange={(e) => setProfileAdditionalTraining(e.target.value)}
                      placeholder="Ex.: Pós em Biomecânica"
                      className="w-full px-3.5 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold uppercase tracking-wide text-[#143D30]/75 mb-1">
                      Resumo de experiência
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={profileExperience}
                      onChange={(e) => setProfileExperience(e.target.value)}
                      placeholder="Ex.: 8 anos em treinamento personalizado"
                      className="w-full px-3.5 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-3">
              <label className="block text-xs font-semibold uppercase tracking-wide text-[#143D30]/75">
                Especialidades * (selecione ao menos 1)
              </label>
              <div className="flex flex-wrap gap-2">
                {GYM_PROFESSIONAL_SPECIALTIES_SUGGESTIONS.map((spec) => {
                  const selected = profileSpecialties.includes(spec);
                  return (
                    <button
                      key={spec}
                      type="button"
                      onClick={() => toggleSpecialty(spec)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        selected
                          ? 'bg-[#143D30] text-white border-[#143D30]'
                          : 'bg-white text-[#143D30] border-[#143D30]/20 hover:bg-[#F5F2E9]'
                      }`}
                    >
                      {spec}
                    </button>
                  );
                })}
              </div>
              <div className="flex gap-2 max-w-md">
                <input
                  type="text"
                  value={customSpecialty}
                  onChange={(e) => setCustomSpecialty(e.target.value)}
                  placeholder="Outra especialidade..."
                  className="flex-1 px-3 py-1.5 rounded-lg border border-[#143D30]/20 text-xs"
                />
                <button
                  type="button"
                  onClick={addCustomSpecialty}
                  className="px-3 py-1.5 rounded-lg border border-[#143D30]/25 text-xs font-semibold hover:bg-[#F5F2E9]"
                >
                  Adicionar
                </button>
              </div>
            </div>

            <div className="space-y-2.5">
              <label className="block text-xs font-semibold uppercase tracking-wide text-[#143D30]/75">
                Modalidades de atendimento *
              </label>
              <div className="flex flex-wrap gap-2">
                {GYM_PROFESSIONAL_SERVICE_MODES.map((mode) => {
                  const selected = profileServiceModes.includes(mode);
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => toggleServiceMode(mode)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                        selected
                          ? 'bg-[#39775B] text-white border-[#39775B]'
                          : 'bg-white text-[#143D30] border-[#143D30]/20 hover:bg-[#F5F2E9]'
                      }`}
                    >
                      {mode}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-[#143D30]/75 mb-1">
                  Horários disponíveis
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={profileAvailability}
                  onChange={(e) => setProfileAvailability(e.target.value)}
                  placeholder="Seg a Sex · 06h às 11h"
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-[#143D30]/75 mb-1">
                  WhatsApp (opcional)
                </label>
                <input
                  type="text"
                  maxLength={30}
                  value={profileWhatsapp}
                  onChange={(e) => setProfileWhatsapp(e.target.value)}
                  placeholder="(11) 99999-9999"
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-[#143D30]/75 mb-1">
                  Instagram (opcional)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={profileInstagram}
                  onChange={(e) => setProfileInstagram(e.target.value)}
                  placeholder="@seuperfil"
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold uppercase tracking-wide text-[#143D30]/75 mb-1">
                  Site HTTPS (opcional)
                </label>
                <input
                  type="url"
                  maxLength={300}
                  value={profileWebsiteUrl}
                  onChange={(e) => setProfileWebsiteUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-sm text-[#143D30] cursor-pointer">
              <input
                type="checkbox"
                checked={profilePublishAuthorized}
                onChange={(e) => setProfilePublishAuthorized(e.target.checked)}
                className="mt-1 rounded border-[#143D30]/30 text-[#39775B]"
              />
              <span>
                Autorizo a divulgação gratuita do meu perfil profissional no Guia de Personal
                Trainers da Academia Conecta para os moradores aprovados.
              </span>
            </label>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={savingProfile}
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#143D30] text-white text-sm font-semibold hover:bg-[#1e5241] disabled:opacity-60"
              >
                {savingProfile ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>Salvar alterações do perfil</span>
              </button>
            </div>
          </form>
        )}
      </main>

      {/* Modal de confirmação para encerramento de vínculo */}
      {endingLink && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-white rounded-2xl max-w-md w-full p-6 space-y-4 shadow-xl">
            <h3 className="text-base font-bold text-[#143D30]">
              Encerrar acompanhamento com {endingLink.residentName}?
            </h3>
            <p className="text-xs text-[#143D30]/75 leading-relaxed">
              O encerramento bloqueia imediatamente seu acesso aos dados atuais do morador,
              preservando os registros históricos e a trilha de auditoria.
            </p>
            <div>
              <label className="block text-xs font-semibold text-[#143D30]/80 mb-1">
                Motivo do encerramento (opcional)
              </label>
              <textarea
                rows={3}
                maxLength={400}
                value={endReason}
                onChange={(e) => setEndReason(e.target.value)}
                placeholder="Ex.: Conclusão do ciclo de acompanhamento."
                className="w-full px-3 py-2 rounded-xl border border-[#143D30]/20 text-sm"
              />
            </div>
            <div className="flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setEndingLink(null)}
                className="px-4 py-2 rounded-xl border border-[#143D30]/20 text-xs font-semibold text-[#143D30]"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={actionBusyId === endingLink.linkId}
                onClick={() => void handleDecision(endingLink, 'end', endReason)}
                className="px-4 py-2 rounded-xl bg-red-700 text-white text-xs font-semibold hover:bg-red-800 disabled:opacity-60"
              >
                Confirmar encerramento
              </button>
            </div>
          </div>
        </div>
      )}

      <footer className="py-4 px-4 text-center text-xs text-[#143D30]/60 border-t border-[#143D30]/10">
        Chácara Conecta v{APP_VERSION} · Desenvolvido por MODTRAX
      </footer>
    </div>
  );
};
