/**
 * CHÁCARA CONECTA — AMBIENTE A: APLICATIVO DOS MORADORES (CICLO C00)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Mobile-first (Android Capacitor & iPhone PWA) com expansão responsiva
 * multi-coluna em telas desktop (1440px).
 */

import React, { useEffect, useState } from 'react';
import { ResidentNoticeInbox } from '../components/notifications/ResidentNoticeInbox';
import { PushOptInCard } from '../components/notifications/PushOptInCard';
import { markInboxRead, useInboxNotifications } from '../services/noticeCenterService';
import { ResidentBenefitClub, todayIsoSaoPaulo } from '../components/benefits/ResidentBenefitClub';
import { useBenefitPartners } from '../services/benefitClubService';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { shouldRedirectToAdmin } from '../domain/adminAccess';
import {
  Award,
  Bell,
  BellRing,
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ChevronRight,
  Compass,
  Crown,
  Dumbbell,
  ExternalLink,
  Gift,
  Globe,
  Heart,
  HeartHandshake,
  Home,
  Instagram,
  Leaf,
  Loader2,
  Lock,
  MapPin,
  Megaphone,
  MessageCircle,
  MessageSquarePlus,
  PawPrint,
  Phone,
  QrCode,
  Share2,
  Store,
  Truck,
  User,
  Users,
  Utensils,
  X,
  FileText,
} from 'lucide-react';
import {
  ANNOUNCEMENT_PRIORITY_LABELS,
  APPROVAL_STATUS_LABELS,
  ApprovalStatus,
  CommunityEvent,
  EVENT_STATUS_LABELS,
  EventStatus,
  FoodPartner,
  getPublicSponsorTierLabel,
  isMasterSponsor,
  isSponsorActiveInWindow,
  NOTIFICATION_TOPIC_LABELS,
  NotificationPermissionState,
  NotificationTopic,
  sortSponsorsForDisplay,
  SPONSOR_CAMPAIGN_PLACEMENT_LABELS,
  SPONSOR_TIER_LABELS,
  Sponsor,
  SUGGESTION_STATUS_LABELS,
  UserRole,
  isBenefitPartnerVisible,
} from '../domain/models';
import { useTenant } from '../context/TenantContext';
import { isBootstrappedSuperAdminEmail } from '../services/residentService';
import {
  detectDeviceNotificationContext,
  showForegroundNotification,
} from '../services/communicationService';
import {
  MobileDistributionCard,
  ModtraxFooter,
  PWAInstallButton,
  ResilientImage,
  BrandSymbol,
  FoodTruckLogo,
} from '../components/ui/DesignSystem';
import { ResidentAuthAndProfile } from '../components/auth/ResidentAuthAndProfile';
import { FoodTruckCalendarView } from '../components/community/FoodTruckCalendarView';
import { PetChacaraBoard } from '../components/community/PetChacaraBoard';
import { ResidentChacaraPass } from '../components/pass/ResidentChacaraPass';
import { ResidentRafflesPolls } from '../components/community/ResidentRafflesPolls';
import { pollPhase } from '../../shared/pollContest';
import { ResidentCommercialGuide } from '../components/community/ResidentCommercialGuide';
import { ResidentMemoriesWall } from '../components/community/ResidentMemoriesWall';
import { ResidentGymHub } from '../components/gym/ResidentGymHub';
import { OrganicFairBanner } from '../components/community/OrganicFairBanner';
import { SponsorPublicExtras } from '../components/community/SponsorPublicExtras';
import { pickHomeAnnouncements } from '../domain/homeAnnouncements';

type ResidentTab = 'home' | 'events' | 'pass' | 'gastronomy' | 'gym' | 'community' | 'profile';

