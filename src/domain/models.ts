/**
 * CHÁCARA CONECTA — MODELAGEM DE DOMÍNIO, MULTI-TENANCY E RBAC (CICLO C01)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Contempla as 34 entidades planejadas para o Cloud Firestore, perfis RBAC,
 * invariantes de isolamento multi-tenant e validadores sincronizados com
 * `firebase-blueprint.json` e `firestore.rules`.
 */

export const APP_VERSION = '1.0.0';
export const APP_CYCLE = 'C21';
export const APP_DEVELOPER = 'MODTRAX';

// ============================================================================
// 1. PERFIS RBAC (11 Perfis — Seção 20)
// ============================================================================
export enum UserRole {
  SUPER_ADMIN_MODTRAX = 'super_admin_modtrax',
  COMMUNITY_ADMIN = 'community_admin',
  EVENT_COMMITTEE_MANAGER = 'event_committee_manager',
  EVENT_ORGANIZER = 'event_organizer',
  COMMUNICATION_MANAGER = 'communication_manager',
  DIGITAL_MEDIA_MANAGER = 'digital_media_manager',
  FINANCIAL_MANAGER = 'financial_manager',
  FOOD_PARTNER = 'food_partner',
  SPONSOR = 'sponsor',
  RESIDENT = 'resident',
  DIGITAL_SIGNAGE_DEVICE = 'digital_signage_device',
}

export const REGISTRATION_ROLES: UserRole[] = [
  UserRole.RESIDENT,
  UserRole.COMMUNITY_ADMIN,
  UserRole.FOOD_PARTNER,
];

export const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.SUPER_ADMIN_MODTRAX]: 'Gestor geral',
  [UserRole.COMMUNITY_ADMIN]: 'Gestor geral',
  [UserRole.EVENT_COMMITTEE_MANAGER]: 'Gestor geral',
  [UserRole.EVENT_ORGANIZER]: 'Gestor geral',
  [UserRole.COMMUNICATION_MANAGER]: 'Gestor geral',
  [UserRole.DIGITAL_MEDIA_MANAGER]: 'Gestor geral',
  [UserRole.FINANCIAL_MANAGER]: 'Gestor geral',
  [UserRole.FOOD_PARTNER]: 'Gestor agenda trucks',
  [UserRole.SPONSOR]: 'Morador',
  [UserRole.RESIDENT]: 'Morador',
  [UserRole.DIGITAL_SIGNAGE_DEVICE]: 'Morador',
};

export enum ApprovalStatus {
  PENDING_APPROVAL = 'pending_approval',
  APPROVED = 'approved',
  REJECTED = 'rejected',
  SUSPENDED = 'suspended',
}

export const APPROVAL_STATUS_LABELS: Record<ApprovalStatus, string> = {
  [ApprovalStatus.PENDING_APPROVAL]: 'Aguardando aprovação',
  [ApprovalStatus.APPROVED]: 'Aprovado',
  [ApprovalStatus.REJECTED]: 'Rejeitado',
  [ApprovalStatus.SUSPENDED]: 'Suspenso',
};

export enum EventStatus {
  DRAFT = 'draft',
  SCHEDULED = 'scheduled',
  PUBLISHED = 'published',
  IN_PROGRESS = 'in_progress',
  COMPLETED = 'completed',
  CANCELLED = 'cancelled',
  RESCHEDULED = 'rescheduled',
}

export const EVENT_STATUS_LABELS: Record<EventStatus, string> = {
  [EventStatus.DRAFT]: 'Rascunho',
  [EventStatus.SCHEDULED]: 'Agendado',
  [EventStatus.PUBLISHED]: 'Publicado',
  [EventStatus.IN_PROGRESS]: 'Em andamento',
  [EventStatus.COMPLETED]: 'Encerrado',
  [EventStatus.CANCELLED]: 'Cancelado',
  [EventStatus.RESCHEDULED]: 'Reagendado',
};

// ============================================================================
// 2. CATÁLOGO DAS 34 ENTIDADES FIRESTORE (Seção 21)
// ============================================================================
export const FIRESTORE_ENTITIES_CATALOG = [
  { collection: 'tenants', path: '/tenants/{tenantId}', scope: 'Global Multi-Tenant', piiLevel: 'Baixo', cycle: 'C00/C01' },
  { collection: 'users', path: '/users/{userId}', scope: 'Global Auth Profile', piiLevel: 'Baixo', cycle: 'C00/C01' },
  { collection: 'memberships', path: '/tenants/{tenantId}/memberships/{userId}', scope: 'Tenant RBAC Gate', piiLevel: 'Baixo', cycle: 'C00/C01' },
  { collection: 'roles', path: '/tenants/{tenantId}/roles/{roleId}', scope: 'Tenant RBAC', piiLevel: 'Nenhum', cycle: 'C01' },
  { collection: 'permissions', path: '/tenants/{tenantId}/permissions/{permissionId}', scope: 'Tenant RBAC', piiLevel: 'Nenhum', cycle: 'C01' },
  { collection: 'residents', path: '/tenants/{tenantId}/residentsPrivate/{userId}', scope: 'Tenant LGPD Isolado', piiLevel: 'Alto (LGPD)', cycle: 'C01' },
  { collection: 'households', path: '/tenants/{tenantId}/households/{householdId}', scope: 'Tenant Residencial', piiLevel: 'Médio (LGPD)', cycle: 'C01' },
  { collection: 'events', path: '/tenants/{tenantId}/events/{eventId}', scope: 'Tenant Eventos', piiLevel: 'Nenhum', cycle: 'C02' },
  { collection: 'eventSchedules', path: '/tenants/{tenantId}/events/{eventId}/schedules/{scheduleId}', scope: 'Subcoleção Evento', piiLevel: 'Nenhum', cycle: 'C02' },
  { collection: 'eventConfirmations', path: '/tenants/{tenantId}/events/{eventId}/confirmations/{userId}', scope: 'Subcoleção Evento', piiLevel: 'Médio', cycle: 'C08' },
  { collection: 'foodPartners', path: '/tenants/{tenantId}/foodPartners/{partnerId}', scope: 'Tenant Gastronomia', piiLevel: 'Baixo', cycle: 'C06' },
  { collection: 'menus', path: '/tenants/{tenantId}/foodPartners/{partnerId}/menus/{menuId}', scope: 'Subcoleção Gastronomia', piiLevel: 'Nenhum', cycle: 'C06' },
  { collection: 'menuItems', path: '/tenants/{tenantId}/foodPartners/{partnerId}/menuItems/{itemId}', scope: 'Subcoleção Gastronomia', piiLevel: 'Nenhum', cycle: 'C06' },
  { collection: 'foodSchedules', path: '/tenants/{tenantId}/foodSchedules/{scheduleId}', scope: 'Tenant Gastronomia', piiLevel: 'Nenhum', cycle: 'C06' },
  { collection: 'sponsors', path: '/tenants/{tenantId}/sponsors/{sponsorId}', scope: 'Tenant Patrocínios', piiLevel: 'Baixo', cycle: 'C07' },
  { collection: 'sponsorships', path: '/tenants/{tenantId}/sponsorships/{sponsorshipId}', scope: 'Tenant Contratos', piiLevel: 'Confidencial', cycle: 'C07' },
  { collection: 'campaigns', path: '/tenants/{tenantId}/campaigns/{campaignId}', scope: 'Tenant Mídia & App', piiLevel: 'Nenhum', cycle: 'C07' },
  { collection: 'announcements', path: '/tenants/{tenantId}/announcements/{announcementId}', scope: 'Tenant Comunicação', piiLevel: 'Nenhum', cycle: 'C05' },
  { collection: 'notifications', path: '/tenants/{tenantId}/notifications/{notificationId}', scope: 'Tenant Notificações', piiLevel: 'Baixo', cycle: 'C05' },
  { collection: 'notificationSubscriptions', path: '/tenants/{tenantId}/notificationSubscriptions/{subId}', scope: 'Tenant FCM/WebPush', piiLevel: 'Restrito', cycle: 'C05' },
  { collection: 'mediaAssets', path: '/tenants/{tenantId}/mediaAssets/{assetId}', scope: 'Tenant Storage Index', piiLevel: 'Nenhum', cycle: 'C03' },
  { collection: 'tvDevices', path: '/tenants/{tenantId}/tvDevices/{deviceId}', scope: 'Tenant Chácara TV', piiLevel: 'Nenhum (Zero PII)', cycle: 'C03' },
  { collection: 'tvPlaylists', path: '/tenants/{tenantId}/tvPlaylists/{playlistId}', scope: 'Tenant Chácara TV', piiLevel: 'Nenhum', cycle: 'C03' },
  { collection: 'tvPlaylistItems', path: '/tenants/{tenantId}/tvPlaylists/{playlistId}/items/{itemId}', scope: 'Subcoleção Chácara TV', piiLevel: 'Nenhum', cycle: 'C03' },
  { collection: 'tvPlaybackLogs', path: '/tenants/{tenantId}/tvPlaybackLogs/{logId}', scope: 'Tenant Auditoria TV', piiLevel: 'Nenhum', cycle: 'C03' },
  { collection: 'polls', path: '/tenants/{tenantId}/polls/{pollId}', scope: 'Tenant Enquetes', piiLevel: 'Nenhum', cycle: 'C10' },
  { collection: 'pollVotes', path: '/tenants/{tenantId}/polls/{pollId}/votes/{userId}', scope: 'Subcoleção Voto Único', piiLevel: 'Isolado (Anônimo)', cycle: 'C10' },
  { collection: 'suggestions', path: '/tenants/{tenantId}/suggestions/{suggestionId}', scope: 'Tenant Ouvidoria', piiLevel: 'Restrito', cycle: 'C08' },
  { collection: 'raffles', path: '/tenants/{tenantId}/raffles/{raffleId}', scope: 'Tenant Sorteios Gratuitos', piiLevel: 'Nenhum', cycle: 'C10' },
  { collection: 'raffleEntries', path: '/tenants/{tenantId}/raffles/{raffleId}/entries/{userId}', scope: 'Subcoleção Inscrição Única', piiLevel: 'Isolado (Titular/Admin)', cycle: 'C10' },
  { collection: 'pets', path: '/tenants/{tenantId}/pets/{petId}', scope: 'Tenant Pet do Chácara', piiLevel: 'Restrito Moradores', cycle: 'C08' },
  { collection: 'eventPassConfig', path: '/tenants/{tenantId}/events/{eventId}/passConfig/qr', scope: 'Segredo QR Chácara Pass', piiLevel: 'Restrito Admin', cycle: 'C09' },
  { collection: 'passEditions', path: '/tenants/{tenantId}/passEditions/{editionId}', scope: 'Tenant Chácara Pass', piiLevel: 'Nenhum', cycle: 'C09' },
  { collection: 'passCheckins', path: '/tenants/{tenantId}/passCheckins/{checkinId}', scope: 'Tenant Chácara Pass (Atômico)', piiLevel: 'Isolado (Titular/Admin)', cycle: 'C09' },
  { collection: 'passRewards', path: '/tenants/{tenantId}/passRewards/{rewardId}', scope: 'Tenant Clube de Benefícios', piiLevel: 'Nenhum', cycle: 'C09' },
  { collection: 'passRewardRedemptions', path: '/tenants/{tenantId}/passRewardRedemptions/{redemptionId}', scope: 'Tenant Resgates Pass', piiLevel: 'Isolado (Titular/Admin)', cycle: 'C09' },
  { collection: 'passAuditLogs', path: '/tenants/{tenantId}/passAuditLogs/{logId}', scope: 'Tenant Auditoria Imutável', piiLevel: 'Restrito Admin', cycle: 'C09' },
  { collection: 'commercialGuide', path: '/tenants/{tenantId}/commercialGuide/{businessId}', scope: 'Tenant Guia Comercial Externo', piiLevel: 'Nenhum', cycle: 'C16' },
  { collection: 'memoryAlbums', path: '/tenants/{tenantId}/memoryAlbums/{albumId}', scope: 'Tenant Mural de Memórias', piiLevel: 'Nenhum', cycle: 'C17' },
  { collection: 'memoryPhotos', path: '/tenants/{tenantId}/memoryPhotos/{photoId}', scope: 'Tenant Mural de Memórias (Moderado)', piiLevel: 'Baixo', cycle: 'C17' },
  { collection: 'memoryPhotoLikes', path: '/tenants/{tenantId}/memoryPhotos/{photoId}/likes/{userId}', scope: 'Subcoleção Curtida Única', piiLevel: 'Isolado (Titular/Admin)', cycle: 'C17' },
  { collection: 'auditLogs', path: '/tenants/{tenantId}/auditLogs/{auditId}', scope: 'Tenant Auditoria Operacional', piiLevel: 'Restrito Admin', cycle: 'C11' },
  { collection: 'systemSettings', path: '/tenants/{tenantId}/systemSettings/{settingId}', scope: 'Tenant Configuração', piiLevel: 'Restrito Admin', cycle: 'C00/C01' },
] as const;

// ============================================================================
// 3. INTERFACES DE ENTIDADES CORE (C00 / C01)
// ============================================================================
export interface Tenant {
  tenantId: string;
  name: string;
  slug: string;
  slogan: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  status: 'active' | 'suspended' | 'onboarding';
  ownerId: string;
  cityState: string;
  householdsCount: number;
  activeModules: string[];
  isDemoData?: boolean;
}

export interface MembershipRecord {
  membershipId: string;
  tenantId: string;
  userId: string;
  displayName: string;
  role: UserRole;
  status: ApprovalStatus;
  createdAt?: unknown;
  updatedAt?: unknown;
  isDemoData?: boolean;
}

export interface ResidentPrivateRecord {
  userId: string;
  tenantId: string;
  fullName: string;
  email: string;
  phone: string;
  street: string;
  houseNumber: string;
  photoUrl?: string;
  commPush: boolean;
  commEmail: boolean;
  commWhatsapp: boolean;
  lgpdConsent: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
  isDemoData?: boolean;
}

