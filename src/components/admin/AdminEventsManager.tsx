/**
 * CHÁCARA CONECTA — GESTOR DE EVENTOS, PROGRAMAÇÃO E CALENDÁRIO (CICLO C02)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Implementa o CRUD completo de eventos no Cloud Firestore (/tenants/{tenantId}/events),
 * programação por horários (/schedules), vinculação com gastronomia e patrocinadores,
 * gestão de status (rascunho, agendado, publicado, em andamento, encerrado, cancelado, reagendado)
 * e visão de Calendário Anual/Mensal da comunidade.
 */

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  Edit3,
  List,
  Lock,
  MapPin,
  Plus,
  QrCode,
  RefreshCw,
  Save,
  Stamp,
  Trash2,
  Upload,
  Users,
  X,
} from 'lucide-react';
import {
  canApproveResidents,
  canManageChacaraPass,
  canManageEvents,
  CHACARA_PASS_STAMP_PRESETS,
  CommunityEvent,
  EVENT_STATUS_LABELS,
  EventStatus,
  ROLE_LABELS,
} from '../../domain/models';
import { VISUAL_ASSETS } from '../../data/demoData';
import { compressStampOrRewardImage } from '../../services/chacaraPassService';
import { uploadEventCoverImage } from '../../services/eventCoverUpload';
import { useTenant } from '../../context/TenantContext';
import { ImageUploadSpecBadge, ResilientImage } from '../ui/DesignSystem';
import { EventQrCodeModal } from './EventQrCodeModal';

const COVER_PRESETS = [
  { label: 'Natal Encantado / Coreto', url: VISUAL_ASSETS.natalEncantadoHero },
  { label: 'Sunset nas Piscinas', url: VISUAL_ASSETS.sunsetPiscinas },
  { label: 'Festa Farroupilha / Bosque', url: VISUAL_ASSETS.festaFarroupilha },
  { label: 'Vista Aérea do Bairro', url: VISUAL_ASSETS.chacaraLandscape },
  { label: 'Vila Gastronômica Parrilla', url: VISUAL_ASSETS.parrillaArtesanal },
];

const EVENT_CATEGORIES = [
  'Celebração Comunitária',
  'Lazer & Convivência',
  'Tradição & Cultura',
  'Encontro Gastronômico',
  'Festa Temática',
  'Atividade Infantil & Família',
  'Esporte & Bem-Estar',
];

const ALL_STATUSES: EventStatus[] = [
  EventStatus.DRAFT,
  EventStatus.SCHEDULED,
  EventStatus.PUBLISHED,
  EventStatus.IN_PROGRESS,
  EventStatus.COMPLETED,
  EventStatus.CANCELLED,
  EventStatus.RESCHEDULED,
];

function slugifyEventId(title: string, startDate: string): string {
  const base = title
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  const year = startDate.slice(0, 4) || new Date().getFullYear().toString();
  return `evt-${base || 'comunidade'}-${year}`;
}

function formatMonthHeading(yearMonth: string): string {
  const [year, month] = yearMonth.split('-');
  const months = [
    'Janeiro',
    'Fevereiro',
    'Março',
    'Abril',
    'Maio',
    'Junho',
    'Julho',
    'Agosto',
    'Setembro',
    'Outubro',
    'Novembro',
    'Dezembro',
  ];
  const idx = Number(month) - 1;
  if (idx < 0 || idx > 11) return yearMonth;
  return `${months[idx]} de ${year}`;
}