export const ResidentApp: React.FC = () => {
  const {
    activeTenant,
    firebaseUser,
    activeRole,
    approvalStatus,
    events,
    eventSchedulesByEventId,
    loadEventSchedules,
    foodPartners,
    foodSchedules,
    pets,
    menuItemsByPartnerId,
    loadPartnerMenuItems,
    sponsors,
    commercialGuideItems,
    memoryAlbums,
    memoryPhotos,
    likedMemoryPhotoIds,
    campaignsBySponsorId,
    loadSponsorCampaigns,
    trackSponsorAppView,
    announcements,
    polls,
    rsvps,
    submitRsvp,
    cancelRsvp,
    favoriteEventIds,
    favoritePartnerIds,
    readAnnouncementIds,
    toggleFavoriteEvent,
    toggleFavoritePartner,
    markAnnouncementRead,
    voteInPoll,
    votedPolls,
    suggestions,
    submitSuggestion,
    unreadNotificationsCount,
    markAllNotificationsRead,
    notificationSubscription,
    saveNotificationOptIn,
  } = useTenant();

  // Gestor de comunicados não usa o app dos moradores: vai direto ao Mural de Comunicados no painel.
  const navigateTo = useNavigate();
  useEffect(() => {
    if (shouldRedirectToAdmin(activeRole)) navigateTo('/admin', { replace: true });
  }, [activeRole, navigateTo]);

  const [searchParams] = useSearchParams();
  const initialTabParam = searchParams.get('tab');
  const initialGymEqParam = searchParams.get('eq') || undefined;
  const [activeTab, setActiveTab] = useState<ResidentTab>(
    initialTabParam === 'pass'
      ? 'pass'
      : initialTabParam === 'gym'
        ? 'gym'
        : initialTabParam === 'benefits' ||
            initialTabParam === 'sponsors' ||
            initialTabParam === 'guide' ||
            initialTabParam === 'memories'
          ? 'community'
          : 'home',
  );

  const [gastronomySubTab, setGastronomySubTab] = useState<'calendar' | 'directory'>('calendar');
  const [communitySubTab, setCommunitySubTab] = useState<
    'sponsors' | 'guide' | 'memories' | 'benefits' | 'pets' | 'general'
  >(
    initialTabParam === 'benefits'
      ? 'benefits'
      : initialTabParam === 'guide'
        ? 'guide'
        : initialTabParam === 'memories'
          ? 'memories'
          : initialTabParam === 'sponsors'
            ? 'sponsors'
            : 'sponsors',
  );
  const [selectedMemoryAlbumId, setSelectedMemoryAlbumId] = useState<string | null>(null);

  // Endereços vindos do Push / Central de Avisos: ?tab=...&event=...&poll=...&aviso=...
  // Reage a cada navegação (location.key), mesmo que o endereço seja igual ao atual.
  const location = useLocation();
  const [pendingEventId, setPendingEventId] = useState<string | null>(null);
  const [pendingScrollId, setPendingScrollId] = useState<string | null>(null);
  const [openNoticeDrawerFromPush, setOpenNoticeDrawerFromPush] = useState(false);
  useEffect(() => {
    const tabParam = searchParams.get('tab');
    if (tabParam === 'pass') {
      setActiveTab('pass');
    } else if (tabParam === 'gym') {
      setActiveTab('gym');
    } else if (tabParam === 'benefits') {
      setCommunitySubTab('benefits');
      setActiveTab('community');
    } else if (tabParam === 'guide') {
      setCommunitySubTab('guide');
      setActiveTab('community');
    } else if (tabParam === 'memories') {
      setCommunitySubTab('memories');
      setActiveTab('community');
    } else if (tabParam === 'sponsors') {
      setCommunitySubTab('sponsors');
      setActiveTab('community');
    } else if (tabParam === 'pets') {
      setCommunitySubTab('pets');
      setActiveTab('community');
    } else if (tabParam === 'general') {
      setCommunitySubTab('general');
      setActiveTab('community');
    } else if (tabParam === 'polls') {
      // Votação de enquetes e concursos fica na aba Comunidade (o Início só mostra o banner)
      setCommunitySubTab('general');
      setActiveTab('community');
    } else if (tabParam === 'events') {
      setActiveTab('events');
    } else if (tabParam === 'gastronomy') {
      setActiveTab('gastronomy');
    } else if (tabParam === 'home') {
      setActiveTab('home');
    }
    const eventParam = searchParams.get('event');
    setPendingEventId(eventParam && /^[a-zA-Z0-9_-]{1,128}$/.test(eventParam) ? eventParam : null);
    const pollParam = searchParams.get('poll');
    setPendingScrollId(
      pollParam && /^[a-zA-Z0-9_-]{1,128}$/.test(pollParam)
        ? `poll-${pollParam}`
        : tabParam === 'polls'
          ? 'community-polls'
          : null,
    );
    // Aviso sem página específica: abre a própria mensagem na Central de Notificações
    if (searchParams.get('aviso') && !tabParam && !eventParam && !pollParam) {
      setOpenNoticeDrawerFromPush(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams, location.key]);

  // Navegação mobile nativa (C20): retorna suavemente ao topo ao trocar de aba
  useEffect(() => {
    if (typeof window !== 'undefined' && !pendingScrollId) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab, communitySubTab]);

  // Rola até a enquete/concurso indicado no Push assim que ele aparecer na tela
  useEffect(() => {
    if (!pendingScrollId) return;
    let tries = 0;
    const timer = window.setInterval(() => {
      const el = document.getElementById(pendingScrollId);
      tries += 1;
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        window.clearInterval(timer);
        setPendingScrollId(null);
      } else if (tries > 40) {
        window.clearInterval(timer);
        setPendingScrollId(null);
      }
    }, 250);
    return () => window.clearInterval(timer);
  }, [pendingScrollId, activeTab]);

  const activeOrderedSponsors = sortSponsorsForDisplay(
    sponsors.filter((s) => isSponsorActiveInWindow(s)),
  );
  const masterSponsors = activeOrderedSponsors.filter((s) => isMasterSponsor(s.tier));
  const officialSponsors = activeOrderedSponsors.filter((s) => !isMasterSponsor(s.tier));
  const promotionalBannerSponsors = activeOrderedSponsors.filter((s) =>
    Boolean(s.promotionalImageUrl?.trim()),
  );
  // Central de Avisos (v1): notificações internas do morador em tempo real
  const noticeInbox = useInboxNotifications(activeTenant.tenantId, firebaseUser);
  const totalUnread = unreadNotificationsCount + noticeInbox.unreadCount;

  // Clube de Benefícios (v1): empresas parceiras cadastradas pelo Master, independente dos patrocinadores
  const benefitClub = useBenefitPartners(activeTenant.tenantId, firebaseUser);
  const visibleBenefitCount = benefitClub.items.filter((b) =>
    isBenefitPartnerVisible(b, todayIsoSaoPaulo()),
  ).length;

  const formatExternalWebsiteUrl = (url?: string): string | null => {
    const trimmed = (url || '').trim();
    if (!trimmed || /^(javascript|data|vbscript):/i.test(trimmed)) return null;
    const candidate = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    try {
      const parsed = new URL(candidate);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
    } catch {
      return null;
    }
  };

  const formatInstagramUrl = (handle?: string): string | null => {
    const cleaned = (handle || '').trim().replace(/^@/, '').replace(/\/+$/, '');
    if (!cleaned || /^(javascript|data|vbscript):/i.test(cleaned)) return null;
    const candidate = /^https?:\/\//i.test(cleaned)
      ? cleaned
      : `https://instagram.com/${encodeURIComponent(cleaned)}`;
    try {
      const parsed = new URL(candidate);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
    } catch {
      return null;
    }
  };

  const formatWhatsappUrl = (phone?: string): string | null => {
    const digits = (phone || '').replace(/\D/g, '');
    if (digits.length < 10) return null;
    const normalized = digits.startsWith('55') ? digits : `55${digits}`;
    return `https://wa.me/${normalized}`;
  };

  const getSponsorInitials = (name: string): string => {
    const parts = name.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) return 'CC';
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  };

  const [eventsViewMode, setEventsViewMode] = useState<'cards' | 'calendar'>('cards');
  const [eventsScopeFilter, setEventsScopeFilter] = useState<'all' | 'confirmed' | 'favorites'>('all');
  const [selectedEvent, setSelectedEvent] = useState<CommunityEvent | null>(null);
  const [rsvpModalEvent, setRsvpModalEvent] = useState<CommunityEvent | null>(null);
  const [selectedPartner, setSelectedPartner] = useState<FoodPartner | null>(null);
  const [selectedSponsor, setSelectedSponsor] = useState<Sponsor | null>(null);
  const [showNotificationsDrawer, setShowNotificationsDrawer] = useState(false);


  // Push de um evento específico: abre a ficha do evento assim que a lista carregar
  useEffect(() => {
    if (!pendingEventId) return;
    const evt = events.find((e) => e.eventId === pendingEventId);
    if (evt) {
      setSelectedEvent(evt);
      setPendingEventId(null);
    }
  }, [pendingEventId, events]);

  // Push sem página específica: abre a Central de Notificações com a mensagem
  useEffect(() => {
    if (openNoticeDrawerFromPush) {
      setShowNotificationsDrawer(true);
      setOpenNoticeDrawerFromPush(false);
    }
  }, [openNoticeDrawerFromPush]);

  // Tocou no Push: o aviso correspondente conta como lido
  const avisoParam = searchParams.get('aviso');
  useEffect(() => {
    if (!avisoParam || !firebaseUser || !/^[a-zA-Z0-9_-]{1,128}$/.test(avisoParam)) return;
    const id = `${avisoParam}_${firebaseUser.uid}`;
    const item = noticeInbox.items.find((n) => n.notificationId === id);
    if (item && !item.read) void markInboxRead(activeTenant.tenantId, id).catch(() => undefined);
  }, [avisoParam, firebaseUser, noticeInbox.items, activeTenant.tenantId]);

  const visibleEvents = events.filter((evt) => evt.status !== EventStatus.DRAFT);
  const featuredEvent =
    visibleEvents.find(
      (evt) => evt.status !== EventStatus.CANCELLED && evt.status !== EventStatus.COMPLETED,
    ) ||
    visibleEvents[0] ||
    events[0];
  const upcomingEvents = visibleEvents.filter((evt) => evt.eventId !== featuredEvent?.eventId);

  const filteredEvents = visibleEvents.filter((evt) => {
    if (eventsScopeFilter === 'confirmed') {
      return rsvps[evt.eventId]?.status === 'confirmed';
    }
    if (eventsScopeFilter === 'favorites') {
      return favoriteEventIds.includes(evt.eventId);
    }
    return true;
  });

  useEffect(() => {
    if (selectedEvent) {
      void loadEventSchedules(selectedEvent.eventId, selectedEvent.isDemoData);
    }
  }, [selectedEvent, loadEventSchedules]);

  useEffect(() => {
    if (selectedPartner) {
      void loadPartnerMenuItems(selectedPartner.partnerId, selectedPartner.isDemoData);
    }
  }, [selectedPartner, loadPartnerMenuItems]);

  useEffect(() => {
    if (selectedSponsor) {
      void loadSponsorCampaigns(selectedSponsor.sponsorId, selectedSponsor.isDemoData);
      void trackSponsorAppView(selectedSponsor.sponsorId, selectedSponsor.isDemoData);
    }
  }, [selectedSponsor, loadSponsorCampaigns, trackSponsorAppView]);

  // Filtros da Central Gastronômica (Seção 10)
  const [foodFilterServingToday, setFoodFilterServingToday] = useState(false);
  const [foodFilterFavorites, setFoodFilterFavorites] = useState(false);
  const [foodFilterCategory, setFoodFilterCategory] = useState<string>('all');
  const [foodFilterVegetarian, setFoodFilterVegetarian] = useState(false);
  const [foodFilterVegan, setFoodFilterVegan] = useState(false);

  // Estado do formulário de confirmação de presença (Seção 9 — Ciclo C04/C08)
  const [adultsInput, setAdultsInput] = useState(2);
  const [childrenInput, setChildrenInput] = useState(1);
  const [guestsInput, setGuestsInput] = useState(0);
  const [rsvpNotesInput, setRsvpNotesInput] = useState('');
  const [rsvpSaving, setRsvpSaving] = useState(false);
  const [rsvpFeedback, setRsvpFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  // Estado do formulário de sugestões comunitárias (Seção 15 — Ciclo C04)
  const [suggestionCategory, setSuggestionCategory] = useState('Eventos & Programação');
  const [suggestionText, setSuggestionText] = useState('');
  const [suggestionSaving, setSuggestionSaving] = useState(false);
  const [suggestionFeedback, setSuggestionFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  // Estado de assinatura Web Push / FCM (Seção 13 — Ciclo C05)
  const [pushEnabled, setPushEnabled] = useState<boolean>(true);
  const [pushTopics, setPushTopics] = useState<NotificationTopic[]>(['events', 'urgent', 'general']);
  const [pushPermission, setPushPermission] = useState<NotificationPermissionState>(
    () => detectDeviceNotificationContext().permissionStatus,
  );
  const [pushSaving, setPushSaving] = useState(false);
  const [pushFeedback, setPushFeedback] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    const ctx = detectDeviceNotificationContext();
    setPushPermission(ctx.permissionStatus);
    if (notificationSubscription) {
      setPushEnabled(notificationSubscription.enabled);
      setPushTopics(
        notificationSubscription.topics.length > 0
          ? notificationSubscription.topics
          : ['events', 'urgent'],
      );
    }
  }, [notificationSubscription]);

  const togglePushTopic = (topic: NotificationTopic) => {
    setPushTopics((prev) => {
      if (prev.includes(topic)) {
        const next = prev.filter((t) => t !== topic);
        return next.length > 0 ? next : ['urgent'];
      }
      return [...prev, topic];
    });
  };

  const handleRequestPushPermission = async () => {
    setPushFeedback(null);
    if (typeof window === 'undefined' || !('Notification' in window)) {
      setPushPermission('unsupported');
      setPushFeedback({
        ok: false,
        message: 'Este navegador não oferece suporte nativo à API Notification.',
      });
      return;
    }
    setPushSaving(true);
    try {
      const result = (await window.Notification.requestPermission()) as NotificationPermissionState;
      setPushPermission(result);
      const res = await saveNotificationOptIn({
        enabled: result === 'granted' ? true : pushEnabled,
        topics: pushTopics,
        permissionStatus: result,
      });
      setPushEnabled(result === 'granted' ? true : pushEnabled);
      setPushFeedback({
        ok: res.ok,
        message:
          result === 'denied'
            ? 'Permissão de notificações bloqueada no navegador. Você pode reativá-la nas configurações do site. Preferência salva.'
            : res.message,
      });
    } finally {
      setPushSaving(false);
    }
  };

  const handleSavePushPreferences = async () => {
    setPushSaving(true);
    setPushFeedback(null);
    try {
      const res = await saveNotificationOptIn({
        enabled: pushEnabled,
        topics: pushTopics,
        permissionStatus: pushPermission,
      });
      setPushFeedback({ ok: res.ok, message: res.message });
    } finally {
      setPushSaving(false);
    }
  };

  const handleTestForegroundNotification = async () => {
    setPushFeedback(null);
    const shown = await showForegroundNotification({
      title: `${activeTenant.name} · Notificações ativas`,
      body: 'As notificações estão funcionando neste dispositivo.',
      url: '/',
    });
    setPushFeedback({
      ok: shown,
      message: shown
        ? 'Notificação exibida com sucesso neste dispositivo.'
        : 'Não foi possível exibir a notificação em primeiro plano. Confirme se a permissão do navegador está concedida.',
    });
  };

  // Contagem regressiva em tempo real baseada na data do evento em destaque
  const [countdown, setCountdown] = useState({ days: 0, hours: 0, minutes: 0, seconds: 0 });

  useEffect(() => {
    const startIso = featuredEvent?.startDate
      ? `${featuredEvent.startDate}T18:00:00-03:00`
      : '2026-12-19T18:00:00-03:00';
    const target = new Date(startIso).getTime();
    const updateTimer = () => {
      const now = Date.now();
      const diff = Number.isNaN(target) ? 0 : Math.max(0, target - now);
      const days = Math.floor(diff / (1000 * 60 * 60 * 24));
      const hours = Math.floor((diff / (1000 * 60 * 60)) % 24);
      const minutes = Math.floor((diff / 1000 / 60) % 60);
      const seconds = Math.floor((diff / 1000) % 60);
      setCountdown({ days, hours, minutes, seconds });
    };
    updateTimer();
    const interval = setInterval(updateTimer, 1000);
    return () => clearInterval(interval);
  }, [featuredEvent?.startDate]);

  const formatEventDateLong = (isoDate: string) => {
    const parsed = new Date(`${isoDate}T12:00:00-03:00`);
    if (Number.isNaN(parsed.getTime())) return isoDate;
    const formatted = new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    }).format(parsed);
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
  };

  const filteredFoodPartners = foodPartners.filter((fp) => {
    if (foodFilterServingToday && !fp.servingToday) return false;
    if (foodFilterFavorites && !favoritePartnerIds.includes(fp.partnerId)) return false;
    if (foodFilterCategory !== 'all' && fp.category !== foodFilterCategory) return false;
    if (foodFilterVegetarian && !fp.dietaryFlags.hasVegetarian) return false;
    if (foodFilterVegan && !fp.dietaryFlags.hasVegan) return false;
    return true;
  });

  const openRsvpModal = (evt: CommunityEvent) => {
    const existing = rsvps[evt.eventId];
    setAdultsInput(existing?.adultsCount ?? 2);
    setChildrenInput(existing?.childrenCount ?? 1);
    setGuestsInput(existing?.guestsCount ?? 0);
    setRsvpNotesInput(existing?.notes ?? '');
    setRsvpFeedback(null);
    setRsvpModalEvent(evt);
  };

  const handleRsvpSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rsvpModalEvent || rsvpSaving) return;
    setRsvpSaving(true);
    setRsvpFeedback(null);
    try {
      const res = await submitRsvp({
        eventId: rsvpModalEvent.eventId,
        adultsCount: adultsInput,
        childrenCount: childrenInput,
        guestsCount: guestsInput,
        notes: rsvpNotesInput,
      });
      setRsvpFeedback({ ok: res.ok, message: res.message });
    } finally {
      setRsvpSaving(false);
    }
  };

  const handleRsvpCancel = async () => {
    if (!rsvpModalEvent || rsvpSaving) return;
    setRsvpSaving(true);
    setRsvpFeedback(null);
    try {
      const res = await cancelRsvp(rsvpModalEvent.eventId);
      setRsvpFeedback({ ok: res.ok, message: res.message });
    } finally {
      setRsvpSaving(false);
    }
  };

  const handleShareWhatsApp = (evt: CommunityEvent) => {
    // Regra Seção 9: Eventos exclusivos não expõem informações privadas em links públicos
    const summaryText =
      evt.visibility === 'residents_only'
        ? `*${activeTenant.name} — Chácara Conecta*\nEvento exclusivo para moradores: *${evt.title}* (${evt.startDate} · ${evt.timeRange}). Acesse os detalhes e confirme sua presença no aplicativo oficial da comunidade.`
        : `*${activeTenant.name}*\nConferir evento: *${evt.title}* em ${evt.location} (${evt.startDate}).`;

    const shareUrl = `https://wa.me/?text=${encodeURIComponent(summaryText)}`;
    if (navigator.share) {
      void navigator.share({
        title: evt.title,
        text: summaryText,
      });
    } else if (navigator.clipboard) {
      void navigator.clipboard.writeText(`${summaryText}\n(${shareUrl})`);
      setSelectedEvent(evt);
    }
  };

  const isApproved = approvalStatus === ApprovalStatus.APPROVED;

  return (
    <div className="min-h-screen flex flex-col bg-[#F1F6F6] text-[#16232D] pb-20 lg:pb-0">
      {/* =====================================================================
          CABEÇALHO PRINCIPAL (3-Zone Top Bar Contract em Desktop + Mobile Header)
          ===================================================================== */}
      <header className="sticky top-0 z-30 bg-[#0B3B5A] text-[#F1F6F6] border-b border-white/10 pt-safe">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-8 px-4 sm:px-6 h-16">
          {/* Zone 1: Brand Title (One line) */}
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className="inline-flex items-center gap-2.5 font-editorial text-lg sm:text-xl font-semibold tracking-tight text-[#F1F6F6] whitespace-nowrap shrink-0 cursor-pointer text-left"
            aria-label={`Início · ${activeTenant.name}`}
          >
            <BrandSymbol size={40} onDark />
            <span>{activeTenant.name}</span>
          </button>

          {/* Zone 2: 5 Concise Single-Line Nav Links (Desktop) */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-[#F1F6F6]/80">
            <button
              type="button"
              onClick={() => setActiveTab('home')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'home'
                  ? 'text-[#8BC34A] underline underline-offset-8 decoration-2'
                  : 'hover:text-white'
              }`}
            >
              Início
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('events')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'events'
                  ? 'text-[#8BC34A] underline underline-offset-8 decoration-2'
                  : 'hover:text-white'
              }`}
            >
              Eventos
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('pass')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'pass'
                  ? 'text-[#8BC34A] underline underline-offset-8 decoration-2'
                  : 'hover:text-white'
              }`}
            >
              Chácara Pass
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('gastronomy')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'gastronomy'
                  ? 'text-[#8BC34A] underline underline-offset-8 decoration-2'
                  : 'hover:text-white'
              }`}
            >
              Food Trucks
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('gym')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'gym'
                  ? 'text-[#8BC34A] underline underline-offset-8 decoration-2'
                  : 'hover:text-white'
              }`}
            >
              Academia
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('community')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'community'
                  ? 'text-[#8BC34A] underline underline-offset-8 decoration-2'
                  : 'hover:text-white'
              }`}
            >
              Comunidade
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('profile')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'profile'
                  ? 'text-[#8BC34A] underline underline-offset-8 decoration-2'
                  : 'hover:text-white'
              }`}
            >
              Perfil
            </button>
          </nav>

          {/* Zone 3: Primary Action / Notifications */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setShowNotificationsDrawer(true)}
              className="min-w-[44px] min-h-[44px] rounded-xl bg-white/10 hover:bg-white/15 flex items-center justify-center text-[#F1F6F6] transition-colors relative cursor-pointer"
              aria-label={
                totalUnread > 0
                  ? `Central de notificações: ${totalUnread} não lidas`
                  : 'Central de notificações'
              }
            >
              <Bell className="w-4 h-4 text-[#8BC34A]" />
              {totalUnread > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[20px] h-5 px-1 rounded-full bg-[#8BC34A] text-[#0B3B5A] text-[11px] font-mono font-bold tabular-nums flex items-center justify-center">
                  {totalUnread > 99 ? '99+' : totalUnread}
                </span>
              )}
            </button>
          </div>
        </div>
      </header>

      {/* =====================================================================
          BARRA SECUNDÁRIA DE CONTEXTO E TRANSIÇÃO ENTRE OS 5 AMBIENTES (C00)
          ===================================================================== */}
      <div className="bg-[#E1ECEC] border-b border-[#0B3B5A]/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2 text-[#0B3B5A]">
            <span className="font-medium">
              Olá, {firebaseUser?.displayName || 'Família Moradora'}
            </span>
            <span aria-hidden="true">·</span>
            <span className="text-[#16232D]/70">
              Status cadastral: <strong className="text-[#0B3B5A]">{APPROVAL_STATUS_LABELS[approvalStatus]}</strong>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <PWAInstallButton compact />
            {(activeRole === UserRole.COMMUNITY_ADMIN ||
              activeRole === UserRole.FOOD_PARTNER ||
              activeRole === UserRole.COMMUNICATION_MANAGER ||
              activeRole === UserRole.SUPER_ADMIN_MODTRAX ||
              isBootstrappedSuperAdminEmail(firebaseUser?.email)) && (
              <Link
                to="/admin"
                className="px-3 py-1.5 rounded-lg bg-white border border-[#0B3B5A]/15 text-[#0B3B5A] font-medium hover:bg-[#0B3B5A] hover:text-[#F1F6F6] transition-colors whitespace-nowrap shrink-0"
              >
                Painel Admin
              </Link>
            )}
            {(activeRole === UserRole.SUPER_ADMIN_MODTRAX ||
              isBootstrappedSuperAdminEmail(firebaseUser?.email)) && (
              <Link
                to="/super-admin"
                className="px-3 py-1.5 rounded-lg bg-white border border-[#0B3B5A]/15 text-[#0B3B5A] font-medium hover:bg-[#0B3B5A] hover:text-[#F1F6F6] transition-colors whitespace-nowrap shrink-0"
              >
                Super Admin MODTRAX
              </Link>
            )}
          </div>
        </div>
      </div>

      {/* =====================================================================
          CONTEÚDO PRINCIPAL DO APLICATIVO DOS MORADORES
          ===================================================================== */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-8">

        {/* PATROCINADORES NO TOPO DE TODAS AS PÁGINAS: Master fixo à esquerda + demais em carrossel contínuo */}
        {activeOrderedSponsors.length > 0 && (() => {
          const [fixedMaster, ...otherMasters] = masterSponsors;
          const carouselSponsors = [...otherMasters, ...officialSponsors];
          const animate = carouselSponsors.length >= 4;
          const renderLogo = (sp: Sponsor, size: 'master' | 'regular', decorative = false) => {
            const logo = sp.logoUrl?.trim();
            return (
              <button
                type="button"
                onClick={() => setSelectedSponsor(sp)}
                tabIndex={decorative ? -1 : undefined}
                aria-hidden={decorative || undefined}
                title={sp.companyName}
                aria-label={decorative ? undefined : sp.companyName}
                className={`flex items-center justify-center rounded-xl bg-white p-2 transition-shadow hover:shadow-md cursor-pointer ${
                  size === 'master'
                    ? 'w-32 h-20 sm:w-44 sm:h-24 ring-2 ring-[#8BC34A]'
                    : 'w-24 h-14 sm:w-28 sm:h-16 ring-1 ring-[#0B3B5A]/10'
                }`}
              >
                {logo ? (
                  <img
                    src={logo}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="max-w-full max-h-full object-contain"
                  />
                ) : (
                  <span
                    className={`font-editorial font-extrabold text-[#0B3B5A] ${size === 'master' ? 'text-2xl' : 'text-base'}`}
                  >
                    {getSponsorInitials(sp.companyName)}
                  </span>
                )}
              </button>
            );
          };
          return (
            <section
              aria-labelledby="home-sponsors-title"
              className="rounded-2xl bg-white border border-[#0B3B5A]/10 px-3 py-3 sm:px-4 space-y-2"
            >
              <h2
                id="home-sponsors-title"
                className="font-editorial text-base font-extrabold text-[#0B3B5A]"
              >
                Patrocinadores
              </h2>
              <div className="flex items-center gap-3 sm:gap-4">
                {fixedMaster && (
                  <div className="shrink-0 flex flex-col items-center gap-1">
                    {renderLogo(fixedMaster, 'master')}
                    <span className="text-[11px] font-bold text-[#2F7D24]">Patrocinador Master</span>
                  </div>
                )}
                {fixedMaster && carouselSponsors.length > 0 && (
                  <div aria-hidden="true" className="w-px self-stretch bg-[#0B3B5A]/10 shrink-0" />
                )}
                {carouselSponsors.length > 0 && (
                  <div
                    className={`min-w-0 flex-1 ${animate ? 'sponsor-marquee' : 'overflow-x-auto'}`}
                    style={
                      animate
                        ? ({ '--marquee-duration': `${Math.max(20, carouselSponsors.length * 5)}s` } as React.CSSProperties)
                        : undefined
                    }
                  >
                    <ul className={animate ? 'sponsor-marquee-track py-1' : 'flex py-1'}>
                      {carouselSponsors.map((sp) => (
                        <li key={sp.sponsorId} className="shrink-0 pr-3 sm:pr-4">
                          {renderLogo(sp, 'regular')}
                        </li>
                      ))}
                      {/* Cópia para o loop contínuo (oculta para leitores de tela) */}
                      {animate &&
                        carouselSponsors.map((sp) => (
                          <li
                            key={`clone-${sp.sponsorId}`}
                            className="sponsor-marquee-clone shrink-0 pr-3 sm:pr-4"
                            aria-hidden="true"
                          >
                            {renderLogo(sp, 'regular', true)}
                          </li>
                        ))}
                    </ul>
                  </div>
                )}
              </div>
            </section>
          );
        })()}


        {/* BLOQUEIO DE SEGURANÇA PARA CADASTROS NÃO APROVADOS (Seção 8) */}
        {!isApproved && activeTab !== 'profile' ? (
          <section className="rounded-3xl bg-white border border-[#0B3B5A]/15 p-8 text-center max-w-2xl mx-auto my-8 shadow-sm">
            <div className="w-14 h-14 rounded-2xl bg-[#0B3B5A] text-[#8BC34A] flex items-center justify-center mx-auto mb-4">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="font-editorial text-2xl font-semibold text-[#0B3B5A] mb-2">
              Acesso Exclusivo a Moradores Aprovados
            </h1>
            <p className="text-sm text-[#16232D]/75 leading-relaxed mb-6">
              Seu cadastro em <strong>{activeTenant.name}</strong> encontra-se no estado{' '}
              <strong>{APPROVAL_STATUS_LABELS[approvalStatus]}</strong>. Por segurança e conformidade LGPD, a programação interna, confirmações de presença e comunicados exclusivos são liberados somente após validação residencial pela administração da comunidade.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => setActiveTab('profile')}
                className="px-5 py-2.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] transition-colors min-h-[44px] cursor-pointer"
              >
                Consultar Meu Cadastro
              </button>
            </div>
          </section>
        ) : null}

        {activeTab === 'profile' ? (
          <div className="space-y-6">
            <ResidentAuthAndProfile />
            <MobileDistributionCard />
          </div>
        ) : isApproved ? (
          <>
            {/* ===============================================================
                ABA 1: INÍCIO (Tela Inicial do Aplicativo dos Moradores — Seção 7)
                =============================================================== */}
            {activeTab === 'home' && (
              <div className="space-y-10">
                {/* CONVITE PARA ATIVAR NOTIFICAÇÕES NESTE APARELHO (some quando já está ativo) */}
                <PushOptInCard />
                {/* FEIRA ORGÂNICA: aviso só no dia da feira (programada pelo gestor) */}
                <OrganicFairBanner tenantId={activeTenant.tenantId} />
                {/* ENQUETES E CONCURSOS: banner antes dos eventos (programados ou em votação); encerrados somem */}
                <ResidentRafflesPolls variant="highlight" />

                {/* EVENTO EM DESTAQUE (Hero Card Impactante) */}
                {featuredEvent ? (
                <section aria-labelledby="featured-event-heading">
                  <div className="rounded-3xl overflow-hidden bg-[#0B3B5A] text-[#F1F6F6] shadow-sm border border-[#0B3B5A]/20 grid grid-cols-1 lg:grid-cols-12 items-stretch">
                    <div className="lg:col-span-7 relative min-h-[280px] sm:min-h-[360px]">
                      <ResilientImage
                        src={featuredEvent.coverImage}
                        alt={featuredEvent.title}
                        className="w-full h-full object-cover"
                        priority
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#072B42] via-[#072B42]/30 to-transparent lg:bg-gradient-to-r lg:from-transparent lg:to-[#0B3B5A]" />
                      <div className="absolute bottom-4 left-4 right-4 flex items-center gap-2 text-xs text-[#F1F6F6]/90 font-medium">
                        <span>Evento em Destaque</span>
                        <span aria-hidden="true">·</span>
                        <span>{featuredEvent.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{EVENT_STATUS_LABELS[featuredEvent.status]}</span>
                      </div>
                    </div>

                    <div className="lg:col-span-5 p-6 sm:p-8 flex flex-col justify-between space-y-6">
                      <div className="space-y-3">
                        <p className="text-xs font-medium text-[#8BC34A] tracking-wide">
                          {activeTenant.slogan}
                        </p>
                        <h1
                          id="featured-event-heading"
                          className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F1F6F6] leading-tight"
                        >
                          {featuredEvent.title}
                        </h1>
                        <p className="text-sm text-[#F1F6F6]/80 leading-relaxed line-clamp-3">
                          {featuredEvent.description}
                        </p>

                        <div className="pt-2 space-y-1.5 text-xs text-[#F1F6F6]/85">
                          <div className="flex items-center gap-2">
                            <Calendar className="w-4 h-4 text-[#8BC34A] shrink-0" />
                            <span>
                              {formatEventDateLong(featuredEvent.startDate)} · {featuredEvent.timeRange}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <MapPin className="w-4 h-4 text-[#8BC34A] shrink-0" />
                            <span>{featuredEvent.location}</span>
                          </div>
                        </div>
                      </div>

                      {/* Contagem Regressiva em Números Tabulares */}
                      <div className="rounded-2xl bg-[#072B42]/70 border border-white/10 p-4">
                        <p className="text-[11px] text-[#8BC34A] mb-2">
                          Contagem regressiva para {featuredEvent.title}
                        </p>
                        <div className="grid grid-cols-4 gap-2 text-center font-mono tabular-nums">
                          <div>
                            <div className="text-xl sm:text-2xl font-semibold text-white">
                              {String(countdown.days).padStart(2, '0')}
                            </div>
                            <div className="text-[10px] text-[#F1F6F6]/65">dias</div>
                          </div>
                          <div>
                            <div className="text-xl sm:text-2xl font-semibold text-white">
                              {String(countdown.hours).padStart(2, '0')}
                            </div>
                            <div className="text-[10px] text-[#F1F6F6]/65">horas</div>
                          </div>
                          <div>
                            <div className="text-xl sm:text-2xl font-semibold text-white">
                              {String(countdown.minutes).padStart(2, '0')}
                            </div>
                            <div className="text-[10px] text-[#F1F6F6]/65">min</div>
                          </div>
                          <div>
                            <div className="text-xl sm:text-2xl font-semibold text-[#8BC34A]">
                              {String(countdown.seconds).padStart(2, '0')}
                            </div>
                            <div className="text-[10px] text-[#F1F6F6]/65">seg</div>
                          </div>
                        </div>
                      </div>

                      {/* Botões de Ação do Evento em Destaque */}
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => openRsvpModal(featuredEvent)}
                          className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[#8BC34A] text-[#0B3B5A] text-xs font-semibold hover:bg-[#9DD05E] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {rsvps[featuredEvent.eventId]?.status === 'confirmed'
                            ? 'Presença Confirmada (Editar)'
                            : 'Confirmar Presença'}
                        </button>
                        <button
                          type="button"
                          onClick={() => void toggleFavoriteEvent(featuredEvent.eventId)}
                          className="min-w-[44px] min-h-[44px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center text-[#8BC34A] transition-colors cursor-pointer"
                          aria-label={
                            favoriteEventIds.includes(featuredEvent.eventId)
                              ? 'Remover dos favoritos'
                              : 'Salvar nos favoritos'
                          }
                        >
                          <Heart
                            className={`w-4 h-4 ${
                              favoriteEventIds.includes(featuredEvent.eventId) ? 'fill-[#8BC34A]' : ''
                            }`}
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedEvent(featuredEvent)}
                          className="min-h-[44px] px-4 py-2.5 rounded-xl bg-white/10 text-[#F1F6F6] text-xs font-semibold hover:bg-white/20 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          Visualizar Detalhes
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
                ) : (
                  <section className="rounded-3xl bg-[#0B3B5A] text-[#F1F6F6] p-8 sm:p-10 space-y-2">
                    <p className="text-xs font-medium text-[#8BC34A]">{activeTenant.slogan}</p>
                    <h1 className="font-editorial text-2xl sm:text-3xl font-semibold">
                      Bem-vindo ao {activeTenant.name}
                    </h1>
                    <p className="text-sm text-[#F1F6F6]/80">
                      Ainda não há eventos publicados. Assim que a programação for divulgada, ela aparece aqui.
                    </p>
                  </section>
                )}

                {/* ACESSO RÁPIDO (6 Atalhos Funcionais — Seção 7) */}
                <section aria-label="Acesso rápido">
                  <div className="flex items-center justify-between mb-4">
                    <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                      Acesso Rápido da Comunidade
                    </h2>
                    <span className="text-xs text-[#16232D]/60">
                      Central Digital · Sem banners físicos
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-7 gap-3">
                    {[
                      {
                        label: 'Chácara Pass',
                        sub: 'Passaporte & QR',
                        icon: Compass,
                        onClick: () => setActiveTab('pass'),
                      },
                      {
                        label: 'Agenda',
                        sub: `${events.length} eventos`,
                        icon: Calendar,
                        onClick: () => setActiveTab('events'),
                      },
                      {
                        label: 'Academia',
                        sub: 'Equipamentos & QR',
                        icon: Dumbbell,
                        onClick: () => setActiveTab('gym'),
                      },
                      {
                        label: 'Food Trucks',
                        sub: `${foodSchedules.filter((s) => s.status === 'confirmed').length} datas`,
                        icon: Truck,
                        onClick: () => {
                          setGastronomySubTab('calendar');
                          setActiveTab('gastronomy');
                        },
                      },
                      {
                        label: 'Pet do Chácara',
                        sub: `${pets.length} pets`,
                        icon: PawPrint,
                        onClick: () => {
                          setCommunitySubTab('pets');
                          setActiveTab('community');
                        },
                      },
                      {
                        label: 'Comunicados',
                        sub: `${announcements.length} ativos · Sorteios`,
                        icon: Megaphone,
                        onClick: () => {
                          setCommunitySubTab('general');
                          setActiveTab('community');
                        },
                      },
                      {
                        label: 'Benefícios',
                        sub: `${sponsors.length} parceiros`,
                        icon: Award,
                        onClick: () => {
                          setCommunitySubTab('benefits');
                          setActiveTab('community');
                        },
                      },
                    ].map((item) => {
                      const IconComponent = item.icon;
                      return (
                        <button
                          key={item.label}
                          type="button"
                          onClick={item.onClick}
                          className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 text-left hover:border-[#2F7D24] transition-colors flex flex-col justify-between min-h-[96px] cursor-pointer group"
                        >
                          <div className="w-9 h-9 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] group-hover:bg-[#0B3B5A] group-hover:text-[#8BC34A] transition-colors flex items-center justify-center">
                            <IconComponent className="w-4 h-4" />
                          </div>
                          <div className="mt-3">
                            <div className="text-sm font-semibold text-[#0B3B5A]">
                              {item.label}
                            </div>
                            <div className="text-xs text-[#16232D]/60">{item.sub}</div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </section>

                {/* PRÓXIMOS EVENTOS (esquerda) + PRÓXIMOS FOOD TRUCKS (direita) */}
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
                  {/* Próximos Eventos — coluna esquerda, em destaque (7 colunas) */}
                  <section className="lg:col-span-7 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                          Próximos Eventos
                        </h2>
                        <p className="text-xs text-[#16232D]/65">
                          Calendário oficial da comissão de eventos
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('events')}
                        className="text-xs font-semibold text-[#2F7D24] hover:text-[#0B3B5A] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Agenda completa</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="space-y-3">
                      {upcomingEvents.map((evt) => (
                        <article
                          key={evt.eventId}
                          className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-3.5 flex items-center gap-4 hover:border-[#2F7D24] transition-colors"
                        >
                          <div className="w-24 h-24 rounded-xl overflow-hidden shrink-0">
                            <ResilientImage
                              src={evt.coverImage}
                              alt={evt.title}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="flex-1 min-w-0 space-y-1">
                            <div className="flex items-center gap-1.5 text-[11px] text-[#2F7D24] font-medium">
                              <span>{evt.startDate}</span>
                              <span aria-hidden="true">·</span>
                              <span>{evt.category}</span>
                            </div>
                            <h3 className="font-editorial text-base font-semibold text-[#0B3B5A] truncate">
                              {evt.title}
                            </h3>
                            <p className="text-xs text-[#16232D]/70 truncate">
                              {evt.location} · {evt.timeRange}
                            </p>
                            <div className="pt-1 flex items-center gap-3">
                              <button
                                type="button"
                                onClick={() => setSelectedEvent(evt)}
                                className="text-xs font-semibold text-[#0B3B5A] hover:text-[#2F7D24] cursor-pointer"
                              >
                                Detalhes
                              </button>
                              <span aria-hidden="true" className="text-xs text-[#16232D]/30">
                                ·
                              </span>
                              <button
                                type="button"
                                onClick={() => openRsvpModal(evt)}
                                className="text-xs font-semibold text-[#2F7D24] hover:text-[#0B3B5A] cursor-pointer"
                              >
                                Confirmar presença
                              </button>
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>

                  {/* Próximos Food Trucks — coluna direita (5 colunas) */}
                  <section className="lg:col-span-5 space-y-4">
                    <div className="flex items-center justify-between">
                      <div>
                        <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                          Próximos Food Trucks no Bairro
                        </h2>
                        <p className="text-xs text-[#16232D]/65">
                          Veja quais food trucks estarão na Praça do Coreto nos próximos dias
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setGastronomySubTab('calendar');
                          setActiveTab('gastronomy');
                        }}
                        className="text-xs font-semibold text-[#2F7D24] hover:text-[#0B3B5A] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <span>Ver calendário</span>
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {foodSchedules
                        .filter((s) => s.status === 'confirmed')
                        .slice(0, 4)
                        .map((sch) => {
                          const partner = foodPartners.find((fp) => fp.partnerId === sch.partnerId);
                          return (
                            <article
                              key={sch.scheduleId}
                              className="rounded-2xl bg-white border border-[#0B3B5A]/10 overflow-hidden flex flex-col justify-between"
                            >
                              <div>
                                {(
                                  <div className="h-36 relative bg-white border-b border-[#0B3B5A]/10">
                                    <FoodTruckLogo
                                      src={partner?.coverImage}
                                      name={sch.partnerName}
                                      className="w-full h-full p-6 pt-10"
                                      initialsClassName="text-4xl"
                                    />
                                    <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[#0B3B5A]/90 text-[#8BC34A] font-mono text-[11px] font-semibold">
                                      {sch.date.split('-').reverse().join('/')}
                                    </div>
                                  </div>
                                )}
                                <div className="p-4 space-y-1.5">
                                  <div className="text-[11px] text-[#2F7D24] font-semibold">
                                    {sch.timeRange} · {sch.location}
                                  </div>
                                  <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A]">
                                    {sch.partnerName}
                                  </h3>
                                  {sch.highlightDish && (
                                    <p className="text-xs text-[#16232D]/75 line-clamp-2">
                                      Destaque: {sch.highlightDish}
                                    </p>
                                  )}
                                </div>
                              </div>
                              <div className="px-4 pb-4 pt-2 flex items-center justify-between border-t border-[#0B3B5A]/5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setGastronomySubTab('calendar');
                                    setActiveTab('gastronomy');
                                  }}
                                  className="text-xs font-semibold text-[#2F7D24] hover:text-[#0B3B5A] cursor-pointer"
                                >
                                  Abrir calendário
                                </button>
                                {partner && (
                                  <button
                                    type="button"
                                    onClick={() => setSelectedPartner(partner)}
                                    className="text-xs font-semibold text-[#0B3B5A] hover:text-[#2F7D24] cursor-pointer"
                                  >
                                    Ver cardápio
                                  </button>
                                )}
                              </div>
                            </article>
                          );
                        })}
                    </div>
                  </section>
                </div>

                {/* PATROCINADORES OFICIAIS & CLUBE DE BENEFÍCIOS (Integrado ao Chácara Pass) */}
                <section className="space-y-4">
                  <div className="rounded-3xl bg-[#0B3B5A] text-[#F1F6F6] p-5 sm:p-6 flex flex-wrap items-center justify-between gap-4 border border-[#8BC34A]/35">
                    <div className="flex items-start gap-3.5 max-w-2xl">
                      <div className="w-12 h-12 rounded-2xl bg-[#8BC34A]/20 text-[#8BC34A] flex items-center justify-center shrink-0">
                        <QrCode className="w-6 h-6" />
                      </div>
                      <div className="space-y-1">
                        <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8BC34A]">
                          Chácara Pass 2027
                        </div>
                        <h2 className="font-editorial text-xl font-semibold text-white">
                          Colecione carimbos nos eventos e desbloqueie o benefício de encerramento
                        </h2>
                        <p className="text-xs text-[#F1F6F6]/80 leading-relaxed">
                          Escaneie o QR Code no local de cada evento oficial para registrar sua participação no Passaporte Digital e acompanhar recompensas dos patrocinadores.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveTab('pass')}
                      className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#8BC34A] text-[#0B3B5A] text-xs font-semibold hover:bg-[#9DD05E] transition-colors inline-flex items-center gap-2 shrink-0 cursor-pointer"
                    >
                      <Compass className="w-4 h-4" />
                      <span>Abrir Meu Chácara Pass</span>
                    </button>
                  </div>

                  {/* ===========================================================
                      POSICIONAMENTO 1 & 4 (C15): NOSSOS PATROCINADORES NA TELA INICIAL
                      + BANNERS PROMOCIONAIS (Master com maior destaque, Oficiais equivalentes)
                      =========================================================== */}
                  <div className="flex flex-wrap items-end justify-between gap-3 pt-2">
                    <div>
                      <div className="text-xs font-semibold text-[#2F7D24] uppercase tracking-wider">
                        Programa Anual 2027 · Divulgação Institucional
                      </div>
                      <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#0B3B5A]">
                        Nossos Patrocinadores
                      </h2>
                      <p className="text-xs text-[#16232D]/65">
                        Conheça as marcas que apoiam os eventos oficiais do {activeTenant.name}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setCommunitySubTab('sponsors');
                        setActiveTab('community');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-white border border-[#0B3B5A]/15 text-xs font-semibold text-[#0B3B5A] hover:bg-[#E1ECEC] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Ver todos em Nossos Patrocinadores</span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#2F7D24]" />
                    </button>
                  </div>

                  {/* Patrocinador Master — Maior Destaque Visual na Home */}
                  {masterSponsors.map((master) => {
                    const websiteHref = formatExternalWebsiteUrl(master.websiteUrl);
                    const instagramHref = formatInstagramUrl(master.instagram);
                    const whatsappHref = formatWhatsappUrl(master.whatsapp);
                    return (
                      <div
                        key={master.sponsorId}
                        className="rounded-3xl bg-white border-2 border-[#8BC34A] shadow-sm overflow-hidden grid grid-cols-1 lg:grid-cols-12"
                      >
                        <div className="lg:col-span-7 p-6 sm:p-7 flex flex-col justify-between space-y-4">
                          <div className="space-y-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="px-3 py-1 rounded-xl bg-[#0B3B5A] text-[#8BC34A] text-[11px] font-semibold uppercase tracking-wider inline-flex items-center gap-1.5">
                                <Crown className="w-3.5 h-3.5 text-[#8BC34A]" />
                                <span>Patrocinador Master</span>
                              </span>
                              <span className="text-xs font-medium text-[#2F7D24]">
                                {master.category}
                              </span>
                            </div>

                            <div className="flex items-center gap-4">
                              <div className="w-20 h-20 rounded-2xl bg-[#F8FBFB] border border-[#0B3B5A]/12 flex items-center justify-center p-2.5 shrink-0">
                                {master.logoUrl ? (
                                  <img
                                    src={master.logoUrl}
                                    alt={`Logotipo oficial ${master.companyName}`}
                                    className="max-w-full max-h-full object-contain"
                                  />
                                ) : (
                                  <span className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                                    {getSponsorInitials(master.companyName)}
                                  </span>
                                )}
                              </div>
                              <div>
                                <h3 className="font-editorial text-xl sm:text-2xl font-semibold text-[#0B3B5A] leading-tight">
                                  {master.companyName}
                                </h3>
                                {master.contactPhone && (
                                  <div className="text-xs font-mono text-[#16232D]/65 mt-1 inline-flex items-center gap-1">
                                    <Phone className="w-3.5 h-3.5 text-[#2F7D24]" />
                                    <span>{master.contactPhone}</span>
                                  </div>
                                )}
                              </div>
                            </div>

                            <p className="text-xs sm:text-sm text-[#16232D]/80 leading-relaxed">
                              {master.description}
                            </p>
                          </div>

                          <div className="pt-3 border-t border-[#0B3B5A]/10 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              {websiteHref && (
                                <a
                                  href={websiteHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3 py-1.5 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold hover:bg-[#E1ECEC] inline-flex items-center gap-1.5"
                                >
                                  <Globe className="w-3.5 h-3.5 text-[#2F7D24]" />
                                  <span>Site</span>
                                  <ExternalLink className="w-3 h-3 opacity-60" />
                                </a>
                              )}
                              {instagramHref && (
                                <a
                                  href={instagramHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3 py-1.5 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold hover:bg-[#E1ECEC] inline-flex items-center gap-1.5"
                                >
                                  <Instagram className="w-3.5 h-3.5 text-[#2F7D24]" />
                                  <span>{master.instagram}</span>
                                </a>
                              )}
                              {whatsappHref && (
                                <a
                                  href={whatsappHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-3 py-1.5 rounded-xl bg-[#0B3B5A]/10 text-[#0B3B5A] text-xs font-semibold hover:bg-[#0B3B5A]/15 inline-flex items-center gap-1.5"
                                >
                                  <MessageCircle className="w-3.5 h-3.5 text-[#2F7D24]" />
                                  <span>WhatsApp</span>
                                </a>
                              )}
                            </div>

                            <button
                              type="button"
                              onClick={() => setSelectedSponsor(master)}
                              className="px-3.5 py-2 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] inline-flex items-center gap-1.5 cursor-pointer"
                            >
                              <span>Conhecer Marca</span>
                              <ChevronRight className="w-3.5 h-3.5 text-[#8BC34A]" />
                            </button>
                          </div>
                        </div>

                        <div className="lg:col-span-5 bg-[#F8FBFB] border-t lg:border-t-0 lg:border-l border-[#0B3B5A]/10 relative min-h-[200px]">
                          {master.promotionalImageUrl ? (
                            <ResilientImage
                              src={master.promotionalImageUrl}
                              alt={`Banner promocional ${master.companyName}`}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center p-6 text-center text-xs text-[#0B3B5A]/70">
                              Patrocinador Master Oficial 2027 · {activeTenant.name}
                            </div>
                          )}
                          <div className="absolute bottom-3 left-3 right-3 px-3 py-1.5 rounded-xl bg-[#0B3B5A]/90 text-[#F1F6F6] text-[11px] font-semibold flex items-center justify-between">
                            <span>Banner Promocional · Patrocinador Master</span>
                            <Crown className="w-3.5 h-3.5 text-[#8BC34A]" />
                          </div>
                        </div>
                      </div>
                    );
                  })}

                  {/* Seis Patrocinadores Oficiais — Destaque Equivalente Entre Si */}
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {officialSponsors.map((sp) => {
                      const websiteHref = formatExternalWebsiteUrl(sp.websiteUrl);
                      const instagramHref = formatInstagramUrl(sp.instagram);
                      const whatsappHref = formatWhatsappUrl(sp.whatsapp);
                      return (
                        <div
                          key={sp.sponsorId}
                          className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-5 flex flex-col justify-between space-y-4 hover:border-[#2F7D24]/45 transition-colors"
                        >
                          <div className="space-y-3">
                            <div className="flex items-start gap-3.5">
                              <div className="w-16 h-16 rounded-xl bg-[#F8FBFB] border border-[#0B3B5A]/10 flex items-center justify-center p-2 shrink-0">
                                {sp.logoUrl ? (
                                  <img
                                    src={sp.logoUrl}
                                    alt={`Logotipo oficial ${sp.companyName}`}
                                    className="max-w-full max-h-full object-contain"
                                  />
                                ) : (
                                  <span className="font-editorial text-lg font-semibold text-[#0B3B5A]">
                                    {getSponsorInitials(sp.companyName)}
                                  </span>
                                )}
                              </div>
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                                  <span className="px-2 py-0.5 rounded-md bg-[#2F7D24]/12 text-[#0B3B5A]">
                                    {getPublicSponsorTierLabel(sp.tier)}
                                  </span>
                                  <span className="text-[#2F7D24] truncate">{sp.category}</span>
                                </div>
                                <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A] leading-tight">
                                  {sp.companyName}
                                </h3>
                              </div>
                            </div>
                            <p className="text-xs text-[#16232D]/75 leading-relaxed line-clamp-3">
                              {sp.description}
                            </p>
                          </div>

                          <div className="pt-3 border-t border-[#0B3B5A]/10 space-y-2.5">
                            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                              {websiteHref && (
                                <a
                                  href={websiteHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 rounded-lg bg-[#F1F6F6] text-[#0B3B5A] font-semibold hover:bg-[#E1ECEC] inline-flex items-center gap-1"
                                >
                                  <Globe className="w-3 h-3 text-[#2F7D24]" />
                                  <span>Site</span>
                                </a>
                              )}
                              {instagramHref && (
                                <a
                                  href={instagramHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 rounded-lg bg-[#F1F6F6] text-[#0B3B5A] font-semibold hover:bg-[#E1ECEC] inline-flex items-center gap-1"
                                >
                                  <Instagram className="w-3 h-3 text-[#2F7D24]" />
                                  <span>Instagram</span>
                                </a>
                              )}
                              {whatsappHref && (
                                <a
                                  href={whatsappHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="px-2.5 py-1 rounded-lg bg-[#0B3B5A]/10 text-[#0B3B5A] font-semibold hover:bg-[#0B3B5A]/15 inline-flex items-center gap-1"
                                >
                                  <MessageCircle className="w-3 h-3 text-[#2F7D24]" />
                                  <span>WhatsApp</span>
                                </a>
                              )}
                            </div>

                            <div className="flex items-center justify-between gap-2 text-[11px] text-[#16232D]/60 font-mono">
                              <span className="truncate">{sp.contactPhone || sp.instagram}</span>
                              <button
                                type="button"
                                onClick={() => setSelectedSponsor(sp)}
                                className="px-3 py-1.5 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] font-sans text-xs font-semibold hover:bg-[#E1ECEC] transition-colors shrink-0 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <span>Ver Marca</span>
                                <ChevronRight className="w-3.5 h-3.5 text-[#2F7D24]" />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </section>

                {/* ===========================================================
                    ACESSO RÁPIDO (C16): GUIA COMERCIAL EXTERNO NA TELA INICIAL
                    =========================================================== */}
                {commercialGuideItems.length > 0 && (
                  <section className="rounded-3xl bg-white border border-[#0B3B5A]/12 p-6 space-y-4">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2F7D24] uppercase tracking-wider">
                          <Store className="w-3.5 h-3.5" />
                          <span>Guia Comercial Externo · Entorno do Bairro</span>
                        </div>
                        <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#0B3B5A]">
                          Comércios & Serviços Úteis Próximos
                        </h2>
                        <p className="text-xs text-[#16232D]/70">
                          Farmácias, mercados, clínicas e prestadores de serviços curados pela gestão comunitária.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setCommunitySubTab('guide');
                          setActiveTab('community');
                        }}
                        className="px-4 py-2 rounded-xl bg-[#0B3B5A] hover:bg-[#134E73] text-[#F1F6F6] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>Explorar Guia Comercial ({commercialGuideItems.length})</span>
                        <ChevronRight className="w-3.5 h-3.5 text-[#8BC34A]" />
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {commercialGuideItems.slice(0, 4).map((biz) => (
                        <button
                          key={biz.businessId}
                          type="button"
                          onClick={() => {
                            setCommunitySubTab('guide');
                            setActiveTab('community');
                          }}
                          className="text-left rounded-2xl bg-[#F1F6F6]/65 hover:bg-[#E1ECEC] border border-[#0B3B5A]/10 p-4 space-y-1.5 transition-colors cursor-pointer"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[10px] font-semibold text-[#2F7D24] uppercase tracking-wide truncate">
                              {biz.category}
                            </span>
                            {biz.deliveryAvailable && (
                              <span className="text-[10px] font-semibold text-emerald-800 shrink-0">
                                Delivery
                              </span>
                            )}
                          </div>
                          <div className="font-editorial text-sm font-semibold text-[#0B3B5A] line-clamp-1">
                            {biz.name}
                          </div>
                          <p className="text-[11px] text-[#16232D]/70 line-clamp-2">
                            {biz.address || biz.description}
                          </p>
                        </button>
                      ))}
                    </div>
                  </section>
                )}

                {/* ===========================================================
                    ACESSO RÁPIDO (C17): MURAL DE MEMÓRIAS & ENGAJAMENTO COMUNITÁRIO
                    =========================================================== */}
                <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* Prévia do Mural de Memórias */}
                  <div className="lg:col-span-2 rounded-3xl bg-white border border-[#0B3B5A]/12 p-6 space-y-4">
                    <div className="flex flex-wrap items-end justify-between gap-3">
                      <div>
                        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2F7D24] uppercase tracking-wider">
                          <Camera className="w-3.5 h-3.5" />
                          <span>Mural de Memórias · Comunidade</span>
                        </div>
                        <h2 className="font-editorial text-xl sm:text-2xl font-semibold text-[#0B3B5A]">
                          Registros dos Nossos Eventos
                        </h2>
                        <p className="text-xs text-[#16232D]/70">
                          Reviva os momentos marcantes da Chácara das Nascentes e envie suas fotos para moderação.
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMemoryAlbumId(null);
                          setCommunitySubTab('memories');
                          setActiveTab('community');
                        }}
                        className="px-4 py-2 rounded-xl bg-[#0B3B5A] hover:bg-[#134E73] text-[#F1F6F6] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <span>Abrir Mural ({memoryPhotos.length})</span>
                        <ChevronRight className="w-3.5 h-3.5 text-[#8BC34A]" />
                      </button>
                    </div>

                    {memoryPhotos.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {memoryPhotos.slice(0, 3).map((photo) => {
                          const album = memoryAlbums.find((a) => a.albumId === photo.albumId);
                          return (
                            <button
                              key={photo.photoId}
                              type="button"
                              onClick={() => {
                                setSelectedMemoryAlbumId(photo.albumId);
                                setCommunitySubTab('memories');
                                setActiveTab('community');
                              }}
                              className="group text-left rounded-2xl overflow-hidden border border-[#0B3B5A]/10 bg-[#F8FBFB] hover:border-[#2F7D24] transition-colors cursor-pointer flex flex-col"
                            >
                              <div className="relative h-36 w-full overflow-hidden">
                                <ResilientImage
                                  src={photo.photoUrl}
                                  alt={photo.caption}
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                                />
                                {album && (
                                  <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-[#0B3B5A]/85 text-[#F1F6F6] text-[10px] font-medium">
                                    {album.editionYear}
                                  </span>
                                )}
                              </div>
                              <div className="p-3 space-y-1 flex-1 flex flex-col justify-between">
                                <div className="text-xs font-medium text-[#0B3B5A] line-clamp-2">
                                  {photo.caption}
                                </div>
                                <div className="flex items-center justify-between text-[11px] text-[#16232D]/60 pt-1">
                                  <span className="truncate">{album?.title || 'Álbum Comunitário'}</span>
                                  <span className="inline-flex items-center gap-1 text-[#1B7F8C] font-semibold shrink-0">
                                    <Heart className="w-3 h-3" />
                                    {photo.likesCount}
                                  </span>
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rounded-2xl bg-[#F1F6F6]/70 border border-[#0B3B5A]/10 p-5 text-xs text-[#16232D]/75">
                        Os primeiros álbuns do Mural de Memórias estarão disponíveis em breve.
                      </div>
                    )}
                  </div>

                  {/* Card pessoal de engajamento (zero ranking/pontos) */}
                  <div className="rounded-3xl bg-[#0B3B5A] text-[#F1F6F6] p-6 flex flex-col justify-between gap-5">
                    <div className="space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wider text-[#8BC34A]">
                        Sua Participação na Comunidade
                      </div>
                      <h3 className="font-editorial text-xl font-semibold text-[#F1F6F6]">
                        Viva a Chácara com a gente
                      </h3>
                      <p className="text-xs text-[#F1F6F6]/80 leading-relaxed">
                        Acompanhe seus convites confirmados, vote nas enquetes abertas e celebre as memórias dos nossos encontros.
                      </p>
                    </div>

                    <div className="grid grid-cols-3 gap-2 text-center">
                      <div className="rounded-2xl bg-white/10 p-3">
                        <div className="font-editorial text-xl font-bold text-[#8BC34A]">
                          {Object.values(rsvps).filter((r) => r.status === 'confirmed').length}
                        </div>
                        <div className="text-[10px] text-[#F1F6F6]/80 mt-0.5">Presenças</div>
                      </div>
                      <div className="rounded-2xl bg-white/10 p-3">
                        <div className="font-editorial text-xl font-bold text-[#8BC34A]">
                          {polls.filter((p) => pollPhase(p) === 'open').length}
                        </div>
                        <div className="text-[10px] text-[#F1F6F6]/80 mt-0.5">Enquetes</div>
                      </div>
                      <div className="rounded-2xl bg-white/10 p-3">
                        <div className="font-editorial text-xl font-bold text-[#8BC34A]">
                          {likedMemoryPhotoIds.length}
                        </div>
                        <div className="text-[10px] text-[#F1F6F6]/80 mt-0.5">Curtidas</div>
                      </div>
                    </div>

                    <div className="flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setCommunitySubTab('general');
                          setActiveTab('community');
                        }}
                        className="w-full min-h-[40px] rounded-xl bg-[#8BC34A] hover:bg-[#9DD05E] text-[#0B3B5A] text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Participar de Enquetes & Sorteios
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMemoryAlbumId(null);
                          setCommunitySubTab('memories');
                          setActiveTab('community');
                        }}
                        className="w-full min-h-[40px] rounded-xl bg-white/10 hover:bg-white/15 text-[#F1F6F6] text-xs font-semibold transition-colors cursor-pointer"
                      >
                        Enviar Foto para o Mural
                      </button>
                    </div>
                  </div>
                </section>

                {/* COMUNICADOS NA HOME: os 3 mais importantes (urgentes primeiro, depois os mais recentes) */}
                {pickHomeAnnouncements(announcements).length > 0 && (
                  <section className="space-y-4">
                    <div className="flex items-center justify-between gap-3">
                      <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A] inline-flex items-center gap-2">
                        <Megaphone className="w-5 h-5 text-[#2F7D24]" />
                        Comunicados
                      </h2>
                      <button
                        type="button"
                        onClick={() => {
                          setCommunitySubTab('general');
                          setActiveTab('community');
                        }}
                        className="text-xs font-semibold text-[#2F7D24] inline-flex items-center gap-1 cursor-pointer"
                      >
                        Ver todos
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                      {pickHomeAnnouncements(announcements).map((ann) => (
                        <article
                          key={ann.announcementId}
                          className={`rounded-2xl bg-white border p-5 space-y-2 ${
                            ann.priority === 'urgent'
                              ? 'border-red-300 bg-red-50/30'
                              : ann.priority === 'high'
                              ? 'border-amber-300 bg-amber-50/20'
                              : 'border-[#0B3B5A]/10'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
                            {ann.priority !== 'normal' && (
                              <span className={`font-semibold ${ann.priority === 'urgent' ? 'text-red-700' : 'text-amber-800'}`}>
                                {ANNOUNCEMENT_PRIORITY_LABELS[ann.priority]}
                              </span>
                            )}
                            <span className="text-[#2F7D24]">{ann.category}</span>
                            <span className="text-[#16232D]/60">{ann.publishedAt}</span>
                          </div>
                          <h3 className="font-semibold text-[#0B3B5A] leading-snug">{ann.title}</h3>
                          <p className="text-sm text-[#16232D]/80 leading-relaxed line-clamp-4 whitespace-pre-line">{ann.body}</p>
                        </article>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}

            {/* ===============================================================
                ABA 2: EVENTOS & CALENDÁRIO COMUNITÁRIO (Ciclo C02 — Seção 9)
                =============================================================== */}
            {activeTab === 'events' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B3B5A]">
                      Agenda & Calendário de Eventos
                    </h1>
                    <p className="text-sm text-[#16232D]/70 mt-1">
                      Programação oficial por horários, atrações, gastronomia participante e confirmação para estimativa de público.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex items-center gap-1 bg-white border border-[#0B3B5A]/10 p-1 rounded-xl">
                      {[
                        { id: 'all' as const, label: 'Todos' },
                        { id: 'confirmed' as const, label: 'Minhas Presenças' },
                        { id: 'favorites' as const, label: `Favoritos (${favoriteEventIds.length})` },
                      ].map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setEventsScopeFilter(f.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                            eventsScopeFilter === f.id
                              ? 'bg-[#2F7D24] text-white'
                              : 'text-[#16232D]/70 hover:text-[#0B3B5A]'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>
                    <div className="flex items-center gap-1 bg-white border border-[#0B3B5A]/10 p-1 rounded-xl">
                      <button
                        type="button"
                        onClick={() => setEventsViewMode('cards')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          eventsViewMode === 'cards'
                            ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                            : 'text-[#16232D]/70 hover:text-[#0B3B5A]'
                        }`}
                      >
                        Destaques
                      </button>
                      <button
                        type="button"
                        onClick={() => setEventsViewMode('calendar')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-colors ${
                          eventsViewMode === 'calendar'
                            ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                            : 'text-[#16232D]/70 hover:text-[#0B3B5A]'
                        }`}
                      >
                        Calendário Anual
                      </button>
                    </div>
                    <div className="text-xs text-[#16232D]/65 font-mono tabular-nums">
                      {filteredEvents.length} eventos
                    </div>
                  </div>
                </div>

                {filteredEvents.length === 0 ? (
                  <div className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-8 text-center space-y-2">
                    <p className="text-sm font-semibold text-[#0B3B5A]">
                      Nenhum evento encontrado neste filtro.
                    </p>
                    <p className="text-xs text-[#16232D]/70">
                      Altere o filtro acima para explorar toda a agenda da comunidade.
                    </p>
                  </div>
                ) : eventsViewMode === 'calendar' ? (
                  <div className="space-y-4">
                    {filteredEvents.map((evt) => {
                      const schList = eventSchedulesByEventId[evt.eventId] || [];
                      const isFav = favoriteEventIds.includes(evt.eventId);
                      const isConfirmed = rsvps[evt.eventId]?.status === 'confirmed';
                      return (
                        <div
                          key={evt.eventId}
                          className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                        >
                          <div className="flex items-start gap-4">
                            <div className="w-16 h-16 rounded-2xl bg-[#0B3B5A] text-[#F1F6F6] flex flex-col items-center justify-center shrink-0">
                              <span className="font-mono text-lg font-bold leading-none tabular-nums">
                                {evt.startDate.slice(8, 10)}
                              </span>
                              <span className="text-[10px] font-mono text-[#8BC34A] mt-1">
                                {evt.startDate.slice(5, 7)}/{evt.startDate.slice(0, 4)}
                              </span>
                            </div>
                            <div className="space-y-1">
                              <div className="text-xs font-semibold text-[#2F7D24]">
                                {evt.category} · {EVENT_STATUS_LABELS[evt.status]}
                              </div>
                              <h2 className="font-editorial text-lg font-semibold text-[#0B3B5A]">
                                {evt.title}
                              </h2>
                              <div className="text-xs text-[#16232D]/75 flex flex-wrap items-center gap-x-3 gap-y-1">
                                <span>{evt.timeRange}</span>
                                <span>·</span>
                                <span>{evt.location}</span>
                                {schList.length > 0 && (
                                  <>
                                    <span>·</span>
                                    <span className="font-mono text-[#2F7D24]">
                                      {schList.length} horários na programação
                                    </span>
                                  </>
                                )}
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => void toggleFavoriteEvent(evt.eventId)}
                              className="min-w-[44px] min-h-[44px] rounded-xl border border-[#0B3B5A]/15 flex items-center justify-center text-[#0B3B5A] hover:bg-[#F1F6F6] cursor-pointer"
                              aria-label={isFav ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
                            >
                              <Heart className={`w-4 h-4 ${isFav ? 'fill-[#8BC34A] text-[#8BC34A]' : ''}`} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setSelectedEvent(evt)}
                              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold hover:bg-[#E1ECEC] cursor-pointer"
                            >
                              Ver Programação
                            </button>
                            <button
                              type="button"
                              onClick={() => openRsvpModal(evt)}
                              className="min-h-[44px] px-4 py-2 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] cursor-pointer"
                            >
                              {isConfirmed ? 'Confirmado' : 'Confirmar'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {filteredEvents.map((evt) => {
                      const userRsvp = rsvps[evt.eventId];
                      const isConfirmed = userRsvp?.status === 'confirmed';
                      const isFav = favoriteEventIds.includes(evt.eventId);
                      const totalConfirmed =
                        evt.confirmedAdults + evt.confirmedChildren + evt.confirmedGuests;
                      return (
                        <article
                          key={evt.eventId}
                          className="rounded-3xl bg-white border border-[#0B3B5A]/10 overflow-hidden flex flex-col justify-between"
                        >
                          <div>
                            <div className="h-52 relative">
                              <ResilientImage
                                src={evt.coverImage}
                                alt={evt.title}
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
                              <button
                                type="button"
                                onClick={() => void toggleFavoriteEvent(evt.eventId)}
                                className="absolute top-3 right-3 min-w-[40px] min-h-[40px] rounded-full bg-black/50 text-white hover:bg-black/70 flex items-center justify-center transition-colors cursor-pointer"
                                aria-label={isFav ? 'Remover dos favoritos' : 'Salvar nos favoritos'}
                              >
                                <Heart className={`w-4 h-4 ${isFav ? 'fill-[#8BC34A] text-[#8BC34A]' : ''}`} />
                              </button>
                              <div className="absolute bottom-3 left-4 right-4 flex items-center gap-2 text-xs text-white/90">
                                <span>{evt.category}</span>
                                <span aria-hidden="true">·</span>
                                <span>{EVENT_STATUS_LABELS[evt.status]}</span>
                              </div>
                            </div>

                            <div className="p-6 space-y-3">
                              <div className="flex items-center gap-2 text-xs text-[#2F7D24] font-medium">
                                <span>{evt.startDate}</span>
                                <span aria-hidden="true">·</span>
                                <span>{evt.timeRange}</span>
                              </div>
                              <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                                {evt.title}
                              </h2>
                              <p className="text-xs text-[#16232D]/75 leading-relaxed">
                                {evt.description}
                              </p>

                              <div className="pt-2 space-y-1 text-xs text-[#16232D]/80">
                                <div className="flex items-center gap-2">
                                  <MapPin className="w-3.5 h-3.5 text-[#2F7D24]" />
                                  <span>{evt.location}</span>
                                </div>
                                <div className="flex items-center gap-2 font-mono tabular-nums">
                                  <Users className="w-3.5 h-3.5 text-[#2F7D24]" />
                                  <span>
                                    Estimativa: {totalConfirmed} confirmados / {evt.estimatedAudience} previstos
                                  </span>
                                </div>
                                {(() => {
                                  const eventSponsors = activeOrderedSponsors.filter(
                                    (s) =>
                                      evt.sponsorIds.includes(s.sponsorId) ||
                                      (s.eventIds || []).includes(evt.eventId),
                                  );
                                  if (eventSponsors.length === 0) return null;
                                  return (
                                    <div className="pt-1.5 flex flex-wrap items-center gap-1.5">
                                      <span className="text-[10px] font-semibold text-[#2F7D24] uppercase tracking-wider">
                                        Patrocínio:
                                      </span>
                                      {eventSponsors.slice(0, 3).map((sp) => (
                                        <button
                                          key={sp.sponsorId}
                                          type="button"
                                          onClick={() => setSelectedSponsor(sp)}
                                          className={`px-2 py-0.5 rounded-md text-[10px] font-semibold cursor-pointer ${
                                            isMasterSponsor(sp.tier)
                                              ? 'bg-[#0B3B5A] text-[#8BC34A]'
                                              : 'bg-[#F1F6F6] text-[#0B3B5A]'
                                          }`}
                                        >
                                          {sp.companyName}
                                        </button>
                                      ))}
                                    </div>
                                  );
                                })()}
                              </div>
                            </div>
                          </div>

                          <div className="p-6 pt-0 space-y-2.5">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => openRsvpModal(evt)}
                                className="flex-1 min-h-[44px] px-4 py-2 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] transition-colors cursor-pointer"
                              >
                                {isConfirmed && userRsvp
                                  ? `Confirmado (${userRsvp.adultsCount}A · ${userRsvp.childrenCount}C)`
                                  : 'Confirmar Presença'}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleShareWhatsApp(evt)}
                                className="min-w-[44px] min-h-[44px] rounded-xl border border-[#0B3B5A]/15 flex items-center justify-center text-[#0B3B5A] hover:bg-[#F1F6F6] transition-colors cursor-pointer"
                                aria-label={`Compartilhar ${evt.title} no WhatsApp`}
                              >
                                <Share2 className="w-4 h-4" />
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => setSelectedEvent(evt)}
                              className="w-full min-h-[40px] text-xs font-semibold text-[#2F7D24] hover:text-[#0B3B5A] transition-colors cursor-pointer"
                            >
                              Ver programação, atrações e patrocinadores
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {/* ===============================================================
                ABA 3: CALENDÁRIO DE FOOD TRUCKS & CARDÁPIOS (C06/C08)
                =============================================================== */}
            {activeTab === 'gastronomy' && (
              <div className="space-y-6">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div className="space-y-1">
                    <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B3B5A]">
                      Calendário de Food Trucks & Cardápios
                    </h1>
                    <p className="text-sm text-[#16232D]/75">
                      Acompanhe os dias em que cada food truck estará no bairro e consulte cardápios e alergênicos.
                    </p>
                  </div>

                  <div className="inline-flex items-center gap-1 bg-white border border-[#0B3B5A]/10 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setGastronomySubTab('calendar')}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        gastronomySubTab === 'calendar'
                          ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                          : 'text-[#16232D]/75 hover:text-[#0B3B5A]'
                      }`}
                    >
                      <Calendar className="w-3.5 h-3.5" />
                      <span>Calendário de Datas</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setGastronomySubTab('directory')}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        gastronomySubTab === 'directory'
                          ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                          : 'text-[#16232D]/75 hover:text-[#0B3B5A]'
                      }`}
                    >
                      <Utensils className="w-3.5 h-3.5" />
                      <span>Food Trucks & Cardápios</span>
                    </button>
                  </div>
                </div>

                {gastronomySubTab === 'calendar' ? (
                  <FoodTruckCalendarView onSelectPartner={(partner) => setSelectedPartner(partner)} />
                ) : (
                  <>
                {/* Barra de Filtros Interativos (Segmented & Toggle Controls) */}
                <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { id: 'all', label: 'Todos' },
                      { id: 'food_truck', label: 'Food Trucks & Parrilla' },
                      { id: 'pizzeria', label: 'Pizzarias' },
                      { id: 'cafe', label: 'Cafeterias & Gelatos' },
                    ].map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setFoodFilterCategory(cat.id)}
                        className={`px-3.5 py-2 rounded-xl text-xs font-medium transition-colors min-h-[40px] whitespace-nowrap shrink-0 cursor-pointer ${
                          foodFilterCategory === cat.id
                            ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                            : 'bg-[#F1F6F6] text-[#16232D]/80 hover:text-[#0B3B5A]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setFoodFilterFavorites((v) => !v)}
                      className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors min-h-[40px] cursor-pointer ${
                        foodFilterFavorites
                          ? 'bg-[#0B3B5A] text-[#8BC34A] border-[#0B3B5A]'
                          : 'bg-white text-[#16232D] border-[#0B3B5A]/15'
                      }`}
                    >
                      Favoritos ({favoritePartnerIds.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setFoodFilterServingToday((v) => !v)}
                      className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors min-h-[40px] cursor-pointer ${
                        foodFilterServingToday
                          ? 'bg-[#2F7D24] text-white border-[#2F7D24]'
                          : 'bg-white text-[#16232D] border-[#0B3B5A]/15'
                      }`}
                    >
                      Atendendo hoje
                    </button>
                    <button
                      type="button"
                      onClick={() => setFoodFilterVegetarian((v) => !v)}
                      className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors min-h-[40px] cursor-pointer ${
                        foodFilterVegetarian
                          ? 'bg-[#2F7D24] text-white border-[#2F7D24]'
                          : 'bg-white text-[#16232D] border-[#0B3B5A]/15'
                      }`}
                    >
                      Opções Vegetarianas
                    </button>
                    <button
                      type="button"
                      onClick={() => setFoodFilterVegan((v) => !v)}
                      className={`px-3 py-2 rounded-xl text-xs font-medium border transition-colors min-h-[40px] cursor-pointer ${
                        foodFilterVegan
                          ? 'bg-[#2F7D24] text-white border-[#2F7D24]'
                          : 'bg-white text-[#16232D] border-[#0B3B5A]/15'
                      }`}
                    >
                      Opções Veganas
                    </button>
                  </div>
                </div>

                {/* Lista de Estabelecimentos */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {filteredFoodPartners.map((partner) => {
                    const isPartnerFav = favoritePartnerIds.includes(partner.partnerId);
                    return (
                    <article
                      key={partner.partnerId}
                      className="rounded-3xl bg-white border border-[#0B3B5A]/10 overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        <div className="h-48 relative bg-white border-b border-[#0B3B5A]/10">
                          <FoodTruckLogo
                            src={partner.coverImage}
                            name={partner.name}
                            className="w-full h-full p-8"
                            initialsClassName="text-5xl"
                          />
                          <button
                            type="button"
                            onClick={() => void toggleFavoritePartner(partner.partnerId)}
                            className="absolute top-3 right-3 min-w-[40px] min-h-[40px] rounded-full bg-black/50 text-white hover:bg-black/70 flex items-center justify-center transition-colors cursor-pointer"
                            aria-label={
                              isPartnerFav
                                ? `Remover ${partner.name} dos favoritos`
                                : `Salvar ${partner.name} nos favoritos`
                            }
                          >
                            <Heart
                              className={`w-4 h-4 ${
                                isPartnerFav ? 'fill-[#8BC34A] text-[#8BC34A]' : ''
                              }`}
                            />
                          </button>
                        </div>
                        <div className="p-6 space-y-3">
                          <div className="flex items-center gap-2 text-xs text-[#2F7D24] font-medium">
                            <span>{partner.categoryLabel}</span>
                            <span aria-hidden="true">·</span>
                            <span>{partner.servingToday ? 'Atendendo Hoje' : 'Próximos Dias'}</span>
                          </div>
                          <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                            {partner.name}
                          </h2>
                          <p className="text-xs text-[#16232D]/75 leading-relaxed">
                            {partner.description}
                          </p>

                          <div className="pt-2 space-y-2 border-t border-[#0B3B5A]/10 text-xs">
                            <div className="font-semibold text-[#0B3B5A]">Destaques do Cardápio:</div>
                            {(menuItemsByPartnerId[partner.partnerId] &&
                            menuItemsByPartnerId[partner.partnerId].length > 0
                              ? menuItemsByPartnerId[partner.partnerId]
                                  .filter((i) => i.available)
                                  .slice(0, 2)
                                  .map((i) => ({ name: i.name, price: i.priceLabel }))
                              : partner.featuredItems.slice(0, 2)
                            ).map((item) => (
                              <div key={item.name} className="flex items-baseline justify-between gap-2">
                                <span className="text-[#16232D]/85">{item.name}</span>
                                <span className="font-mono font-semibold text-[#0B3B5A] tabular-nums shrink-0">
                                  {item.price}
                                </span>
                              </div>
                            ))}
                            {(!menuItemsByPartnerId[partner.partnerId] ||
                              menuItemsByPartnerId[partner.partnerId].length === 0) &&
                              partner.featuredItems.length === 0 && (
                                <p className="text-[11px] text-[#16232D]/60">
                                  Toque abaixo para carregar o cardápio atualizado.
                                </p>
                              )}
                          </div>

                          <div className="rounded-xl bg-[#F1F6F6] p-3 text-[11px] text-[#16232D]/80 space-y-1">
                            <div>
                              <strong>Glúten:</strong> {partner.dietaryFlags.glutenInfo}
                            </div>
                            <div>
                              <strong>Lactose:</strong> {partner.dietaryFlags.lactoseInfo}
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="p-6 pt-0">
                        <button
                          type="button"
                          onClick={() => setSelectedPartner(partner)}
                          className="w-full min-h-[44px] rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] transition-colors cursor-pointer"
                        >
                          Ver Cardápio Completo & Declaração de Alergênicos
                        </button>
                      </div>
                    </article>
                    );
                  })}
                </div>
                  </>
                )}
              </div>
            )}

            {/* ===============================================================
                ABA 4: COMUNIDADE (Pet do Chácara + Comunicados, Enquetes e Sugestões)
                =============================================================== */}
            {activeTab === 'community' && (
              <div className="space-y-8">
                <div className="flex flex-wrap items-end justify-between gap-4">
                  <div>
                    <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B3B5A]">
                      Patrocinadores, Guia Comercial & Comunidade
                    </h1>
                    <p className="text-sm text-[#16232D]/75 mt-1">
                      Conheça Nossos Patrocinadores, consulte o Guia Comercial Externo, reviva o Mural de Memórias, aproveite o Clube de Benefícios independente, o Pet do Chácara e as enquetes.
                    </p>
                  </div>

                  <div className="inline-flex flex-wrap items-center gap-1 bg-white border border-[#0B3B5A]/10 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setCommunitySubTab('sponsors')}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        communitySubTab === 'sponsors'
                          ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                          : 'text-[#16232D]/75 hover:text-[#0B3B5A]'
                      }`}
                    >
                      <Crown className="w-3.5 h-3.5 text-[#8BC34A]" />
                      <span>Nossos Patrocinadores ({activeOrderedSponsors.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCommunitySubTab('guide')}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        communitySubTab === 'guide'
                          ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                          : 'text-[#16232D]/75 hover:text-[#0B3B5A]'
                      }`}
                    >
                      <Store className="w-3.5 h-3.5" />
                      <span>Guia Comercial ({commercialGuideItems.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMemoryAlbumId(null);
                        setCommunitySubTab('memories');
                      }}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        communitySubTab === 'memories'
                          ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                          : 'text-[#16232D]/75 hover:text-[#0B3B5A]'
                      }`}
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Mural de Memórias ({memoryPhotos.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCommunitySubTab('benefits')}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        communitySubTab === 'benefits'
                          ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                          : 'text-[#16232D]/75 hover:text-[#0B3B5A]'
                      }`}
                    >
                      <Gift className="w-3.5 h-3.5" />
                      <span>Clube de Benefícios ({visibleBenefitCount})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCommunitySubTab('pets')}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        communitySubTab === 'pets'
                          ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                          : 'text-[#16232D]/75 hover:text-[#0B3B5A]'
                      }`}
                    >
                      <PawPrint className="w-3.5 h-3.5" />
                      <span>Pet do Chácara ({pets.length})</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setCommunitySubTab('general')}
                      className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                        communitySubTab === 'general'
                          ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                          : 'text-[#16232D]/75 hover:text-[#0B3B5A]'
                      }`}
                    >
                      <Megaphone className="w-3.5 h-3.5" />
                      <span>Comunicados, Sorteios & Enquetes</span>
                    </button>
                  </div>
                </div>

                {/* ===========================================================
                    POSICIONAMENTO 2 (C15): ÁREA "NOSSOS PATROCINADORES"
                    + CICLO C16: GUIA COMERCIAL EXTERNO
                    + CICLO C17: MURAL DE MEMÓRIAS
                    =========================================================== */}
                {communitySubTab === 'guide' ? (
                  <ResidentCommercialGuide
                    onNavigateToSponsors={() => setCommunitySubTab('sponsors')}
                    onNavigateToBenefits={() => setCommunitySubTab('benefits')}
                  />
                ) : communitySubTab === 'memories' ? (
                  <ResidentMemoriesWall initialAlbumId={selectedMemoryAlbumId} />
                ) : communitySubTab === 'sponsors' ? (
                  <div className="space-y-6">
                    <div className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-6 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="text-xs font-semibold text-[#2F7D24] uppercase tracking-wider">
                          Programa Anual de Patrocínio 2027 · {activeTenant.name}
                        </div>
                        <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                          Nossos Patrocinadores
                        </h2>
                        <p className="text-xs text-[#16232D]/70 mt-1 max-w-2xl">
                          Valorizamos e divulgamos as empresas que apoiam a realização dos eventos comunitários do Chácara das Nascentes. Conheça o Patrocinador Master e os Patrocinadores Oficiais da temporada 2027.
                        </p>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className="px-3 py-1.5 rounded-xl bg-[#0B3B5A] text-[#8BC34A] font-semibold inline-flex items-center gap-1.5">
                          <Crown className="w-3.5 h-3.5" />
                          <span>{masterSponsors.length} Master</span>
                        </span>
                        <span className="px-3 py-1.5 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] font-semibold inline-flex items-center gap-1.5">
                          <Award className="w-3.5 h-3.5 text-[#2F7D24]" />
                          <span>{officialSponsors.length} Oficiais</span>
                        </span>
                      </div>
                    </div>

                    {/* Destaque Principal: Patrocinador Master */}
                    {masterSponsors.length > 0 && (
                      <div className="space-y-3">
                        <div className="text-xs font-semibold text-[#1B7F8C] uppercase tracking-wider inline-flex items-center gap-1.5">
                          <Crown className="w-4 h-4 text-[#1B7F8C]" />
                          <span>Patrocinador Master · Destaque Principal da Temporada 2027</span>
                        </div>
                        {masterSponsors.map((master) => {
                          const websiteHref = formatExternalWebsiteUrl(master.websiteUrl);
                          const instagramHref = formatInstagramUrl(master.instagram);
                          const whatsappHref = formatWhatsappUrl(master.whatsapp);
                          return (
                            <div
                              key={master.sponsorId}
                              className="rounded-3xl bg-white border-2 border-[#8BC34A] shadow-md overflow-hidden grid grid-cols-1 lg:grid-cols-12"
                            >
                              <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between space-y-5">
                                <div className="space-y-4">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="px-3 py-1 rounded-xl bg-[#0B3B5A] text-[#8BC34A] text-xs font-semibold uppercase tracking-wider inline-flex items-center gap-1.5">
                                      <Crown className="w-3.5 h-3.5 text-[#8BC34A]" />
                                      <span>Patrocinador Master</span>
                                    </span>
                                    <span className="px-3 py-1 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-medium">
                                      {master.category}
                                    </span>
                                  </div>

                                  <div className="flex items-center gap-4">
                                    <div className="w-24 h-24 rounded-2xl bg-[#F8FBFB] border border-[#0B3B5A]/12 flex items-center justify-center p-3 shrink-0">
                                      {master.logoUrl ? (
                                        <img
                                          src={master.logoUrl}
                                          alt={`Logotipo oficial ${master.companyName}`}
                                          className="max-w-full max-h-full object-contain"
                                        />
                                      ) : (
                                        <span className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                                          {getSponsorInitials(master.companyName)}
                                        </span>
                                      )}
                                    </div>
                                    <div>
                                      <h3 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#0B3B5A] leading-tight">
                                        {master.companyName}
                                      </h3>
                                      <div className="text-xs text-[#16232D]/70 mt-1 flex flex-wrap items-center gap-3">
                                        {master.contactPhone && (
                                          <span className="inline-flex items-center gap-1 font-mono">
                                            <Phone className="w-3.5 h-3.5 text-[#2F7D24]" />
                                            <span>{master.contactPhone}</span>
                                          </span>
                                        )}
                                        {master.instagram && (
                                          <span className="inline-flex items-center gap-1">
                                            <Instagram className="w-3.5 h-3.5 text-[#2F7D24]" />
                                            <span>{master.instagram}</span>
                                          </span>
                                        )}
                                      </div>
                                    </div>
                                  </div>

                                  <p className="text-sm text-[#16232D]/85 leading-relaxed">
                                    {master.description}
                                  </p>
                                </div>

                                <div className="pt-4 border-t border-[#0B3B5A]/10 flex flex-wrap items-center justify-between gap-3">
                                  <div className="flex flex-wrap items-center gap-2">
                                    {websiteHref && (
                                      <a
                                        href={websiteHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-3.5 py-2 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold hover:bg-[#E1ECEC] inline-flex items-center gap-1.5"
                                      >
                                        <Globe className="w-3.5 h-3.5 text-[#2F7D24]" />
                                        <span>Visitar Site</span>
                                        <ExternalLink className="w-3 h-3 opacity-60" />
                                      </a>
                                    )}
                                    {instagramHref && (
                                      <a
                                        href={instagramHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-3.5 py-2 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold hover:bg-[#E1ECEC] inline-flex items-center gap-1.5"
                                      >
                                        <Instagram className="w-3.5 h-3.5 text-[#2F7D24]" />
                                        <span>Instagram</span>
                                        <ExternalLink className="w-3 h-3 opacity-60" />
                                      </a>
                                    )}
                                    {whatsappHref && (
                                      <a
                                        href={whatsappHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-3.5 py-2 rounded-xl bg-[#0B3B5A]/10 text-[#0B3B5A] text-xs font-semibold hover:bg-[#0B3B5A]/15 inline-flex items-center gap-1.5"
                                      >
                                        <MessageCircle className="w-3.5 h-3.5 text-[#2F7D24]" />
                                        <span>Conversar no WhatsApp</span>
                                      </a>
                                    )}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => setSelectedSponsor(master)}
                                    className="px-4 py-2 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] inline-flex items-center gap-1.5 cursor-pointer"
                                  >
                                    <span>Ficha Institucional</span>
                                    <ChevronRight className="w-3.5 h-3.5 text-[#8BC34A]" />
                                  </button>
                                </div>
                              </div>

                              <div className="lg:col-span-5 bg-[#F8FBFB] border-t lg:border-t-0 lg:border-l border-[#0B3B5A]/10 relative min-h-[240px]">
                                {master.promotionalImageUrl ? (
                                  <ResilientImage
                                    src={master.promotionalImageUrl}
                                    alt={`Banner promocional ${master.companyName}`}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center p-6 text-center text-xs text-[#0B3B5A]/70">
                                    Patrocinador Master Oficial 2027
                                  </div>
                                )}
                                <div className="absolute bottom-3 left-3 right-3 px-3.5 py-2 rounded-xl bg-[#0B3B5A]/90 text-[#F1F6F6] text-xs font-semibold flex items-center justify-between">
                                  <span>Destaque Promocional · Patrocinador Master</span>
                                  <Crown className="w-4 h-4 text-[#8BC34A]" />
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Grade Equivalente: Seis Patrocinadores Oficiais */}
                    <div className="space-y-3">
                      <div className="text-xs font-semibold text-[#0B3B5A] uppercase tracking-wider inline-flex items-center gap-1.5">
                        <Award className="w-4 h-4 text-[#2F7D24]" />
                        <span>Patrocinadores Oficiais · Destaque Visual Equivalente</span>
                      </div>

                      {officialSponsors.length === 0 ? (
                        <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-8 text-center text-xs text-[#16232D]/65">
                          Nenhum patrocinador oficial ativo no momento.
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                          {officialSponsors.map((sp) => {
                            const websiteHref = formatExternalWebsiteUrl(sp.websiteUrl);
                            const instagramHref = formatInstagramUrl(sp.instagram);
                            const whatsappHref = formatWhatsappUrl(sp.whatsapp);
                            return (
                              <div
                                key={sp.sponsorId}
                                className="rounded-3xl bg-white border border-[#0B3B5A]/12 p-5 flex flex-col justify-between space-y-4 hover:border-[#2F7D24]/50 transition-colors"
                              >
                                <div className="space-y-3.5">
                                  <div className="flex items-start gap-3.5">
                                    <div className="w-16 h-16 rounded-2xl bg-[#F8FBFB] border border-[#0B3B5A]/10 flex items-center justify-center p-2 shrink-0">
                                      {sp.logoUrl ? (
                                        <img
                                          src={sp.logoUrl}
                                          alt={`Logotipo oficial ${sp.companyName}`}
                                          className="max-w-full max-h-full object-contain"
                                        />
                                      ) : (
                                        <span className="font-editorial text-lg font-semibold text-[#0B3B5A]">
                                          {getSponsorInitials(sp.companyName)}
                                        </span>
                                      )}
                                    </div>
                                    <div className="min-w-0 flex-1 space-y-1">
                                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                                        <span className="px-2 py-0.5 rounded-md bg-[#2F7D24]/12 text-[#0B3B5A]">
                                          Patrocinador Oficial
                                        </span>
                                      </div>
                                      <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A] leading-tight">
                                        {sp.companyName}
                                      </h3>
                                      <div className="text-[11px] text-[#2F7D24] font-medium truncate">
                                        {sp.category}
                                      </div>
                                    </div>
                                  </div>

                                  <p className="text-xs text-[#16232D]/80 leading-relaxed">
                                    {sp.description}
                                  </p>

                                  <div className="text-[11px] text-[#16232D]/70 space-y-1 pt-1">
                                    {sp.contactPhone && (
                                      <div className="inline-flex items-center gap-1.5 font-mono">
                                        <Phone className="w-3.5 h-3.5 text-[#2F7D24]" />
                                        <span>{sp.contactPhone}</span>
                                      </div>
                                    )}
                                  </div>
                                </div>

                                <div className="pt-3.5 border-t border-[#0B3B5A]/10 space-y-3">
                                  <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                                    {websiteHref && (
                                      <a
                                        href={websiteHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-2.5 py-1.5 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] font-semibold hover:bg-[#E1ECEC] inline-flex items-center gap-1"
                                      >
                                        <Globe className="w-3.5 h-3.5 text-[#2F7D24]" />
                                        <span>Site</span>
                                      </a>
                                    )}
                                    {instagramHref && (
                                      <a
                                        href={instagramHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-2.5 py-1.5 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] font-semibold hover:bg-[#E1ECEC] inline-flex items-center gap-1"
                                      >
                                        <Instagram className="w-3.5 h-3.5 text-[#2F7D24]" />
                                        <span>Instagram</span>
                                      </a>
                                    )}
                                    {whatsappHref && (
                                      <a
                                        href={whatsappHref}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="px-2.5 py-1.5 rounded-xl bg-[#0B3B5A]/10 text-[#0B3B5A] font-semibold hover:bg-[#0B3B5A]/15 inline-flex items-center gap-1"
                                      >
                                        <MessageCircle className="w-3.5 h-3.5 text-[#2F7D24]" />
                                        <span>WhatsApp</span>
                                      </a>
                                    )}
                                  </div>

                                  <button
                                    type="button"
                                    onClick={() => setSelectedSponsor(sp)}
                                    className="w-full py-2 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer"
                                  >
                                    <span>Conhecer Patrocinador</span>
                                    <ChevronRight className="w-3.5 h-3.5 text-[#8BC34A]" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    {/* POSICIONAMENTO 4 (C15): VITRINE DE BANNERS PROMOCIONAIS */}
                    {promotionalBannerSponsors.length > 0 && (
                      <div className="space-y-3 pt-2">
                        <div>
                          <div className="text-xs font-semibold text-[#2F7D24] uppercase tracking-wider">
                            Destaques Visuais das Marcas Apoiadoras
                          </div>
                          <h3 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                            Banners Promocionais dos Patrocinadores
                          </h3>
                        </div>
                        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                          {promotionalBannerSponsors.map((sp) => (
                            <button
                              key={`banner-${sp.sponsorId}`}
                              type="button"
                              onClick={() => setSelectedSponsor(sp)}
                              className="group text-left rounded-3xl overflow-hidden bg-white border border-[#0B3B5A]/12 shadow-xs hover:border-[#2F7D24] transition-all cursor-pointer"
                            >
                              <div className="h-40 relative overflow-hidden bg-[#F8FBFB]">
                                <ResilientImage
                                  src={sp.promotionalImageUrl || ''}
                                  alt={`Banner promocional ${sp.companyName}`}
                                  className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-300"
                                />
                                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
                                <span
                                  className={`absolute top-3 left-3 px-2.5 py-1 rounded-lg text-[10px] font-semibold uppercase tracking-wider ${
                                    isMasterSponsor(sp.tier)
                                      ? 'bg-[#0B3B5A] text-[#8BC34A]'
                                      : 'bg-white/90 text-[#0B3B5A]'
                                  }`}
                                >
                                  {getPublicSponsorTierLabel(sp.tier)}
                                </span>
                                <div className="absolute bottom-3 left-3 right-3 text-white">
                                  <div className="font-editorial text-base font-semibold leading-tight">
                                    {sp.companyName}
                                  </div>
                                  <div className="text-[11px] text-white/80 truncate">
                                    {sp.category}
                                  </div>
                                </div>
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : communitySubTab === 'benefits' ? (
                  <ResidentBenefitClub
                    tenantName={activeTenant.name}
                    tenantId={activeTenant.tenantId}
                    currentUserId={firebaseUser?.uid ?? null}
                    items={benefitClub.items}
                    loading={benefitClub.loading}
                    error={benefitClub.error}
                    onSubmit={benefitClub.save}
                    onRemove={benefitClub.remove}
                  />
                ) : communitySubTab === 'pets' ? (
                  <PetChacaraBoard />
                ) : (
                  <div className="space-y-6">
                    {/* Resumo Pessoal de Participação (C08 — Estritamente Pessoal, Zero Ranking) */}
                    {(() => {
                      const myConfirmed = Object.values(rsvps).filter((r) => r.status === 'confirmed');
                      const myPeopleTotal = myConfirmed.reduce(
                        (acc, r) => acc + r.adultsCount + r.childrenCount + r.guestsCount,
                        0,
                      );
                      return (
                        <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-[#0B3B5A] text-[#8BC34A] flex items-center justify-center shrink-0">
                              <Users className="w-5 h-5" />
                            </div>
                            <div>
                              <div className="font-semibold text-[#0B3B5A]">
                                Minha Participação nos Eventos (Privado)
                              </div>
                              <div className="text-[#16232D]/70">
                                {myConfirmed.length} evento(s) confirmado(s) · {myPeopleTotal} pessoa(s) no seu grupo familiar
                              </div>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveTab('events')}
                            className="px-3.5 py-2 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] font-semibold hover:bg-[#E1ECEC] cursor-pointer"
                          >
                            Ver meus eventos
                          </button>
                        </div>
                      );
                    })()}

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  {/* Comunicados Oficiais (7 colunas) */}
                  <section className="lg:col-span-7 space-y-4">
                    <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                      Comunicados Oficiais Centralizados
                    </h2>
                    <div className="space-y-4">
                      {announcements.map((ann) => (
                        <article
                          key={ann.announcementId}
                          className={`rounded-2xl bg-white border p-5 space-y-2 ${
                            ann.priority === 'urgent'
                              ? 'border-red-300 bg-red-50/30'
                              : ann.priority === 'high'
                              ? 'border-amber-300 bg-amber-50/20'
                              : 'border-[#0B3B5A]/10'
                          }`}
                        >
                          <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
                            {(ann.priority === 'urgent' || ann.priority === 'high') && (
                              <>
                                <span
                                  className={`font-semibold ${
                                    ann.priority === 'urgent' ? 'text-red-700' : 'text-amber-800'
                                  }`}
                                >
                                  {ANNOUNCEMENT_PRIORITY_LABELS[ann.priority]}
                                </span>
                                <span aria-hidden="true" className="text-[#16232D]/30">
                                  ·
                                </span>
                              </>
                            )}
                            <span className="text-[#2F7D24]">{ann.category}</span>
                            <span aria-hidden="true" className="text-[#16232D]/30">
                              ·
                            </span>
                            <span className="text-[#16232D]/70">Publicado em {ann.publishedAt}</span>
                            {ann.expiresAt && (
                              <>
                                <span aria-hidden="true" className="text-[#16232D]/30">
                                  ·
                                </span>
                                <span className="text-[#16232D]/65 font-mono text-[11px]">
                                  Validade: {ann.expiresAt}
                                </span>
                              </>
                            )}
                            <span aria-hidden="true" className="text-[#16232D]/30">
                              ·
                            </span>
                            <span className="text-[#16232D]/65">
                              Canais: {ann.channels.join(', ').toUpperCase()}
                            </span>
                          </div>
                          <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A]">
                            {ann.title}
                          </h3>
                          <p className="text-xs sm:text-sm text-[#16232D]/80 leading-relaxed whitespace-pre-line">
                            {ann.body}
                          </p>
                        </article>
                      ))}
                    </div>
                  </section>

                  {/* Sorteios, Enquetes & Sugestões (5 colunas — Ciclo C10) */}
                  <section id="community-polls" className="lg:col-span-5 space-y-6 scroll-mt-24">
                    <ResidentRafflesPolls />

                    {/* Canal de Sugestões (Persistido no Cloud Firestore — Ciclo C04) */}
                    <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-6 space-y-4">
                      <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A]">
                        Enviar Sugestão para a Comissão
                      </h3>
                      <form
                        onSubmit={async (e) => {
                          e.preventDefault();
                          if (suggestionSaving) return;
                          setSuggestionSaving(true);
                          setSuggestionFeedback(null);
                          try {
                            const res = await submitSuggestion(suggestionCategory, suggestionText);
                            setSuggestionFeedback({ ok: res.ok, message: res.message });
                            if (res.ok) {
                              setSuggestionText('');
                            }
                          } finally {
                            setSuggestionSaving(false);
                          }
                        }}
                        className="space-y-3"
                      >
                        <div>
                          <label className="block text-xs font-medium text-[#16232D]/80 mb-1">
                            Tema da sugestão
                          </label>
                          <select
                            value={suggestionCategory}
                            onChange={(e) => setSuggestionCategory(e.target.value)}
                            className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6] px-3 py-2.5 text-xs text-[#16232D]"
                          >
                            <option>Eventos & Programação</option>
                            <option>Gastronomia & Food Trucks</option>
                            <option>Comunicação & Avisos</option>
                            <option>Convivência Comunitária</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-xs font-medium text-[#16232D]/80 mb-1">
                            Sua mensagem (mín. 5 caracteres)
                          </label>
                          <textarea
                            rows={3}
                            maxLength={1000}
                            value={suggestionText}
                            onChange={(e) => {
                              setSuggestionText(e.target.value);
                              setSuggestionFeedback(null);
                            }}
                            placeholder="Descreva sua ideia para os próximos eventos ou melhorias..."
                            className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6] p-3 text-xs text-[#16232D]"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={suggestionSaving}
                          className="w-full min-h-[44px] rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] transition-colors cursor-pointer disabled:opacity-60 inline-flex items-center justify-center gap-2"
                        >
                          {suggestionSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                          <span>{suggestionSaving ? 'Salvando...' : 'Registrar Sugestão'}</span>
                        </button>
                        {suggestionFeedback && (
                          <p
                            className={`text-xs font-medium ${
                              suggestionFeedback.ok ? 'text-[#2F7D24]' : 'text-red-700'
                            }`}
                          >
                            {suggestionFeedback.message}
                          </p>
                        )}
                      </form>

                      {suggestions.length > 0 && (
                        <div className="pt-3 border-t border-[#0B3B5A]/10 space-y-2.5">
                          <div className="text-xs font-semibold text-[#0B3B5A]">
                            Suas sugestões enviadas ({suggestions.length})
                          </div>
                          {suggestions.map((s) => (
                            <div
                              key={s.suggestionId}
                              className="rounded-xl bg-[#F1F6F6] p-3 text-xs text-[#16232D]/80 space-y-1.5"
                            >
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="text-[#2F7D24] font-medium">
                                  {s.category} · {s.createdAtLabel}
                                </span>
                                <span className="font-mono text-[10px] font-semibold text-[#0B3B5A]">
                                  {SUGGESTION_STATUS_LABELS[s.status]}
                                </span>
                              </div>
                              <p>{s.message}</p>
                              {s.adminReply && (
                                <div className="rounded-lg bg-white p-2.5 border border-[#0B3B5A]/10 text-[11px] text-[#0B3B5A]">
                                  <strong>Retorno Oficial ({s.repliedByName || 'Gestor geral'}):</strong>{' '}
                                  {s.adminReply}
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </section>
                </div>
                  </div>
                )}
              </div>
            )}

            {/* ===============================================================
                ABA 3B: CHÁCARA PASS DIGITAL — PASSAPORTE ILUSTRADO (CICLO C09)
                =============================================================== */}
            {activeTab === 'pass' && <ResidentChacaraPass />}
            {activeTab === 'gym' && <ResidentGymHub initialEquipmentId={initialGymEqParam} />}
          </>
        ) : null}
      </main>

      {/* =====================================================================
          MODAL: DETALHES COMPLETOS DO EVENTO (Seção 9)
          ===================================================================== */}
      {selectedEvent && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F1F6F6] rounded-3xl max-w-2xl w-full overflow-hidden shadow-xl border border-[#0B3B5A]/20 my-8">
            <div className="h-56 relative">
              <ResilientImage
                src={selectedEvent.coverImage}
                alt={selectedEvent.title}
                className="w-full h-full object-cover"
              />
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="absolute top-4 right-4 min-w-[44px] min-h-[44px] rounded-full bg-black/60 text-white flex items-center justify-center hover:bg-black/80 cursor-pointer"
                aria-label="Fechar detalhes do evento"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-6 sm:p-8 space-y-5">
              <div className="flex items-center gap-2 text-xs text-[#2F7D24] font-medium">
                <span>{selectedEvent.category}</span>
                <span aria-hidden="true">·</span>
                <span>{selectedEvent.startDate}</span>
                <span aria-hidden="true">·</span>
                <span>{selectedEvent.timeRange}</span>
              </div>
              <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                {selectedEvent.title}
              </h2>
              <p className="text-sm text-[#16232D]/80 leading-relaxed">
                {selectedEvent.description}
              </p>

              {/* Programação por Horários (Ciclo C02) */}
              {(eventSchedulesByEventId[selectedEvent.eventId] || []).length > 0 && (
                <div className="rounded-2xl bg-white p-4 border border-[#0B3B5A]/10 space-y-3">
                  <h3 className="text-xs font-semibold text-[#0B3B5A]">
                    Programação por Horários
                  </h3>
                  <div className="space-y-2">
                    {(eventSchedulesByEventId[selectedEvent.eventId] || []).map((sch) => (
                      <div
                        key={sch.scheduleId}
                        className="flex items-start gap-3 text-xs border-b last:border-b-0 border-[#0B3B5A]/10 pb-2 last:pb-0"
                      >
                        <span className="px-2 py-0.5 rounded-lg bg-[#0B3B5A] text-[#8BC34A] font-mono font-semibold tabular-nums shrink-0">
                          {sch.timeSlot}
                        </span>
                        <div>
                          <div className="font-semibold text-[#0B3B5A]">{sch.title}</div>
                          <div className="text-[11px] text-[#16232D]/70">{sch.location}</div>
                          {sch.notes && (
                            <div className="text-[11px] text-[#16232D]/60 mt-0.5">{sch.notes}</div>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="rounded-2xl bg-white p-4 border border-[#0B3B5A]/10 space-y-2">
                <h3 className="text-xs font-semibold text-[#0B3B5A]">Atrações Confirmadas</h3>
                <ul className="space-y-1.5 text-xs text-[#16232D]/80">
                  {selectedEvent.attractions.map((attr) => (
                    <li key={attr}>{attr}</li>
                  ))}
                </ul>
              </div>

              {selectedEvent.foodPartnersIds.length > 0 && (
                <div className="rounded-2xl bg-white p-4 border border-[#0B3B5A]/10 space-y-1 text-xs">
                  <div className="font-semibold text-[#0B3B5A]">Gastronomia no Evento</div>
                  <div className="text-[#16232D]/75">
                    {foodPartners
                      .filter((f) => selectedEvent.foodPartnersIds.includes(f.partnerId))
                      .map((f) => f.name)
                      .join(' · ') || 'Vila Gastronômica da Comunidade'}
                  </div>
                </div>
              )}

              {/* CICLO C17: ATALHO PARA O ÁLBUM DO EVENTO NO MURAL DE MEMÓRIAS */}
              {(() => {
                const linkedAlbum = memoryAlbums.find(
                  (a) => a.eventId === selectedEvent.eventId && a.status === 'published',
                );
                if (!linkedAlbum) return null;
                const albumPhotosCount = memoryPhotos.filter(
                  (p) => p.albumId === linkedAlbum.albumId,
                ).length;
                return (
                  <div className="rounded-2xl bg-[#F8FBFB] p-4 border border-[#8BC34A]/45 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-semibold text-[#0B3B5A] inline-flex items-center gap-1.5">
                        <Camera className="w-4 h-4 text-[#2F7D24]" />
                        <span>Álbum oficial disponível no Mural de Memórias</span>
                      </div>
                      <div className="text-[#16232D]/75">
                        {linkedAlbum.title} · {albumPhotosCount}{' '}
                        {albumPhotosCount === 1 ? 'foto aprovada' : 'fotos aprovadas'}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedMemoryAlbumId(linkedAlbum.albumId);
                        setSelectedEvent(null);
                        setCommunitySubTab('memories');
                        setActiveTab('community');
                      }}
                      className="px-3.5 py-2 rounded-xl bg-[#0B3B5A] hover:bg-[#134E73] text-[#F1F6F6] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Ver Álbum de Fotos no Mural</span>
                      <ChevronRight className="w-3.5 h-3.5 text-[#8BC34A]" />
                    </button>
                  </div>
                );
              })()}

              {/* POSICIONAMENTO 3 (C15): EXIBIÇÃO DAS MARCAS NAS PÁGINAS DOS EVENTOS */}
              {(() => {
                const linkedSponsors = activeOrderedSponsors.filter(
                  (s) =>
                    selectedEvent.sponsorIds.includes(s.sponsorId) ||
                    (s.eventIds || []).includes(selectedEvent.eventId),
                );
                const eventSponsorsToDisplay =
                  linkedSponsors.length > 0 ? linkedSponsors : activeOrderedSponsors;
                if (eventSponsorsToDisplay.length === 0) return null;
                return (
                  <div className="rounded-2xl bg-white p-4 border border-[#0B3B5A]/12 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="font-semibold text-[#0B3B5A] inline-flex items-center gap-1.5">
                        <Crown className="w-4 h-4 text-[#1B7F8C]" />
                        <span>Nossos Patrocinadores neste Evento</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedEvent(null);
                          setCommunitySubTab('sponsors');
                          setActiveTab('community');
                        }}
                        className="text-[11px] font-semibold text-[#2F7D24] hover:underline cursor-pointer"
                      >
                        Ver página Nossos Patrocinadores
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {eventSponsorsToDisplay.map((sp) => {
                        const isMaster = isMasterSponsor(sp.tier);
                        return (
                          <button
                            key={sp.sponsorId}
                            type="button"
                            onClick={() => setSelectedSponsor(sp)}
                            className={`text-left rounded-2xl p-3 border flex items-center gap-3 transition-colors cursor-pointer ${
                              isMaster
                                ? 'sm:col-span-2 bg-[#F8FBFB] border-[#8BC34A] ring-1 ring-[#8BC34A]/30'
                                : 'bg-[#F8FBFB]/60 border-[#0B3B5A]/10 hover:border-[#2F7D24]'
                            }`}
                          >
                            <div className="w-12 h-12 rounded-xl bg-white border border-[#0B3B5A]/10 flex items-center justify-center p-1.5 shrink-0">
                              {sp.logoUrl ? (
                                <img
                                  src={sp.logoUrl}
                                  alt={`Logotipo oficial ${sp.companyName}`}
                                  className="max-w-full max-h-full object-contain"
                                />
                              ) : (
                                <span className="font-editorial text-sm font-semibold text-[#0B3B5A]">
                                  {getSponsorInitials(sp.companyName)}
                                </span>
                              )}
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                                    isMaster
                                      ? 'bg-[#0B3B5A] text-[#8BC34A]'
                                      : 'bg-[#2F7D24]/12 text-[#0B3B5A]'
                                  }`}
                                >
                                  {getPublicSponsorTierLabel(sp.tier)}
                                </span>
                              </div>
                              <div className="font-editorial text-sm font-semibold text-[#0B3B5A] truncate mt-0.5">
                                {sp.companyName}
                              </div>
                              <div className="text-[11px] text-[#16232D]/65 truncate">
                                {sp.category}
                              </div>
                            </div>
                            <ChevronRight className="w-4 h-4 text-[#2F7D24] shrink-0" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              <div className="rounded-2xl bg-[#E1ECEC] p-4 text-xs text-[#16232D]/80 space-y-1">
                <div className="font-semibold text-[#0B3B5A]">
                  Regulamento & Classificação ({selectedEvent.audienceClassification})
                </div>
                <p>{selectedEvent.regulationSummary}</p>
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => handleShareWhatsApp(selectedEvent)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#0B3B5A]/20 text-[#0B3B5A] text-xs font-semibold hover:bg-black/5 inline-flex items-center gap-2 cursor-pointer"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Compartilhar Resumo no WhatsApp</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const evt = selectedEvent;
                    setSelectedEvent(null);
                    openRsvpModal(evt);
                  }}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] cursor-pointer"
                >
                  Confirmar Presença
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: CONFIRMAÇÃO DE PRESENÇA (Adultos, Crianças, Convidados — Seção 9)
          ===================================================================== */}
      {rsvpModalEvent && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F1F6F6] rounded-3xl max-w-md w-full p-6 sm:p-8 shadow-xl border border-[#0B3B5A]/20 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                  Confirmar Presença Familiar
                </h2>
                <p className="text-xs text-[#2F7D24] font-medium mt-0.5">
                  {rsvpModalEvent.title} · {rsvpModalEvent.startDate}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRsvpModalEvent(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#16232D]/60 hover:bg-black/5 cursor-pointer"
                aria-label="Fechar confirmação de presença"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleRsvpSubmit} className="space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="rounded-2xl bg-white p-3 border border-[#0B3B5A]/10">
                  <label className="block text-[11px] font-medium text-[#16232D]/70 mb-1">
                    Adultos
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={adultsInput}
                    onChange={(e) => setAdultsInput(Number(e.target.value))}
                    className="w-full font-mono text-lg font-semibold text-[#0B3B5A] bg-transparent focus:outline-none tabular-nums"
                  />
                </div>
                <div className="rounded-2xl bg-white p-3 border border-[#0B3B5A]/10">
                  <label className="block text-[11px] font-medium text-[#16232D]/70 mb-1">
                    Crianças
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={childrenInput}
                    onChange={(e) => setChildrenInput(Number(e.target.value))}
                    className="w-full font-mono text-lg font-semibold text-[#0B3B5A] bg-transparent focus:outline-none tabular-nums"
                  />
                </div>
                <div className="rounded-2xl bg-white p-3 border border-[#0B3B5A]/10">
                  <label className="block text-[11px] font-medium text-[#16232D]/70 mb-1">
                    Convidados
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={20}
                    value={guestsInput}
                    onChange={(e) => setGuestsInput(Number(e.target.value))}
                    className="w-full font-mono text-lg font-semibold text-[#0B3B5A] bg-transparent focus:outline-none tabular-nums"
                  />
                </div>
              </div>

              <div className="flex items-center justify-between text-xs text-[#0B3B5A] bg-white rounded-xl px-4 py-2.5 border border-[#0B3B5A]/10">
                <span>Total estimado do seu grupo</span>
                <strong className="font-mono tabular-nums">
                  {adultsInput + childrenInput + guestsInput} pessoas
                </strong>
              </div>

              <div>
                <label className="block text-[11px] font-medium text-[#16232D]/75 mb-1">
                  Observações operacionais (opcional · máx. 300 caracteres)
                </label>
                <textarea
                  rows={2}
                  maxLength={300}
                  value={rsvpNotesInput}
                  onChange={(e) => setRsvpNotesInput(e.target.value)}
                  placeholder="Ex.: Carrinho de bebê, cadeirante, restrição alimentar..."
                  className="w-full rounded-xl border border-[#0B3B5A]/15 bg-white px-3 py-2 text-xs text-[#16232D]"
                />
              </div>

              <div className="rounded-xl bg-[#E1ECEC] p-3.5 text-[11px] text-[#16232D]/80 leading-relaxed">
                <strong>Aviso Importante:</strong> Esta confirmação (RSVP) auxilia a comissão de eventos e os food trucks na estimativa de público, mas <strong>não gera carimbo no Chácara Pass</strong>. Para receber seu carimbo digital, escaneie o QR Code no local do evento.
              </div>

              {rsvpFeedback && (
                <div
                  className={`rounded-xl p-3 text-xs font-medium flex items-start gap-2 ${
                    rsvpFeedback.ok
                      ? 'bg-emerald-900/10 text-[#0B3B5A]'
                      : 'bg-red-100 text-red-800'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
                  <span>{rsvpFeedback.message}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                {rsvps[rsvpModalEvent.eventId]?.status === 'confirmed' ? (
                  <button
                    type="button"
                    disabled={rsvpSaving}
                    onClick={() => void handleRsvpCancel()}
                    className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold text-red-700 hover:bg-red-50 cursor-pointer disabled:opacity-50"
                  >
                    Cancelar Presença
                  </button>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setRsvpModalEvent(null)}
                    className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold text-[#16232D]/70 hover:bg-black/5 cursor-pointer"
                  >
                    Fechar
                  </button>
                  <button
                    type="submit"
                    disabled={rsvpSaving}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] cursor-pointer disabled:opacity-60 inline-flex items-center gap-2"
                  >
                    {rsvpSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{rsvpSaving ? 'Salvando...' : 'Salvar Confirmação'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: CARDÁPIO E DECLARAÇÃO DE ALERGÊNICOS (Seção 10)
          ===================================================================== */}
      {selectedPartner && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F1F6F6] rounded-3xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 sm:p-8 shadow-xl border border-[#0B3B5A]/20 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="space-y-1">
                <div className="text-xs text-[#2F7D24] font-medium">
                  {selectedPartner.categoryLabel} ·{' '}
                  {selectedPartner.servingToday ? 'Atendendo Hoje' : 'Próximos Dias'}
                </div>
                <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                  {selectedPartner.name}
                </h2>
                <div className="text-xs text-[#16232D]/70">
                  {selectedPartner.scheduleSummary} · {selectedPartner.hours}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPartner(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#16232D]/60 hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Itens da Subcoleção /menuItems (fallback seguro para featuredItems) */}
            <div className="space-y-3">
              <div className="text-xs font-semibold text-[#0B3B5A]">
                Cardápio Atualizado
              </div>
              {(() => {
                const liveItems = menuItemsByPartnerId[selectedPartner.partnerId] || [];
                if (liveItems.length > 0) {
                  return liveItems.map((item) => (
                    <div
                      key={item.itemId}
                      className={`rounded-2xl p-4 border flex items-start justify-between gap-4 ${
                        item.available
                          ? 'bg-white border-[#0B3B5A]/10'
                          : 'bg-white/60 border-[#0B3B5A]/10 opacity-70'
                      }`}
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-[#0B3B5A]">{item.name}</span>
                          <span className="text-[11px] text-[#16232D]/60">· {item.category}</span>
                          {!item.available && (
                            <span className="text-[11px] font-semibold text-amber-800">
                              (Pausado no momento)
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#16232D]/75">{item.description}</p>
                        <div className="flex flex-wrap items-center gap-3 text-[11px] pt-0.5">
                          {item.isVegetarian && (
                            <span className="text-[#2F7D24] font-semibold inline-flex items-center gap-1">
                              <Leaf className="w-3 h-3" /> Vegetariano
                            </span>
                          )}
                          {item.isVegan && (
                            <span className="text-[#0B3B5A] font-semibold inline-flex items-center gap-1">
                              <Leaf className="w-3 h-3" /> Vegano
                            </span>
                          )}
                          {item.allergenNote && (
                            <span className="text-amber-900">
                              Alergênicos: {item.allergenNote}
                            </span>
                          )}
                        </div>
                      </div>
                      <span className="font-mono text-sm font-semibold text-[#0B3B5A] tabular-nums shrink-0">
                        {item.priceLabel}
                      </span>
                    </div>
                  ));
                }

                if (selectedPartner.featuredItems.length > 0) {
                  return selectedPartner.featuredItems.map((item) => (
                    <div
                      key={item.name}
                      className="rounded-2xl bg-white p-4 border border-[#0B3B5A]/10 flex items-start justify-between gap-4"
                    >
                      <div>
                        <div className="text-sm font-semibold text-[#0B3B5A]">{item.name}</div>
                        <p className="text-xs text-[#16232D]/75 mt-0.5">{item.description}</p>
                      </div>
                      <span className="font-mono text-sm font-semibold text-[#0B3B5A] tabular-nums shrink-0">
                        {item.price}
                      </span>
                    </div>
                  ));
                }

                return (
                  <div className="rounded-2xl bg-white p-5 border border-[#0B3B5A]/10 text-xs text-[#16232D]/70 text-center">
                    Este estabelecimento ainda não publicou itens detalhados no cardápio digital. Consulte diretamente pelos canais abaixo.
                  </div>
                );
              })()}
            </div>

            <div className="rounded-2xl bg-white p-4 border border-[#0B3B5A]/10 text-xs text-[#16232D]/85 space-y-1.5">
              <div>
                <strong className="text-[#0B3B5A]">Glúten:</strong>{' '}
                {selectedPartner.dietaryFlags.glutenInfo}
              </div>
              <div>
                <strong className="text-[#0B3B5A]">Lactose:</strong>{' '}
                {selectedPartner.dietaryFlags.lactoseInfo}
              </div>
            </div>

            {selectedPartner.menuPdfUrl && (
              <a
                href={selectedPartner.menuPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[48px] w-full rounded-2xl bg-[#8BC34A] hover:bg-[#6FA834] text-[#0B3B5A] text-sm font-semibold inline-flex items-center justify-center gap-2"
              >
                <FileText className="w-4 h-4" />
                <span>Ver cardápio completo (PDF)</span>
              </a>
            )}

            <div className="rounded-2xl bg-[#E1ECEC] p-4 text-xs text-[#16232D]/85 space-y-1.5">
              <div className="font-semibold text-[#0B3B5A]">
                Declaração de Ingredientes e Alergênicos (Fornecida pelo Estabelecimento)
              </div>
              <p>{selectedPartner.allergenDisclaimer}</p>
              <p className="text-[11px] text-[#16232D]/65">
                O Chácara Conecta não infere automaticamente segurança alimentar para alergias severas. Consulte sempre a equipe do estabelecimento.
              </p>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-[#16232D]/80 font-mono">
                {selectedPartner.instagram && <span>{selectedPartner.instagram}</span>}
                {selectedPartner.whatsapp && (
                  <span className="inline-flex items-center gap-1 text-[#2F7D24] font-semibold">
                    <Phone className="w-3.5 h-3.5" />
                    {selectedPartner.whatsapp}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setSelectedPartner(null)}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] font-semibold cursor-pointer"
              >
                Fechar Cardápio
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          CENTRAL INTERNA DE NOTIFICAÇÕES (Seção 13)
          ===================================================================== */}
      {showNotificationsDrawer && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex justify-end"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F1F6F6] w-full max-w-md h-full p-6 flex flex-col justify-between gap-4 shadow-2xl overflow-y-auto">
            <div className="space-y-4">
              <div className="flex items-center justify-between border-b border-[#0B3B5A]/10 pb-4">
                <div>
                  <h2 className="font-editorial text-lg font-semibold text-[#0B3B5A]">
                    Central de Notificações
                  </h2>
                  <p className="text-xs text-[#16232D]/65">
                    {totalUnread > 0
                      ? `${totalUnread} não lida(s)`
                      : 'Tudo lido'}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  {unreadNotificationsCount > 0 && (
                    <button
                      type="button"
                      onClick={() => void markAllNotificationsRead()}
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-[#2F7D24] hover:bg-[#0B3B5A]/5 inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Marcar lidas</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowNotificationsDrawer(false)}
                    className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center hover:bg-black/5 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <ResidentNoticeInbox
                tenantId={activeTenant.tenantId}
                user={firebaseUser}
                items={noticeInbox.items}
                unreadCount={noticeInbox.unreadCount}
                onNavigate={() => setShowNotificationsDrawer(false)}
              />

              {announcements.length > 0 && (
                <h3 className="text-sm font-semibold text-[#0B3B5A] pt-2">Mural de comunicados</h3>
              )}
              <div className="space-y-3 overflow-y-auto max-h-[45vh] pr-1">
                {announcements.map((ann) => {
                  const isRead = readAnnouncementIds.includes(ann.announcementId);
                  return (
                    <button
                      key={ann.announcementId}
                      type="button"
                      onClick={() => void markAnnouncementRead(ann.announcementId)}
                      className={`w-full text-left rounded-2xl p-4 border transition-colors space-y-1 cursor-pointer ${
                        ann.priority === 'urgent'
                          ? 'bg-red-50/70 border-red-300'
                          : ann.priority === 'high'
                          ? 'bg-amber-50/50 border-amber-300'
                          : isRead
                          ? 'bg-white/70 border-[#0B3B5A]/10'
                          : 'bg-white border-[#2F7D24] shadow-xs'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-medium flex items-center gap-1.5">
                          {(ann.priority === 'urgent' || ann.priority === 'high') && (
                            <span
                              className={`font-semibold ${
                                ann.priority === 'urgent' ? 'text-red-700' : 'text-amber-800'
                              }`}
                            >
                              {ANNOUNCEMENT_PRIORITY_LABELS[ann.priority]} ·
                            </span>
                          )}
                          <span className="text-[#2F7D24]">
                            {ann.category} · {ann.publishedAt}
                          </span>
                        </span>
                        {!isRead && (
                          <span className="font-mono text-[10px] font-semibold text-[#0B3B5A]">
                            Novo
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-semibold text-[#0B3B5A]">{ann.title}</div>
                      <p className="text-xs text-[#16232D]/75">{ann.body}</p>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Configuração Real de Alertas Push / Primeiro Plano / PWA (Ciclo C14.4) */}
            {(() => {
              const deviceCtx = detectDeviceNotificationContext();
              const tokenStatusLabel =
                notificationSubscription?.tokenStatus === 'active'
                  ? 'Token Push Ativo'
                  : notificationSubscription?.tokenStatus === 'invalid'
                    ? 'Token Expirado (reative)'
                    : 'Sem Token Push (Primeiro Plano)';

              return (
                <div className="rounded-2xl bg-white border border-[#0B3B5A]/15 p-4 space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <BellRing className="w-4 h-4 text-[#2F7D24] shrink-0" />
                      <div>
                        <div className="text-xs font-semibold text-[#0B3B5A]">
                          Notificações no celular
                        </div>
                        <div className="text-[11px] text-[#16232D]/65">
                          {pushPermission === 'granted' && notificationSubscription?.tokenStatus === 'active'
                            ? 'Ativas neste aparelho'
                            : pushPermission === 'denied'
                              ? 'Bloqueadas no navegador'
                              : 'Desativadas neste aparelho'}
                          <span className="sr-only"> · {tokenStatusLabel}</span>
                        </div>
                        <div className="text-[10px] text-[#16232D]/55 font-mono">
                          {deviceCtx.deviceLabel} · SW: {deviceCtx.supportsServiceWorker ? 'Sim' : 'Não'} · Push: {deviceCtx.supportsPushManager ? 'Sim' : 'Não'}
                        </div>
                      </div>
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#0B3B5A] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={pushEnabled}
                        onChange={(e) => setPushEnabled(e.target.checked)}
                        className="accent-[#0B3B5A]"
                      />
                      <span>{pushEnabled ? 'Ativo' : 'Pausado'}</span>
                    </label>
                  </div>

                  {deviceCtx.iosRequiresHomeScreen && (
                    <div className="rounded-xl bg-amber-50 border border-amber-200 p-2.5 text-[11px] text-amber-950 leading-snug">
                      <strong>Compatibilidade iOS (Safari 16.4+):</strong> Para receber notificações Push no iPhone/iPad, toque em <em>Compartilhar → Adicionar à Tela de Início</em> e abra o app pelo ícone instalado.
                    </div>
                  )}

                  {notificationSubscription?.tokenStatus === 'invalid' && (
                    <div className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-[11px] text-red-900 leading-snug">
                      Seu token Push anterior expirou ou foi revogado pelo navegador. Salve suas preferências novamente para renovar a inscrição.
                    </div>
                  )}

                  {pushPermission === 'default' && (
                    <button
                      type="button"
                      disabled={pushSaving}
                      onClick={() => void handleRequestPushPermission()}
                      className="w-full py-2 px-3 rounded-xl bg-[#8BC34A] text-[#0B3B5A] text-xs font-semibold hover:bg-[#9DD05E] transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Ativar notificações neste aparelho
                    </button>
                  )}

                  <div className="space-y-1.5">
                    <div className="text-[11px] font-medium text-[#16232D]/70">
                      Tópicos que deseja acompanhar:
                    </div>
                    <div className="grid grid-cols-1 gap-1.5">
                      {(['events', 'urgent', 'gastronomy', 'general'] as NotificationTopic[]).map(
                        (topic) => (
                          <label
                            key={topic}
                            className="flex items-center gap-2 text-xs text-[#16232D]/85 cursor-pointer"
                          >
                            <input
                              type="checkbox"
                              checked={pushTopics.includes(topic)}
                              onChange={() => togglePushTopic(topic)}
                              className="accent-[#0B3B5A]"
                            />
                            <span>{NOTIFICATION_TOPIC_LABELS[topic]}</span>
                          </label>
                        ),
                      )}
                    </div>
                  </div>

                  <div className="flex flex-col gap-2">
                    <button
                      type="button"
                      disabled={pushSaving}
                      onClick={() => void handleSavePushPreferences()}
                      className="w-full py-2.5 px-3 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] transition-colors cursor-pointer disabled:opacity-50 inline-flex items-center justify-center gap-2"
                    >
                      {pushSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                      <span>{pushSaving ? 'Salvando...' : 'Salvar Preferências de Alertas'}</span>
                    </button>

                    {pushPermission === 'granted' && (
                      <button
                        type="button"
                        onClick={() => void handleTestForegroundNotification()}
                        className="w-full py-2 px-3 rounded-xl bg-[#F1F6F6] border border-[#0B3B5A]/15 text-[#0B3B5A] text-xs font-semibold hover:bg-[#E1ECEC] transition-colors cursor-pointer"
                      >
                        Verificar se as notificações chegam
                      </button>
                    )}
                  </div>

                  {pushFeedback && (
                    <p
                      className={`text-[11px] leading-snug ${
                        pushFeedback.ok ? 'text-[#2F7D24]' : 'text-red-700'
                      }`}
                    >
                      {pushFeedback.message}
                    </p>
                  )}

                  <p className="text-[10px] text-[#16232D]/60 leading-snug">
                    Sem dados pessoais: preferências e assinatura de notificações salvas em{' '}
                    <code className="font-mono">/notificationSubscriptions</code>. Envio em segundo plano utiliza Service Worker (<code className="font-mono">/sw-push.js</code>) e chaves VAPID no servidor.
                  </p>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* =====================================================================
          MODAL: FICHA INSTITUCIONAL DO PATROCINADOR (CICLO C15)
          Exibe Logotipo, Nome, Categoria (Master/Oficial), Descrição, Banner,
          Informações de Contato e Links Externos Clicáveis (Zero Contrapartidas)
          ===================================================================== */}
      {selectedSponsor && (
        <div
          className="fixed inset-0 z-50 bg-[#0B3B5A]/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white border border-[#0B3B5A]/15 p-6 sm:p-7 space-y-5 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#0B3B5A]/10 pb-4">
              <div className="flex items-center gap-3.5">
                <div className="w-16 h-16 rounded-2xl bg-[#F8FBFB] border border-[#0B3B5A]/12 flex items-center justify-center p-2 shrink-0">
                  {selectedSponsor.logoUrl ? (
                    <img
                      src={selectedSponsor.logoUrl}
                      alt={`Logotipo oficial ${selectedSponsor.companyName}`}
                      className="max-w-full max-h-full object-contain"
                    />
                  ) : (
                    <span className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                      {getSponsorInitials(selectedSponsor.companyName)}
                    </span>
                  )}
                </div>
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`px-2.5 py-0.5 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 ${
                        isMasterSponsor(selectedSponsor.tier)
                          ? 'bg-[#0B3B5A] text-[#8BC34A]'
                          : 'bg-[#2F7D24]/15 text-[#0B3B5A]'
                      }`}
                    >
                      {isMasterSponsor(selectedSponsor.tier) ? (
                        <Crown className="w-3 h-3 text-[#8BC34A]" />
                      ) : (
                        <Award className="w-3 h-3 text-[#2F7D24]" />
                      )}
                      <span>{getPublicSponsorTierLabel(selectedSponsor.tier)}</span>
                    </span>
                    <span className="text-xs font-medium text-[#2F7D24]">
                      {selectedSponsor.category}
                    </span>
                  </div>
                  <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A] leading-tight mt-1">
                    {selectedSponsor.companyName}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedSponsor(null)}
                className="p-2 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] hover:bg-[#E1ECEC] cursor-pointer"
                aria-label="Fechar detalhes do patrocinador"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {selectedSponsor.promotionalImageUrl && (
              <div className="rounded-2xl overflow-hidden border border-[#0B3B5A]/12 bg-[#F8FBFB] aspect-video">
                <ResilientImage
                  src={selectedSponsor.promotionalImageUrl}
                  alt={`Banner promocional ${selectedSponsor.companyName}`}
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <p className="text-sm text-[#16232D]/85 leading-relaxed">
              {selectedSponsor.description}
            </p>

            <SponsorPublicExtras sponsor={selectedSponsor} />

            {/* Links Externos Clicáveis e Informações de Contato (C15) */}
            <div className="rounded-2xl border border-[#0B3B5A]/12 bg-[#F8FBFB] p-4 space-y-3 text-xs">
              <div className="font-semibold text-[#0B3B5A]">
                Informações de Contato & Canais Oficiais
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {(() => {
                  const websiteHref = formatExternalWebsiteUrl(selectedSponsor.websiteUrl);
                  const instagramHref = formatInstagramUrl(selectedSponsor.instagram);
                  const whatsappHref = formatWhatsappUrl(selectedSponsor.whatsapp);
                  return (
                    <>
                      {websiteHref && (
                        <a
                          href={websiteHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-2 rounded-xl bg-white border border-[#0B3B5A]/15 text-[#0B3B5A] font-semibold hover:bg-[#F1F6F6] inline-flex items-center gap-1.5"
                        >
                          <Globe className="w-3.5 h-3.5 text-[#2F7D24]" />
                          <span>Acessar Site Oficial</span>
                          <ExternalLink className="w-3 h-3 opacity-60" />
                        </a>
                      )}
                      {instagramHref && (
                        <a
                          href={instagramHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-2 rounded-xl bg-white border border-[#0B3B5A]/15 text-[#0B3B5A] font-semibold hover:bg-[#F1F6F6] inline-flex items-center gap-1.5"
                        >
                          <Instagram className="w-3.5 h-3.5 text-[#2F7D24]" />
                          <span>{selectedSponsor.instagram}</span>
                          <ExternalLink className="w-3 h-3 opacity-60" />
                        </a>
                      )}
                      {whatsappHref && (
                        <a
                          href={whatsappHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3.5 py-2 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] font-semibold hover:bg-[#134E73] inline-flex items-center gap-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5 text-[#8BC34A]" />
                          <span>Falar no WhatsApp</span>
                        </a>
                      )}
                    </>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[#16232D]/80 pt-1">
                {selectedSponsor.contactPhone && (
                  <div className="inline-flex items-center gap-2 font-mono">
                    <Phone className="w-3.5 h-3.5 text-[#2F7D24]" />
                    <span>{selectedSponsor.contactPhone}</span>
                  </div>
                )}
                {selectedSponsor.whatsapp && (
                  <div className="inline-flex items-center gap-2 font-mono">
                    <MessageCircle className="w-3.5 h-3.5 text-[#2F7D24]" />
                    <span>WhatsApp: {selectedSponsor.whatsapp}</span>
                  </div>
                )}
              </div>
            </div>

            {/* Benefício Opcional no Clube de Benefícios Independente (somente quando a empresa oferecer) */}
            {selectedSponsor.residentBenefit && (
              <div className="rounded-2xl bg-[#F1F6F6] border border-[#8BC34A]/45 p-4 space-y-1.5">
                <div className="text-xs font-semibold text-[#0B3B5A] inline-flex items-center gap-1.5">
                  <Gift className="w-4 h-4 text-[#2F7D24]" />
                  <span>Benefício para moradores</span>
                </div>
                <p className="text-sm text-[#0B3B5A] font-medium leading-relaxed">
                  {selectedSponsor.residentBenefit}
                </p>
              </div>
            )}

            {(() => {
              const liveCampaigns = (campaignsBySponsorId[selectedSponsor.sponsorId] || []).filter(
                (c) => c.status === 'active',
              );
              if (liveCampaigns.length === 0) return null;
              return (
                <div className="space-y-2.5">
                  <div className="text-xs font-semibold text-[#0B3B5A] inline-flex items-center gap-1.5">
                    <Megaphone className="w-4 h-4 text-[#2F7D24]" />
                    <span>Benefícios Opcionais Ativos</span>
                  </div>
                  <div className="space-y-2.5">
                    {liveCampaigns.map((camp) => (
                      <div
                        key={camp.campaignId}
                        className="rounded-2xl bg-[#F8FBFB] border border-[#0B3B5A]/12 p-4 space-y-1 text-xs"
                      >
                        <div className="font-semibold text-sm text-[#0B3B5A]">{camp.title}</div>
                        <div className="font-medium text-[#2F7D24]">{camp.benefitHeadline}</div>
                        {camp.benefitDetails && (
                          <p className="text-[#16232D]/75 leading-relaxed">{camp.benefitDetails}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}

      {/* =====================================================================
          BARRA DE NAVEGAÇÃO INFERIOR FIXA (Mobile Ergonomics — Seção 7)
          1. Início | 2. Eventos | 3. Gastronomia | 4. Comunidade | 5. Perfil
          ===================================================================== */}
      <nav
        aria-label="Navegação inferior do morador"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#0B3B5A]/10 pb-safe"
      >
        <div className="grid grid-cols-7 items-center h-16 max-w-xl mx-auto">
          {[
            { id: 'home' as ResidentTab, label: 'Início', icon: Home },
            { id: 'events' as ResidentTab, label: 'Eventos', icon: Calendar },
            { id: 'pass' as ResidentTab, label: 'Pass', icon: Compass },
            { id: 'gym' as ResidentTab, label: 'Academia', icon: Dumbbell },
            { id: 'gastronomy' as ResidentTab, label: 'Trucks', icon: Truck },
            { id: 'community' as ResidentTab, label: 'Bairro', icon: HeartHandshake },
            { id: 'profile' as ResidentTab, label: 'Perfil', icon: User },
          ].map((tab) => {
            const IconComp = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={isActive ? 'page' : undefined}
                onClick={() => setActiveTab(tab.id)}
                className={`flex flex-col items-center justify-center min-h-[48px] transition-colors cursor-pointer ${
                  isActive ? 'text-[#0B3B5A] font-semibold' : 'text-[#16232D]/60'
                }`}
              >
                <IconComp
                  className={`w-5 h-5 ${isActive ? 'text-[#0B3B5A]' : 'text-[#16232D]/60'}`}
                />
                <span className="text-[10px] tracking-tight mt-1">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      <ModtraxFooter />
    </div>
  );
};