export interface ResidentDirectoryItem {
  membership: MembershipRecord;
  privateInfo?: ResidentPrivateRecord;
}

export interface EventScheduleItem {
  scheduleId: string;
  tenantId: string;
  eventId: string;
  timeSlot: string;
  title: string;
  location: string;
  notes?: string;
  authorId: string;
  isDemoData?: boolean;
}

export interface CommunityEvent {
  eventId: string;
  tenantId: string;
  title: string;
  description: string;
  category: string;
  startDate: string;
  endDate: string;
  timeRange: string;
  location: string;
  coverImage: string;
  visibility: 'residents_only' | 'public_summary';
  status: EventStatus;
  estimatedAudience: number;
  confirmedAdults: number;
  confirmedChildren: number;
  confirmedGuests: number;
  attractions: string[];
  foodPartnersIds: string[];
  sponsorIds: string[];
  regulationSummary: string;
  audienceClassification: string;
  passEditionYear?: number;
  passCountsForEdition?: boolean;
  passStampImageUrl?: string;
  passStampSubtitle?: string;
  passCheckinEnabled?: boolean;
  passCheckinWindowStart?: string;
  passCheckinWindowEnd?: string;
  authorId: string;
  isDemoData?: boolean;
}

export type FoodPartnerCategory =
  | 'food_truck'
  | 'restaurant'
  | 'burger'
  | 'pizzeria'
  | 'cafe'
  | 'confectionery'
  | 'other';

export const FOOD_PARTNER_CATEGORY_LABELS: Record<FoodPartnerCategory, string> = {
  food_truck: 'Food Truck',
  restaurant: 'Restaurante',
  burger: 'Hamburgueria',
  pizzeria: 'Pizzaria',
  cafe: 'Cafeteria & Padaria',
  confectionery: 'Confeitaria & Doces',
  other: 'Outro Estabelecimento',
};

export interface FoodMenuItem {
  itemId: string;
  tenantId: string;
  partnerId: string;
  name: string;
  category: string;
  description: string;
  priceLabel: string;
  isVegetarian: boolean;
  isVegan: boolean;
  allergenNote?: string;
  available: boolean;
  authorId: string;
  isDemoData?: boolean;
}

export interface FoodPartner {
  partnerId: string;
  tenantId: string;
  name: string;
  category: FoodPartnerCategory;
  categoryLabel: string;
  description: string;
  coverImage: string;
  servingToday: boolean;
  scheduleSummary: string;
  hours: string;
  whatsapp: string;
  instagram: string;
  dietaryFlags: {
    hasVegetarian: boolean;
    hasVegan: boolean;
    glutenInfo: string;
    lactoseInfo: string;
  };
  allergenDisclaimer: string;
  featuredItems: Array<{
    name: string;
    description: string;
    price: string;
  }>;
  eventIds: string[];
  ownerId: string;
  status: 'active' | 'inactive';
  isDemoData?: boolean;
}

export interface FoodTruckSchedule {
  scheduleId: string;
  tenantId: string;
  partnerId: string;
  partnerName: string;
  date: string; // YYYY-MM-DD
  timeRange: string;
  location: string;
  highlightDish?: string;
  notes?: string;
  status: 'confirmed' | 'cancelled';
  authorId: string;
  isDemoData?: boolean;
}

export type PetSpecies = 'dog' | 'cat' | 'other';
export type PetStatus = 'active' | 'lost';

export const PET_SPECIES_LABELS: Record<PetSpecies, string> = {
  dog: 'Cachorro',
  cat: 'Gato',
  other: 'Outro Pet',
};

export const PET_STATUS_LABELS: Record<PetStatus, string> = {
  active: 'Em Casa',
  lost: 'Procurando (Perdido)',
};

export interface CommunityPet {
  petId: string;
  tenantId: string;
  ownerUserId: string;
  petName: string;
  species: PetSpecies;
  breed?: string;
  ownerName: string;
  ownerPhone: string;
  address: string;
  photoUrl?: string;
  notes?: string;
  status: PetStatus;
  createdAtLabel?: string;
  isDemoData?: boolean;
}

export type SponsorTier = 'master' | 'official' | 'gold' | 'supporter' | 'institutional';
export type SponsorStatus = 'active' | 'inactive' | 'expired' | 'paused';
export type SponsorCampaignPlacement = 'resident_home' | 'event_highlight' | 'benefits_club';
export type SponsorCampaignStatus = 'active' | 'paused' | 'ended';

export const SPONSOR_TIER_LABELS: Record<SponsorTier, string> = {
  master: 'Patrocinador Master',
  official: 'Patrocinador Oficial',
  gold: 'Patrocinador Oficial',
  supporter: 'Patrocinador Oficial',
  institutional: 'Patrocinador Oficial',
};

export const SPONSOR_COMMERCIAL_CATEGORIES: Array<{
  value: 'master' | 'official';
  label: string;
  shortLabel: string;
}> = [
  {
    value: 'master',
    label: 'Master (1 vaga anual — Maior destaque visual)',
    shortLabel: 'Patrocinador Master',
  },
  {
    value: 'official',
    label: 'Oficial (6 vagas anuais — Destaque equivalente entre si)',
    shortLabel: 'Patrocinador Oficial',
  },
];

export const SPONSOR_STATUS_LABELS: Record<SponsorStatus, string> = {
  active: 'Ativo',
  inactive: 'Inativo',
  paused: 'Inativo (Pausado)',
  expired: 'Inativo (Encerrado)',
};

export function isMasterSponsor(tier: SponsorTier): boolean {
  return tier === 'master';
}

export function getPublicSponsorTierLabel(
  tier: SponsorTier,
): 'Patrocinador Master' | 'Patrocinador Oficial' {
  return tier === 'master' ? 'Patrocinador Master' : 'Patrocinador Oficial';
}

export function isSponsorActiveInWindow(sponsor: Sponsor, referenceDateIso?: string): boolean {
  if (sponsor.status !== 'active') return false;
  const ref = (referenceDateIso || new Date().toISOString().slice(0, 10)).trim();
  if (sponsor.validFrom && /^\d{4}-\d{2}-\d{2}$/.test(sponsor.validFrom.trim())) {
    // Allow upcoming 2027 annual program sponsors to remain visible while active unless explicitly expired
  }
  if (sponsor.validUntil && /^\d{4}-\d{2}-\d{2}$/.test(sponsor.validUntil.trim())) {
    if (sponsor.validUntil.trim() < ref) return false;
  }
  return true;
}

export function sortSponsorsForDisplay(sponsors: Sponsor[]): Sponsor[] {
  return [...sponsors].sort((a, b) => {
    const aMaster = isMasterSponsor(a.tier) ? 0 : 1;
    const bMaster = isMasterSponsor(b.tier) ? 0 : 1;
    if (aMaster !== bMaster) return aMaster - bMaster;
    const orderA = Number.isFinite(a.displayOrder) ? a.displayOrder : 99;
    const orderB = Number.isFinite(b.displayOrder) ? b.displayOrder : 99;
    if (orderA !== orderB) return orderA - orderB;
    return a.companyName.localeCompare(b.companyName, 'pt-BR');
  });
}

export const SPONSOR_CAMPAIGN_PLACEMENT_LABELS: Record<SponsorCampaignPlacement, string> = {
  resident_home: 'Destaque no App dos Moradores',
  event_highlight: 'Campanha em Eventos Comunitários',
  benefits_club: 'Clube de Benefícios do Bairro',
};

export const SPONSOR_CAMPAIGN_STATUS_LABELS: Record<SponsorCampaignStatus, string> = {
  active: 'Ativa',
  paused: 'Pausada',
  ended: 'Encerrada',
};

export interface SponsorCampaign {
  campaignId: string;
  tenantId: string;
  sponsorId: string;
  title: string;
  benefitHeadline: string;
  benefitDetails: string;
  validFrom: string;
  validUntil: string;
  placement: SponsorCampaignPlacement;
  impressionsCount: number;
  appClicksCount: number;
  status: SponsorCampaignStatus;
  authorId: string;
  isDemoData?: boolean;
}

export interface Sponsor {
  sponsorId: string;
  tenantId: string;
  companyName: string;
  tier: SponsorTier;
  tierLabel: string;
  category: string;
  description: string;
  residentBenefit: string;
  contactPhone: string;
  whatsapp?: string;
  instagram: string;
  websiteUrl?: string;
  logoUrl?: string;
  promotionalImageUrl?: string;
  validFrom?: string;
  validUntil: string;
  displayOrder: number;
  eventIds?: string[];
  tvImpressionsCount: number;
  appViewsCount: number;
  status: SponsorStatus;
  authorId: string;
  isDemoData?: boolean;
}

export type AnnouncementPriority = 'normal' | 'high' | 'urgent';
export type AnnouncementStatus = 'draft' | 'published' | 'expired';
export type AnnouncementChannel = 'app' | 'push' | 'whatsapp' | 'email';

export const ANNOUNCEMENT_PRIORITY_LABELS: Record<AnnouncementPriority, string> = {
  normal: 'Normal',
  high: 'Alta Prioridade',
  urgent: 'Urgente',
};

export const ANNOUNCEMENT_STATUS_LABELS: Record<AnnouncementStatus, string> = {
  draft: 'Rascunho',
  published: 'Publicado',
  expired: 'Expirado',
};

export interface Announcement {
  announcementId: string;
  tenantId: string;
  title: string;
  body: string;
  category: string;
  priority: AnnouncementPriority;
  publishedAt: string;
  expiresAt: string;
  channels: AnnouncementChannel[];
  status: AnnouncementStatus;
  authorId: string;
  isDemoData?: boolean;
}

export type NotificationPlatform = 'web_pwa' | 'ios_pwa' | 'android_capacitor';
export type NotificationPermissionState = 'granted' | 'denied' | 'default' | 'unsupported';
export type NotificationTopic = 'events' | 'urgent' | 'gastronomy' | 'general';
export type NotificationTokenStatus = 'active' | 'invalid' | 'missing';

export const NOTIFICATION_TOPIC_LABELS: Record<NotificationTopic, string> = {
  events: 'Eventos & Agenda',
  urgent: 'Avisos Urgentes & Portaria',
  gastronomy: 'Gastronomia & Food Trucks',
  general: 'Comunicados Gerais',
};

export interface NotificationSubscriptionRecord {
  userId: string;
  tenantId: string;
  platform: NotificationPlatform;
  permissionStatus: NotificationPermissionState;
  enabled: boolean;
  topics: NotificationTopic[];
  deviceLabel: string;
  pushEndpoint?: string;
  pushP256dh?: string;
  pushAuth?: string;
  tokenStatus?: NotificationTokenStatus;
  lastDispatchError?: string;
  updatedAtLabel?: string;
  isDemoData?: boolean;
}

export interface CommunityPoll {
  pollId: string;
  tenantId: string;
  question: string;
  description?: string;
  category: string;
  closesAt: string;
  status?: 'open' | 'closed';
  totalVotes: number;
  options: Array<{
    optionId: string;
    label: string;
    votes: number;
  }>;
  authorId?: string;
  isDemoData?: boolean;
}

export type SuggestionStatus = 'submitted' | 'in_review' | 'answered' | 'archived';

export const SUGGESTION_STATUS_LABELS: Record<SuggestionStatus, string> = {
  submitted: 'Enviada',
  in_review: 'Em análise',
  answered: 'Respondida',
  archived: 'Arquivada',
};

export interface ResidentSuggestionRecord {
  suggestionId: string;
  tenantId: string;
  userId: string;
  authorDisplayName?: string;
  category: string;
  message: string;
  status: SuggestionStatus;
  adminReply?: string;
  repliedByName?: string;
  createdAtLabel: string;
  isDemoData?: boolean;
}

export interface ResidentPreferenceRecord {
  userId: string;
  tenantId: string;
  favoriteEventIds: string[];
  favoritePartnerIds: string[];
  readAnnouncementIds: string[];
  isDemoData?: boolean;
}

export interface EventConfirmationRecord {
  confirmationId: string;
  tenantId: string;
  eventId: string;
  userId: string;
  displayName?: string;
  adultsCount: number;
  childrenCount: number;
  guestsCount: number;
  notes?: string;
  status: 'confirmed' | 'cancelled';
  confirmedAt: string;
  persistedToFirestore?: boolean;
}

export interface EventAttendanceSummary {
  eventId: string;
  confirmedRecordsCount: number;
  cancelledRecordsCount: number;
  adultsTotal: number;
  childrenTotal: number;
  guestsTotal: number;
  totalPeople: number;
  estimatedAudience: number;
  occupancyPercent: number;
}

// ============================================================================
// 4. VALIDADORES DE PAYLOAD SINCRONIZADOS COM FIREBASE-BLUEPRINT.JSON
// ============================================================================
export const BLUEPRINT_CONSTRAINTS = {
  ID_REGEX: /^[a-zA-Z0-9_-]+$/,
  SLUG_REGEX: /^[a-z0-9-]+$/,
  HEX_COLOR_REGEX: /^#[0-9A-Fa-f]{6}$/,
  ID_MAX_LEN: 128,
  NAME_MIN_LEN: 2,
  NAME_MAX_LEN: 120,
  EMAIL_MIN_LEN: 5,
  EMAIL_MAX_LEN: 160,
  PHONE_MIN_LEN: 8,
  PHONE_MAX_LEN: 32,
  STREET_MIN_LEN: 2,
  STREET_MAX_LEN: 120,
  HOUSE_NUMBER_MIN_LEN: 1,
  HOUSE_NUMBER_MAX_LEN: 24,
  PHOTO_URL_MAX_LEN: 500,
  TITLE_MAX_LEN: 140,
  DESCRIPTION_MAX_LEN: 2000,
  MAX_RSVP_PER_CATEGORY: 20,
} as const;

export function isValidResourceId(id: string): boolean {
  return (
    typeof id === 'string' &&
    id.length >= 1 &&
    id.length <= BLUEPRINT_CONSTRAINTS.ID_MAX_LEN &&
    BLUEPRINT_CONSTRAINTS.ID_REGEX.test(id)
  );
}