export const AdminEventsManager: React.FC = () => {
  const {
    activeTenant,
    activeRole,
    events,
    foodPartners,
    sponsors,
    refreshEvents,
    saveEvent,
    removeEvent,
    eventSchedulesByEventId,
    loadEventSchedules,
    addEventSchedule,
    removeEventSchedule,
  } = useTenant();

  const canEdit = canManageEvents(activeRole);
  const canDelete = canApproveResidents(activeRole);
  const canManagePass = canManageChacaraPass(activeRole);

  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [statusFilter, setStatusFilter] = useState<'all' | EventStatus>('all');
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );
  const [qrModalEvent, setQrModalEvent] = useState<CommunityEvent | null>(null);

  // Modal de Criação / Edição de Evento
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [editingEventId, setEditingEventId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState(EVENT_CATEGORIES[0]);
  const [location, setLocation] = useState('Praça do Coreto — Chácara das Nascentes');
  const [startDate, setStartDate] = useState('2027-02-14');
  const [endDate, setEndDate] = useState('2027-02-14');
  const [timeRange, setTimeRange] = useState('17h00 às 22h30');
  const [coverImage, setCoverImage] = useState<string>(COVER_PRESETS[0].url);
  const [estimatedAudience, setEstimatedAudience] = useState<number>(450);
  const [audienceClassification, setAudienceClassification] = useState(
    'Livre para todas as idades · Ambiente familiar',
  );
  const [regulationSummary, setRegulationSummary] = useState(
    'Evento exclusivo para moradores aprovados e convidados registrados. Proibida a entrada com garrafas de vidro na área infantil.',
  );
  const [attractionsText, setAttractionsText] = useState(
    'Música ao vivo acústica\nEspaço Kids monitorado\nVila Gastronômica',
  );
  const [selectedFoodIds, setSelectedFoodIds] = useState<string[]>([]);
  const [selectedSponsorIds, setSelectedSponsorIds] = useState<string[]>([]);
  const [visibility, setVisibility] = useState<'residents_only' | 'public_summary'>(
    'residents_only',
  );
  const [status, setStatus] = useState<EventStatus>(EventStatus.SCHEDULED);
  const [passEditionYear, setPassEditionYear] = useState<number>(2027);
  const [passCountsForEdition, setPassCountsForEdition] = useState<boolean>(true);
  const [passStampImageUrl, setPassStampImageUrl] = useState<string>(
    CHACARA_PASS_STAMP_PRESETS.carnaval,
  );
  const [passStampSubtitle, setPassStampSubtitle] = useState<string>('');
  const [uploadingStamp, setUploadingStamp] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [coverUploadMessage, setCoverUploadMessage] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);
  const [savingEvent, setSavingEvent] = useState(false);

  // Painel de Programação por Horários (`schedules`)
  const [scheduleModalEvent, setScheduleModalEvent] = useState<CommunityEvent | null>(null);
  const [scheduleTimeSlot, setScheduleTimeSlot] = useState('18h00');
  const [scheduleTitle, setScheduleTitle] = useState('');
  const [scheduleLocation, setScheduleLocation] = useState('Praça do Coreto');
  const [scheduleNotes, setScheduleNotes] = useState('');
  const [savingSchedule, setSavingSchedule] = useState(false);

  const filteredEvents = useMemo(() => {
    if (statusFilter === 'all') return events;
    return events.filter((evt) => evt.status === statusFilter);
  }, [events, statusFilter]);

  const eventsByMonth = useMemo(() => {
    const groups: Record<string, CommunityEvent[]> = {};
    for (const evt of filteredEvents) {
      const ym = evt.startDate.slice(0, 7) || 'Sem Data';
      if (!groups[ym]) groups[ym] = [];
      groups[ym].push(evt);
    }
    return Object.entries(groups).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredEvents]);

  const openCreateModal = () => {
    setEditingEventId(null);
    setTitle('');
    setDescription('');
    setCategory(EVENT_CATEGORIES[0]);
    setLocation('Praça do Coreto — Chácara das Nascentes');
    setStartDate('2027-02-20');
    setEndDate('2027-02-20');
    setTimeRange('17h00 às 22h30');
    setCoverImage(COVER_PRESETS[0].url);
    setEstimatedAudience(450);
    setAudienceClassification('Livre para todas as idades · Ambiente familiar');
    setRegulationSummary(
      'Evento exclusivo para moradores aprovados e convidados registrados. Mantenha o cuidado com as áreas verdes.',
    );
    setAttractionsText('Música ao vivo acústica\nRecreação Infantil\nVila Gastronômica');
    setSelectedFoodIds(foodPartners.slice(0, 2).map((f) => f.partnerId));
    setSelectedSponsorIds(sponsors.slice(0, 1).map((s) => s.sponsorId));
    setVisibility('residents_only');
    setStatus(EventStatus.SCHEDULED);
    setPassEditionYear(2027);
    setPassCountsForEdition(true);
    setPassStampImageUrl(CHACARA_PASS_STAMP_PRESETS.carnaval);
    setPassStampSubtitle('');
    setIsEditorOpen(true);
  };

  const openEditModal = (evt: CommunityEvent) => {
    setEditingEventId(evt.eventId);
    setTitle(evt.title);
    setDescription(evt.description);
    setCategory(evt.category);
    setLocation(evt.location);
    setStartDate(evt.startDate);
    setEndDate(evt.endDate);
    setTimeRange(evt.timeRange);
    setCoverImage(evt.coverImage);
    setEstimatedAudience(evt.estimatedAudience);
    setAudienceClassification(evt.audienceClassification);
    setRegulationSummary(evt.regulationSummary);
    setAttractionsText(evt.attractions.join('\n'));
    setSelectedFoodIds(evt.foodPartnersIds);
    setSelectedSponsorIds(evt.sponsorIds);
    setVisibility(evt.visibility);
    setStatus(evt.status);
    setPassEditionYear(evt.passEditionYear ?? 2027);
    setPassCountsForEdition(evt.passCountsForEdition !== false);
    setPassStampImageUrl(evt.passStampImageUrl || CHACARA_PASS_STAMP_PRESETS.carnaval);
    setPassStampSubtitle(evt.passStampSubtitle || '');
    setIsEditorOpen(true);
  };

  // Imagem do card do evento: reduzida no navegador e salva no servidor (volume persistente)
  const handleCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    input.value = ''; // permite escolher o mesmo arquivo novamente
    if (!file) return;
    setUploadingCover(true);
    setCoverUploadMessage(null);
    try {
      const url = await uploadEventCoverImage(activeTenant.tenantId, file);
      setCoverImage(url);
      setCoverUploadMessage({
        ok: true,
        message: 'Imagem do card enviada. Clique em salvar o evento para publicar.',
      });
    } catch (err) {
      setCoverUploadMessage({
        ok: false,
        message: err instanceof Error ? err.message : 'Não foi possível enviar a imagem.',
      });
    } finally {
      setUploadingCover(false);
    }
  };

  const handleStampFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingStamp(true);
    try {
      const compressed = await compressStampOrRewardImage(file);
      setPassStampImageUrl(compressed);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao processar imagem do carimbo.',
      });
    } finally {
      setUploadingStamp(false);
    }
  };

  const toggleSelection = (list: string[], id: string, setter: (next: string[]) => void) => {
    if (list.includes(id)) {
      setter(list.filter((item) => item !== id));
    } else {
      setter([...list, id]);
    }
  };

  const handleSaveEventSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSavingEvent(true);
    try {
      const eventId = editingEventId || slugifyEventId(title, startDate);
      const attractions = attractionsText
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);

      const res = await saveEvent({
        eventId,
        tenantId: activeTenant.tenantId,
        title,
        description,
        category,
        location,
        startDate,
        endDate,
        timeRange,
        coverImage,
        estimatedAudience: Number(estimatedAudience) || 0,
        audienceClassification,
        regulationSummary,
        attractions,
        foodPartnersIds: selectedFoodIds,
        sponsorIds: selectedSponsorIds,
        visibility,
        status,
        passEditionYear: Number(passEditionYear) || 2027,
        passCountsForEdition,
        passStampImageUrl: passStampImageUrl.trim() || undefined,
        passStampSubtitle: passStampSubtitle.trim() || undefined,
      });

      setFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) {
        setIsEditorOpen(false);
      }
    } finally {
      setSavingEvent(false);
    }
  };

  const handleQuickStatusChange = async (evt: CommunityEvent, nextStatus: EventStatus) => {
    setFeedback(null);
    const res = await saveEvent({
      eventId: evt.eventId,
      tenantId: evt.tenantId,
      title: evt.title,
      description: evt.description,
      category: evt.category,
      location: evt.location,
      startDate: evt.startDate,
      endDate: evt.endDate,
      timeRange: evt.timeRange,
      coverImage: evt.coverImage,
      estimatedAudience: evt.estimatedAudience,
      audienceClassification: evt.audienceClassification,
      regulationSummary: evt.regulationSummary,
      attractions: evt.attractions,
      foodPartnersIds: evt.foodPartnersIds,
      sponsorIds: evt.sponsorIds,
      visibility: evt.visibility,
      status: nextStatus,
      passEditionYear: evt.passEditionYear,
      passCountsForEdition: evt.passCountsForEdition,
      passStampImageUrl: evt.passStampImageUrl,
      passStampSubtitle: evt.passStampSubtitle,
      passCheckinEnabled: evt.passCheckinEnabled,
    });
    setFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
  };

  const handleDeleteEvent = async (evt: CommunityEvent) => {
    setFeedback(null);
    const res = await removeEvent(evt.eventId, evt.isDemoData);
    setFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
  };

  const handleOpenSchedules = (evt: CommunityEvent) => {
    setScheduleModalEvent(evt);
    setScheduleTimeSlot('18h30');
    setScheduleTitle('');
    setScheduleLocation(evt.location);
    setScheduleNotes('');
    void loadEventSchedules(evt.eventId, evt.isDemoData);
  };

  const handleAddScheduleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scheduleModalEvent) return;
    setSavingSchedule(true);
    setFeedback(null);
    try {
      const scheduleId = `sch-${Date.now()}`;
      const res = await addEventSchedule(
        {
          scheduleId,
          tenantId: activeTenant.tenantId,
          eventId: scheduleModalEvent.eventId,
          timeSlot: scheduleTimeSlot,
          title: scheduleTitle,
          location: scheduleLocation,
          notes: scheduleNotes,
        },
        !scheduleModalEvent.isDemoData,
      );
      setFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) {
        setScheduleTitle('');
        setScheduleNotes('');
      }
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleSyncFirestore = async () => {
    setSyncing(true);
    try {
      await refreshEvents();
    } finally {
      setSyncing(false);
    }
  };

  const publishedCount = events.filter((e) => e.status === EventStatus.PUBLISHED).length;
  const scheduledOrDraftCount = events.filter(
    (e) => e.status === EventStatus.SCHEDULED || e.status === EventStatus.DRAFT,
  ).length;
  const totalEstimatedAudience = events.reduce((acc, e) => acc + e.estimatedAudience, 0);

  return (
    <div className="space-y-6">
      {/* Indicadores do Ciclo C02 */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <span className="text-xs text-[#242424]/65">Eventos Publicados (Ativos no App)</span>
          <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
            {publishedCount} publicados
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <span className="text-xs text-[#242424]/65">Planejamento (Agendados / Rascunhos)</span>
          <div className="font-mono text-2xl font-semibold text-[#39775B] tabular-nums">
            {scheduledOrDraftCount} programados
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <span className="text-xs text-[#242424]/65">Capacidade / Público Estimado Acumulado</span>
          <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
            {totalEstimatedAudience.toLocaleString('pt-BR')} pessoas
          </div>
        </div>
      </div>

      {/* Aviso RBAC */}
      {!canEdit && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 flex items-start gap-2.5">
          <Lock className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
          <span>
            <strong>Modo Somente Leitura (RBAC Seção 20):</strong> O perfil{' '}
            <strong>{ROLE_LABELS[activeRole]}</strong> pode visualizar o calendário, mas a criação e edição de eventos é restrita à Administração da Comunidade e à Comissão de Eventos.
          </span>
        </div>
      )}

      {feedback && (
        <div
          className={`rounded-2xl p-4 text-xs flex items-start gap-2.5 border ${
            feedback.type === 'success'
              ? 'bg-[#143D30]/10 border-[#143D30]/25 text-[#143D30]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#39775B]" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* Barra de Ações: Novo Evento, Alternador Lista/Calendário e Filtros */}
      <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 bg-[#F5F2E9] p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setViewMode('list')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                viewMode === 'list'
                  ? 'bg-[#143D30] text-[#F5F2E9]'
                  : 'text-[#242424]/70 hover:text-[#143D30]'
              }`}
            >
              <List className="w-3.5 h-3.5" />
              <span>Gestão em Lista</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                viewMode === 'calendar'
                  ? 'bg-[#143D30] text-[#F5F2E9]'
                  : 'text-[#242424]/70 hover:text-[#143D30]'
              }`}
            >
              <CalendarDays className="w-3.5 h-3.5" />
              <span>Calendário Anual</span>
            </button>
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'all' | EventStatus)}
            className="rounded-xl border border-[#143D30]/20 bg-[#F5F2E9] px-3 py-2 text-xs font-medium text-[#143D30]"
          >
            <option value="all">Todos os status ({events.length})</option>
            {ALL_STATUSES.map((st) => (
              <option key={st} value={st}>
                {EVENT_STATUS_LABELS[st]}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void handleSyncFirestore()}
            className="px-3.5 py-2 rounded-xl bg-[#F5F2E9] border border-[#143D30]/15 text-xs font-semibold text-[#143D30] hover:bg-[#ECE7DA] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            <span>Sincronizar</span>
          </button>

          <button
            type="button"
            disabled={!canEdit}
            onClick={openCreateModal}
            className="px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] disabled:opacity-45 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#C8AD77]" />
            <span>Novo Evento Comunitário</span>
          </button>
        </div>
      </div>

      {/* VISÃO 1: GESTÃO EM LISTA */}
      {viewMode === 'list' && (
        <div className="space-y-4">
          {filteredEvents.length === 0 ? (
            <div className="rounded-3xl bg-white border border-[#143D30]/10 p-10 text-center text-xs text-[#242424]/70">
              Nenhum evento encontrado com o filtro selecionado.
            </div>
          ) : (
            filteredEvents.map((evt) => {
              const schedulesCount = (eventSchedulesByEventId[evt.eventId] || []).length;
              const totalConfirmed =
                evt.confirmedAdults + evt.confirmedChildren + evt.confirmedGuests;
              const isLockedStatus =
                evt.status === EventStatus.COMPLETED || evt.status === EventStatus.CANCELLED;

              return (
                <article
                  key={evt.eventId}
                  className="rounded-3xl bg-white border border-[#143D30]/10 overflow-hidden grid grid-cols-1 md:grid-cols-12"
                >
                  <div className="md:col-span-3 h-44 md:h-auto relative">
                    <ResilientImage
                      src={evt.coverImage}
                      alt={evt.title}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="md:col-span-9 p-5 sm:p-6 flex flex-col justify-between gap-4">
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-[#39775B]">
                          {evt.category} ·{' '}
                          {evt.isDemoData
                            ? 'Demonstrativo C00/C02'
                            : 'Persistido no Cloud Firestore'}
                        </span>
                        <span className="font-mono text-[11px] font-semibold text-[#143D30] uppercase">
                          {EVENT_STATUS_LABELS[evt.status]}
                        </span>
                      </div>

                      <h3 className="font-editorial text-xl font-semibold text-[#143D30]">
                        {evt.title}
                      </h3>

                      <p className="text-xs text-[#242424]/75 leading-relaxed line-clamp-2">
                        {evt.description}
                      </p>

                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-1 text-xs text-[#242424]/80">
                        <div className="flex items-center gap-1.5 font-mono tabular-nums">
                          <Calendar className="w-3.5 h-3.5 text-[#39775B] shrink-0" />
                          <span>
                            {evt.startDate}
                            {evt.endDate !== evt.startDate ? ` a ${evt.endDate}` : ''}
                          </span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <Clock className="w-3.5 h-3.5 text-[#39775B] shrink-0" />
                          <span>{evt.timeRange}</span>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#39775B] shrink-0" />
                          <span className="truncate">{evt.location}</span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#242424]/65 font-mono tabular-nums pt-1">
                        <span>
                          Estimativa: <strong className="text-[#143D30]">{evt.estimatedAudience}</strong> pessoas
                        </span>
                        <span>
                          Confirmados: <strong className="text-[#39775B]">{totalConfirmed}</strong>
                        </span>
                        <span>
                          Programação: <strong className="text-[#143D30]">{schedulesCount}</strong> horários
                        </span>
                        <span>
                          Chácara Pass {evt.passEditionYear || 2027}:{' '}
                          <strong className={evt.passCheckinEnabled ? 'text-[#39775B]' : 'text-[#242424]/70'}>
                            {evt.passCheckinEnabled ? 'Check-in ativo' : 'Check-in pausado'}
                          </strong>
                          {' · '}
                          {evt.passCountsForEdition === false ? 'Evento extra' : 'Conta p/ metas'}
                        </span>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#143D30]/10 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setQrModalEvent(evt)}
                          className="px-3 py-1.5 rounded-xl bg-[#C8AD77] text-[#143D30] text-xs font-semibold hover:bg-[#d4bc89] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>{canManagePass ? 'QR Code / Check-in' : 'Ver QR Pass'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleOpenSchedules(evt)}
                          className="px-3 py-1.5 rounded-xl bg-[#F5F2E9] text-[#143D30] text-xs font-semibold hover:bg-[#ECE7DA] inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5 text-[#39775B]" />
                          <span>Programação ({schedulesCount})</span>
                        </button>

                        {canEdit && (
                          <button
                            type="button"
                            disabled={isLockedStatus}
                            onClick={() => openEditModal(evt)}
                            className="px-3 py-1.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] disabled:opacity-45 inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5 text-[#C8AD77]" />
                            <span>Editar Evento</span>
                          </button>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {canEdit && !isLockedStatus && evt.status !== EventStatus.PUBLISHED && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleQuickStatusChange(evt, EventStatus.PUBLISHED)
                            }
                            className="px-2.5 py-1.5 rounded-xl bg-[#39775B]/15 text-[#143D30] text-[11px] font-semibold hover:bg-[#39775B]/25 cursor-pointer"
                          >
                            Publicar
                          </button>
                        )}
                        {canEdit && !isLockedStatus && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleQuickStatusChange(evt, EventStatus.RESCHEDULED)
                            }
                            className="px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold hover:bg-amber-100 cursor-pointer"
                          >
                            Reagendar
                          </button>
                        )}
                        {canEdit && !isLockedStatus && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleQuickStatusChange(evt, EventStatus.CANCELLED)
                            }
                            className="px-2.5 py-1.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[11px] font-semibold hover:bg-red-100 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        )}
                        {canDelete && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteEvent(evt)}
                            className="p-2 rounded-xl text-red-700 hover:bg-red-50 cursor-pointer"
                            title="Excluir evento (Administração Oficial)"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </article>
              );
            })
          )}
        </div>
      )}

      {/* VISÃO 2: CALENDÁRIO ANUAL / MENSAL DA COMUNIDADE */}
      {viewMode === 'calendar' && (
        <div className="space-y-6">
          {eventsByMonth.map(([yearMonth, monthEvents]) => (
            <section
              key={yearMonth}
              className="rounded-3xl bg-white border border-[#143D30]/10 overflow-hidden"
            >
              <div className="px-6 py-4 bg-[#143D30] text-[#F5F2E9] flex items-center justify-between">
                <h3 className="font-editorial text-lg font-semibold">
                  {formatMonthHeading(yearMonth)}
                </h3>
                <span className="font-mono text-xs text-[#C8AD77] tabular-nums">
                  {monthEvents.length} {monthEvents.length === 1 ? 'evento' : 'eventos'}
                </span>
              </div>

              <div className="divide-y divide-[#143D30]/10">
                {monthEvents.map((evt) => {
                  const dayNum = evt.startDate.slice(8, 10) || '--';
                  return (
                    <div
                      key={evt.eventId}
                      className="p-5 flex flex-wrap items-center justify-between gap-4 hover:bg-[#F5F2E9]/40"
                    >
                      <div className="flex items-start gap-4">
                        <div className="w-14 h-14 rounded-2xl bg-[#F5F2E9] border border-[#143D30]/15 flex flex-col items-center justify-center shrink-0">
                          <span className="font-mono text-lg font-bold text-[#143D30] leading-none tabular-nums">
                            {dayNum}
                          </span>
                          <span className="text-[10px] font-mono text-[#39775B] uppercase mt-0.5">
                            {evt.startDate.slice(0, 4)}
                          </span>
                        </div>

                        <div className="space-y-1">
                          <div className="text-xs font-semibold text-[#39775B]">
                            {evt.category} · {EVENT_STATUS_LABELS[evt.status]}
                          </div>
                          <div className="font-editorial text-lg font-semibold text-[#143D30]">
                            {evt.title}
                          </div>
                          <div className="text-xs text-[#242424]/70 flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span>{evt.timeRange}</span>
                            <span>·</span>
                            <span>{evt.location}</span>
                            <span>·</span>
                            <span className="font-mono tabular-nums inline-flex items-center gap-1">
                              <Users className="w-3.5 h-3.5 text-[#39775B]" />
                              {evt.estimatedAudience} previstos
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setQrModalEvent(evt)}
                          className="px-3 py-1.5 rounded-xl bg-[#C8AD77] text-xs font-semibold text-[#143D30] hover:bg-[#d4bc89] inline-flex items-center gap-1 cursor-pointer"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>QR Code</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleOpenSchedules(evt)}
                          className="px-3 py-1.5 rounded-xl bg-[#F5F2E9] text-xs font-semibold text-[#143D30] hover:bg-[#ECE7DA] cursor-pointer"
                        >
                          Programação
                        </button>
                        {canEdit && (
                          <button
                            type="button"
                            onClick={() => openEditModal(evt)}
                            className="px-3 py-1.5 rounded-xl bg-[#143D30] text-xs font-semibold text-[#F5F2E9] hover:bg-[#1C5240] cursor-pointer"
                          >
                            Editar
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* MODAL DE CRIAÇÃO / EDIÇÃO DE EVENTO */}
      {isEditorOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F5F2E9] rounded-3xl max-w-3xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-[#143D30]/15">
            <div className="sticky top-0 z-10 bg-[#143D30] text-[#F5F2E9] px-6 py-4 flex items-center justify-between">
              <div>
                <h2 className="font-editorial text-xl font-semibold">
                  {editingEventId ? 'Editar Evento Comunitário' : 'Novo Evento Comunitário'}
                </h2>
                <p className="text-[11px] text-[#C8AD77]">
                  Tenant: {activeTenant.name} · Validação sincronizada com Firestore Rules
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsEditorOpen(false)}
                className="w-9 h-9 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEventSubmit} className="p-6 space-y-5 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Nome do Evento *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={140}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Ex: Festa Junina das Nascentes 2027"
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2.5 text-[#242424]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">Categoria *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2.5 text-[#242424]"
                  >
                    {EVENT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Status do Evento *
                  </label>
                  <select
                    value={status}
                    onChange={(e) => setStatus(e.target.value as EventStatus)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2.5 text-[#242424]"
                  >
                    {ALL_STATUSES.map((st) => (
                      <option key={st} value={st}>
                        {EVENT_STATUS_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Data de Início *
                  </label>
                  <input
                    type="date"
                    required
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2.5 font-mono text-[#242424]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Data de Término *
                  </label>
                  <input
                    type="date"
                    required
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2.5 font-mono text-[#242424]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">Horário *</label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={60}
                    value={timeRange}
                    onChange={(e) => setTimeRange(e.target.value)}
                    placeholder="18h00 às 23h30"
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2.5 text-[#242424]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Público Estimado (Pessoas) *
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    max={5000}
                    value={estimatedAudience}
                    onChange={(e) => setEstimatedAudience(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2.5 font-mono text-[#242424]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Local do Evento *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={140}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2.5 text-[#242424]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Descrição Completa *
                  </label>
                  <textarea
                    rows={3}
                    required
                    minLength={10}
                    maxLength={2000}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder="Apresente a proposta do evento, atrações principais e orientações para as famílias..."
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white p-3.5 text-[#242424]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Classificação Indicativa *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={audienceClassification}
                    onChange={(e) => setAudienceClassification(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2.5 text-[#242424]"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">Visibilidade *</label>
                  <select
                    value={visibility}
                    onChange={(e) =>
                      setVisibility(e.target.value as 'residents_only' | 'public_summary')
                    }
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2.5 text-[#242424]"
                  >
                    <option value="residents_only">Exclusivo para Moradores Aprovados</option>
                    <option value="public_summary">Resumo Institucional Público</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Imagem do Card do Evento
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-start mb-2">
                    <div className="sm:col-span-5">
                      <div className="aspect-video w-full rounded-2xl overflow-hidden border border-[#143D30]/15 bg-[#F5F2E9]">
                        {coverImage ? (
                          <ResilientImage
                            src={coverImage}
                            alt="Prévia da imagem do card"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[11px] text-[#143D30]/50">
                            Sem imagem
                          </div>
                        )}
                      </div>
                      <span className="block mt-1 text-[10px] text-[#242424]/60">
                        Prévia do card (16:9)
                      </span>
                    </div>
                    <div className="sm:col-span-7 space-y-2">
                      <label
                        className={`px-3.5 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] inline-flex items-center gap-1.5 ${
                          uploadingCover ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                        }`}
                      >
                        <Upload className="w-3.5 h-3.5 text-[#C8AD77]" />
                        <span>{uploadingCover ? 'Enviando imagem...' : 'Enviar imagem do card'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          disabled={uploadingCover}
                          onChange={(e) => void handleCoverFileChange(e)}
                          className="hidden"
                        />
                      </label>
                      <p className="text-[11px] text-[#242424]/65 leading-relaxed">
                        JPG, PNG ou WebP de até 15 MB. A imagem é otimizada automaticamente.
                        Prefira fotos na horizontal (16:9), com o assunto principal no centro.
                      </p>
                      {coverUploadMessage && (
                        <div
                          className={`text-[11px] font-medium rounded-lg px-2.5 py-1.5 ${
                            coverUploadMessage.ok
                              ? 'bg-emerald-900/10 text-[#143D30]'
                              : 'bg-red-50 text-red-800 border border-red-200'
                          }`}
                        >
                          {coverUploadMessage.message}
                        </div>
                      )}
                    </div>
                  </div>
                  <span className="block text-[11px] text-[#242424]/65 mb-1">
                    Ou escolha uma imagem da galeria do bairro / informe uma URL:
                  </span>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <select
                      value={
                        COVER_PRESETS.some((p) => p.url === coverImage) ? coverImage : 'custom'
                      }
                      onChange={(e) => {
                        if (e.target.value !== 'custom') setCoverImage(e.target.value);
                      }}
                      className="rounded-xl border border-[#143D30]/20 bg-white px-3 py-2.5 text-[#242424]"
                    >
                      {COVER_PRESETS.map((p) => (
                        <option key={p.url} value={p.url}>
                          {p.label}
                        </option>
                      ))}
                      <option value="custom">
                        {coverImage.startsWith('/uploads/events/')
                          ? 'Imagem enviada'
                          : 'URL Personalizada'}
                      </option>
                    </select>
                    <input
                      type="text"
                      maxLength={500}
                      value={coverImage}
                      onChange={(e) => setCoverImage(e.target.value)}
                      placeholder="/src/assets/images/..."
                      className="rounded-xl border border-[#143D30]/20 bg-white px-3 py-2.5 font-mono text-[#242424]"
                    />
                  </div>
                  <ImageUploadSpecBadge specKey="eventCover" className="mt-2" />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Atrações Confirmadas (uma por linha, máximo 15)
                  </label>
                  <textarea
                    rows={3}
                    value={attractionsText}
                    onChange={(e) => setAttractionsText(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white p-3 text-[#242424]"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Regulamento & Orientações aos Moradores
                  </label>
                  <textarea
                    rows={2}
                    maxLength={1200}
                    value={regulationSummary}
                    onChange={(e) => setRegulationSummary(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white p-3 text-[#242424]"
                  />
                </div>

                {/* Vínculo com Gastronomia */}
                <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-2">
                  <div className="font-semibold text-[#143D30]">
                    Parceiros Gastronômicos Vinculados
                  </div>
                  {foodPartners.map((fp) => (
                    <label key={fp.partnerId} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedFoodIds.includes(fp.partnerId)}
                        onChange={() =>
                          toggleSelection(selectedFoodIds, fp.partnerId, setSelectedFoodIds)
                        }
                        className="accent-[#143D30]"
                      />
                      <span>{fp.name}</span>
                    </label>
                  ))}
                </div>

                {/* Vínculo com Patrocinadores */}
                <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-2">
                  <div className="font-semibold text-[#143D30]">Patrocinadores do Evento</div>
                  {sponsors.map((sp) => (
                    <label key={sp.sponsorId} className="flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedSponsorIds.includes(sp.sponsorId)}
                        onChange={() =>
                          toggleSelection(selectedSponsorIds, sp.sponsorId, setSelectedSponsorIds)
                        }
                        className="accent-[#143D30]"
                      />
                      <span>{sp.companyName}</span>
                    </label>
                  ))}
                </div>

                {/* Configuração Chácara Pass & Carimbo Digital Personalizado (Ciclo C09) */}
                <div className="sm:col-span-2 rounded-2xl bg-[#FAF8F2] border border-[#C8AD77]/60 p-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-[#143D30] text-sm">
                      <Stamp className="w-4 h-4 text-[#39775B]" />
                      <span>Chácara Pass Digital · Carimbo Personalizado do Evento</span>
                    </div>
                    <span className="text-[11px] text-[#242424]/65">
                      QR Code exclusivo gerado automaticamente
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-semibold text-[#143D30] mb-1">
                        Ano da Edição *
                      </label>
                      <input
                        type="number"
                        min={2025}
                        max={2099}
                        value={passEditionYear}
                        onChange={(e) => setPassEditionYear(Number(e.target.value))}
                        className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3 py-2 font-mono text-[#242424]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-semibold text-[#143D30] mb-1">
                        Legenda / Subtítulo do Carimbo
                      </label>
                      <input
                        type="text"
                        maxLength={80}
                        value={passStampSubtitle}
                        onChange={(e) => setPassStampSubtitle(e.target.value)}
                        placeholder="Ex: Jun 2027 · Arraiá das Nascentes"
                        className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3 py-2 text-[#242424]"
                      />
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 cursor-pointer bg-white rounded-xl border border-[#143D30]/10 p-3">
                    <input
                      type="checkbox"
                      checked={passCountsForEdition}
                      onChange={(e) => setPassCountsForEdition(e.target.checked)}
                      className="accent-[#143D30] mt-0.5"
                    />
                    <span>
                      <strong className="text-[#143D30] block">
                        Contabilizar este evento para as metas e recompensas da Edição {passEditionYear}
                      </strong>
                      <span className="text-[11px] text-[#242424]/70">
                        Todo evento gera QR Code de check-in; desmarque apenas para eventos extras que não contam no progresso das recompensas anuais.
                      </span>
                    </span>
                  </label>

                  {/* Upload ou Galeria de Carimbo */}
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
                    <div className="sm:col-span-3 flex flex-col items-center gap-2">
                      <div className="w-24 h-24 rounded-full overflow-hidden border-2 border-[#C8AD77] bg-white shadow-xs">
                        {passStampImageUrl ? (
                          <ResilientImage
                            src={passStampImageUrl}
                            alt="Prévia do carimbo"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[#143D30]/40 text-[10px]">
                            Sem arte
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] font-medium text-[#242424]/65">
                        Prévia do Carimbo
                      </span>
                    </div>

                    <div className="sm:col-span-9 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="px-3.5 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] inline-flex items-center gap-1.5 cursor-pointer">
                          <Upload className="w-3.5 h-3.5 text-[#C8AD77]" />
                          <span>
                            {uploadingStamp ? 'Processando...' : 'Enviar Imagem do Carimbo'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={(e) => void handleStampFileChange(e)}
                            className="hidden"
                          />
                        </label>
                        <span className="text-[11px] text-[#242424]/65">
                          ou escolha uma ilustração oficial da Edição 2027:
                        </span>
                      </div>
                      <ImageUploadSpecBadge specKey="chacaraPassStamp" />

                      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                        {(
                          [
                            { label: 'Carnaval', url: CHACARA_PASS_STAMP_PRESETS.carnaval },
                            { label: 'St. Patrick', url: CHACARA_PASS_STAMP_PRESETS.stPatricks },
                            { label: 'Junina', url: CHACARA_PASS_STAMP_PRESETS.festaJunina },
                            { label: 'Piquete', url: CHACARA_PASS_STAMP_PRESETS.piquete },
                            { label: 'Halloween', url: CHACARA_PASS_STAMP_PRESETS.halloween },
                            { label: 'Natal', url: CHACARA_PASS_STAMP_PRESETS.natal },
                          ] as const
                        ).map((preset) => (
                          <button
                            key={preset.label}
                            type="button"
                            onClick={() => setPassStampImageUrl(preset.url)}
                            className={`rounded-xl p-1.5 border text-center transition-colors cursor-pointer ${
                              passStampImageUrl === preset.url
                                ? 'border-[#143D30] bg-[#143D30]/10'
                                : 'border-[#143D30]/15 bg-white hover:border-[#39775B]'
                            }`}
                          >
                            <img
                              src={preset.url}
                              alt={preset.label}
                              className="w-10 h-10 rounded-full object-cover mx-auto mb-1"
                            />
                            <span className="block text-[10px] font-medium text-[#143D30] truncate">
                              {preset.label}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-4 border-t border-[#143D30]/10">
                <button
                  type="button"
                  onClick={() => setIsEditorOpen(false)}
                  className="px-4 py-2.5 rounded-xl bg-white border border-[#143D30]/15 font-semibold text-[#143D30] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingEvent}
                  className="px-5 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
                >
                  <Save className="w-4 h-4 text-[#C8AD77]" />
                  <span>{savingEvent ? 'Salvando...' : 'Salvar Evento'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE PROGRAMAÇÃO POR HORÁRIOS (`EventSchedule`) */}
      {scheduleModalEvent && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F5F2E9] rounded-3xl max-w-2xl w-full max-h-[88vh] overflow-y-auto shadow-2xl border border-[#143D30]/15">
            <div className="sticky top-0 z-10 bg-[#143D30] text-[#F5F2E9] px-6 py-4 flex items-center justify-between">
              <div>
                <h2 className="font-editorial text-xl font-semibold">
                  Programação por Horários
                </h2>
                <p className="text-[11px] text-[#C8AD77]">{scheduleModalEvent.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setScheduleModalEvent(null)}
                className="w-9 h-9 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-5 text-xs">
              {/* Lista de Horários */}
              <div className="space-y-2.5">
                {(eventSchedulesByEventId[scheduleModalEvent.eventId] || []).length === 0 ? (
                  <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 text-center text-[#242424]/70">
                    Nenhuma atividade cadastrada na programação deste evento ainda.
                  </div>
                ) : (
                  (eventSchedulesByEventId[scheduleModalEvent.eventId] || []).map((sch) => (
                    <div
                      key={sch.scheduleId}
                      className="rounded-2xl bg-white border border-[#143D30]/10 p-4 flex items-start justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <span className="px-2.5 py-1 rounded-lg bg-[#143D30] text-[#C8AD77] font-mono font-semibold tabular-nums shrink-0">
                          {sch.timeSlot}
                        </span>
                        <div className="space-y-0.5">
                          <div className="font-semibold text-[#143D30]">{sch.title}</div>
                          <div className="text-[#242424]/70">{sch.location}</div>
                          {sch.notes && (
                            <div className="text-[11px] text-[#242424]/60">{sch.notes}</div>
                          )}
                        </div>
                      </div>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() =>
                            void removeEventSchedule(
                              scheduleModalEvent.eventId,
                              sch.scheduleId,
                              sch.isDemoData,
                            )
                          }
                          className="p-1.5 rounded-lg text-red-700 hover:bg-red-50 cursor-pointer"
                          title="Remover horário"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Formulário para Adicionar Horário */}
              {canEdit && (
                <form
                  onSubmit={handleAddScheduleSubmit}
                  className="rounded-2xl bg-white border border-[#143D30]/15 p-4 space-y-3"
                >
                  <div className="font-semibold text-[#143D30]">
                    Adicionar Atividade à Programação
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block font-medium text-[#242424]/75 mb-1">Horário *</label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={40}
                        value={scheduleTimeSlot}
                        onChange={(e) => setScheduleTimeSlot(e.target.value)}
                        placeholder="19h30"
                        className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2 font-mono"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block font-medium text-[#242424]/75 mb-1">
                        Título da Atividade *
                      </label>
                      <input
                        type="text"
                        required
                        minLength={3}
                        maxLength={140}
                        value={scheduleTitle}
                        onChange={(e) => setScheduleTitle(e.target.value)}
                        placeholder="Ex: Show Acústico de Jazz"
                        className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-medium text-[#242424]/75 mb-1">Local *</label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={120}
                        value={scheduleLocation}
                        onChange={(e) => setScheduleLocation(e.target.value)}
                        className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2"
                      />
                    </div>
                    <div>
                      <label className="block font-medium text-[#242424]/75 mb-1">
                        Observações (opcional)
                      </label>
                      <input
                        type="text"
                        maxLength={400}
                        value={scheduleNotes}
                        onChange={(e) => setScheduleNotes(e.target.value)}
                        placeholder="Orientações aos participantes"
                        className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingSchedule}
                      className="px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5 text-[#C8AD77]" />
                      <span>{savingSchedule ? 'Salvando...' : 'Adicionar Horário'}</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          </div>
        </div>
      )}
      {/* MODAL DE QR CODE E CHECK-IN DO CHÁCARA PASS */}
      {qrModalEvent && (
        <EventQrCodeModal
          event={qrModalEvent}
          onClose={() => setQrModalEvent(null)}
          onConfigUpdated={() => void refreshEvents()}
        />
      )}
    </div>
  );
};