export interface ResidentRegistrationInput {
  tenantId: string;
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  street: string;
  houseNumber: string;
  photoUrl?: string;
  commPush: boolean;
  commEmail: boolean;
  commWhatsapp: boolean;
  lgpdConsent: boolean;
}

export function validateResidentRegistrationInput(
  input: ResidentRegistrationInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade (tenantId) inválido.');
  }
  if (!isValidResourceId(input.userId)) {
    errors.push('Identificador do usuário (userId) inválido.');
  }

  const fullName = input.fullName.trim();
  if (
    fullName.length < BLUEPRINT_CONSTRAINTS.NAME_MIN_LEN ||
    fullName.length > BLUEPRINT_CONSTRAINTS.NAME_MAX_LEN
  ) {
    errors.push('Informe seu nome completo (entre 2 e 120 caracteres).');
  }

  const email = input.email.trim();
  if (
    email.length < BLUEPRINT_CONSTRAINTS.EMAIL_MIN_LEN ||
    email.length > BLUEPRINT_CONSTRAINTS.EMAIL_MAX_LEN ||
    !email.includes('@')
  ) {
    errors.push('Informe um e-mail válido.');
  }

  const phone = input.phone.trim();
  if (
    phone.length < BLUEPRINT_CONSTRAINTS.PHONE_MIN_LEN ||
    phone.length > BLUEPRINT_CONSTRAINTS.PHONE_MAX_LEN
  ) {
    errors.push('Informe um celular válido com DDD (entre 8 e 32 caracteres).');
  }

  const street = input.street.trim();
  if (
    street.length < BLUEPRINT_CONSTRAINTS.STREET_MIN_LEN ||
    street.length > BLUEPRINT_CONSTRAINTS.STREET_MAX_LEN
  ) {
    errors.push('Informe a quadra da residência.');
  }

  const houseNumber = input.houseNumber.trim();
  if (
    houseNumber.length < BLUEPRINT_CONSTRAINTS.HOUSE_NUMBER_MIN_LEN ||
    houseNumber.length > BLUEPRINT_CONSTRAINTS.HOUSE_NUMBER_MAX_LEN
  ) {
    errors.push('Informe o lote da residência (até 24 caracteres).');
  }

  if (
    input.photoUrl !== undefined &&
    input.photoUrl.trim().length > BLUEPRINT_CONSTRAINTS.PHOTO_URL_MAX_LEN
  ) {
    errors.push('A URL da foto opcional deve ter no máximo 500 caracteres.');
  }

  if (input.lgpdConsent !== true) {
    errors.push('É obrigatório aceitar o termo de consentimento LGPD para concluir o cadastro.');
  }

  return { valid: errors.length === 0, errors };
}

export function validateEventConfirmationInput(input: {
  tenantId: string;
  eventId: string;
  userId: string;
  displayName?: string;
  adultsCount: number;
  childrenCount: number;
  guestsCount: number;
  notes?: string;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.tenantId)) {
    errors.push('tenantId inválido.');
  }
  if (!isValidResourceId(input.eventId)) {
    errors.push('eventId inválido.');
  }
  if (!isValidResourceId(input.userId)) {
    errors.push('userId inválido.');
  }
  if (!Number.isInteger(input.adultsCount) || input.adultsCount < 1 || input.adultsCount > BLUEPRINT_CONSTRAINTS.MAX_RSVP_PER_CATEGORY) {
    errors.push('Quantidade de adultos deve ser um inteiro entre 1 e 20.');
  }
  if (!Number.isInteger(input.childrenCount) || input.childrenCount < 0 || input.childrenCount > BLUEPRINT_CONSTRAINTS.MAX_RSVP_PER_CATEGORY) {
    errors.push('Quantidade de crianças deve ser um inteiro entre 0 e 20.');
  }
  if (!Number.isInteger(input.guestsCount) || input.guestsCount < 0 || input.guestsCount > BLUEPRINT_CONSTRAINTS.MAX_RSVP_PER_CATEGORY) {
    errors.push('Quantidade de convidados deve ser um inteiro entre 0 e 20.');
  }
  if (input.displayName !== undefined && input.displayName.trim().length > BLUEPRINT_CONSTRAINTS.NAME_MAX_LEN) {
    errors.push('O nome de exibição do participante deve ter no máximo 120 caracteres.');
  }
  if (input.notes !== undefined && input.notes.trim().length > 300) {
    errors.push('As observações operacionais da confirmação devem ter no máximo 300 caracteres.');
  }
  return { valid: errors.length === 0, errors };
}

export interface EventUpsertInput {
  eventId: string;
  tenantId: string;
  title: string;
  description: string;
  category: string;
  location: string;
  startDate: string;
  endDate: string;
  timeRange: string;
  coverImage?: string;
  estimatedAudience: number;
  audienceClassification: string;
  regulationSummary?: string;
  attractions: string[];
  foodPartnersIds: string[];
  sponsorIds: string[];
  visibility: 'residents_only' | 'public_summary';
  status: EventStatus;
  passEditionYear?: number;
  passCountsForEdition?: boolean;
  passStampImageUrl?: string;
  passStampSubtitle?: string;
  passCheckinEnabled?: boolean;
  passCheckinWindowStart?: string;
  passCheckinWindowEnd?: string;
}

export function validateEventInput(input: EventUpsertInput): { valid: boolean; errors: string[] } {
  const errors: string[] = [];

  if (!isValidResourceId(input.eventId) || input.eventId.length < 3) {
    errors.push('Identificador do evento (eventId) inválido (use letras, números e hífens).');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade (tenantId) inválido.');
  }

  const title = input.title.trim();
  if (title.length < 3 || title.length > BLUEPRINT_CONSTRAINTS.TITLE_MAX_LEN) {
    errors.push('O título do evento deve ter entre 3 e 140 caracteres.');
  }

  const description = input.description.trim();
  if (description.length < 10 || description.length > BLUEPRINT_CONSTRAINTS.DESCRIPTION_MAX_LEN) {
    errors.push('A descrição do evento deve ter entre 10 e 2000 caracteres.');
  }

  const category = input.category.trim();
  if (category.length < 2 || category.length > 60) {
    errors.push('A categoria do evento deve ter entre 2 e 60 caracteres.');
  }

  const location = input.location.trim();
  if (location.length < 2 || location.length > 140) {
    errors.push('O local do evento deve ter entre 2 e 140 caracteres.');
  }

  if (input.startDate.trim().length < 10 || input.endDate.trim().length < 10) {
    errors.push('Informe as datas de início e término no formato YYYY-MM-DD.');
  } else if (input.endDate < input.startDate) {
    errors.push('A data de término não pode ser anterior à data de início.');
  }

  const timeRange = input.timeRange.trim();
  if (timeRange.length < 3 || timeRange.length > 60) {
    errors.push('Informe o horário do evento (entre 3 e 60 caracteres).');
  }

  if (
    !Number.isInteger(input.estimatedAudience) ||
    input.estimatedAudience < 0 ||
    input.estimatedAudience > 5000
  ) {
    errors.push('O público estimado deve ser um número inteiro entre 0 e 5000.');
  }

  const audienceClassification = input.audienceClassification.trim();
  if (audienceClassification.length < 2 || audienceClassification.length > 120) {
    errors.push('Informe a classificação indicativa (entre 2 e 120 caracteres).');
  }

  if (input.coverImage && input.coverImage.trim().length > 500) {
    errors.push('A URL da imagem de capa deve ter no máximo 500 caracteres.');
  }

  if (input.regulationSummary && input.regulationSummary.trim().length > 1200) {
    errors.push('O resumo do regulamento deve ter no máximo 1200 caracteres.');
  }

  if (input.attractions.length > 15) {
    errors.push('Cadastre no máximo 15 atrações por evento.');
  }
  if (input.foodPartnersIds.length > 20) {
    errors.push('Vincule no máximo 20 parceiros gastronômicos por evento.');
  }
  if (input.sponsorIds.length > 20) {
    errors.push('Vincule no máximo 20 patrocinadores por evento.');
  }
  if (
    input.passEditionYear !== undefined &&
    (!Number.isInteger(input.passEditionYear) ||
      input.passEditionYear < 2025 ||
      input.passEditionYear > 2099)
  ) {
    errors.push('O ano da edição do Chácara Pass deve estar entre 2025 e 2099.');
  }
  if (input.passStampImageUrl && input.passStampImageUrl.length > 400000) {
    errors.push('A imagem do carimbo do Chácara Pass excede o tamanho máximo permitido.');
  }
  if (input.passStampSubtitle && input.passStampSubtitle.trim().length > 80) {
    errors.push('O subtítulo do carimbo deve ter no máximo 80 caracteres.');
  }

  return { valid: errors.length === 0, errors };
}

export interface EventScheduleInput {
  scheduleId: string;
  tenantId: string;
  eventId: string;
  timeSlot: string;
  title: string;
  location: string;
  notes?: string;
}

export function validateEventScheduleInput(
  input: EventScheduleInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.scheduleId) || input.scheduleId.length < 3) {
    errors.push('Identificador do horário (scheduleId) inválido.');
  }
  if (!isValidResourceId(input.eventId) || input.eventId.length < 3) {
    errors.push('Identificador do evento inválido.');
  }
  if (input.timeSlot.trim().length < 3 || input.timeSlot.trim().length > 40) {
    errors.push('Informe o horário da atividade (ex: 18h30 às 20h00).');
  }
  if (input.title.trim().length < 3 || input.title.trim().length > 140) {
    errors.push('O título da atividade deve ter entre 3 e 140 caracteres.');
  }
  if (input.location.trim().length < 2 || input.location.trim().length > 120) {
    errors.push('O local da atividade deve ter entre 2 e 120 caracteres.');
  }
  if (input.notes && input.notes.trim().length > 400) {
    errors.push('As observações devem ter no máximo 400 caracteres.');
  }
  return { valid: errors.length === 0, errors };
}

export interface SuggestionInput {
  suggestionId: string;
  tenantId: string;
  userId: string;
  authorDisplayName?: string;
  category: string;
  message: string;
}

export function validateSuggestionInput(
  input: SuggestionInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.suggestionId) || input.suggestionId.length < 3) {
    errors.push('Identificador da sugestão inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade inválido.');
  }
  if (!isValidResourceId(input.userId)) {
    errors.push('Identificador do usuário inválido.');
  }
  if (
    input.authorDisplayName !== undefined &&
    input.authorDisplayName.trim().length > BLUEPRINT_CONSTRAINTS.NAME_MAX_LEN
  ) {
    errors.push('O nome de exibição do autor deve ter no máximo 120 caracteres.');
  }
  const category = input.category.trim();
  if (category.length < 2 || category.length > 60) {
    errors.push('Selecione um tema válido (entre 2 e 60 caracteres).');
  }
  const message = input.message.trim();
  if (message.length < 5 || message.length > 1000) {
    errors.push('A mensagem da sugestão deve ter entre 5 e 1000 caracteres.');
  }
  return { valid: errors.length === 0, errors };
}

export interface SuggestionReplyInput {
  suggestionId: string;
  tenantId: string;
  status: SuggestionStatus;
  adminReply?: string;
  repliedByName?: string;
}

export function validateSuggestionReplyInput(
  input: SuggestionReplyInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.suggestionId) || input.suggestionId.length < 3) {
    errors.push('Identificador da sugestão inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade inválido.');
  }
  if (!['submitted', 'in_review', 'answered', 'archived'].includes(input.status)) {
    errors.push('Status de atendimento da sugestão inválido.');
  }
  const reply = (input.adminReply || '').trim();
  if (reply.length > 1000) {
    errors.push('A resposta oficial deve ter no máximo 1000 caracteres.');
  }
  if (input.status === 'answered' && reply.length < 3) {
    errors.push('Informe uma resposta oficial (mínimo 3 caracteres) para marcar como Respondida.');
  }
  if (
    input.repliedByName !== undefined &&
    input.repliedByName.trim().length > BLUEPRINT_CONSTRAINTS.NAME_MAX_LEN
  ) {
    errors.push('O nome do responsável pela resposta deve ter no máximo 120 caracteres.');
  }
  return { valid: errors.length === 0, errors };
}

export function validateResidentPreferenceInput(input: {
  userId: string;
  tenantId: string;
  favoriteEventIds: string[];
  favoritePartnerIds: string[];
  readAnnouncementIds: string[];
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.userId)) {
    errors.push('Identificador do morador inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade inválido.');
  }
  if (input.favoriteEventIds.length > 30) {
    errors.push('Limite máximo de 30 eventos favoritos atingido.');
  }
  if (input.favoritePartnerIds.length > 30) {
    errors.push('Limite máximo de 30 parceiros gastronômicos favoritos atingido.');
  }
  if (input.readAnnouncementIds.length > 50) {
    errors.push('Limite máximo de 50 comunicados marcados como lidos atingido.');
  }
  return { valid: errors.length === 0, errors };
}

export interface AnnouncementUpsertInput {
  announcementId: string;
  tenantId: string;
  title: string;
  body: string;
  category: string;
  priority: AnnouncementPriority;
  channels: AnnouncementChannel[];
  expiresAt?: string;
  status: AnnouncementStatus;
}

export function validateAnnouncementInput(
  input: AnnouncementUpsertInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.announcementId) || input.announcementId.length < 3) {
    errors.push('Identificador do comunicado inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade inválido.');
  }
  const title = input.title.trim();
  if (title.length < 3 || title.length > BLUEPRINT_CONSTRAINTS.TITLE_MAX_LEN) {
    errors.push('O título do comunicado deve ter entre 3 e 140 caracteres.');
  }
  const body = input.body.trim();
  if (body.length < 5 || body.length > BLUEPRINT_CONSTRAINTS.DESCRIPTION_MAX_LEN) {
    errors.push('O texto do comunicado deve ter entre 5 e 2000 caracteres.');
  }
  const category = input.category.trim();
  if (category.length < 2 || category.length > 60) {
    errors.push('Informe a categoria do comunicado (entre 2 e 60 caracteres).');
  }
  if (!['normal', 'high', 'urgent'].includes(input.priority)) {
    errors.push('Prioridade do comunicado inválida.');
  }
  if (!['draft', 'published', 'expired'].includes(input.status)) {
    errors.push('Status do comunicado inválido.');
  }
  if (input.channels.length === 0 || input.channels.length > 4) {
    errors.push('Selecione entre 1 e 4 canais de distribuição.');
  }
  if (input.expiresAt && input.expiresAt.trim().length > 40) {
    errors.push('Data de validade inválida.');
  }
  return { valid: errors.length === 0, errors };
}

export interface NotificationSubscriptionInput {
  userId: string;
  tenantId: string;
  platform: NotificationPlatform;
  permissionStatus: NotificationPermissionState;
  enabled: boolean;
  topics: NotificationTopic[];
  deviceLabel: string;
  pushEndpoint?: string;
  pushP256dh?: string;
  pushAuth?: string;
  tokenStatus?: NotificationTokenStatus;
  lastDispatchError?: string;
}

export function validateNotificationSubscriptionInput(
  input: NotificationSubscriptionInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.userId)) {
    errors.push('Identificador do morador inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade inválido.');
  }
  if (!['web_pwa', 'ios_pwa', 'android_capacitor'].includes(input.platform)) {
    errors.push('Plataforma de notificação inválida.');
  }
  if (!['granted', 'denied', 'default', 'unsupported'].includes(input.permissionStatus)) {
    errors.push('Status de permissão inválido.');
  }
  if (input.topics.length > 6) {
    errors.push('Selecione no máximo 6 tópicos de notificação.');
  }
  const label = input.deviceLabel.trim();
  if (label.length < 2 || label.length > 80) {
    errors.push('Identificação do dispositivo deve ter entre 2 e 80 caracteres.');
  }
  if (input.pushEndpoint && (!input.pushEndpoint.startsWith('https://') || input.pushEndpoint.length > 600)) {
    errors.push('Endpoint Web Push inválido (deve usar HTTPS e ter no máximo 600 caracteres).');
  }
  if (input.pushP256dh && input.pushP256dh.length > 200) {
    errors.push('Chave pública p256dh inválida.');
  }
  if (input.pushAuth && input.pushAuth.length > 100) {
    errors.push('Chave auth da assinatura Push inválida.');
  }
  if (input.tokenStatus && !['active', 'invalid', 'missing'].includes(input.tokenStatus)) {
    errors.push('Status do token Push inválido.');
  }
  return { valid: errors.length === 0, errors };
}

export interface FoodPartnerUpsertInput {
  partnerId: string;
  tenantId: string;
  name: string;
  category: FoodPartnerCategory;
  description: string;
  coverImage?: string;
  servingToday: boolean;
  scheduleSummary?: string;
  hours?: string;
  whatsapp?: string;
  instagram?: string;
  hasVegetarian: boolean;
  hasVegan: boolean;
  glutenInfo?: string;
  lactoseInfo?: string;
  allergenDisclaimer: string;
  eventIds: string[];
  status: 'active' | 'inactive';
}

export function validateFoodPartnerInput(
  input: FoodPartnerUpsertInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.partnerId) || input.partnerId.length < 3) {
    errors.push('Identificador do estabelecimento (partnerId) inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade (tenantId) inválido.');
  }
  const name = input.name.trim();
  if (name.length < 2 || name.length > 120) {
    errors.push('O nome do estabelecimento deve ter entre 2 e 120 caracteres.');
  }
  if (
    !['food_truck', 'restaurant', 'burger', 'pizzeria', 'cafe', 'confectionery', 'other'].includes(
      input.category,
    )
  ) {
    errors.push('Selecione uma categoria gastronômica válida.');
  }
  const description = input.description.trim();
  if (description.length < 5 || description.length > 1000) {
    errors.push('A descrição do estabelecimento deve ter entre 5 e 1000 caracteres.');
  }
  const disclaimer = input.allergenDisclaimer.trim();
  if (disclaimer.length < 5 || disclaimer.length > 500) {
    errors.push(
      'A declaração de ingredientes e alergênicos é obrigatória (entre 5 e 500 caracteres — Seção 10).',
    );
  }
  if (input.coverImage && input.coverImage.trim().length > 500) {
    errors.push('A URL da imagem de capa deve ter no máximo 500 caracteres.');
  }
  if (input.scheduleSummary && input.scheduleSummary.trim().length > 160) {
    errors.push('O resumo da agenda deve ter no máximo 160 caracteres.');
  }
  if (input.hours && input.hours.trim().length > 80) {
    errors.push('O horário de atendimento deve ter no máximo 80 caracteres.');
  }
  if (input.whatsapp && input.whatsapp.trim().length > 40) {
    errors.push('O WhatsApp do estabelecimento deve ter no máximo 40 caracteres.');
  }
  if (input.instagram && input.instagram.trim().length > 80) {
    errors.push('O Instagram do estabelecimento deve ter no máximo 80 caracteres.');
  }
  if (input.glutenInfo && input.glutenInfo.trim().length > 240) {
    errors.push('A informação sobre glúten deve ter no máximo 240 caracteres.');
  }
  if (input.lactoseInfo && input.lactoseInfo.trim().length > 240) {
    errors.push('A informação sobre lactose deve ter no máximo 240 caracteres.');
  }
  if (input.eventIds.length > 20) {
    errors.push('Vincule no máximo 20 eventos por estabelecimento.');
  }
  if (!['active', 'inactive'].includes(input.status)) {
    errors.push('Status do estabelecimento inválido.');
  }
  return { valid: errors.length === 0, errors };
}

export interface FoodMenuItemInput {
  itemId: string;
  tenantId: string;
  partnerId: string;
  name: string;
  category: string;
  description: string;
  priceLabel: string;
  isVegetarian: boolean;
  isVegan: boolean;
  allergenNote?: string;
  available: boolean;
}

export function validateFoodMenuItemInput(
  input: FoodMenuItemInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.itemId) || input.itemId.length < 3) {
    errors.push('Identificador do item de cardápio inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade inválido.');
  }
  if (!isValidResourceId(input.partnerId) || input.partnerId.length < 3) {
    errors.push('Identificador do estabelecimento inválido.');
  }
  const name = input.name.trim();
  if (name.length < 2 || name.length > 100) {
    errors.push('O nome do item deve ter entre 2 e 100 caracteres.');
  }
  const category = input.category.trim();
  if (category.length < 2 || category.length > 60) {
    errors.push('A categoria do item deve ter entre 2 e 60 caracteres.');
  }
  const description = input.description.trim();
  if (description.length < 3 || description.length > 400) {
    errors.push('A descrição do item deve ter entre 3 e 400 caracteres.');
  }
  const priceLabel = input.priceLabel.trim();
  if (priceLabel.length < 2 || priceLabel.length > 32) {
    errors.push('Informe o preço do item (ex: R$ 38,00).');
  }
  if (input.allergenNote && input.allergenNote.trim().length > 240) {
    errors.push('A observação de alergênicos do item deve ter no máximo 240 caracteres.');
  }
  return { valid: errors.length === 0, errors };
}

export interface FoodTruckScheduleInput {
  scheduleId: string;
  tenantId: string;
  partnerId: string;
  partnerName: string;
  date: string;
  timeRange: string;
  location: string;
  highlightDish?: string;
  notes?: string;
  status: 'confirmed' | 'cancelled';
}

export function validateFoodTruckScheduleInput(
  input: FoodTruckScheduleInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.scheduleId) || input.scheduleId.length < 3) {
    errors.push('Identificador do agendamento inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade inválido.');
  }
  if (!isValidResourceId(input.partnerId) || input.partnerId.length < 3) {
    errors.push('Selecione um food truck válido.');
  }
  const partnerName = input.partnerName.trim();
  if (partnerName.length < 2 || partnerName.length > 120) {
    errors.push('O nome do food truck deve ter entre 2 e 120 caracteres.');
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.date.trim())) {
    errors.push('Informe a data da visita no formato YYYY-MM-DD.');
  }
  const timeRange = input.timeRange.trim();
  if (timeRange.length < 3 || timeRange.length > 80) {
    errors.push('Informe o horário de atendimento (ex: 18h00 às 22h30).');
  }
  const location = input.location.trim();
  if (location.length < 2 || location.length > 140) {
    errors.push('Informe o local no bairro (ex: Praça do Coreto).');
  }
  if (input.highlightDish && input.highlightDish.trim().length > 180) {
    errors.push('O destaque do dia deve ter no máximo 180 caracteres.');
  }
  if (input.notes && input.notes.trim().length > 400) {
    errors.push('As observações devem ter no máximo 400 caracteres.');
  }
  if (!['confirmed', 'cancelled'].includes(input.status)) {
    errors.push('Status do agendamento inválido.');
  }
  return { valid: errors.length === 0, errors };
}

export interface CommunityPetInput {
  petId: string;
  tenantId: string;
  petName: string;
  species: PetSpecies;
  breed?: string;
  ownerName: string;
  ownerPhone: string;
  address: string;
  photoUrl?: string;
  notes?: string;
  status: PetStatus;
}

export function validateCommunityPetInput(
  input: CommunityPetInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.petId) || input.petId.length < 3) {
    errors.push('Identificador do pet inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade inválido.');
  }
  const petName = input.petName.trim();
  if (petName.length < 2 || petName.length > 80) {
    errors.push('Informe o nome do pet (entre 2 e 80 caracteres).');
  }
  if (!['dog', 'cat', 'other'].includes(input.species)) {
    errors.push('Selecione uma espécie válida.');
  }
  if (input.breed && input.breed.trim().length > 80) {
    errors.push('A raça deve ter no máximo 80 caracteres.');
  }
  const ownerName = input.ownerName.trim();
  if (ownerName.length < 2 || ownerName.length > 120) {
    errors.push('Informe o nome do tutor (entre 2 e 120 caracteres).');
  }
  const ownerPhone = input.ownerPhone.trim();
  if (ownerPhone.length < 8 || ownerPhone.length > 40) {
    errors.push('Informe um telefone de contato válido com DDD.');
  }
  const address = input.address.trim();
  if (address.length < 4 || address.length > 180) {
    errors.push('Informe o endereço completo no bairro (rua e número/lote).');
  }
  if (input.photoUrl && input.photoUrl.trim().length > 400000) {
    errors.push('A foto selecionada é muito grande; escolha uma imagem menor.');
  }
  if (input.notes && input.notes.trim().length > 400) {
    errors.push('As observações do pet devem ter no máximo 400 caracteres.');
  }
  if (!['active', 'lost'].includes(input.status)) {
    errors.push('Status do pet inválido.');
  }
  return { valid: errors.length === 0, errors };
}

export interface SponsorUpsertInput {
  sponsorId: string;
  tenantId: string;
  companyName: string;
  tier: SponsorTier;
  category?: string;
  description: string;
  residentBenefit?: string;
  contactPhone?: string;
  whatsapp?: string;
  instagram?: string;
  websiteUrl?: string;
  logoUrl?: string;
  promotionalImageUrl?: string;
  validFrom?: string;
  validUntil?: string;
  displayOrder?: number;
  eventIds: string[];
  tvImpressionsCount?: number;
  appViewsCount?: number;
  status: SponsorStatus;
}

export function validateSponsorInput(
  input: SponsorUpsertInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.sponsorId) || input.sponsorId.length < 3) {
    errors.push('Identificador do patrocinador inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade (tenantId) inválido.');
  }
  const companyName = input.companyName.trim();
  if (companyName.length < 2 || companyName.length > 120) {
    errors.push('O nome da empresa patrocinadora deve ter entre 2 e 120 caracteres.');
  }
  if (!['master', 'official', 'gold', 'supporter', 'institutional'].includes(input.tier)) {
    errors.push('Selecione uma categoria de patrocínio válida (Oficial ou Master).');
  }
  if (input.category && (input.category.trim().length < 2 || input.category.trim().length > 80)) {
    errors.push('O segmento deve ter entre 2 e 80 caracteres.');
  }
  const description = input.description.trim();
  if (description.length < 5 || description.length > 800) {
    errors.push('A descrição institucional deve ter entre 5 e 800 caracteres.');
  }
  if (input.residentBenefit && input.residentBenefit.trim().length > 400) {
    errors.push('O benefício opcional deve ter no máximo 400 caracteres.');
  }
  if (input.contactPhone && input.contactPhone.trim().length > 40) {
    errors.push('O telefone de contato deve ter no máximo 40 caracteres.');
  }
  if (input.whatsapp && input.whatsapp.trim().length > 40) {
    errors.push('O WhatsApp deve ter no máximo 40 caracteres.');
  }
  if (input.instagram && input.instagram.trim().length > 80) {
    errors.push('O Instagram deve ter no máximo 80 caracteres.');
  }
  if (input.websiteUrl && input.websiteUrl.trim().length > 300) {
    errors.push('O endereço do site deve ter no máximo 300 caracteres.');
  }
  if (input.logoUrl && input.logoUrl.trim().length > 350000) {
    errors.push('O arquivo ou URL do logotipo excede o tamanho máximo permitido.');
  }
  if (input.promotionalImageUrl && input.promotionalImageUrl.trim().length > 350000) {
    errors.push('O arquivo ou URL da imagem promocional excede o tamanho máximo permitido.');
  }
  if (input.validFrom && input.validFrom.trim().length > 40) {
    errors.push('A data inicial do período de divulgação deve ter no máximo 40 caracteres.');
  }
  if (input.validUntil && input.validUntil.trim().length > 40) {
    errors.push('A data final do período de divulgação deve ter no máximo 40 caracteres.');
  }
  if (
    input.displayOrder !== undefined &&
    (!Number.isInteger(input.displayOrder) || input.displayOrder < 0 || input.displayOrder > 999)
  ) {
    errors.push('A ordem de exibição deve ser um número inteiro entre 0 e 999.');
  }
  if (input.eventIds.length > 20) {
    errors.push('Vincule no máximo 20 eventos por patrocinador.');
  }
  if (
    input.tvImpressionsCount !== undefined &&
    (!Number.isInteger(input.tvImpressionsCount) ||
      input.tvImpressionsCount < 0 ||
      input.tvImpressionsCount > 10000000)
  ) {
    errors.push('O total de impressões deve ser um inteiro entre 0 e 10.000.000.');
  }
  if (
    input.appViewsCount !== undefined &&
    (!Number.isInteger(input.appViewsCount) ||
      input.appViewsCount < 0 ||
      input.appViewsCount > 10000000)
  ) {
    errors.push('O total de visualizações no aplicativo deve ser um inteiro entre 0 e 10.000.000.');
  }
  if (!['active', 'inactive', 'expired', 'paused'].includes(input.status)) {
    errors.push('Status do patrocinador inválido (use Ativo ou Inativo).');
  }
  return { valid: errors.length === 0, errors };
}

export interface SponsorCampaignInput {
  campaignId: string;
  tenantId: string;
  sponsorId: string;
  title: string;
  benefitHeadline: string;
  benefitDetails?: string;
  validFrom?: string;
  validUntil?: string;
  placement: SponsorCampaignPlacement;
  impressionsCount: number;
  appClicksCount: number;
  status: SponsorCampaignStatus;
}

export function validateSponsorCampaignInput(
  input: SponsorCampaignInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.campaignId) || input.campaignId.length < 3) {
    errors.push('Identificador da campanha inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade inválido.');
  }
  if (!isValidResourceId(input.sponsorId) || input.sponsorId.length < 3) {
    errors.push('Identificador do patrocinador inválido.');
  }
  const title = input.title.trim();
  if (title.length < 3 || title.length > 120) {
    errors.push('O título da campanha deve ter entre 3 e 120 caracteres.');
  }
  const headline = input.benefitHeadline.trim();
  if (headline.length < 3 || headline.length > 200) {
    errors.push('A chamada do benefício deve ter entre 3 e 200 caracteres.');
  }
  if (input.benefitDetails && input.benefitDetails.trim().length > 600) {
    errors.push('Os detalhes da campanha devem ter no máximo 600 caracteres.');
  }
  if (!['resident_home', 'event_highlight', 'benefits_club'].includes(input.placement)) {
    errors.push('Posicionamento da campanha inválido.');
  }
  if (
    !Number.isInteger(input.impressionsCount) ||
    input.impressionsCount < 0 ||
    input.impressionsCount > 10000000
  ) {
    errors.push('As impressões da campanha devem ser um número inteiro não negativo.');
  }
  if (
    !Number.isInteger(input.appClicksCount) ||
    input.appClicksCount < 0 ||
    input.appClicksCount > 10000000
  ) {
    errors.push('Os cliques/interações da campanha devem ser um número inteiro não negativo.');
  }
  if (!['active', 'paused', 'ended'].includes(input.status)) {
    errors.push('Status da campanha inválido.');
  }
  return { valid: errors.length === 0, errors };
}

export function canAccessAdminEnvironment(role: UserRole): boolean {
  return [
    UserRole.SUPER_ADMIN_MODTRAX,
    UserRole.COMMUNITY_ADMIN,
    UserRole.FOOD_PARTNER,
    UserRole.EVENT_COMMITTEE_MANAGER,
    UserRole.EVENT_ORGANIZER,
    UserRole.COMMUNICATION_MANAGER,
    UserRole.DIGITAL_MEDIA_MANAGER,
    UserRole.FINANCIAL_MANAGER,
  ].includes(role);
}

export function canApproveResidents(role: UserRole): boolean {
  // Seção 20: Separação entre Administração Oficial e Comissão de Eventos
  return [UserRole.SUPER_ADMIN_MODTRAX, UserRole.COMMUNITY_ADMIN].includes(role);
}

export function canManageEvents(role: UserRole): boolean {
  // Seção 9 e 20: Administração Oficial + Comissão Organizadora de Eventos
  return [
    UserRole.SUPER_ADMIN_MODTRAX,
    UserRole.COMMUNITY_ADMIN,
    UserRole.EVENT_COMMITTEE_MANAGER,
    UserRole.EVENT_ORGANIZER,
  ].includes(role);
}

export function canManageGastronomy(role: UserRole): boolean {
  // Seção 10 e 20: Administração Oficial, Comissão de Eventos e Parceiro Gastronômico (próprio cardápio)
  return [
    UserRole.SUPER_ADMIN_MODTRAX,
    UserRole.COMMUNITY_ADMIN,
    UserRole.EVENT_COMMITTEE_MANAGER,
    UserRole.EVENT_ORGANIZER,
    UserRole.FOOD_PARTNER,
  ].includes(role);
}

export function canManageSponsors(role: UserRole): boolean {
  // Seção 14 e 20: Administração Oficial e Comissão de Eventos gerenciam patrocinadores e campanhas
  return [
    UserRole.SUPER_ADMIN_MODTRAX,
    UserRole.COMMUNITY_ADMIN,
    UserRole.EVENT_COMMITTEE_MANAGER,
    UserRole.EVENT_ORGANIZER,
  ].includes(role);
}

export function canManageCommunications(role: UserRole): boolean {
  // Seção 13 e 20: Administração Oficial + Gestor de Comunicação
  return [
    UserRole.SUPER_ADMIN_MODTRAX,
    UserRole.COMMUNITY_ADMIN,
    UserRole.COMMUNICATION_MANAGER,
  ].includes(role);
}

export function canManageParticipation(role: UserRole): boolean {
  // Seção 15 e 20: Administração Oficial, Comissão de Eventos e Gestor de Comunicação atendem participação/sugestões
  return [
    UserRole.SUPER_ADMIN_MODTRAX,
    UserRole.COMMUNITY_ADMIN,
    UserRole.EVENT_COMMITTEE_MANAGER,
    UserRole.EVENT_ORGANIZER,
    UserRole.COMMUNICATION_MANAGER,
  ].includes(role);
}

export function canManageChacaraPass(role: UserRole): boolean {
  // Chácara Pass Digital: controle exclusivo do Gestor Geral / Super Admin
  return [UserRole.SUPER_ADMIN_MODTRAX, UserRole.COMMUNITY_ADMIN].includes(role);
}

export function canDeviceAccessResidentPII(role: UserRole): boolean {
  // Invariante Crítica Seção 22: Somente Administração Oficial acessa PII de moradores
  if (role === UserRole.DIGITAL_SIGNAGE_DEVICE) {
    return false;
  }
  return [UserRole.SUPER_ADMIN_MODTRAX, UserRole.COMMUNITY_ADMIN].includes(role);
}

// ============================================================================
// 11. CHÁCARA PASS DIGITAL (CICLO C09 — PASSAPORTE DE PARTICIPAÇÃO)
// ============================================================================

export type PassQrMode = 'static' | 'dynamic_totp';
export type PassEditionStatus = 'draft' | 'active' | 'archived';
export type PassCheckinStatus = 'valid' | 'revoked_by_admin';
export type PassCheckinSource = 'qr_app' | 'qr_native_camera' | 'manual_admin';
export type PassRewardStatus = 'active' | 'paused' | 'ended';
export type PassRedemptionStatus = 'unlocked_requested' | 'redeemed' | 'cancelled';

export type PassAuditAction =
  | 'qr_generated'
  | 'qr_regenerated'
  | 'qr_revoked'
  | 'qr_toggled'
  | 'window_updated'
  | 'manual_checkin_added'
  | 'manual_checkin_revoked'
  | 'manual_checkin_restored'
  | 'reward_redeemed'
  | 'reward_delivery_recorded'
  | 'edition_updated'
  | 'edition_official_events_updated';

export const PASS_AUDIT_ACTION_LABELS: Record<PassAuditAction, string> = {
  qr_generated: 'QR Code gerado',
  qr_regenerated: 'QR Code regenerado',
  qr_revoked: 'QR Code revogado',
  qr_toggled: 'Check-in ativado/desativado',
  window_updated: 'Janela de validação atualizada',
  manual_checkin_added: 'Check-in manual registrado',
  manual_checkin_revoked: 'Check-in anulado pelo Gestor',
  manual_checkin_restored: 'Check-in restaurado pelo Gestor',
  reward_redeemed: 'Entrega de recompensa confirmada',
  reward_delivery_recorded: 'Entrega de recompensa final registrada',
  edition_updated: 'Edição anual atualizada',
  edition_official_events_updated: 'Eventos oficiais da edição alterados',
};

export const PASS_CHECKIN_SOURCE_LABELS: Record<PassCheckinSource, string> = {
  qr_app: 'Scanner no App',
  qr_native_camera: 'Câmera Nativa',
  manual_admin: 'Ajuste Manual (Auditado)',
};

export const PASS_REDEMPTION_STATUS_LABELS: Record<PassRedemptionStatus, string> = {
  unlocked_requested: 'Aguardando confirmação',
  redeemed: 'Resgatado',
  cancelled: 'Cancelado',
};

export const CHACARA_PASS_STAMP_PRESETS = {
  carnaval: '/src/assets/images/stamp_carnaval_chacara_1796685687012.jpg',
  stPatricks: '/src/assets/images/stamp_stpatricks_chacara_1796685688749.jpg',
  festaJunina: '/src/assets/images/stamp_junina_chacara_1796685687706.jpg',
  piquete: '/src/assets/images/stamp_piquete_chacara_1796685689490.jpg',
  halloween: '/src/assets/images/stamp_halloween_chacara_1796685690735.jpg',
  natal: '/src/assets/images/stamp_natal_chacara_1796685689836.jpg',
} as const;

export const EDITION_2027_OFFICIAL_TEMPLATES = [
  {
    eventId: 'evt-2027-carnaval-chacara',
    title: 'Carnaval da Chácara',
    category: 'Celebração Comunitária',
    startDate: '2027-02-06',
    endDate: '2027-02-06',
    timeRange: '16h00 às 22h30',
    location: 'Praça do Coreto & Gramado Central',
    description:
      'Abertura oficial do calendário 2027 com matinê infantil, marchinhas acústicas, banda comunitária e food trucks convidados.',
    stampImageUrl: CHACARA_PASS_STAMP_PRESETS.carnaval,
    stampSubtitle: 'Fev 2027 · Folia no Bosque',
  },
  {
    eventId: 'evt-2027-saint-patricks-day',
    title: 'Saint Patrick’s Day',
    category: 'Convivência & Música',
    startDate: '2027-03-20',
    endDate: '2027-03-20',
    timeRange: '17h00 às 23h00',
    location: 'Alameda das Nascentes & Deck Central',
    description:
      'Encontro temático ao entardecer com música folk acústica, gastronomia artesanal e convivência entre vizinhos.',
    stampImageUrl: CHACARA_PASS_STAMP_PRESETS.stPatricks,
    stampSubtitle: 'Mar 2027 · Encontro Verde',
  },
  {
    eventId: 'evt-2027-festa-junina',
    title: 'Festa Junina',
    category: 'Tradição & Família',
    startDate: '2027-06-19',
    endDate: '2027-06-19',
    timeRange: '16h00 às 23h00',
    location: 'Gramado Central & Espaço Fogueira',
    description:
      'Arraiá oficial da Chácara das Nascentes com quadrilha comunitária, brincadeiras típicas para as crianças e quitutes tradicionais.',
    stampImageUrl: CHACARA_PASS_STAMP_PRESETS.festaJunina,
    stampSubtitle: 'Jun 2027 · Arraiá das Nascentes',
  },
  {
    eventId: 'evt-2027-piquete-do-chacara',
    title: 'Piquete do Chácara',
    category: 'Tradição & Gastronomia',
    startDate: '2027-09-18',
    endDate: '2027-09-18',
    timeRange: '11h30 às 21h00',
    location: 'Bosque das Araucárias',
    description:
      'Celebração farroupilha com fogo de chão, roda de chimarrão, música regional ao vivo e integração entre as famílias do bairro.',
    stampImageUrl: CHACARA_PASS_STAMP_PRESETS.piquete,
    stampSubtitle: 'Set 2027 · Fogo de Chão',
  },
  {
    eventId: 'evt-2027-halloween',
    title: 'Halloween',
    category: 'Infantil & Noturno',
    startDate: '2027-10-30',
    endDate: '2027-10-30',
    timeRange: '17h30 às 22h30',
    location: 'Alamedas & Praça do Coreto',
    description:
      'Circuito de doces ou travessuras pelas alamedas, desfile criativo de fantasias e estação gastronômica temática.',
    stampImageUrl: CHACARA_PASS_STAMP_PRESETS.halloween,
    stampSubtitle: 'Out 2027 · Noite Encantada',
  },
  {
    eventId: 'evt-2027-natal-encantado',
    title: 'Natal Encantado',
    category: 'Grande Encerramento',
    startDate: '2027-12-18',
    endDate: '2027-12-18',
    timeRange: '18h00 às 23h30',
    location: 'Praça do Coreto & Alameda das Águas',
    description:
      'Grande encerramento da Edição 2027 com iluminação especial, orquestra acústica, chegada do Papai Noel e entrega dos benefícios do Chácara Pass.',
    stampImageUrl: CHACARA_PASS_STAMP_PRESETS.natal,
    stampSubtitle: 'Dez 2027 · Grande Final',
  },
] as const;

export interface EventPassQrConfig {
  configId: 'qr';
  tenantId: string;
  eventId: string;
  activeToken: string;
  tokenVersion: number;
  checkinEnabled: boolean;
  revoked: boolean;
  windowStartIso: string;
  windowEndIso: string;
  qrMode: PassQrMode;
  rotationIntervalSeconds: number;
  updatedBy: string;
  updatedAtIso?: string;
  isDemoData?: boolean;
}

export interface PassEdition {
  editionId: string;
  tenantId: string;
  editionYear: number;
  title: string;
  coverSubtitle?: string;
  regulationText: string;
  finalRewardHighlight?: string;
  officialEventIds?: string[];
  status: PassEditionStatus;
  updatedBy: string;
  updatedAtIso?: string;
  isDemoData?: boolean;
}

export interface PassCheckin {
  checkinId: string;
  tenantId: string;
  eventId: string;
  editionYear: number;
  userId: string;
  residentDisplayName: string;
  countsForEdition: boolean;
  status: PassCheckinStatus;
  source: PassCheckinSource;
  qrTokenVersion: number;
  manualAdjustmentReason?: string;
  adjustedByAdminId?: string;
  checkedInAtIso: string;
  isDemoData?: boolean;
}

export interface PassReward {
  rewardId: string;
  tenantId: string;
  editionYear: number;
  name: string;
  description: string;
  imageUrl?: string;
  sponsorId?: string;
  sponsorName?: string;
  requiredStamps: number;
  eligibleEventIds: string[];
  isFinalEventBenefit: boolean;
  totalQuantity: number;
  redeemedCount: number;
  validUntil?: string;
  redemptionCriteria?: string;
  status: PassRewardStatus;
  authorId: string;
  isDemoData?: boolean;
}

export interface PassRewardRedemption {
  redemptionId: string;
  tenantId: string;
  rewardId: string;
  editionYear: number;
  userId: string;
  residentDisplayName: string;
  redemptionCode: string;
  status: PassRedemptionStatus;
  validatedByAdminId?: string;
  notes?: string;
  requestedAtIso: string;
  redeemedAtIso?: string;
  isDemoData?: boolean;
}

export interface PassAuditLog {
  logId: string;
  tenantId: string;
  eventId?: string;
  targetUserId?: string;
  action: PassAuditAction;
  reason: string;
  actorUserId: string;
  actorDisplayName: string;
  createdAtIso: string;
  isDemoData?: boolean;
}

export interface ParsedPassQrPayload {
  tenantId: string;
  eventId: string;
  token: string;
  tokenVersion: number;
}

export interface PassParticipationMetrics {
  checkinsByEvent: Array<{
    eventId: string;
    title: string;
    countsForEdition: boolean;
    validCount: number;
    revokedCount: number;
  }>;
  uniqueParticipants: number;
  activePassports: number;
  totalStampsDistributed: number;
  recurringParticipants: number;
  allOfficialEventsParticipants: number;
  officialEventsTotal: number;
  rewardsUnlockedCount: number;
  rewardsRedeemedCount: number;
}

/**
 * Monta a URL segura do QR Code do evento sem incluir qualquer PII de morador.
 */
export function buildChacaraPassQrUrl(
  origin: string,
  params: { tenantId: string; eventId: string; token: string; tokenVersion: number },
): string {
  const cleanOrigin = origin.replace(/\/+$/, '');
  const search = new URLSearchParams({
    t: params.tenantId,
    e: params.eventId,
    k: params.token,
    v: String(params.tokenVersion),
  });
  return `${cleanOrigin}/checkin?${search.toString()}`;
}

/**
 * Faz o parse seguro de uma URL ou string lida pelo scanner de QR Code.
 */
export function parseChacaraPassQrPayload(raw: string): ParsedPassQrPayload | null {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 600) {
    return null;
  }
  try {
    const url = trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? new URL(trimmed)
      : trimmed.startsWith('/checkin') || trimmed.startsWith('checkin')
        ? new URL(trimmed.startsWith('/') ? `https://chacara.local${trimmed}` : `https://chacara.local/${trimmed}`)
        : null;
    if (!url) return null;
    const tenantId = (url.searchParams.get('t') || '').trim();
    const eventId = (url.searchParams.get('e') || '').trim();
    const token = (url.searchParams.get('k') || '').trim();
    const versionRaw = Number(url.searchParams.get('v') || '1');
    if (
      !isValidResourceId(tenantId) ||
      tenantId.length < 3 ||
      !isValidResourceId(eventId) ||
      eventId.length < 3 ||
      !isValidResourceId(token) ||
      token.length < 24 ||
      !Number.isInteger(versionRaw) ||
      versionRaw < 1 ||
      versionRaw > 10000
    ) {
      return null;
    }
    return {
      tenantId,
      eventId,
      token,
      tokenVersion: versionRaw,
    };
  } catch {
    return null;
  }
}

export function validatePassEditionInput(input: {
  editionId: string;
  tenantId: string;
  editionYear: number;
  title: string;
  coverSubtitle?: string;
  regulationText: string;
  finalRewardHighlight?: string;
  status: PassEditionStatus;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.editionId) || input.editionId.length < 4 || input.editionId.length > 32) {
    errors.push('Identificador da edição inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Comunidade inválida.');
  }
  if (!Number.isInteger(input.editionYear) || input.editionYear < 2025 || input.editionYear > 2099) {
    errors.push('Informe um ano válido entre 2025 e 2099.');
  }
  if (input.title.trim().length < 3 || input.title.trim().length > 120) {
    errors.push('O título da edição deve ter entre 3 e 120 caracteres.');
  }
  if (input.coverSubtitle && input.coverSubtitle.trim().length > 200) {
    errors.push('O subtítulo da capa deve ter no máximo 200 caracteres.');
  }
  if (input.regulationText.trim().length < 10 || input.regulationText.trim().length > 4000) {
    errors.push('O regulamento da edição deve ter entre 10 e 4000 caracteres.');
  }
  if (input.finalRewardHighlight && input.finalRewardHighlight.trim().length > 300) {
    errors.push('O destaque do benefício final deve ter no máximo 300 caracteres.');
  }
  if (!['draft', 'active', 'archived'].includes(input.status)) {
    errors.push('Status da edição inválido.');
  }
  return { valid: errors.length === 0, errors };
}

export function validatePassRewardInput(input: {
  rewardId: string;
  tenantId: string;
  editionYear: number;
  name: string;
  description: string;
  imageUrl?: string;
  requiredStamps: number;
  eligibleEventIds: string[];
  totalQuantity: number;
  validUntil?: string;
  redemptionCriteria?: string;
  status: PassRewardStatus;
}): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.rewardId) || input.rewardId.length < 3) {
    errors.push('Identificador da recompensa inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Comunidade inválida.');
  }
  if (!Number.isInteger(input.editionYear) || input.editionYear < 2025 || input.editionYear > 2099) {
    errors.push('Ano da edição inválido.');
  }
  if (input.name.trim().length < 2 || input.name.trim().length > 120) {
    errors.push('O nome da recompensa deve ter entre 2 e 120 caracteres.');
  }
  if (input.description.trim().length < 5 || input.description.trim().length > 800) {
    errors.push('A descrição da recompensa deve ter entre 5 e 800 caracteres.');
  }
  if (input.imageUrl && input.imageUrl.length > 400000) {
    errors.push('A imagem da recompensa excede o limite permitido.');
  }
  if (!Number.isInteger(input.requiredStamps) || input.requiredStamps < 1 || input.requiredStamps > 50) {
    errors.push('A quantidade de carimbos necessários deve ser entre 1 e 50.');
  }
  if (input.eligibleEventIds.length > 30) {
    errors.push('Selecione no máximo 30 eventos elegíveis.');
  }
  if (!Number.isInteger(input.totalQuantity) || input.totalQuantity < 0 || input.totalQuantity > 5000) {
    errors.push('A quantidade disponível deve ser entre 0 (ilimitada) e 5000.');
  }
  if (input.validUntil && input.validUntil.trim().length > 40) {
    errors.push('A validade deve ter no máximo 40 caracteres.');
  }
  if (input.redemptionCriteria && input.redemptionCriteria.trim().length > 600) {
    errors.push('Os critérios de resgate devem ter no máximo 600 caracteres.');
  }
  if (!['active', 'paused', 'ended'].includes(input.status)) {
    errors.push('Status da recompensa inválido.');
  }
  return { valid: errors.length === 0, errors };
}

export function validateEventPassQrWindow(
  windowStartIso: string,
  windowEndIso: string,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const startMs = Date.parse(windowStartIso);
  const endMs = Date.parse(windowEndIso);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) {
    errors.push('Informe data e hora válidas para início e término da janela de validação.');
  } else if (endMs <= startMs) {
    errors.push('O término da janela de validação deve ser posterior ao início.');
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Mensagem oficial de conclusão completa da coleção anual do Chácara Pass (C14.3).
 */
export function buildPassCompletionMessage(editionYear: number): string {
  return `Parabéns! Você completou o Chácara Pass ${editionYear} e participou de todos os nossos eventos oficiais!`;
}

/**
 * Resolve o conjunto exato de eventos oficiais obrigatórios de uma edição anual.
 * Eventos extras (`passCountsForEdition === false`) nunca alteram os requisitos oficiais.
 */
export function getOfficialEventsForEdition(
  events: CommunityEvent[],
  editionYear: number,
  configuredOfficialEventIds?: string[],
): CommunityEvent[] {
  const editionNonCancelled = events.filter(
    (e) =>
      (e.passEditionYear ?? Number(e.startDate.slice(0, 4))) === editionYear &&
      e.status !== EventStatus.CANCELLED,
  );

  const configuredSet =
    Array.isArray(configuredOfficialEventIds) && configuredOfficialEventIds.length > 0
      ? new Set(configuredOfficialEventIds)
      : null;

  const official = configuredSet
    ? editionNonCancelled.filter((e) => configuredSet.has(e.eventId))
    : editionNonCancelled.filter((e) => e.passCountsForEdition !== false);

  return [...official].sort((a, b) => a.startDate.localeCompare(b.startDate));
}

export interface ResidentFullCollectionStatus {
  userId: string;
  editionYear: number;
  earnedOfficialCount: number;
  totalOfficialCount: number;
  extraStampsCount: number;
  missingEventIds: string[];
  isComplete: boolean;
  isEligibleForFinalReward: boolean;
  progressLabel: string;
  completionMessage: string | null;
  completedAtIso?: string;
}

export interface EligibleResidentRecord {
  userId: string;
  residentDisplayName: string;
  editionYear: number;
  earnedOfficialCount: number;
  totalOfficialCount: number;
  extraStampsCount: number;
  completedAtIso: string;
}

/**
 * Regra única de elegibilidade C14.3:
 * O morador só é elegível à recompensa final se tiver check-ins válidos
 * em TODOS os eventos oficiais da edição anual. Eventos extras não substituem
 * nem alteram o requisito da coleção oficial.
 */
export function evaluateResidentFullCollection(params: {
  events: CommunityEvent[];
  checkins: PassCheckin[];
  editionYear: number;
  userId: string;
  configuredOfficialEventIds?: string[];
}): ResidentFullCollectionStatus {
  const officialEvents = getOfficialEventsForEdition(
    params.events,
    params.editionYear,
    params.configuredOfficialEventIds,
  );
  const officialIds = new Set(officialEvents.map((e) => e.eventId));

  const userValidInEdition = params.checkins.filter(
    (c) =>
      c.userId === params.userId &&
      c.editionYear === params.editionYear &&
      c.status === 'valid',
  );

  const earnedOfficialByEvent = new Map<string, PassCheckin>();
  let extraStampsCount = 0;

  for (const checkin of userValidInEdition) {
    if (officialIds.has(checkin.eventId) && checkin.countsForEdition) {
      if (!earnedOfficialByEvent.has(checkin.eventId)) {
        earnedOfficialByEvent.set(checkin.eventId, checkin);
      }
    } else if (!officialIds.has(checkin.eventId)) {
      extraStampsCount += 1;
    }
  }

  const missingEventIds = officialEvents
    .filter((e) => !earnedOfficialByEvent.has(e.eventId))
    .map((e) => e.eventId);

  const earnedOfficialCount = earnedOfficialByEvent.size;
  const totalOfficialCount = officialEvents.length;
  const isComplete = totalOfficialCount > 0 && earnedOfficialCount === totalOfficialCount;

  let completedAtIso: string | undefined;
  if (isComplete) {
    const timestamps = Array.from(earnedOfficialByEvent.values())
      .map((c) => c.checkedInAtIso)
      .sort();
    completedAtIso = timestamps[timestamps.length - 1];
  }

  return {
    userId: params.userId,
    editionYear: params.editionYear,
    earnedOfficialCount,
    totalOfficialCount,
    extraStampsCount,
    missingEventIds,
    isComplete,
    isEligibleForFinalReward: isComplete,
    progressLabel: `${earnedOfficialCount} de ${totalOfficialCount} eventos`,
    completionMessage: isComplete ? buildPassCompletionMessage(params.editionYear) : null,
    completedAtIso,
  };
}

/**
 * Lista todos os moradores que completaram 100% dos eventos oficiais da edição anual.
 */
export function listFullCollectionEligibleResidents(params: {
  events: CommunityEvent[];
  checkins: PassCheckin[];
  editionYear: number;
  configuredOfficialEventIds?: string[];
}): EligibleResidentRecord[] {
  const officialEvents = getOfficialEventsForEdition(
    params.events,
    params.editionYear,
    params.configuredOfficialEventIds,
  );
  if (officialEvents.length === 0) return [];

  const displayNameByUser = new Map<string, string>();
  const uniqueUsers = new Set<string>();
  for (const c of params.checkins) {
    if (c.editionYear === params.editionYear && c.status === 'valid') {
      uniqueUsers.add(c.userId);
      if (c.residentDisplayName) {
        displayNameByUser.set(c.userId, c.residentDisplayName);
      }
    }
  }

  const eligible: EligibleResidentRecord[] = [];
  for (const userId of uniqueUsers) {
    const status = evaluateResidentFullCollection({
      events: params.events,
      checkins: params.checkins,
      editionYear: params.editionYear,
      userId,
      configuredOfficialEventIds: params.configuredOfficialEventIds,
    });
    if (status.isEligibleForFinalReward) {
      eligible.push({
        userId,
        residentDisplayName: displayNameByUser.get(userId) || userId,
        editionYear: params.editionYear,
        earnedOfficialCount: status.earnedOfficialCount,
        totalOfficialCount: status.totalOfficialCount,
        extraStampsCount: status.extraStampsCount,
        completedAtIso: status.completedAtIso || new Date().toISOString(),
      });
    }
  }

  return eligible.sort((a, b) => a.completedAtIso.localeCompare(b.completedAtIso));
}

/**
 * Gera CSV seguro dos moradores elegíveis à recompensa final (C14.3 — Zero PII sensível).
 */
export function buildEligibleResidentsCsv(
  editionYear: number,
  eligibleResidents: EligibleResidentRecord[],
  redemptions: PassRewardRedemption[],
): string {
  const escapeCsv = (val: string) => `"${String(val).replace(/"/g, '""')}"`;
  const headers = [
    'Edicao',
    'Morador',
    'Carimbos Oficiais',
    'Carimbos Extras',
    'Conclusao da Colecao',
    'Status Entrega Recompensa',
    'Codigo de Resgate',
    'Data da Entrega',
  ];
  const rows = eligibleResidents.map((res) => {
    const delivery = redemptions.find(
      (r) => r.userId === res.userId && r.editionYear === editionYear && r.status !== 'cancelled',
    );
    const statusLabel = delivery
      ? PASS_REDEMPTION_STATUS_LABELS[delivery.status]
      : 'Elegivel (Pendente de Entrega)';
    return [
      String(editionYear),
      res.residentDisplayName,
      `${res.earnedOfficialCount} de ${res.totalOfficialCount}`,
      String(res.extraStampsCount),
      res.completedAtIso,
      statusLabel,
      delivery?.redemptionCode || '-',
      delivery?.redeemedAtIso || '-',
    ]
      .map(escapeCsv)
      .join(',');
  });
  return [headers.map(escapeCsv).join(','), ...rows].join('\n');
}

/**
 * Calcula os 8 indicadores exclusivos de participação do Chácara Pass (zero financeiro).
 * Em C14.3, `rewardsUnlockedCount` reflete exclusivamente moradores que completaram
 * TODOS os eventos oficiais da edição anual.
 */
export function computePassParticipationMetrics(params: {
  events: CommunityEvent[];
  checkins: PassCheckin[];
  rewards: PassReward[];
  redemptions: PassRewardRedemption[];
  editionYear: number;
  configuredOfficialEventIds?: string[];
}): PassParticipationMetrics {
  const editionEvents = params.events.filter(
    (e) =>
      (e.passEditionYear ?? Number(e.startDate.slice(0, 4))) === params.editionYear &&
      e.status !== EventStatus.CANCELLED,
  );
  const officialEvents = getOfficialEventsForEdition(
    params.events,
    params.editionYear,
    params.configuredOfficialEventIds,
  );
  const officialEventIds = new Set(officialEvents.map((e) => e.eventId));

  const editionCheckins = params.checkins.filter((c) => c.editionYear === params.editionYear);
  const validCheckins = editionCheckins.filter((c) => c.status === 'valid');

  const checkinsByEvent = editionEvents.map((evt) => {
    const evtCheckins = editionCheckins.filter((c) => c.eventId === evt.eventId);
    return {
      eventId: evt.eventId,
      title: evt.title,
      countsForEdition: officialEventIds.has(evt.eventId),
      validCount: evtCheckins.filter((c) => c.status === 'valid').length,
      revokedCount: evtCheckins.filter((c) => c.status === 'revoked_by_admin').length,
    };
  });

  const userAllEventsMap = new Map<string, Set<string>>();
  const userOfficialEventsMap = new Map<string, Set<string>>();
  for (const c of validCheckins) {
    if (!userAllEventsMap.has(c.userId)) userAllEventsMap.set(c.userId, new Set());
    userAllEventsMap.get(c.userId)!.add(c.eventId);
    if (c.countsForEdition && officialEventIds.has(c.eventId)) {
      if (!userOfficialEventsMap.has(c.userId)) userOfficialEventsMap.set(c.userId, new Set());
      userOfficialEventsMap.get(c.userId)!.add(c.eventId);
    }
  }

  const uniqueParticipants = userAllEventsMap.size;
  const activePassports = uniqueParticipants;
  const totalStampsDistributed = validCheckins.length;
  let recurringParticipants = 0;
  for (const evts of userAllEventsMap.values()) {
    if (evts.size >= 2) recurringParticipants += 1;
  }

  let allOfficialEventsParticipants = 0;
  if (officialEventIds.size > 0) {
    for (const evts of userOfficialEventsMap.values()) {
      if (evts.size >= officialEventIds.size) {
        allOfficialEventsParticipants += 1;
      }
    }
  }

  // C14.3: elegibilidade única = coleção 100% completa (sem metas parciais/intermediárias)
  const rewardsUnlockedCount = allOfficialEventsParticipants;

  const rewardsRedeemedCount = params.redemptions.filter(
    (r) => r.editionYear === params.editionYear && r.status === 'redeemed',
  ).length;

  return {
    checkinsByEvent,
    uniqueParticipants,
    activePassports,
    totalStampsDistributed,
    recurringParticipants,
    allOfficialEventsParticipants,
    officialEventsTotal: officialEventIds.size,
    rewardsUnlockedCount,
    rewardsRedeemedCount,
  };
}

// ============================================================================
// 11. SORTEIOS, ENQUETES E AUDITORIA OPERACIONAL (CICLOS C10 E C11 — ZERO FINANCEIRO)
// ============================================================================

export function canManagePollsAndRaffles(role: UserRole): boolean {
  return [
    UserRole.SUPER_ADMIN_MODTRAX,
    UserRole.COMMUNITY_ADMIN,
    UserRole.EVENT_COMMITTEE_MANAGER,
    UserRole.EVENT_ORGANIZER,
  ].includes(role);
}

export function canViewOperationalReports(role: UserRole): boolean {
  return [
    UserRole.SUPER_ADMIN_MODTRAX,
    UserRole.COMMUNITY_ADMIN,
    UserRole.EVENT_COMMITTEE_MANAGER,
  ].includes(role);
}

export interface PollUpsertInput {
  pollId: string;
  tenantId: string;
  question: string;
  description?: string;
  category: string;
  closesAt: string;
  status: 'open' | 'closed';
  options: Array<{ optionId: string; label: string; votes: number }>;
}

export function validatePollInput(
  input: PollUpsertInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.pollId) || input.pollId.length < 3) {
    errors.push('Identificador da enquete inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade inválido.');
  }
  const q = input.question.trim();
  if (q.length < 5 || q.length > 240) {
    errors.push('A pergunta da enquete deve ter entre 5 e 240 caracteres.');
  }
  if (input.description && input.description.trim().length > 600) {
    errors.push('A descrição complementar deve ter no máximo 600 caracteres.');
  }
  if (input.category.trim().length < 2 || input.category.trim().length > 60) {
    errors.push('Informe a categoria da enquete (entre 2 e 60 caracteres).');
  }
  if (input.closesAt.trim().length < 4 || input.closesAt.trim().length > 40) {
    errors.push('Informe a data de encerramento da enquete.');
  }
  if (!['open', 'closed'].includes(input.status)) {
    errors.push('Status da enquete inválido.');
  }
  if (!Array.isArray(input.options) || input.options.length < 2 || input.options.length > 8) {
    errors.push('Cadastre entre 2 e 8 opções de resposta.');
  } else {
    for (const opt of input.options) {
      if (!opt.label.trim() || opt.label.trim().length > 160) {
        errors.push('Todas as opções devem ter um texto válido (até 160 caracteres).');
        break;
      }
    }
  }
  return { valid: errors.length === 0, errors };
}

export type RaffleEligibilityMode = 'all_approved_residents' | 'event_checked_in';
export type RaffleStatus = 'open' | 'closed' | 'drawn' | 'cancelled';

export const RAFFLE_STATUS_LABELS: Record<RaffleStatus, string> = {
  open: 'Inscrições abertas',
  closed: 'Inscrições encerradas',
  drawn: 'Sorteio realizado',
  cancelled: 'Cancelado',
};

export interface RaffleWinnerRecord {
  userId: string;
  residentDisplayName: string;
  ticketCode: string;
  position: number;
}

export interface CommunityRaffle {
  raffleId: string;
  tenantId: string;
  title: string;
  description: string;
  prizeDescription: string;
  sponsorName?: string;
  linkedEventId?: string;
  linkedEventTitle?: string;
  eligibilityMode: RaffleEligibilityMode;
  winnersCount: number;
  drawDate: string;
  status: RaffleStatus;
  entriesCount: number;
  winners: RaffleWinnerRecord[];
  drawSeedHash?: string;
  drawnByAdminId?: string;
  drawnAtIso?: string;
  authorId: string;
  isDemoData?: boolean;
}

export interface RaffleEntryRecord {
  entryId: string;
  tenantId: string;
  raffleId: string;
  userId: string;
  residentDisplayName: string;
  ticketCode: string;
  createdAtIso?: string;
  isDemoData?: boolean;
}

export interface RaffleUpsertInput {
  raffleId: string;
  tenantId: string;
  title: string;
  description: string;
  prizeDescription: string;
  sponsorName?: string;
  linkedEventId?: string;
  linkedEventTitle?: string;
  eligibilityMode: RaffleEligibilityMode;
  winnersCount: number;
  drawDate: string;
  status: RaffleStatus;
}

export function validateRaffleInput(
  input: RaffleUpsertInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.raffleId) || input.raffleId.length < 3) {
    errors.push('Identificador do sorteio inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade inválido.');
  }
  if (input.title.trim().length < 3 || input.title.trim().length > 140) {
    errors.push('O título do sorteio deve ter entre 3 e 140 caracteres.');
  }
  if (input.description.trim().length < 5 || input.description.trim().length > 800) {
    errors.push('A descrição e regulamento do sorteio devem ter entre 5 e 800 caracteres.');
  }
  if (input.prizeDescription.trim().length < 3 || input.prizeDescription.trim().length > 300) {
    errors.push('Informe o prêmio ou brinde do sorteio (entre 3 e 300 caracteres).');
  }
  if (!['all_approved_residents', 'event_checked_in'].includes(input.eligibilityMode)) {
    errors.push('Critério de elegibilidade inválido.');
  }
  if (!Number.isInteger(input.winnersCount) || input.winnersCount < 1 || input.winnersCount > 50) {
    errors.push('A quantidade de ganhadores deve ser um inteiro entre 1 e 50.');
  }
  if (input.drawDate.trim().length < 4 || input.drawDate.trim().length > 40) {
    errors.push('Informe a data prevista para o sorteio.');
  }
  if (!['open', 'closed', 'drawn', 'cancelled'].includes(input.status)) {
    errors.push('Status do sorteio inválido.');
  }
  return { valid: errors.length === 0, errors };
}

/**
 * Sorteio justo baseado em entropia criptográfica (Web Crypto API) via Fisher-Yates.
 * Garante ausência de duplicidades e produz um código de auditoria verificável.
 */
export function pickCryptographicRaffleWinners(
  entries: RaffleEntryRecord[],
  winnersCount: number,
): { winners: RaffleWinnerRecord[]; seedFingerprint: string } {
  const uniqueByUser = new Map<string, RaffleEntryRecord>();
  for (const e of entries) {
    if (!uniqueByUser.has(e.userId)) {
      uniqueByUser.set(e.userId, e);
    }
  }
  const pool = Array.from(uniqueByUser.values());
  const target = Math.min(Math.max(1, winnersCount), pool.length);

  const randomUint32 = (): number => {
    if (typeof globalThis !== 'undefined' && globalThis.crypto?.getRandomValues) {
      const buf = new Uint32Array(1);
      globalThis.crypto.getRandomValues(buf);
      return buf[0];
    }
    return Math.floor(Math.random() * 0xffffffff);
  };

  const entropySamples: number[] = [];
  for (let i = pool.length - 1; i > 0; i -= 1) {
    const rnd = randomUint32();
    entropySamples.push(rnd);
    const j = rnd % (i + 1);
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }

  const winners: RaffleWinnerRecord[] = pool.slice(0, target).map((entry, idx) => ({
    userId: entry.userId,
    residentDisplayName: entry.residentDisplayName,
    ticketCode: entry.ticketCode,
    position: idx + 1,
  }));

  const rawSeed = `${Date.now().toString(36)}-${pool.length}-${entropySamples
    .slice(0, 6)
    .map((n) => n.toString(16))
    .join('')}`;
  const seedFingerprint = `DRAW-${rawSeed.toUpperCase().slice(0, 32)}`;

  return { winners, seedFingerprint };
}

export type TenantAuditModule =
  | 'polls'
  | 'raffles'
  | 'residents'
  | 'events'
  | 'security'
  | 'sponsors'
  | 'gastronomy'
  | 'commercial_guide'
  | 'memories'
  | 'system';

export interface TenantAuditLogRecord {
  logId: string;
  tenantId: string;
  module: TenantAuditModule;
  action: string;
  summary: string;
  targetId?: string;
  actorUserId: string;
  actorDisplayName: string;
  createdAtIso?: string;
}

export interface OperationalMetricsSnapshot {
  residentsTotal: number;
  residentsApproved: number;
  residentsPending: number;
  residentsSuspendedOrRejected: number;
  eventsTotal: number;
  eventsPublished: number;
  eventsDraft: number;
  totalRsvpsPeople: number;
  foodTruckScheduledDays: number;
  activeSponsorsCount: number;
  petsRegisteredCount: number;
  petsLostAlertCount: number;
  announcementsCount: number;
  pollsOpenCount: number;
  pollsTotalVotes: number;
  rafflesOpenCount: number;
  rafflesDrawnCount: number;
  rafflesTotalEntries: number;
  passValidCheckins: number;
  passUniqueParticipants: number;
  passRewardsRedeemed: number;
}

export function computeOperationalMetrics(params: {
  residents: ResidentDirectoryItem[];
  events: CommunityEvent[];
  foodSchedules: FoodTruckSchedule[];
  sponsors: Sponsor[];
  pets: CommunityPet[];
  announcements: Announcement[];
  polls: CommunityPoll[];
  raffles: CommunityRaffle[];
  passCheckins: PassCheckin[];
  passRedemptions: PassRewardRedemption[];
}): OperationalMetricsSnapshot {
  const residentsApproved = params.residents.filter(
    (r) => r.membership.status === ApprovalStatus.APPROVED,
  ).length;
  const residentsPending = params.residents.filter(
    (r) => r.membership.status === ApprovalStatus.PENDING_APPROVAL,
  ).length;
  const residentsSuspendedOrRejected = params.residents.filter(
    (r) =>
      r.membership.status === ApprovalStatus.REJECTED ||
      r.membership.status === ApprovalStatus.SUSPENDED,
  ).length;

  const eventsPublished = params.events.filter(
    (e) =>
      e.status === EventStatus.PUBLISHED ||
      e.status === EventStatus.SCHEDULED ||
      e.status === EventStatus.IN_PROGRESS,
  ).length;
  const eventsDraft = params.events.filter((e) => e.status === EventStatus.DRAFT).length;
  const totalRsvpsPeople = params.events.reduce(
    (acc, e) => acc + e.confirmedAdults + e.confirmedChildren + e.confirmedGuests,
    0,
  );

  const validPassCheckins = params.passCheckins.filter((c) => c.status === 'valid');
  const uniquePassUsers = new Set(validPassCheckins.map((c) => c.userId)).size;

  return {
    residentsTotal: params.residents.length,
    residentsApproved,
    residentsPending,
    residentsSuspendedOrRejected,
    eventsTotal: params.events.length,
    eventsPublished,
    eventsDraft,
    totalRsvpsPeople,
    foodTruckScheduledDays: params.foodSchedules.filter((s) => s.status === 'confirmed').length,
    activeSponsorsCount: params.sponsors.filter((s) => s.status === 'active').length,
    petsRegisteredCount: params.pets.length,
    petsLostAlertCount: params.pets.filter((p) => p.status === 'lost').length,
    announcementsCount: params.announcements.length,
    pollsOpenCount: params.polls.filter((p) => (p.status || 'open') === 'open').length,
    pollsTotalVotes: params.polls.reduce((acc, p) => acc + (p.totalVotes || 0), 0),
    rafflesOpenCount: params.raffles.filter((r) => r.status === 'open').length,
    rafflesDrawnCount: params.raffles.filter((r) => r.status === 'drawn').length,
    rafflesTotalEntries: params.raffles.reduce((acc, r) => acc + (r.entriesCount || 0), 0),
    passValidCheckins: validPassCheckins.length,
    passUniqueParticipants: uniquePassUsers,
    passRewardsRedeemed: params.passRedemptions.filter((r) => r.status === 'redeemed').length,
  };
}

// ============================================================================
// 11. GUIA COMERCIAL EXTERNO (CICLO C16)
// Comércios e serviços externos próximos ao bairro — curados pelo Gestor Geral.
// Distinto de "Nossos Patrocinadores" (C15), "Clube de Benefícios" e sem classificados.
// ============================================================================

export const COMMERCIAL_GUIDE_CATEGORIES = [
  'Alimentação & Mercados',
  'Saúde & Farmácias',
  'Serviços Residenciais',
  'Pet & Veterinária',
  'Beleza & Bem-Estar',
  'Educação & Esporte',
  'Automotivo & Conveniência',
  'Outros Serviços',
] as const;

export type CommercialGuideCategory = (typeof COMMERCIAL_GUIDE_CATEGORIES)[number];

export type CommercialGuideStatus = 'active' | 'inactive';

export const COMMERCIAL_GUIDE_STATUS_LABELS: Record<CommercialGuideStatus, string> = {
  active: 'Ativo no Guia',
  inactive: 'Inativo',
};

export interface CommercialGuideItem {
  businessId: string;
  tenantId: string;
  name: string;
  category: string;
  description: string;
  address?: string;
  openingHours?: string;
  phone?: string;
  whatsapp?: string;
  instagram?: string;
  websiteUrl?: string;
  logoUrl?: string;
  deliveryAvailable: boolean;
  featured: boolean;
  displayOrder: number;
  status: CommercialGuideStatus;
  authorId: string;
  isDemoData?: boolean;
}

export interface CommercialGuideUpsertInput {
  businessId: string;
  tenantId: string;
  name: string;
  category: string;
  description: string;
  address?: string;
  openingHours?: string;
  phone?: string;
  whatsapp?: string;
  instagram?: string;
  websiteUrl?: string;
  logoUrl?: string;
  deliveryAvailable: boolean;
  featured: boolean;
  displayOrder: number;
  status: CommercialGuideStatus;
}

export function canManageCommercialGuide(role: UserRole): boolean {
  return [
    UserRole.SUPER_ADMIN_MODTRAX,
    UserRole.COMMUNITY_ADMIN,
    UserRole.EVENT_COMMITTEE_MANAGER,
    UserRole.EVENT_ORGANIZER,
  ].includes(role);
}

export function validateCommercialGuideInput(
  input: CommercialGuideUpsertInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.businessId) || input.businessId.length < 3) {
    errors.push('Identificador do comércio/serviço (businessId) inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade (tenantId) inválido.');
  }
  const name = input.name.trim();
  if (name.length < 2 || name.length > 120) {
    errors.push('O nome do comércio ou serviço deve ter entre 2 e 120 caracteres.');
  }
  const category = input.category.trim();
  if (category.length < 2 || category.length > 80) {
    errors.push('Selecione ou informe uma categoria válida (entre 2 e 80 caracteres).');
  }
  const description = input.description.trim();
  if (description.length < 5 || description.length > 800) {
    errors.push('A descrição dos serviços ou produtos deve ter entre 5 e 800 caracteres.');
  }
  if (input.address && input.address.trim().length > 240) {
    errors.push('O endereço deve ter no máximo 240 caracteres.');
  }
  if (input.openingHours && input.openingHours.trim().length > 120) {
    errors.push('O horário de funcionamento deve ter no máximo 120 caracteres.');
  }
  if (input.phone && input.phone.trim().length > 40) {
    errors.push('O telefone deve ter no máximo 40 caracteres.');
  }
  if (input.whatsapp && input.whatsapp.trim().length > 40) {
    errors.push('O WhatsApp deve ter no máximo 40 caracteres.');
  }
  if (input.instagram && input.instagram.trim().length > 80) {
    errors.push('O Instagram deve ter no máximo 80 caracteres.');
  }
  if (input.websiteUrl && input.websiteUrl.trim().length > 300) {
    errors.push('A URL do site deve ter no máximo 300 caracteres.');
  }
  if (input.logoUrl && input.logoUrl.trim().length > 350000) {
    errors.push('A imagem/logotipo excede o limite de tamanho otimizado.');
  }
  if (!Number.isInteger(input.displayOrder) || input.displayOrder < 0 || input.displayOrder > 999) {
    errors.push('A ordem de exibição deve ser um número inteiro entre 0 e 999.');
  }
  if (!['active', 'inactive'].includes(input.status)) {
    errors.push('Status inválido (use Ativo ou Inativo).');
  }
  return { valid: errors.length === 0, errors };
}

export function sortCommercialGuideItems(items: CommercialGuideItem[]): CommercialGuideItem[] {
  return [...items].sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    const orderDiff = (a.displayOrder ?? 10) - (b.displayOrder ?? 10);
    if (orderDiff !== 0) return orderDiff;
    return a.name.localeCompare(b.name, 'pt-BR');
  });
}

// ============================================================================
// 12. MURAL DE MEMÓRIAS & ENGAJAMENTO COMUNITÁRIO (CICLO C17)
// Álbuns oficiais por evento/edição anual e fotos com moderação obrigatória
// para envios de moradores (sem grupos sociais, sem ranking e sem classificados).
// ============================================================================

export type MemoryAlbumStatus = 'published' | 'draft' | 'archived';

export const MEMORY_ALBUM_STATUS_LABELS: Record<MemoryAlbumStatus, string> = {
  published: 'Publicado',
  draft: 'Rascunho',
  archived: 'Arquivado',
};

export type MemoryPhotoModerationStatus = 'approved' | 'pending' | 'rejected';

export const MEMORY_PHOTO_MODERATION_LABELS: Record<MemoryPhotoModerationStatus, string> = {
  approved: 'Aprovada no Mural',
  pending: 'Aguardando Moderação',
  rejected: 'Recusada',
};

export type MemoryPhotoOrigin = 'admin' | 'resident';

export interface MemoryAlbum {
  albumId: string;
  tenantId: string;
  title: string;
  description: string;
  editionYear: number;
  eventId?: string;
  eventTitle?: string;
  eventDateLabel?: string;
  coverPhotoUrl?: string;
  allowResidentSubmissions: boolean;
  displayOrder: number;
  status: MemoryAlbumStatus;
  authorId: string;
  isDemoData?: boolean;
}

export interface MemoryAlbumUpsertInput {
  albumId: string;
  tenantId: string;
  title: string;
  description: string;
  editionYear: number;
  eventId?: string;
  eventTitle?: string;
  eventDateLabel?: string;
  coverPhotoUrl?: string;
  allowResidentSubmissions: boolean;
  displayOrder: number;
  status: MemoryAlbumStatus;
}

export interface MemoryPhoto {
  photoId: string;
  tenantId: string;
  albumId: string;
  caption: string;
  photoUrl: string;
  photographerName: string;
  submittedByUserId: string;
  submissionOrigin: MemoryPhotoOrigin;
  moderationStatus: MemoryPhotoModerationStatus;
  moderatedByName?: string;
  likesCount: number;
  featured: boolean;
  createdAtLabel?: string;
  isDemoData?: boolean;
}

export interface MemoryPhotoCreateInput {
  photoId: string;
  tenantId: string;
  albumId: string;
  caption: string;
  photoUrl: string;
  photographerName: string;
  submissionOrigin: MemoryPhotoOrigin;
  moderationStatus?: MemoryPhotoModerationStatus;
  featured?: boolean;
}

export function canManageMemoryWall(role: UserRole): boolean {
  return [
    UserRole.SUPER_ADMIN_MODTRAX,
    UserRole.COMMUNITY_ADMIN,
    UserRole.EVENT_COMMITTEE_MANAGER,
    UserRole.EVENT_ORGANIZER,
  ].includes(role);
}

export function validateMemoryAlbumInput(
  input: MemoryAlbumUpsertInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.albumId) || input.albumId.length < 3) {
    errors.push('Identificador do álbum (albumId) inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade (tenantId) inválido.');
  }
  const title = input.title.trim();
  if (title.length < 3 || title.length > 140) {
    errors.push('O título do álbum deve ter entre 3 e 140 caracteres.');
  }
  const description = input.description.trim();
  if (description.length < 5 || description.length > 600) {
    errors.push('A descrição do álbum deve ter entre 5 e 600 caracteres.');
  }
  if (!Number.isInteger(input.editionYear) || input.editionYear < 2024 || input.editionYear > 2035) {
    errors.push('O ano da edição do álbum deve estar entre 2024 e 2035.');
  }
  if (input.eventId && input.eventId.trim().length > 128) {
    errors.push('Identificador de evento vinculado inválido.');
  }
  if (input.eventTitle && input.eventTitle.trim().length > 160) {
    errors.push('O nome do evento vinculado deve ter no máximo 160 caracteres.');
  }
  if (input.eventDateLabel && input.eventDateLabel.trim().length > 60) {
    errors.push('O rótulo de data do álbum deve ter no máximo 60 caracteres.');
  }
  if (input.coverPhotoUrl && input.coverPhotoUrl.trim().length > 350000) {
    errors.push('A imagem de capa excede o limite de tamanho otimizado.');
  }
  if (!Number.isInteger(input.displayOrder) || input.displayOrder < 0 || input.displayOrder > 999) {
    errors.push('A ordem de exibição deve ser um número inteiro entre 0 e 999.');
  }
  if (!['published', 'draft', 'archived'].includes(input.status)) {
    errors.push('Status do álbum inválido.');
  }
  return { valid: errors.length === 0, errors };
}

export function validateMemoryPhotoInput(
  input: MemoryPhotoCreateInput,
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!isValidResourceId(input.photoId) || input.photoId.length < 3) {
    errors.push('Identificador da foto (photoId) inválido.');
  }
  if (!isValidResourceId(input.tenantId) || input.tenantId.length < 3) {
    errors.push('Identificador da comunidade (tenantId) inválido.');
  }
  if (!isValidResourceId(input.albumId) || input.albumId.length < 3) {
    errors.push('Selecione um álbum válido para a foto.');
  }
  const caption = input.caption.trim();
  if (caption.length < 2 || caption.length > 300) {
    errors.push('A legenda da memória deve ter entre 2 e 300 caracteres.');
  }
  const photoUrl = input.photoUrl.trim();
  if (photoUrl.length < 5 || photoUrl.length > 350000) {
    errors.push('Envie uma imagem válida (ou URL) dentro do limite otimizado.');
  }
  const photographer = input.photographerName.trim();
  if (photographer.length < 2 || photographer.length > 120) {
    errors.push('O crédito/nome do autor deve ter entre 2 e 120 caracteres.');
  }
  if (!['admin', 'resident'].includes(input.submissionOrigin)) {
    errors.push('Origem do envio inválida.');
  }
  if (
    input.moderationStatus &&
    !['approved', 'pending', 'rejected'].includes(input.moderationStatus)
  ) {
    errors.push('Status de moderação inválido.');
  }
  return { valid: errors.length === 0, errors };
}

export function sortMemoryAlbums(albums: MemoryAlbum[]): MemoryAlbum[] {
  return [...albums].sort((a, b) => {
    if (a.editionYear !== b.editionYear) return b.editionYear - a.editionYear;
    const orderDiff = (a.displayOrder ?? 10) - (b.displayOrder ?? 10);
    if (orderDiff !== 0) return orderDiff;
    return a.title.localeCompare(b.title, 'pt-BR');
  });
}

export function sortMemoryPhotos(photos: MemoryPhoto[]): MemoryPhoto[] {
  return [...photos].sort((a, b) => {
    if (a.featured !== b.featured) return a.featured ? -1 : 1;
    if ((b.likesCount || 0) !== (a.likesCount || 0)) {
      return (b.likesCount || 0) - (a.likesCount || 0);
    }
    return a.caption.localeCompare(b.caption, 'pt-BR');
  });
}



