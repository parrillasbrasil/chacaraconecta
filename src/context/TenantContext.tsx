/**
 * CHÁCARA CONECTA — CONTEXTO MULTI-TENANT, AUTH E MORADORES (CICLO C01)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 */

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import {
  Announcement,
  AnnouncementUpsertInput,
  ApprovalStatus,
  ApprovedResidentSummary,
  canManageCommercialGuide,
  canManageCommunications,
  canManageGastronomy,
  canManageGymMaster,
  canManageMemoryWall,
  canManageParticipation,
  canManageSponsors,
  CommercialGuideItem,
  CommercialGuideUpsertInput,
  CommunityEvent,
  CommunityPet,
  CommunityPetInput,
  CommunityPoll,
  EventConfirmationRecord,
  EventScheduleInput,
  EventScheduleItem,
  EventUpsertInput,
  FOOD_PARTNER_CATEGORY_LABELS,
  FoodMenuItem,
  FoodMenuItemInput,
  FoodPartner,
  FoodPartnerUpsertInput,
  FoodTruckSchedule,
  FoodTruckScheduleInput,
  GymCategoryUpsertInput,
  GymCrefVerificationInput,
  GymEquipment,
  GymEquipmentCategory,
  GymEquipmentStatus,
  GymEquipmentUpsertInput,
  GymMuscleGroup,
  GymMuscleGroupUpsertInput,
  GymPersonalBackendVerification,
  GymProfessional,
  GymProfessionalLink,
  GymProfessionalUpsertInput,
  GymProfessionalVerificationDossier,
  GymResidentProfile,
  GymResidentProfileInput,
  GymSettings,
  isGymProfessionalActiveAndVerified,
  MembershipRecord,
  MemoryAlbum,
  MemoryAlbumUpsertInput,
  MemoryPhoto,
  MemoryPhotoCreateInput,
  MemoryPhotoModerationStatus,
  NotificationPermissionState,
  NotificationSubscriptionRecord,
  NotificationTopic,
  ResidentDirectoryItem,
  ResidentPrivateRecord,
  ResidentRegistrationInput,
  ResidentSuggestionRecord,
  SPONSOR_TIER_LABELS,
  sortCommercialGuideItems,
  sortGymCategories,
  sortGymEquipment,
  sortGymMuscleGroups,
  sortMemoryAlbums,
  sortMemoryPhotos,
  Sponsor,
  SponsorCampaign,
  SponsorCampaignInput,
  SponsorUpsertInput,
  SuggestionReplyInput,
  Tenant,
  UserRole,
  validateAnnouncementInput,
  validateCommercialGuideInput,
  validateCommunityPetInput,
  validateEventConfirmationInput,
  validateEventInput,
  validateEventScheduleInput,
  validateFoodMenuItemInput,
  validateFoodPartnerInput,
  validateFoodTruckScheduleInput,
  validateMemoryAlbumInput,
  validateMemoryPhotoInput,
  validateSponsorCampaignInput,
  validateSponsorInput,
  validateSuggestionInput,
  validateSuggestionReplyInput,
  stripLotPrefix,
} from '../domain/models';
import {
  DEMO_ANNOUNCEMENTS,
  DEMO_COMMERCIAL_GUIDE,
  DEMO_EVENT_SCHEDULES,
  DEMO_EVENTS,
  DEMO_FOOD_PARTNERS,
  DEMO_FOOD_SCHEDULES,
  DEMO_MEMORY_ALBUMS,
  DEMO_MEMORY_PHOTOS,
  DEMO_PETS,
  DEMO_POLLS,
  DEMO_RESIDENTS_DIRECTORY,
  DEMO_SPONSORS,
  DEMO_TENANTS,
} from '../data/demoData';
import { auth, ConnectionStatus, testConnection } from '../services/firebase';
import { ensureVerifiedIdToken } from '../services/authSession';
import { logTechnicalError, toFriendlyErrorMessage } from '../services/errorMessages';
import { getDefaultTenantId, isDemoDataEnabled } from '../services/firebaseConfig';
import {
  createOrUpdateTenantInFirestore,
  ensureTenantProvisionedInFirestore,
  fetchResidentProfileAndMembership,
  isBootstrappedSuperAdminEmail,
  listTenantResidentsForAdmin,
  loginWithEmailPassword,
  loginWithGooglePopup,
  registerOrUpdateResidentInFirestore,
  registerWithEmailPassword,
  requestPasswordReset,
  resendVerificationEmail,
  updateResidentLotByAdmin,
  updateResidentMembershipByAdmin,
} from '../services/residentService';
import {
  deleteEventFromFirestore,
  deleteEventScheduleFromFirestore,
  listEventSchedulesFromFirestore,
  listTenantEventsFromFirestore,
  saveEventInFirestore,
  saveEventScheduleInFirestore,
} from '../services/eventService';
import {
  createSuggestionInFirestore,
  fetchResidentPreferencesFromFirestore,
  fetchResidentRsvpsFromFirestore,
  listResidentSuggestionsFromFirestore,
  listTenantAnnouncementsFromFirestore,
  listTenantFoodPartnersFromFirestore,
  listTenantSponsorsFromFirestore,
  saveEventConfirmationInFirestore,
  saveResidentPreferencesInFirestore,
} from '../services/residentAppService';
import {
  deleteAnnouncementFromFirestore,
  detectDeviceNotificationContext,
  fetchNotificationSubscriptionFromFirestore,
  fetchPushServerStatus,
  listAllTenantAnnouncementsFromFirestore,
  listTenantNotificationSubscriptionsFromFirestore,
  saveAnnouncementInFirestore,
  saveNotificationSubscriptionInFirestore,
  subscribeBrowserToWebPush,
  unsubscribeBrowserFromWebPush,
} from '../services/communicationService';
import {
  deleteFoodMenuItemFromFirestore,
  deleteFoodPartnerFromFirestore,
  listAllTenantFoodPartnersFromFirestore,
  listPartnerMenuItemsFromFirestore,
  saveFoodMenuItemInFirestore,
  saveFoodPartnerInFirestore,
} from '../services/gastronomyService';
import {
  deleteSponsorCampaignFromFirestore,
  deleteSponsorFromFirestore,
  incrementSponsorAppViewInFirestore,
  listAllTenantSponsorsFromFirestore,
  listSponsorCampaignsFromFirestore,
  saveSponsorCampaignInFirestore,
  saveSponsorInFirestore,
} from '../services/sponsorService';
import {
  deleteSuggestionFromFirestore,
  listEventConfirmationsFromFirestore,
  listTenantSuggestionsForAdminFromFirestore,
  replyToSuggestionInFirestore,
} from '../services/participationService';
import {
  deleteFoodTruckScheduleFromFirestore,
  listFoodTruckSchedulesFromFirestore,
  saveFoodTruckScheduleInFirestore,
} from '../services/foodTruckScheduleService';
import {
  deleteCommunityPetFromFirestore,
  listCommunityPetsFromFirestore,
  saveCommunityPetInFirestore,
} from '../services/petService';
import {
  deleteCommercialGuideItemFromFirestore,
  listTenantCommercialGuideFromFirestore,
  saveCommercialGuideItemInFirestore,
} from '../services/commercialGuideService';
import {
  createMemoryPhotoInFirestore,
  deleteMemoryAlbumFromFirestore,
  deleteMemoryPhotoFromFirestore,
  listTenantMemoryAlbumsFromFirestore,
  listTenantMemoryPhotosFromFirestore,
  moderateMemoryPhotoInFirestore,
  saveMemoryAlbumInFirestore,
  toggleMemoryPhotoLikeInFirestore,
} from '../services/memoryWallService';
import {
  buildDefaultGymCategoriesPreview,
  buildDefaultGymMuscleGroupsPreview,
  buildDefaultGymSettings,
  getGymSettingsFromFirestore,
  getUserGymFavoritesFromFirestore,
  initializeDefaultGymTaxonomyInFirestore,
  listGymCategoriesFromFirestore,
  listGymEquipmentFromFirestore,
  listGymMuscleGroupsFromFirestore,
  saveGymCategoryInFirestore,
  saveGymEquipmentInFirestore,
  saveGymMuscleGroupInFirestore,
  saveGymSettingsInFirestore,
  toggleGymEquipmentStatusInFirestore,
  toggleUserGymFavoriteInFirestore,
  updateGymEquipmentOrderInFirestore,
} from '../services/gymService';
import {
  getOwnGymProfessionalProfileFromFirestore,
  getOwnGymResidentProfileFromFirestore,
  inviteResidentByProfessionalInFirestore,
  listAllGymProfessionalsForMasterFromFirestore,
  listApprovedGymProfessionalsFromFirestore,
  listApprovedTenantMembersZeroPii,
  listGymProfessionalVerificationsFromFirestore,
  listProfessionalGymLinksFromFirestore,
  listResidentGymLinksFromFirestore,
  registerGymProfessionalByMasterInFirestore,
  requestProfessionalLinkByResidentInFirestore,
  respondToGymLinkInFirestore,
  saveGymCrefVerificationByMasterInFirestore,
  saveOwnGymResidentProfileInFirestore,
  submitOwnGymProfessionalApplicationInFirestore,
  updateProfessionalLinkNotesInFirestore,
  verifyPersonalPortalSessionWithBackend,
} from '../services/gymProfessionalService';

function buildInitialDemoSponsorCampaigns(): Record<string, SponsorCampaign[]> {
  const map: Record<string, SponsorCampaign[]> = {};
  for (const sp of DEMO_SPONSORS) {
    map[sp.sponsorId] = [
      {
        campaignId: `camp-demo-${sp.sponsorId}-1`,
        tenantId: sp.tenantId,
        sponsorId: sp.sponsorId,
        title: `Campanha Institucional · ${sp.companyName}`,
        benefitHeadline: sp.residentBenefit,
        benefitDetails:
          'Benefício exclusivo mediante apresentação do aplicativo Chácara Conecta com cadastro de morador aprovado.',
        validFrom: '2026-12-01',
        validUntil: sp.validUntil || '2027-06-30',
        placement: sp.tier === 'master' ? 'resident_home' : 'benefits_club',
        impressionsCount: sp.tvImpressionsCount,
        appClicksCount: Math.max(12, Math.round(sp.appViewsCount * 0.18)),
        status: 'active',
        authorId: sp.authorId || 'admin-demo',
        isDemoData: true,
      },
    ];
  }
  return map;
}

function buildInitialDemoMenuItems(): Record<string, FoodMenuItem[]> {
  const result: Record<string, FoodMenuItem[]> = {};
  for (const partner of DEMO_FOOD_PARTNERS) {
    result[partner.partnerId] = partner.featuredItems.map((item, index) => {
      const lowerName = `${item.name} ${item.description}`.toLowerCase();
      const isVegan = lowerName.includes('vegan');
      const isVegetarian = isVegan || lowerName.includes('vegetarian') || lowerName.includes('margherita');
      return {
        itemId: `demo-item-${partner.partnerId}-${index + 1}`,
        tenantId: partner.tenantId,
        partnerId: partner.partnerId,
        name: item.name,
        category: partner.category === 'cafe' ? 'Cafeteria & Gelatos' : 'Destaque do Cardápio',
        description: item.description,
        priceLabel: item.price,
        isVegetarian,
        isVegan,
        allergenNote: '',
        available: true,
        authorId: partner.ownerId || 'partner-demo',
        isDemoData: true,
      };
    });
  }
  return result;
}

function buildInitialDemoConfirmations(): Record<string, EventConfirmationRecord[]> {
  return {
    'evt-natal-encantado-2026': [
      {
        confirmationId: 'rsvp-demo-natal-01',
        tenantId: 'chacara-das-nascentes',
        eventId: 'evt-natal-encantado-2026',
        userId: 'demo-res-03',
        displayName: 'Família Fernanda Lemos',
        adultsCount: 2,
        childrenCount: 2,
        guestsCount: 1,
        notes: 'Levaremos carrinho de bebê para o espaço kids.',
        status: 'confirmed',
        confirmedAt: '05/12/2026',
        persistedToFirestore: false,
      },
      {
        confirmationId: 'rsvp-demo-natal-02',
        tenantId: 'chacara-das-nascentes',
        eventId: 'evt-natal-encantado-2026',
        userId: 'demo-res-02',
        displayName: 'Família Ricardo Almeida',
        adultsCount: 2,
        childrenCount: 1,
        guestsCount: 2,
        status: 'confirmed',
        confirmedAt: '06/12/2026',
        persistedToFirestore: false,
      },
    ],
    'evt-sunset-piscinas-2027': [
      {
        confirmationId: 'rsvp-demo-sunset-01',
        tenantId: 'chacara-das-nascentes',
        eventId: 'evt-sunset-piscinas-2027',
        userId: 'demo-res-03',
        displayName: 'Família Fernanda Lemos',
        adultsCount: 2,
        childrenCount: 1,
        guestsCount: 0,
        status: 'confirmed',
        confirmedAt: '06/12/2026',
        persistedToFirestore: false,
      },
    ],
  };
}

export interface RsvpRecord {
  eventId: string;
  displayName?: string;
  adultsCount: number;
  childrenCount: number;
  guestsCount: number;
  notes?: string;
  status: 'confirmed' | 'cancelled';
  confirmedAt: string;
  persistedToFirestore?: boolean;
}

export type ResidentSuggestion = ResidentSuggestionRecord;

interface TenantContextValue {
  tenants: Tenant[];
  activeTenant: Tenant;
  setActiveTenantId: (tenantId: string) => void;
  firebaseUser: FirebaseUser | null;
  authReady: boolean;
  profileLoading: boolean;
  activeRole: UserRole;
  setActiveRole: (role: UserRole) => void;
  approvalStatus: ApprovalStatus;
  setApprovalStatus: (status: ApprovalStatus) => void;
  firebaseStatus: ConnectionStatus | null;
  // C01 Auth Operations
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  registerWithEmail: (fullName: string, email: string, password: string) => Promise<void>;
  sendPasswordReset: (email: string) => Promise<void>;
  resendVerification: () => Promise<void>;
  refreshCurrentUserProfile: () => Promise<{ emailVerified: boolean; approvalStatus: ApprovalStatus }>;
  logout: () => Promise<void>;
  // C01 Resident Profile & Multi-Tenant Directory
  residentMembership: MembershipRecord | null;
  residentPrivateProfile: ResidentPrivateRecord | null;
  saveResidentRegistration: (
    input: Omit<ResidentRegistrationInput, 'tenantId' | 'userId'>,
  ) => Promise<{ ok: boolean; message: string }>;
  residentDirectory: ResidentDirectoryItem[];
  refreshResidentDirectory: () => Promise<void>;
  updateResidentStatusAndRole: (input: {
    targetUserId: string;
    role: UserRole;
    status: ApprovalStatus;
    displayName: string;
    isDemoRecord?: boolean;
  }) => Promise<void>;
  /** Correção do lote pela administração (o morador não altera o lote após o cadastro). */
  correctResidentLot: (targetUserId: string, lot: string) => Promise<{ ok: boolean; message: string }>;
  provisionTenantInFirestore: (tenant: Tenant) => Promise<boolean>;
  saveTenantConfig: (input: {
    tenantId: string;
    name: string;
    slug: string;
    slogan: string;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    status: 'active' | 'suspended' | 'onboarding';
  }) => Promise<void>;
  // Community modules (C02 Events & Schedules)
  events: CommunityEvent[];
  refreshEvents: () => Promise<void>;
  saveEvent: (
    input: EventUpsertInput,
  ) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  removeEvent: (eventId: string, isDemoRecord?: boolean) => Promise<{ ok: boolean; message: string }>;
  eventSchedulesByEventId: Record<string, EventScheduleItem[]>;
  loadEventSchedules: (eventId: string, isDemoRecord?: boolean) => Promise<void>;
  addEventSchedule: (
    input: EventScheduleInput,
    isEventInFirestore: boolean,
  ) => Promise<{ ok: boolean; message: string }>;
  removeEventSchedule: (
    eventId: string,
    scheduleId: string,
    isDemoRecord?: boolean,
  ) => Promise<void>;
  foodPartners: FoodPartner[];
  adminFoodPartners: FoodPartner[];
  refreshFoodPartners: () => Promise<void>;
  saveFoodPartner: (
    input: FoodPartnerUpsertInput,
  ) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  removeFoodPartner: (
    partnerId: string,
    isDemoRecord?: boolean,
  ) => Promise<{ ok: boolean; message: string }>;
  menuItemsByPartnerId: Record<string, FoodMenuItem[]>;
  loadPartnerMenuItems: (partnerId: string, isDemoRecord?: boolean) => Promise<void>;
  saveFoodMenuItem: (
    input: FoodMenuItemInput,
    isPartnerInFirestore: boolean,
  ) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  removeFoodMenuItem: (
    partnerId: string,
    itemId: string,
    isDemoRecord?: boolean,
  ) => Promise<{ ok: boolean; message: string }>;
  sponsors: Sponsor[];
  adminSponsors: Sponsor[];
  refreshSponsors: () => Promise<void>;
  saveSponsor: (
    input: SponsorUpsertInput,
  ) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  removeSponsor: (
    sponsorId: string,
    isDemoRecord?: boolean,
  ) => Promise<{ ok: boolean; message: string }>;
  trackSponsorAppView: (sponsorId: string, isDemoRecord?: boolean) => Promise<void>;
  campaignsBySponsorId: Record<string, SponsorCampaign[]>;
  loadSponsorCampaigns: (sponsorId: string, isDemoRecord?: boolean) => Promise<void>;
  saveSponsorCampaign: (
    input: SponsorCampaignInput,
    isSponsorInFirestore: boolean,
  ) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  removeSponsorCampaign: (
    sponsorId: string,
    campaignId: string,
    isDemoRecord?: boolean,
  ) => Promise<{ ok: boolean; message: string }>;
  commercialGuideItems: CommercialGuideItem[];
  adminCommercialGuideItems: CommercialGuideItem[];
  refreshCommercialGuide: () => Promise<void>;
  saveCommercialGuideItem: (
    input: CommercialGuideUpsertInput,
  ) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  removeCommercialGuideItem: (
    businessId: string,
    isDemoRecord?: boolean,
  ) => Promise<{ ok: boolean; message: string }>;
  memoryAlbums: MemoryAlbum[];
  adminMemoryAlbums: MemoryAlbum[];
  memoryPhotos: MemoryPhoto[];
  adminMemoryPhotos: MemoryPhoto[];
  likedMemoryPhotoIds: string[];
  refreshMemoryWall: () => Promise<void>;
  saveMemoryAlbum: (
    input: MemoryAlbumUpsertInput,
  ) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  removeMemoryAlbum: (
    albumId: string,
    isDemoRecord?: boolean,
  ) => Promise<{ ok: boolean; message: string }>;
  submitMemoryPhoto: (
    input: MemoryPhotoCreateInput,
  ) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  moderateMemoryPhoto: (
    photoId: string,
    updates: {
      moderationStatus?: MemoryPhotoModerationStatus;
      featured?: boolean;
      caption?: string;
      photographerName?: string;
    },
    isDemoRecord?: boolean,
  ) => Promise<{ ok: boolean; message: string }>;
  removeMemoryPhoto: (
    photoId: string,
    isDemoRecord?: boolean,
  ) => Promise<{ ok: boolean; message: string }>;
  toggleMemoryPhotoLike: (
    photoId: string,
    isDemoRecord?: boolean,
  ) => Promise<{ ok: boolean; liked: boolean; message?: string }>;
  announcements: Announcement[];
  adminAnnouncements: Announcement[];
  refreshAnnouncements: () => Promise<void>;
  saveAnnouncement: (
    input: AnnouncementUpsertInput,
  ) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  removeAnnouncement: (
    announcementId: string,
    isDemoRecord?: boolean,
  ) => Promise<{ ok: boolean; message: string }>;
  notificationSubscription: NotificationSubscriptionRecord | null;
  tenantNotificationSubscriptions: NotificationSubscriptionRecord[];
  saveNotificationOptIn: (input: {
    enabled: boolean;
    topics: NotificationTopic[];
    permissionStatus?: NotificationPermissionState;
  }) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  refreshNotificationSubscriptions: () => Promise<void>;
  foodSchedules: FoodTruckSchedule[];
  refreshFoodSchedules: () => Promise<void>;
  saveFoodTruckSchedule: (
    input: FoodTruckScheduleInput,
  ) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  removeFoodTruckSchedule: (
    scheduleId: string,
    isDemoRecord?: boolean,
  ) => Promise<{ ok: boolean; message: string }>;
  pets: CommunityPet[];
  refreshPets: () => Promise<void>;
  saveCommunityPet: (
    input: CommunityPetInput,
  ) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  removeCommunityPet: (
    petId: string,
    isDemoRecord?: boolean,
  ) => Promise<{ ok: boolean; message: string }>;
  eventConfirmationsByEventId: Record<string, EventConfirmationRecord[]>;
  loadEventConfirmations: (eventId: string, isDemoRecord?: boolean) => Promise<void>;
  adminSuggestions: ResidentSuggestion[];
  refreshAdminSuggestions: () => Promise<void>;
  replyToSuggestion: (
    input: SuggestionReplyInput,
    isDemoRecord?: boolean,
  ) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  removeSuggestion: (
    suggestionId: string,
    isDemoRecord?: boolean,
  ) => Promise<{ ok: boolean; message: string }>;
  polls: CommunityPoll[];
  rsvps: Record<string, RsvpRecord>;
  submitRsvp: (input: {
    eventId: string;
    adultsCount: number;
    childrenCount: number;
    guestsCount: number;
    notes?: string;
  }) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  cancelRsvp: (
    eventId: string,
  ) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  favoriteEventIds: string[];
  favoritePartnerIds: string[];
  readAnnouncementIds: string[];
  toggleFavoriteEvent: (eventId: string) => Promise<void>;
  toggleFavoritePartner: (partnerId: string) => Promise<void>;
  markAnnouncementRead: (announcementId: string) => Promise<void>;
  voteInPoll: (pollId: string, optionId: string) => void;
  votedPolls: Record<string, string>;
  suggestions: ResidentSuggestion[];
  submitSuggestion: (
    category: string,
    message: string,
  ) => Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }>;
  unreadNotificationsCount: number;
  markAllNotificationsRead: () => Promise<void>;
  isResidentCloudSynced: boolean;
  // Academia Conecta (Ciclo C22)
  gymSettings: GymSettings;
  gymCategories: GymEquipmentCategory[];
  gymMuscleGroups: GymMuscleGroup[];
  gymEquipment: GymEquipment[];
  adminGymEquipment: GymEquipment[];
  favoriteGymEquipmentIds: string[];
  gymLoading: boolean;
  refreshGymModule: () => Promise<void>;
  saveGymSettings: (input: {
    enabled: boolean;
    institutionalNotice: string;
    safetyGuidelines: string;
    allowResidentFavorites: boolean;
    currentTermVersion?: string;
    practiceTermText?: string;
    professionalTermText?: string;
    dataSharingTermText?: string;
    legalReviewPending?: boolean;
  }) => Promise<{ ok: boolean; message: string }>;
  initializeGymTaxonomy: () => Promise<{ ok: boolean; message: string }>;
  saveGymCategory: (
    input: GymCategoryUpsertInput,
  ) => Promise<{ ok: boolean; message: string }>;
  saveGymMuscleGroup: (
    input: GymMuscleGroupUpsertInput,
  ) => Promise<{ ok: boolean; message: string }>;
  saveGymEquipment: (
    input: GymEquipmentUpsertInput,
  ) => Promise<{ ok: boolean; message: string; equipment?: GymEquipment }>;
  toggleGymEquipmentStatus: (
    equipmentId: string,
    nextStatus: GymEquipmentStatus,
  ) => Promise<{ ok: boolean; message: string }>;
  reorderGymEquipment: (
    equipmentId: string,
    nextOrder: number,
  ) => Promise<{ ok: boolean; message: string }>;
  toggleFavoriteGymEquipment: (equipmentId: string) => Promise<void>;
  // Academia Conecta — Personal Trainers, CREF, Portal Profissional & Vínculos (Ciclo C23)
  gymProfessionals: GymProfessional[];
  adminGymProfessionals: GymProfessional[];
  adminGymVerifications: Record<string, GymProfessionalVerificationDossier>;
  ownGymProfessional: GymProfessional | null;
  ownGymResidentProfile: GymResidentProfile | null;
  residentGymLinks: GymProfessionalLink[];
  professionalGymLinks: GymProfessionalLink[];
  approvedMembersDirectory: ApprovedResidentSummary[];
  personalBackendVerification: GymPersonalBackendVerification | null;
  gymProfessionalsLoading: boolean;
  refreshGymProfessionals: () => Promise<void>;
  verifyPersonalPortalSession: () => Promise<GymPersonalBackendVerification>;
  submitOwnGymProfessionalApplication: (
    input: Omit<GymProfessionalUpsertInput, 'tenantId' | 'userId'>,
  ) => Promise<{ ok: boolean; message: string; professional?: GymProfessional }>;
  registerGymProfessionalByMaster: (
    input: Omit<GymProfessionalUpsertInput, 'tenantId'>,
  ) => Promise<{ ok: boolean; message: string; professional?: GymProfessional }>;
  saveGymCrefVerificationByMaster: (
    input: Omit<GymCrefVerificationInput, 'tenantId'>,
  ) => Promise<{ ok: boolean; message: string; professional?: GymProfessional }>;
  saveOwnGymResidentProfile: (
    input: Omit<GymResidentProfileInput, 'tenantId' | 'userId'>,
  ) => Promise<{ ok: boolean; message: string; profile?: GymResidentProfile }>;
  requestProfessionalLink: (
    professional: GymProfessional,
    requestMessage?: string,
  ) => Promise<{ ok: boolean; message: string; link?: GymProfessionalLink }>;
  inviteResidentToGymLink: (
    residentUserId: string,
    residentName: string,
    requestMessage?: string,
  ) => Promise<{ ok: boolean; message: string; link?: GymProfessionalLink }>;
  respondToGymLink: (params: {
    link: GymProfessionalLink;
    actorRole: 'resident' | 'professional';
    decision: 'accept' | 'decline' | 'end' | 'revoke';
    reason?: string;
  }) => Promise<{ ok: boolean; message: string; link?: GymProfessionalLink }>;
  updateProfessionalLinkNotes: (
    linkId: string,
    professionalNotes: string,
  ) => Promise<{ ok: boolean; message: string }>;
}

const TenantContext = createContext<TenantContextValue | null>(null);

export const TenantProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const demoEnabled = isDemoDataEnabled();
  const initialDefaultTenantId = getDefaultTenantId();
  const productionBaseTenant: Tenant = {
    ...DEMO_TENANTS[0],
    tenantId: initialDefaultTenantId,
    slug: initialDefaultTenantId,
    isDemoData: false,
  };

  const [tenants, setTenants] = useState<Tenant[]>(() =>
    demoEnabled ? DEMO_TENANTS : [productionBaseTenant],
  );
  const [activeTenantId, setActiveTenantId] = useState<string>(initialDefaultTenantId);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileLoading, setProfileLoading] = useState(false);
  const [activeRole, setActiveRole] = useState<UserRole>(UserRole.RESIDENT);
  const [approvalStatus, setApprovalStatus] = useState<ApprovalStatus>(
    ApprovalStatus.PENDING_APPROVAL,
  );
  const [firebaseStatus, setFirebaseStatus] = useState<ConnectionStatus | null>(null);

  const [residentMembership, setResidentMembership] = useState<MembershipRecord | null>(null);
  const [residentPrivateProfile, setResidentPrivateProfile] =
    useState<ResidentPrivateRecord | null>(null);
  const [demoDirectory, setDemoDirectory] = useState<ResidentDirectoryItem[]>(() =>
    demoEnabled ? DEMO_RESIDENTS_DIRECTORY : [],
  );
  const [firestoreDirectory, setFirestoreDirectory] = useState<ResidentDirectoryItem[]>([]);

  const [demoEvents, setDemoEvents] = useState<CommunityEvent[]>(() =>
    demoEnabled ? DEMO_EVENTS : [],
  );
  const [firestoreEvents, setFirestoreEvents] = useState<CommunityEvent[]>([]);
  const [demoAnnouncements, setDemoAnnouncements] = useState<Announcement[]>(() =>
    demoEnabled ? DEMO_ANNOUNCEMENTS : [],
  );
  const [firestoreAnnouncements, setFirestoreAnnouncements] = useState<Announcement[]>([]);
  const [notificationSubscription, setNotificationSubscription] =
    useState<NotificationSubscriptionRecord | null>(null);
  const [tenantNotificationSubscriptions, setTenantNotificationSubscriptions] = useState<
    NotificationSubscriptionRecord[]
  >([]);
  const [demoFoodPartners, setDemoFoodPartners] = useState<FoodPartner[]>(() =>
    demoEnabled ? DEMO_FOOD_PARTNERS : [],
  );
  const [firestoreFoodPartners, setFirestoreFoodPartners] = useState<FoodPartner[]>([]);
  const [demoFoodSchedules, setDemoFoodSchedules] = useState<FoodTruckSchedule[]>(() =>
    demoEnabled ? DEMO_FOOD_SCHEDULES : [],
  );
  const [firestoreFoodSchedules, setFirestoreFoodSchedules] = useState<FoodTruckSchedule[]>([]);
  const [demoPets, setDemoPets] = useState<CommunityPet[]>(() => (demoEnabled ? DEMO_PETS : []));
  const [firestorePets, setFirestorePets] = useState<CommunityPet[]>([]);
  const [eventConfirmationsByEventId, setEventConfirmationsByEventId] = useState<
    Record<string, EventConfirmationRecord[]>
  >(() => (demoEnabled ? buildInitialDemoConfirmations() : {}));
  const [adminFirestoreSuggestions, setAdminFirestoreSuggestions] = useState<ResidentSuggestion[]>(
    [],
  );
  const [menuItemsByPartnerId, setMenuItemsByPartnerId] = useState<
    Record<string, FoodMenuItem[]>
  >(() => (demoEnabled ? buildInitialDemoMenuItems() : {}));
  const [demoSponsors, setDemoSponsors] = useState<Sponsor[]>(() =>
    demoEnabled ? DEMO_SPONSORS : [],
  );
  const [firestoreSponsors, setFirestoreSponsors] = useState<Sponsor[]>([]);
  const [demoCommercialGuide, setDemoCommercialGuide] = useState<CommercialGuideItem[]>(() =>
    demoEnabled ? DEMO_COMMERCIAL_GUIDE : [],
  );
  const [firestoreCommercialGuide, setFirestoreCommercialGuide] = useState<CommercialGuideItem[]>(
    [],
  );
  const [demoMemoryAlbums, setDemoMemoryAlbums] = useState<MemoryAlbum[]>(() =>
    demoEnabled ? DEMO_MEMORY_ALBUMS : [],
  );
  const [firestoreMemoryAlbums, setFirestoreMemoryAlbums] = useState<MemoryAlbum[]>([]);
  const [demoMemoryPhotos, setDemoMemoryPhotos] = useState<MemoryPhoto[]>(() =>
    demoEnabled ? DEMO_MEMORY_PHOTOS : [],
  );
  const [firestoreMemoryPhotos, setFirestoreMemoryPhotos] = useState<MemoryPhoto[]>([]);
  const [likedMemoryPhotoIds, setLikedMemoryPhotoIds] = useState<string[]>([]);
  const [gymSettings, setGymSettings] = useState<GymSettings>(() =>
    buildDefaultGymSettings(initialDefaultTenantId),
  );
  const [firestoreGymCategories, setFirestoreGymCategories] = useState<GymEquipmentCategory[]>([]);
  const [firestoreGymMuscleGroups, setFirestoreGymMuscleGroups] = useState<GymMuscleGroup[]>([]);
  const [firestoreGymEquipment, setFirestoreGymEquipment] = useState<GymEquipment[]>([]);
  const [favoriteGymEquipmentIds, setFavoriteGymEquipmentIds] = useState<string[]>([]);
  const [gymLoading, setGymLoading] = useState<boolean>(false);
  const [gymProfessionals, setGymProfessionals] = useState<GymProfessional[]>([]);
  const [adminGymProfessionals, setAdminGymProfessionals] = useState<GymProfessional[]>([]);
  const [adminGymVerifications, setAdminGymVerifications] = useState<
    Record<string, GymProfessionalVerificationDossier>
  >({});
  const [ownGymProfessional, setOwnGymProfessional] = useState<GymProfessional | null>(null);
  const [ownGymResidentProfile, setOwnGymResidentProfile] = useState<GymResidentProfile | null>(
    null,
  );
  const [residentGymLinks, setResidentGymLinks] = useState<GymProfessionalLink[]>([]);
  const [professionalGymLinks, setProfessionalGymLinks] = useState<GymProfessionalLink[]>([]);
  const [approvedMembersDirectory, setApprovedMembersDirectory] = useState<
    ApprovedResidentSummary[]
  >([]);
  const [personalBackendVerification, setPersonalBackendVerification] =
    useState<GymPersonalBackendVerification | null>(null);
  const [gymProfessionalsLoading, setGymProfessionalsLoading] = useState<boolean>(false);
  const [campaignsBySponsorId, setCampaignsBySponsorId] = useState<
    Record<string, SponsorCampaign[]>
  >(() => (demoEnabled ? buildInitialDemoSponsorCampaigns() : {}));
  const [trackedSponsorViewIds, setTrackedSponsorViewIds] = useState<string[]>([]);
  const [eventSchedulesByEventId, setEventSchedulesByEventId] = useState<
    Record<string, EventScheduleItem[]>
  >(() => (demoEnabled ? DEMO_EVENT_SCHEDULES : {}));
  const [polls, setPolls] = useState<CommunityPoll[]>(() => (demoEnabled ? DEMO_POLLS : []));
  const [votedPolls, setVotedPolls] = useState<Record<string, string>>({});
  const [rsvps, setRsvps] = useState<Record<string, RsvpRecord>>((): Record<string, RsvpRecord> =>
    demoEnabled
      ? {
          'evt-natal-encantado-2026': {
            eventId: 'evt-natal-encantado-2026',
            displayName: 'Família Moradora',
            adultsCount: 2,
            childrenCount: 1,
            guestsCount: 0,
            status: 'confirmed',
            confirmedAt: '05/12/2026',
            persistedToFirestore: false,
          },
        }
      : {},
  );
  const [favoriteEventIds, setFavoriteEventIds] = useState<string[]>(() =>
    demoEnabled ? ['evt-natal-encantado-2026'] : [],
  );
  const [favoritePartnerIds, setFavoritePartnerIds] = useState<string[]>(() =>
    demoEnabled ? ['fp-parrilla-nascentes'] : [],
  );
  const [readAnnouncementIds, setReadAnnouncementIds] = useState<string[]>([]);
  const [demoSuggestions, setDemoSuggestions] = useState<ResidentSuggestion[]>(() =>
    demoEnabled
      ? [
          {
            suggestionId: 'sug-demo-01',
            tenantId: 'chacara-das-nascentes',
            userId: 'resident-demo-uid',
            authorDisplayName: 'Família Moradora',
            category: 'Eventos & Programação',
            message:
              'Incluir oficina de pintura em madeira para as crianças durante o Natal Encantado.',
            status: 'in_review',
            adminReply:
              'Recebido pela Comissão de Eventos! Estamos verificando monitores infantis para o espaço kids.',
            repliedByName: 'Gestão Comunitária',
            createdAtLabel: '04/12/2026',
            isDemoData: true,
          },
        ]
      : [],
  );
  const [firestoreSuggestions, setFirestoreSuggestions] = useState<ResidentSuggestion[]>([]);
  const [isResidentCloudSynced, setIsResidentCloudSynced] = useState<boolean>(false);

  const activeTenant =
    tenants.find((t) => t.tenantId === activeTenantId) || tenants[0];

  useEffect(() => {
    document.documentElement.style.setProperty('--tenant-primary', activeTenant.primaryColor);
    document.documentElement.style.setProperty('--tenant-secondary', activeTenant.secondaryColor);
    document.documentElement.style.setProperty('--tenant-accent', activeTenant.accentColor);
  }, [activeTenant]);

  const loadCurrentUserFirestoreProfile = useCallback(
    async (user: FirebaseUser, currentTenant: Tenant): Promise<ApprovalStatus> => {
      setProfileLoading(true);
      try {
        if (!user.emailVerified) {
          setResidentMembership(null);
          setResidentPrivateProfile(null);
          setActiveRole(UserRole.RESIDENT);
          setApprovalStatus(ApprovalStatus.PENDING_APPROVAL);
          return ApprovalStatus.PENDING_APPROVAL;
        }

        // BUG-002: após a confirmação do e-mail, o ID Token em cache ainda traz
        // `email_verified: false` e as regras negariam todo acesso. Renova antes de ler.
        await ensureVerifiedIdToken(user, (err) =>
          logTechnicalError('auth.ensureVerifiedIdToken', err),
        );

        if (isBootstrappedSuperAdminEmail(user.email)) {
          await ensureTenantProvisionedInFirestore(currentTenant);
        }

        try {
          const { membership, privateProfile } = await fetchResidentProfileAndMembership(
            currentTenant.tenantId,
            user.uid,
          );
          setResidentMembership(membership);
          setResidentPrivateProfile(privateProfile);

          if (isBootstrappedSuperAdminEmail(user.email)) {
            setActiveRole(UserRole.SUPER_ADMIN_MODTRAX);
            setApprovalStatus(ApprovalStatus.APPROVED);
            return ApprovalStatus.APPROVED;
          }
          if (membership) {
            setActiveRole(membership.role);
            setApprovalStatus(membership.status);
            return membership.status;
          }
          setActiveRole(UserRole.RESIDENT);
          setApprovalStatus(ApprovalStatus.PENDING_APPROVAL);
          return ApprovalStatus.PENDING_APPROVAL;
        } catch (err) {
          // Caso o documento ainda não exista no tenant (ou a leitura tenha sido negada)
          logTechnicalError('profile.load', err);
          if (isBootstrappedSuperAdminEmail(user.email)) {
            setActiveRole(UserRole.SUPER_ADMIN_MODTRAX);
            setApprovalStatus(ApprovalStatus.APPROVED);
            return ApprovalStatus.APPROVED;
          }
          setResidentMembership(null);
          setResidentPrivateProfile(null);
          setActiveRole(UserRole.RESIDENT);
          setApprovalStatus(ApprovalStatus.PENDING_APPROVAL);
          return ApprovalStatus.PENDING_APPROVAL;
        }
      } finally {
        setProfileLoading(false);
      }
    },
    [],
  );

  const refreshCurrentUserProfile = useCallback(async (): Promise<{
    emailVerified: boolean;
    approvalStatus: ApprovalStatus;
  }> => {
    const current = auth.currentUser;
    if (!current) {
      setFirebaseUser(null);
      setResidentMembership(null);
      setResidentPrivateProfile(null);
      setActiveRole(UserRole.RESIDENT);
      setApprovalStatus(ApprovalStatus.PENDING_APPROVAL);
      return { emailVerified: false, approvalStatus: ApprovalStatus.PENDING_APPROVAL };
    }
    try {
      await current.reload();
    } catch {
      // Continua com a sessão atual caso reload falhe momentaneamente
    }
    const refreshedUser = auth.currentUser || current;
    setFirebaseUser(refreshedUser);
    const nextStatus = await loadCurrentUserFirestoreProfile(refreshedUser, activeTenant);
    return {
      emailVerified: Boolean(refreshedUser.emailVerified),
      approvalStatus: nextStatus,
    };
  }, [activeTenant, loadCurrentUserFirestoreProfile]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      if (user) {
        // BUG-001: nunca reaproveitar o perfil da conta anterior (troca de conta na mesma aba)
        setResidentMembership((prev) => (prev && prev.userId !== user.uid ? null : prev));
        setResidentPrivateProfile((prev) => (prev && prev.userId !== user.uid ? null : prev));
        setProfileLoading(true);
        setAuthReady(true);
        void loadCurrentUserFirestoreProfile(user, activeTenant);
      } else {
        setResidentMembership(null);
        setResidentPrivateProfile(null);
        setActiveRole(UserRole.RESIDENT);
        setApprovalStatus(ApprovalStatus.PENDING_APPROVAL);
        setProfileLoading(false);
        setAuthReady(true);
      }
    });
    void testConnection().then(setFirebaseStatus);
    return unsubscribe;
  }, [activeTenant, loadCurrentUserFirestoreProfile]);

  const refreshResidentDirectory = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    try {
      const items = await listTenantResidentsForAdmin(activeTenant.tenantId);
      setFirestoreDirectory(items);
    } catch {
      // Usuário atual não é admin do tenant no Firestore; mantém registros demonstrativos
    }
  }, [activeTenant.tenantId, firebaseUser]);

  const refreshEvents = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    try {
      const items = await listTenantEventsFromFirestore(activeTenant.tenantId);
      setFirestoreEvents(items);
      if (items.length > 0) {
        const fetchedRsvps = await fetchResidentRsvpsFromFirestore(
          activeTenant.tenantId,
          items.map((e) => e.eventId),
          firebaseUser.uid,
        );
        if (Object.keys(fetchedRsvps).length > 0) {
          setRsvps((prev) => ({
            ...prev,
            ...Object.fromEntries(
              Object.entries(fetchedRsvps).map(([evtId, rec]) => [
                evtId,
                {
                  eventId: rec.eventId,
                  adultsCount: rec.adultsCount,
                  childrenCount: rec.childrenCount,
                  guestsCount: rec.guestsCount,
                  status: rec.status,
                  confirmedAt: rec.confirmedAt,
                  persistedToFirestore: true,
                } satisfies RsvpRecord,
              ]),
            ),
          }));
        }
      }
    } catch {
      // Usuário não aprovado no Firestore ou coleção vazia; mantém registros demonstrativos
    }
  }, [activeTenant.tenantId, firebaseUser]);

  const refreshAnnouncements = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    try {
      const items = canManageCommunications(activeRole)
        ? await listAllTenantAnnouncementsFromFirestore(activeTenant.tenantId)
        : await listTenantAnnouncementsFromFirestore(activeTenant.tenantId);
      setFirestoreAnnouncements(items);
    } catch {
      // Mantém comunicados existentes caso o usuário não tenha vínculo aprovado
    }
  }, [activeRole, activeTenant.tenantId, firebaseUser]);

  const refreshNotificationSubscriptions = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified || !canManageCommunications(activeRole)) {
      return;
    }
    try {
      const items = await listTenantNotificationSubscriptionsFromFirestore(activeTenant.tenantId);
      setTenantNotificationSubscriptions(items);
    } catch {
      // Mantém lista vazia caso o usuário não possua papel de comunicação no Firestore
    }
  }, [activeRole, activeTenant.tenantId, firebaseUser]);

  const refreshFoodPartners = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    try {
      const items = canManageGastronomy(activeRole)
        ? await listAllTenantFoodPartnersFromFirestore(activeTenant.tenantId)
        : await listTenantFoodPartnersFromFirestore(activeTenant.tenantId);
      setFirestoreFoodPartners(items);
    } catch {
      // Mantém estabelecimentos atuais caso o usuário não tenha vínculo aprovado
    }
  }, [activeRole, activeTenant.tenantId, firebaseUser]);

  const refreshSponsors = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    try {
      const items = canManageSponsors(activeRole)
        ? await listAllTenantSponsorsFromFirestore(activeTenant.tenantId)
        : await listTenantSponsorsFromFirestore(activeTenant.tenantId);
      setFirestoreSponsors(items);
    } catch {
      // Mantém patrocinadores atuais caso o usuário não tenha vínculo aprovado
    }
  }, [activeRole, activeTenant.tenantId, firebaseUser]);

  const refreshCommercialGuide = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    try {
      const items = await listTenantCommercialGuideFromFirestore(activeTenant.tenantId);
      setFirestoreCommercialGuide(items);
    } catch {
      // Mantém guia demonstrativo caso o usuário não tenha vínculo aprovado no Firestore
    }
  }, [activeTenant.tenantId, firebaseUser]);

  const refreshMemoryWall = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    const [albumsRes, photosRes] = await Promise.allSettled([
      listTenantMemoryAlbumsFromFirestore(activeTenant.tenantId),
      listTenantMemoryPhotosFromFirestore(activeTenant.tenantId),
    ]);
    if (albumsRes.status === 'fulfilled') setFirestoreMemoryAlbums(albumsRes.value);
    if (photosRes.status === 'fulfilled') setFirestoreMemoryPhotos(photosRes.value);
  }, [activeTenant.tenantId, firebaseUser]);

  const refreshGymModule = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    setGymLoading(true);
    try {
      const [settingsRes, catsRes, mgsRes, eqRes, favsRes] = await Promise.allSettled([
        getGymSettingsFromFirestore(activeTenant.tenantId),
        listGymCategoriesFromFirestore(activeTenant.tenantId),
        listGymMuscleGroupsFromFirestore(activeTenant.tenantId),
        listGymEquipmentFromFirestore(activeTenant.tenantId),
        getUserGymFavoritesFromFirestore(activeTenant.tenantId, firebaseUser.uid),
      ]);
      if (settingsRes.status === 'fulfilled') setGymSettings(settingsRes.value);
      if (catsRes.status === 'fulfilled') setFirestoreGymCategories(catsRes.value);
      if (mgsRes.status === 'fulfilled') setFirestoreGymMuscleGroups(mgsRes.value);
      if (eqRes.status === 'fulfilled') setFirestoreGymEquipment(eqRes.value);
      if (favsRes.status === 'fulfilled') setFavoriteGymEquipmentIds(favsRes.value);
    } finally {
      setGymLoading(false);
    }
  }, [activeTenant.tenantId, firebaseUser]);

  const refreshGymProfessionals = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    setGymProfessionalsLoading(true);
    try {
      const [approvedRes, ownProfRes, ownResidentRes, resLinksRes] = await Promise.allSettled([
        listApprovedGymProfessionalsFromFirestore(activeTenant.tenantId),
        getOwnGymProfessionalProfileFromFirestore(activeTenant.tenantId, firebaseUser.uid),
        getOwnGymResidentProfileFromFirestore(activeTenant.tenantId, firebaseUser.uid),
        listResidentGymLinksFromFirestore(activeTenant.tenantId, firebaseUser.uid),
      ]);

      if (approvedRes.status === 'fulfilled') setGymProfessionals(approvedRes.value);
      const resolvedOwnProf = ownProfRes.status === 'fulfilled' ? ownProfRes.value : null;
      if (ownProfRes.status === 'fulfilled') setOwnGymProfessional(resolvedOwnProf);
      if (ownResidentRes.status === 'fulfilled') setOwnGymResidentProfile(ownResidentRes.value);
      if (resLinksRes.status === 'fulfilled') setResidentGymLinks(resLinksRes.value);

      const isMaster = canManageGymMaster(activeRole);
      const isActiveProf = isGymProfessionalActiveAndVerified(resolvedOwnProf);

      const extraTasks: Array<Promise<void>> = [];
      if (isMaster) {
        extraTasks.push(
          listAllGymProfessionalsForMasterFromFirestore(activeTenant.tenantId)
            .then((items) => setAdminGymProfessionals(items))
            .catch(() => {}),
        );
        extraTasks.push(
          listGymProfessionalVerificationsFromFirestore(activeTenant.tenantId)
            .then((map) => setAdminGymVerifications(map))
            .catch(() => {}),
        );
      }
      if (isActiveProf) {
        extraTasks.push(
          listProfessionalGymLinksFromFirestore(activeTenant.tenantId, firebaseUser.uid)
            .then((links) => setProfessionalGymLinks(links))
            .catch(() => {}),
        );
      } else {
        setProfessionalGymLinks([]);
      }
      if (isMaster || isActiveProf) {
        extraTasks.push(
          listApprovedTenantMembersZeroPii(activeTenant.tenantId)
            .then((members) => setApprovedMembersDirectory(members))
            .catch(() => {}),
        );
      } else {
        setApprovedMembersDirectory([]);
      }

      if (extraTasks.length > 0) {
        await Promise.allSettled(extraTasks);
      }
    } finally {
      setGymProfessionalsLoading(false);
    }
  }, [activeRole, activeTenant.tenantId, firebaseUser]);

  const verifyPersonalPortalSession = useCallback(async (): Promise<GymPersonalBackendVerification> => {
    const result = await verifyPersonalPortalSessionWithBackend(activeTenant.tenantId);
    setPersonalBackendVerification(result);
    return result;
  }, [activeTenant.tenantId]);

  const refreshFoodSchedules = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    try {
      const items = await listFoodTruckSchedulesFromFirestore(activeTenant.tenantId);
      setFirestoreFoodSchedules(items);
    } catch {
      // Mantém calendário demonstrativo caso o usuário não possua vínculo aprovado no Firestore
    }
  }, [activeTenant.tenantId, firebaseUser]);

  const refreshPets = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    try {
      const items = await listCommunityPetsFromFirestore(activeTenant.tenantId);
      setFirestorePets(items);
    } catch {
      // Mantém lista demonstrativa caso o usuário não possua vínculo aprovado no Firestore
    }
  }, [activeTenant.tenantId, firebaseUser]);

  const refreshAdminSuggestions = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified || !canManageParticipation(activeRole)) {
      return;
    }
    try {
      const items = await listTenantSuggestionsForAdminFromFirestore(activeTenant.tenantId);
      setAdminFirestoreSuggestions(items);
    } catch {
      // Mantém sugestões locais caso o usuário não possua permissão de gestão no Firestore
    }
  }, [activeRole, activeTenant.tenantId, firebaseUser]);

  const refreshResidentCloudData = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      setIsResidentCloudSynced(false);
      return;
    }

    const [
      annsRes,
      foodRes,
      foodSchRes,
      petsRes,
      sponsorsRes,
      guideRes,
      memAlbumsRes,
      memPhotosRes,
      prefsRes,
      sugRes,
      subRes,
    ] = await Promise.allSettled([
      listTenantAnnouncementsFromFirestore(activeTenant.tenantId),
      listTenantFoodPartnersFromFirestore(activeTenant.tenantId),
      listFoodTruckSchedulesFromFirestore(activeTenant.tenantId),
      listCommunityPetsFromFirestore(activeTenant.tenantId),
      listTenantSponsorsFromFirestore(activeTenant.tenantId),
      listTenantCommercialGuideFromFirestore(activeTenant.tenantId),
      listTenantMemoryAlbumsFromFirestore(activeTenant.tenantId),
      listTenantMemoryPhotosFromFirestore(activeTenant.tenantId),
      fetchResidentPreferencesFromFirestore(activeTenant.tenantId, firebaseUser.uid),
      listResidentSuggestionsFromFirestore(activeTenant.tenantId, firebaseUser.uid),
      fetchNotificationSubscriptionFromFirestore(activeTenant.tenantId, firebaseUser.uid),
    ]);

    if (annsRes.status === 'fulfilled') setFirestoreAnnouncements(annsRes.value);
    if (foodRes.status === 'fulfilled') setFirestoreFoodPartners(foodRes.value);
    if (foodSchRes.status === 'fulfilled') setFirestoreFoodSchedules(foodSchRes.value);
    if (petsRes.status === 'fulfilled') setFirestorePets(petsRes.value);
    if (sponsorsRes.status === 'fulfilled') setFirestoreSponsors(sponsorsRes.value);
    if (guideRes.status === 'fulfilled') setFirestoreCommercialGuide(guideRes.value);
    if (memAlbumsRes.status === 'fulfilled') setFirestoreMemoryAlbums(memAlbumsRes.value);
    if (memPhotosRes.status === 'fulfilled') setFirestoreMemoryPhotos(memPhotosRes.value);
    if (prefsRes.status === 'fulfilled' && prefsRes.value) {
      setFavoriteEventIds(prefsRes.value.favoriteEventIds);
      setFavoritePartnerIds(prefsRes.value.favoritePartnerIds);
      setReadAnnouncementIds(prefsRes.value.readAnnouncementIds);
    }
    if (sugRes.status === 'fulfilled') {
      setFirestoreSuggestions(sugRes.value);
    }
    if (subRes.status === 'fulfilled') {
      setNotificationSubscription(subRes.value);
    }
    setIsResidentCloudSynced(
      annsRes.status === 'fulfilled' ||
        foodSchRes.status === 'fulfilled' ||
        petsRes.status === 'fulfilled' ||
        guideRes.status === 'fulfilled' ||
        memAlbumsRes.status === 'fulfilled' ||
        prefsRes.status === 'fulfilled' ||
        sugRes.status === 'fulfilled' ||
        subRes.status === 'fulfilled',
    );
  }, [activeTenant.tenantId, firebaseUser]);

  useEffect(() => {
    if (
      firebaseUser &&
      firebaseUser.emailVerified &&
      approvalStatus === ApprovalStatus.APPROVED
    ) {
      void refreshEvents();
      void refreshResidentCloudData();
    } else {
      setFirestoreEvents([]);
      setFirestoreAnnouncements([]);
      setFirestoreFoodPartners([]);
      setFirestoreFoodSchedules([]);
      setFirestorePets([]);
      setFirestoreSponsors([]);
      setFirestoreCommercialGuide([]);
      setFirestoreMemoryAlbums([]);
      setFirestoreMemoryPhotos([]);
      setFirestoreSuggestions([]);
      setAdminFirestoreSuggestions([]);
      setNotificationSubscription(null);
      setTenantNotificationSubscriptions([]);
      setIsResidentCloudSynced(false);
    }
  }, [approvalStatus, firebaseUser, refreshEvents, refreshResidentCloudData]);

  useEffect(() => {
    if (
      firebaseUser &&
      firebaseUser.emailVerified &&
      canManageCommunications(activeRole)
    ) {
      void refreshAnnouncements();
      void refreshNotificationSubscriptions();
    }
  }, [activeRole, firebaseUser, refreshAnnouncements, refreshNotificationSubscriptions]);

  useEffect(() => {
    if (
      firebaseUser &&
      firebaseUser.emailVerified &&
      canManageGastronomy(activeRole)
    ) {
      void refreshFoodPartners();
      void refreshFoodSchedules();
    }
  }, [activeRole, firebaseUser, refreshFoodPartners, refreshFoodSchedules]);

  useEffect(() => {
    if (
      firebaseUser &&
      firebaseUser.emailVerified &&
      canManageSponsors(activeRole)
    ) {
      void refreshSponsors();
    }
  }, [activeRole, firebaseUser, refreshSponsors]);

  useEffect(() => {
    if (
      firebaseUser &&
      firebaseUser.emailVerified &&
      canManageCommercialGuide(activeRole)
    ) {
      void refreshCommercialGuide();
    }
  }, [activeRole, firebaseUser, refreshCommercialGuide]);

  useEffect(() => {
    if (
      firebaseUser &&
      firebaseUser.emailVerified &&
      canManageMemoryWall(activeRole)
    ) {
      void refreshMemoryWall();
    }
  }, [activeRole, firebaseUser, refreshMemoryWall]);

  useEffect(() => {
    if (
      firebaseUser &&
      firebaseUser.emailVerified &&
      (approvalStatus === ApprovalStatus.APPROVED || canManageGymMaster(activeRole))
    ) {
      void refreshGymModule();
      void refreshGymProfessionals();
    } else if (!firebaseUser) {
      setFirestoreGymEquipment([]);
      setFirestoreGymCategories([]);
      setFirestoreGymMuscleGroups([]);
      setFavoriteGymEquipmentIds([]);
      setGymSettings(buildDefaultGymSettings(activeTenant.tenantId));
      setGymProfessionals([]);
      setAdminGymProfessionals([]);
      setAdminGymVerifications({});
      setOwnGymProfessional(null);
      setOwnGymResidentProfile(null);
      setResidentGymLinks([]);
      setProfessionalGymLinks([]);
      setApprovedMembersDirectory([]);
      setPersonalBackendVerification(null);
    }
  }, [
    activeRole,
    activeTenant.tenantId,
    approvalStatus,
    firebaseUser,
    refreshGymModule,
    refreshGymProfessionals,
  ]);

  useEffect(() => {
    if (
      firebaseUser &&
      firebaseUser.emailVerified &&
      canManageParticipation(activeRole)
    ) {
      void refreshAdminSuggestions();
    }
  }, [activeRole, firebaseUser, refreshAdminSuggestions]);

  useEffect(() => {
    if (
      firebaseUser &&
      (activeRole === UserRole.SUPER_ADMIN_MODTRAX ||
        activeRole === UserRole.COMMUNITY_ADMIN)
    ) {
      void refreshResidentDirectory();
    }
  }, [activeRole, firebaseUser, refreshResidentDirectory]);

  const signInWithGoogle = async () => {
    await loginWithGooglePopup();
  };

  const signInWithEmail = async (email: string, password: string) => {
    await loginWithEmailPassword(email, password);
  };

  const registerWithEmail = async (fullName: string, email: string, password: string) => {
    await registerWithEmailPassword({ fullName, email, password });
  };

  const sendPasswordReset = async (email: string) => {
    await requestPasswordReset(email);
  };

  const resendVerification = async () => {
    await resendVerificationEmail();
  };

  const logout = async () => {
    await signOut(auth);
  };

  const saveResidentRegistration = async (
    input: Omit<ResidentRegistrationInput, 'tenantId' | 'userId'>,
  ): Promise<{ ok: boolean; message: string }> => {
    if (!firebaseUser) {
      return {
        ok: false,
        message: 'Faça login com sua conta antes de salvar os dados cadastrais no Cloud Firestore.',
      };
    }

    try {
      const result = await registerOrUpdateResidentInFirestore(
        {
          ...input,
          tenantId: activeTenant.tenantId,
          userId: firebaseUser.uid,
        },
        activeTenant,
      );
      setResidentMembership(result.membership);
      setResidentPrivateProfile(result.privateProfile);
      setActiveRole(result.membership.role);
      setApprovalStatus(result.membership.status);
      await refreshResidentDirectory();

      return {
        ok: true,
        message:
          result.membership.status === ApprovalStatus.APPROVED
            ? 'Cadastro salvo com sucesso.'
            : 'Cadastro enviado com sucesso! Seu status atual é: Aguardando aprovação da administração.',
      };
    } catch (err) {
      logTechnicalError('resident.saveRegistration', err);
      return { ok: false, message: toFriendlyErrorMessage(err) };
    }
  };

  const updateResidentStatusAndRole = async (input: {
    targetUserId: string;
    role: UserRole;
    status: ApprovalStatus;
    displayName: string;
    isDemoRecord?: boolean;
  }) => {
    if (input.isDemoRecord) {
      setDemoDirectory((prev) =>
        prev.map((item) =>
          item.membership.userId === input.targetUserId
            ? {
                ...item,
                membership: {
                  ...item.membership,
                  role: input.role,
                  status: input.status,
                  displayName: input.displayName,
                },
              }
            : item,
        ),
      );
      return;
    }

    await updateResidentMembershipByAdmin({
      tenantId: activeTenant.tenantId,
      targetUserId: input.targetUserId,
      role: input.role,
      status: input.status,
      displayName: input.displayName,
    });

    if (firebaseUser && input.targetUserId === firebaseUser.uid) {
      setActiveRole(input.role);
      setApprovalStatus(input.status);
    }

    await refreshResidentDirectory();
  };

  const correctResidentLot = async (
    targetUserId: string,
    lot: string,
  ): Promise<{ ok: boolean; message: string }> => {
    try {
      const houseNumber = await updateResidentLotByAdmin({
        tenantId: activeTenant.tenantId,
        targetUserId,
        lot,
      });
      if (firebaseUser && targetUserId === firebaseUser.uid) {
        setResidentPrivateProfile((prev) => (prev ? { ...prev, houseNumber } : prev));
      }
      await refreshResidentDirectory();
      return { ok: true, message: `Lote atualizado para "${houseNumber}".` };
    } catch (err) {
      logTechnicalError('resident.correctLot', err);
      return { ok: false, message: toFriendlyErrorMessage(err) };
    }
  };

  const provisionTenantInFirestore = async (tenant: Tenant) => {
    return ensureTenantProvisionedInFirestore(tenant);
  };

  const saveTenantConfig = async (input: {
    tenantId: string;
    name: string;
    slug: string;
    slogan: string;
    primaryColor: string;
    secondaryColor: string;
    accentColor: string;
    status: 'active' | 'suspended' | 'onboarding';
  }) => {
    setTenants((prev) => {
      const exists = prev.some((t) => t.tenantId === input.tenantId);
      if (exists) {
        return prev.map((t) =>
          t.tenantId === input.tenantId
            ? {
                ...t,
                name: input.name,
                slug: input.slug,
                slogan: input.slogan,
                primaryColor: input.primaryColor,
                secondaryColor: input.secondaryColor,
                accentColor: input.accentColor,
                status: input.status,
              }
            : t,
        );
      }
      return [
        ...prev,
        {
          tenantId: input.tenantId,
          name: input.name,
          slug: input.slug,
          slogan: input.slogan,
          primaryColor: input.primaryColor,
          secondaryColor: input.secondaryColor,
          accentColor: input.accentColor,
          status: input.status,
          ownerId: firebaseUser?.uid || 'modtrax-platform',
          cityState: 'Nova Comunidade Multi-Tenant',
          householdsCount: 100,
          activeModules: ['resident_app', 'events', 'communications'],
        },
      ];
    });

    if (firebaseUser && firebaseUser.emailVerified) {
      await createOrUpdateTenantInFirestore(input);
    }
  };

  const saveEvent = async (
    input: EventUpsertInput,
  ): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const validation = validateEventInput(input);
    if (!validation.valid) {
      return {
        ok: false,
        message: validation.errors.join(' '),
        persistedToFirestore: false,
      };
    }

    const existsInFirestore = firestoreEvents.some((e) => e.eventId === input.eventId);

    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        const saved = await saveEventInFirestore(input, existsInFirestore);
        if (!existsInFirestore) {
          try {
            const { ensureEventPassQrConfigInFirestore } = await import(
              '../services/chacaraPassService'
            );
            await ensureEventPassQrConfigInFirestore({
              tenantId: input.tenantId,
              event: saved,
              actorDisplayName: firebaseUser.displayName || 'Gestor Geral',
            });
          } catch {
            // QR será inicializado sob demanda ao abrir o modal se o perfil não for Gestor Geral
          }
        }
        setFirestoreEvents((prev) => {
          const rest = prev.filter((e) => e.eventId !== saved.eventId);
          return [...rest, saved].sort((a, b) => a.startDate.localeCompare(b.startDate));
        });
        return {
          ok: true,
          message: existsInFirestore
            ? `Evento "${saved.title}" atualizado no Cloud Firestore.`
            : `Evento "${saved.title}" criado com QR Code exclusivo do Chácara Pass no Cloud Firestore.`,
          persistedToFirestore: true,
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Falha ao gravar evento no Cloud Firestore (verifique suas permissões RBAC).',
          persistedToFirestore: false,
        };
      }
    }

    // Fallback de sessão local quando não autenticado no Firebase (explicitamente marcado como Demo)
    const localRecord: CommunityEvent = {
      eventId: input.eventId,
      tenantId: input.tenantId,
      title: input.title.trim(),
      description: input.description.trim(),
      category: input.category.trim(),
      location: input.location.trim(),
      startDate: input.startDate.trim(),
      endDate: input.endDate.trim(),
      timeRange: input.timeRange.trim(),
      coverImage:
        (input.coverImage || '').trim() ||
        '/src/assets/images/chacara_landscape_aerial_1796588530129.jpg',
      visibility: input.visibility,
      status: input.status,
      estimatedAudience: Math.trunc(input.estimatedAudience),
      confirmedAdults: 0,
      confirmedChildren: 0,
      confirmedGuests: 0,
      attractions: input.attractions,
      foodPartnersIds: input.foodPartnersIds,
      sponsorIds: input.sponsorIds,
      regulationSummary: (input.regulationSummary || '').trim(),
      audienceClassification: input.audienceClassification.trim(),
      authorId: 'sessao-demonstrativa',
      passEditionYear: input.passEditionYear ?? 2027,
      passCountsForEdition: input.passCountsForEdition ?? true,
      passStampImageUrl: input.passStampImageUrl,
      passStampSubtitle: input.passStampSubtitle,
      passCheckinEnabled: input.passCheckinEnabled ?? false,
      isDemoData: true,
    };

    setDemoEvents((prev) => {
      const rest = prev.filter((e) => e.eventId !== localRecord.eventId);
      return [...rest, localRecord].sort((a, b) => a.startDate.localeCompare(b.startDate));
    });

    return {
      ok: true,
      message: `Evento "${localRecord.title}" salvo na sessão demonstrativa. Faça login com conta verificada de gestor para persistir no Cloud Firestore.`,
      persistedToFirestore: false,
    };
  };

  const removeEvent = async (
    eventId: string,
    isDemoRecord?: boolean,
  ): Promise<{ ok: boolean; message: string }> => {
    if (isDemoRecord) {
      setDemoEvents((prev) => prev.filter((e) => e.eventId !== eventId));
      return { ok: true, message: 'Evento demonstrativo removido da visualização local.' };
    }
    try {
      await deleteEventFromFirestore(activeTenant.tenantId, eventId);
      setFirestoreEvents((prev) => prev.filter((e) => e.eventId !== eventId));
      return { ok: true, message: 'Evento excluído permanentemente do Cloud Firestore.' };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Apenas o Administrador da Comunidade pode excluir eventos no Cloud Firestore.',
      };
    }
  };

  const loadEventSchedules = useCallback(
    async (eventId: string, isDemoRecord?: boolean) => {
      if (isDemoRecord || !firebaseUser || !firebaseUser.emailVerified) return;
      try {
        const items = await listEventSchedulesFromFirestore(activeTenant.tenantId, eventId);
        setEventSchedulesByEventId((prev) => ({ ...prev, [eventId]: items }));
      } catch {
        // Mantém agenda existente em caso de ausência de permissão
      }
    },
    [activeTenant.tenantId, firebaseUser],
  );

  const addEventSchedule = async (
    input: EventScheduleInput,
    isEventInFirestore: boolean,
  ): Promise<{ ok: boolean; message: string }> => {
    const validation = validateEventScheduleInput(input);
    if (!validation.valid) {
      return { ok: false, message: validation.errors.join(' ') };
    }

    if (isEventInFirestore && firebaseUser && firebaseUser.emailVerified) {
      try {
        const created = await saveEventScheduleInFirestore(input);
        setEventSchedulesByEventId((prev) => ({
          ...prev,
          [input.eventId]: [...(prev[input.eventId] || []), created].sort((a, b) =>
            a.timeSlot.localeCompare(b.timeSlot),
          ),
        }));
        return { ok: true, message: 'Atividade adicionada à programação no Cloud Firestore.' };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Erro ao salvar atividade na programação do evento.',
        };
      }
    }

    const demoItem: EventScheduleItem = {
      ...input,
      authorId: firebaseUser?.uid || 'comissao-demo',
      isDemoData: true,
    };
    setEventSchedulesByEventId((prev) => ({
      ...prev,
      [input.eventId]: [...(prev[input.eventId] || []), demoItem].sort((a, b) =>
        a.timeSlot.localeCompare(b.timeSlot),
      ),
    }));
    return { ok: true, message: 'Atividade adicionada à programação demonstrativa do evento.' };
  };

  const removeEventSchedule = async (
    eventId: string,
    scheduleId: string,
    isDemoRecord?: boolean,
  ) => {
    if (!isDemoRecord && firebaseUser && firebaseUser.emailVerified) {
      await deleteEventScheduleFromFirestore(activeTenant.tenantId, eventId, scheduleId);
    }
    setEventSchedulesByEventId((prev) => ({
      ...prev,
      [eventId]: (prev[eventId] || []).filter((item) => item.scheduleId !== scheduleId),
    }));
  };

  const submitRsvp = async (input: {
    eventId: string;
    adultsCount: number;
    childrenCount: number;
    guestsCount: number;
    notes?: string;
  }): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const residentDisplayName =
      residentPrivateProfile?.fullName || firebaseUser?.displayName || 'Família Moradora';
    const sanitizedNotes = (input.notes || '').trim();

    const validation = validateEventConfirmationInput({
      tenantId: activeTenant.tenantId,
      eventId: input.eventId,
      userId: firebaseUser?.uid || 'resident-demo-uid',
      displayName: residentDisplayName,
      adultsCount: input.adultsCount,
      childrenCount: input.childrenCount,
      guestsCount: input.guestsCount,
      notes: sanitizedNotes,
    });

    if (!validation.valid) {
      return { ok: false, message: validation.errors.join(' '), persistedToFirestore: false };
    }

    const isFirestoreEvent = firestoreEvents.some((e) => e.eventId === input.eventId);
    const canPersistToCloud = Boolean(
      firebaseUser &&
        firebaseUser.emailVerified &&
        approvalStatus === ApprovalStatus.APPROVED &&
        isFirestoreEvent,
    );

    let persistedToFirestore = false;
    if (canPersistToCloud) {
      try {
        await saveEventConfirmationInFirestore({
          tenantId: activeTenant.tenantId,
          eventId: input.eventId,
          displayName: residentDisplayName,
          adultsCount: input.adultsCount,
          childrenCount: input.childrenCount,
          guestsCount: input.guestsCount,
          notes: sanitizedNotes,
          status: 'confirmed',
        });
        persistedToFirestore = true;
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Não foi possível salvar a confirmação no Cloud Firestore.',
          persistedToFirestore: false,
        };
      }
    }

    const previous = rsvps[input.eventId];
    const prevWasConfirmed = previous?.status === 'confirmed';
    const todayStr = new Date().toLocaleDateString('pt-BR');
    const currentUid = firebaseUser?.uid || 'resident-demo-uid';

    setRsvps((prev) => ({
      ...prev,
      [input.eventId]: {
        eventId: input.eventId,
        displayName: residentDisplayName,
        adultsCount: input.adultsCount,
        childrenCount: input.childrenCount,
        guestsCount: input.guestsCount,
        notes: sanitizedNotes || undefined,
        status: 'confirmed',
        confirmedAt: todayStr,
        persistedToFirestore,
      },
    }));

    setEventConfirmationsByEventId((prev) => {
      const existing = prev[input.eventId] || [];
      const rest = existing.filter((c) => c.userId !== currentUid);
      return {
        ...prev,
        [input.eventId]: [
          {
            confirmationId: `rsvp-${input.eventId}-${currentUid}`,
            tenantId: activeTenant.tenantId,
            eventId: input.eventId,
            userId: currentUid,
            displayName: residentDisplayName,
            adultsCount: input.adultsCount,
            childrenCount: input.childrenCount,
            guestsCount: input.guestsCount,
            notes: sanitizedNotes || undefined,
            status: 'confirmed',
            confirmedAt: todayStr,
            persistedToFirestore,
          },
          ...rest,
        ],
      };
    });

    const applyDelta = (list: CommunityEvent[]) =>
      list.map((evt) => {
        if (evt.eventId !== input.eventId) return evt;
        const deltaAdults = input.adultsCount - (prevWasConfirmed ? previous.adultsCount : 0);
        const deltaChildren = input.childrenCount - (prevWasConfirmed ? previous.childrenCount : 0);
        const deltaGuests = input.guestsCount - (prevWasConfirmed ? previous.guestsCount : 0);
        return {
          ...evt,
          confirmedAdults: Math.max(0, evt.confirmedAdults + deltaAdults),
          confirmedChildren: Math.max(0, evt.confirmedChildren + deltaChildren),
          confirmedGuests: Math.max(0, evt.confirmedGuests + deltaGuests),
        };
      });

    setDemoEvents(applyDelta);
    setFirestoreEvents(applyDelta);

    return {
      ok: true,
      persistedToFirestore,
      message: persistedToFirestore
        ? 'Presença salva no Cloud Firestore para estimativa de público da comissão organizadora (não constitui ingresso ou liberação física na portaria).'
        : 'Presença registrada na sessão local (evento demonstrativo ou conta não autenticada no Firestore). Não constitui ingresso físico.',
    };
  };

  const cancelRsvp = async (
    eventId: string,
  ): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const previous = rsvps[eventId];
    if (!previous || previous.status === 'cancelled') {
      return { ok: true, message: 'Sua presença já estava cancelada para este evento.', persistedToFirestore: false };
    }

    const isFirestoreEvent = firestoreEvents.some((e) => e.eventId === eventId);
    const canPersistToCloud =
      Boolean(firebaseUser && firebaseUser.emailVerified && approvalStatus === ApprovalStatus.APPROVED && isFirestoreEvent);

    let persistedToFirestore = false;
    if (canPersistToCloud) {
      try {
        await saveEventConfirmationInFirestore({
          tenantId: activeTenant.tenantId,
          eventId,
          adultsCount: Math.max(1, previous.adultsCount),
          childrenCount: previous.childrenCount,
          guestsCount: previous.guestsCount,
          status: 'cancelled',
        });
        persistedToFirestore = true;
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Não foi possível cancelar a confirmação no Cloud Firestore.',
          persistedToFirestore: false,
        };
      }
    }

    setRsvps((prev) => ({
      ...prev,
      [eventId]: {
        ...previous,
        status: 'cancelled',
        confirmedAt: new Date().toLocaleDateString('pt-BR'),
        persistedToFirestore,
      },
    }));

    const subtractPrevious = (list: CommunityEvent[]) =>
      list.map((evt) => {
        if (evt.eventId !== eventId) return evt;
        return {
          ...evt,
          confirmedAdults: Math.max(0, evt.confirmedAdults - previous.adultsCount),
          confirmedChildren: Math.max(0, evt.confirmedChildren - previous.childrenCount),
          confirmedGuests: Math.max(0, evt.confirmedGuests - previous.guestsCount),
        };
      });

    setDemoEvents(subtractPrevious);
    setFirestoreEvents(subtractPrevious);

    return {
      ok: true,
      persistedToFirestore,
      message: persistedToFirestore
        ? 'Confirmação de presença cancelada no Cloud Firestore.'
        : 'Confirmação de presença cancelada na sessão local.',
    };
  };

  const persistPreferencesIfAllowed = async (
    nextFavEvents: string[],
    nextFavPartners: string[],
    nextReadAnns: string[],
  ) => {
    if (!firebaseUser || !firebaseUser.emailVerified || approvalStatus !== ApprovalStatus.APPROVED) {
      return;
    }
    try {
      await saveResidentPreferencesInFirestore({
        tenantId: activeTenant.tenantId,
        favoriteEventIds: nextFavEvents,
        favoritePartnerIds: nextFavPartners,
        readAnnouncementIds: nextReadAnns,
      });
    } catch {
      // Mantém estado local responsivo caso o documento de tenant ainda não esteja provisionado
    }
  };

  const toggleFavoriteEvent = async (eventId: string) => {
    const exists = favoriteEventIds.includes(eventId);
    const nextFavEvents = exists
      ? favoriteEventIds.filter((id) => id !== eventId)
      : [...favoriteEventIds, eventId].slice(0, 30);
    setFavoriteEventIds(nextFavEvents);
    await persistPreferencesIfAllowed(nextFavEvents, favoritePartnerIds, readAnnouncementIds);
  };

  const toggleFavoritePartner = async (partnerId: string) => {
    const exists = favoritePartnerIds.includes(partnerId);
    const nextFavPartners = exists
      ? favoritePartnerIds.filter((id) => id !== partnerId)
      : [...favoritePartnerIds, partnerId].slice(0, 30);
    setFavoritePartnerIds(nextFavPartners);
    await persistPreferencesIfAllowed(favoriteEventIds, nextFavPartners, readAnnouncementIds);
  };

  const voteInPoll = (pollId: string, optionId: string) => {
    if (votedPolls[pollId]) return;
    setVotedPolls((prev) => ({ ...prev, [pollId]: optionId }));
    setPolls((prev) =>
      prev.map((poll) => {
        if (poll.pollId !== pollId) return poll;
        return {
          ...poll,
          totalVotes: poll.totalVotes + 1,
          options: poll.options.map((opt) =>
            opt.optionId === optionId ? { ...opt, votes: opt.votes + 1 } : opt,
          ),
        };
      }),
    );
  };

  const submitSuggestion = async (
    category: string,
    message: string,
  ): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const draftId = `sug-${Date.now()}`;
    const authorDisplayName =
      residentPrivateProfile?.fullName || firebaseUser?.displayName || 'Família Moradora';
    const validation = validateSuggestionInput({
      suggestionId: draftId,
      tenantId: activeTenant.tenantId,
      userId: firebaseUser?.uid || 'resident-demo-uid',
      authorDisplayName,
      category,
      message,
    });
    if (!validation.valid) {
      return { ok: false, message: validation.errors.join(' '), persistedToFirestore: false };
    }

    if (firebaseUser && firebaseUser.emailVerified && approvalStatus === ApprovalStatus.APPROVED) {
      try {
        const created = await createSuggestionInFirestore({
          tenantId: activeTenant.tenantId,
          authorDisplayName,
          category,
          message,
        });
        setFirestoreSuggestions((prev) => [created, ...prev]);
        setAdminFirestoreSuggestions((prev) => [created, ...prev]);
        return {
          ok: true,
          persistedToFirestore: true,
          message: 'Sugestão gravada no Cloud Firestore e encaminhada para avaliação da comissão.',
        };
      } catch (err) {
        return {
          ok: false,
          persistedToFirestore: false,
          message:
            err instanceof Error
              ? err.message
              : 'Não foi possível salvar sua sugestão no Cloud Firestore.',
        };
      }
    }

    const demoItem: ResidentSuggestion = {
      suggestionId: draftId,
      tenantId: activeTenant.tenantId,
      userId: 'resident-demo-uid',
      authorDisplayName,
      category: category.trim(),
      message: message.trim(),
      status: 'submitted',
      createdAtLabel: new Date().toLocaleDateString('pt-BR'),
      isDemoData: true,
    };
    setDemoSuggestions((prev) => [demoItem, ...prev]);
    return {
      ok: true,
      persistedToFirestore: false,
      message:
        'Sugestão registrada na sessão demonstrativa. Faça login com conta aprovada para persistir no Cloud Firestore.',
    };
  };

  const saveAnnouncement = async (
    input: AnnouncementUpsertInput,
  ): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const validation = validateAnnouncementInput(input);
    if (!validation.valid) {
      return {
        ok: false,
        message: validation.errors.join(' '),
        persistedToFirestore: false,
      };
    }

    const existsInFirestore = firestoreAnnouncements.some(
      (a) => a.announcementId === input.announcementId,
    );

    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        const saved = await saveAnnouncementInFirestore(input, existsInFirestore);
        setFirestoreAnnouncements((prev) => {
          const rest = prev.filter((a) => a.announcementId !== saved.announcementId);
          return [saved, ...rest];
        });
        return {
          ok: true,
          message: existsInFirestore
            ? `Comunicado "${saved.title}" atualizado no Cloud Firestore.`
            : `Comunicado "${saved.title}" gravado no Cloud Firestore.`,
          persistedToFirestore: true,
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Falha ao gravar comunicado no Cloud Firestore (verifique suas permissões RBAC).',
          persistedToFirestore: false,
        };
      }
    }

    const localRecord: Announcement = {
      announcementId: input.announcementId,
      tenantId: input.tenantId,
      title: input.title.trim(),
      body: input.body.trim(),
      category: input.category.trim(),
      priority: input.priority,
      publishedAt: new Date().toLocaleDateString('pt-BR'),
      expiresAt: (input.expiresAt || '').trim(),
      channels: input.channels.length > 0 ? input.channels : ['app'],
      status: input.status,
      authorId: 'sessao-demonstrativa',
      isDemoData: true,
    };

    setDemoAnnouncements((prev) => {
      const rest = prev.filter((a) => a.announcementId !== localRecord.announcementId);
      return [localRecord, ...rest];
    });

    return {
      ok: true,
      message: `Comunicado "${localRecord.title}" salvo na sessão demonstrativa. Faça login com conta verificada de Gestor de Comunicação ou Admin para persistir no Cloud Firestore.`,
      persistedToFirestore: false,
    };
  };

  const removeAnnouncement = async (
    announcementId: string,
    isDemoRecord?: boolean,
  ): Promise<{ ok: boolean; message: string }> => {
    if (isDemoRecord) {
      setDemoAnnouncements((prev) => prev.filter((a) => a.announcementId !== announcementId));
      return { ok: true, message: 'Comunicado demonstrativo removido da visualização local.' };
    }
    try {
      await deleteAnnouncementFromFirestore(activeTenant.tenantId, announcementId);
      setFirestoreAnnouncements((prev) => prev.filter((a) => a.announcementId !== announcementId));
      return { ok: true, message: 'Comunicado excluído permanentemente do Cloud Firestore.' };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Apenas a Administração da Comunidade pode excluir comunicados no Cloud Firestore.',
      };
    }
  };

  const saveNotificationOptIn = async (input: {
    enabled: boolean;
    topics: NotificationTopic[];
    permissionStatus?: NotificationPermissionState;
  }): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const deviceCtx = detectDeviceNotificationContext();
    const resolvedPermission = input.permissionStatus || deviceCtx.permissionStatus;
    const topics: NotificationTopic[] =
      input.topics.length > 0 ? input.topics : ['events', 'urgent'];

    // C14.4 — Gerenciamento real de assinatura Web Push (PushManager + VAPID)
    let pushEndpoint: string | undefined;
    let pushP256dh: string | undefined;
    let pushAuth: string | undefined;
    let tokenStatus: 'active' | 'invalid' | 'missing' = 'missing';
    let pushDetailNote = '';

    if (!input.enabled || resolvedPermission !== 'granted') {
      await unsubscribeBrowserFromWebPush().catch(() => undefined);
      tokenStatus = 'missing';
    } else if (deviceCtx.iosRequiresHomeScreen) {
      tokenStatus = 'missing';
      pushDetailNote =
        ' No iOS, adicione o Chácara Conecta à Tela de Início (Safari 16.4+) para habilitar Web Push em segundo plano.';
    } else {
      const serverPush = await fetchPushServerStatus();
      if (serverPush.vapidConfigured && serverPush.publicKey) {
        const subResult = await subscribeBrowserToWebPush(serverPush.publicKey);
        if (subResult && subResult.endpoint && subResult.p256dh && subResult.auth) {
          pushEndpoint = subResult.endpoint;
          pushP256dh = subResult.p256dh;
          pushAuth = subResult.auth;
          tokenStatus = 'active';
          pushDetailNote = ' Assinatura Web Push criptografada registrada com token ativo para segundo plano.';
        } else {
          tokenStatus = 'missing';
          pushDetailNote =
            ' Não foi possível registrar o token PushManager neste navegador; verifique o suporte ao Service Worker/PWA.';
        }
      } else {
        tokenStatus = 'missing';
        pushDetailNote =
          ' Alertas em primeiro plano estão ativos; o envio em segundo plano aguarda configuração das chaves VAPID no servidor.';
      }
    }

    if (
      firebaseUser &&
      firebaseUser.emailVerified &&
      approvalStatus === ApprovalStatus.APPROVED
    ) {
      try {
        const saved = await saveNotificationSubscriptionInFirestore({
          tenantId: activeTenant.tenantId,
          platform: deviceCtx.platform,
          permissionStatus: resolvedPermission,
          enabled: input.enabled,
          topics,
          deviceLabel: deviceCtx.deviceLabel,
          pushEndpoint,
          pushP256dh,
          pushAuth,
          tokenStatus,
        });
        setNotificationSubscription(saved);
        return {
          ok: true,
          persistedToFirestore: true,
          message: saved.enabled
            ? `Preferências de notificações salvas no Cloud Firestore (Zero PII).${pushDetailNote}`
            : 'Alertas Push pausados, token removido e preferência atualizada no Cloud Firestore.',
        };
      } catch (err) {
        return {
          ok: false,
          persistedToFirestore: false,
          message:
            err instanceof Error
              ? err.message
              : 'Não foi possível salvar sua inscrição de notificações no Cloud Firestore.',
        };
      }
    }

    const demoSub: NotificationSubscriptionRecord = {
      userId: firebaseUser?.uid || 'resident-demo-uid',
      tenantId: activeTenant.tenantId,
      platform: deviceCtx.platform,
      permissionStatus: resolvedPermission,
      enabled: input.enabled,
      topics,
      deviceLabel: deviceCtx.deviceLabel,
      pushEndpoint,
      pushP256dh,
      pushAuth,
      tokenStatus,
      updatedAtLabel: new Date().toLocaleDateString('pt-BR'),
      isDemoData: true,
    };
    setNotificationSubscription(demoSub);
    return {
      ok: true,
      persistedToFirestore: false,
      message: `Preferências atualizadas na sessão local.${pushDetailNote}`,
    };
  };

  const saveFoodPartner = async (
    input: FoodPartnerUpsertInput,
  ): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const validation = validateFoodPartnerInput(input);
    if (!validation.valid) {
      return {
        ok: false,
        message: validation.errors.join(' '),
        persistedToFirestore: false,
      };
    }

    const existsInFirestore = firestoreFoodPartners.some(
      (f) => f.partnerId === input.partnerId,
    );

    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        const saved = await saveFoodPartnerInFirestore(input, existsInFirestore);
        setFirestoreFoodPartners((prev) => {
          const rest = prev.filter((f) => f.partnerId !== saved.partnerId);
          return [saved, ...rest];
        });
        return {
          ok: true,
          message: existsInFirestore
            ? `Estabelecimento "${saved.name}" atualizado no Cloud Firestore.`
            : `Estabelecimento "${saved.name}" cadastrado no Cloud Firestore.`,
          persistedToFirestore: true,
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Falha ao salvar estabelecimento no Cloud Firestore (verifique suas permissões RBAC).',
          persistedToFirestore: false,
        };
      }
    }

    const localPartner: FoodPartner = {
      partnerId: input.partnerId,
      tenantId: input.tenantId,
      name: input.name.trim(),
      category: input.category,
      categoryLabel: FOOD_PARTNER_CATEGORY_LABELS[input.category],
      description: input.description.trim(),
      coverImage:
        (input.coverImage || '').trim() ||
        '/src/assets/images/food_parrilla_truck_1796588530131.jpg',
      servingToday: Boolean(input.servingToday),
      scheduleSummary: (input.scheduleSummary || '').trim() || 'Agenda comunitária',
      hours: (input.hours || '').trim() || 'Consultar horários',
      whatsapp: (input.whatsapp || '').trim(),
      instagram: (input.instagram || '').trim(),
      dietaryFlags: {
        hasVegetarian: Boolean(input.hasVegetarian),
        hasVegan: Boolean(input.hasVegan),
        glutenInfo:
          (input.glutenInfo || '').trim() ||
          'Consulte a declaração de alergênicos do estabelecimento.',
        lactoseInfo:
          (input.lactoseInfo || '').trim() ||
          'Consulte a declaração de alergênicos do estabelecimento.',
      },
      allergenDisclaimer: input.allergenDisclaimer.trim(),
      featuredItems:
        demoFoodPartners.find((f) => f.partnerId === input.partnerId)?.featuredItems || [],
      eventIds: Array.from(new Set(input.eventIds.filter(Boolean))).slice(0, 20),
      ownerId: 'sessao-demonstrativa',
      status: input.status,
      isDemoData: true,
    };

    setDemoFoodPartners((prev) => {
      const rest = prev.filter((f) => f.partnerId !== localPartner.partnerId);
      return [localPartner, ...rest];
    });

    return {
      ok: true,
      message: `Estabelecimento "${localPartner.name}" salvo na sessão demonstrativa. Faça login com conta verificada (Comissão, Admin ou Parceiro) para persistir no Cloud Firestore.`,
      persistedToFirestore: false,
    };
  };

  const removeFoodPartner = async (
    partnerId: string,
    isDemoRecord?: boolean,
  ): Promise<{ ok: boolean; message: string }> => {
    if (isDemoRecord) {
      setDemoFoodPartners((prev) => prev.filter((f) => f.partnerId !== partnerId));
      setMenuItemsByPartnerId((prev) => {
        const next = { ...prev };
        delete next[partnerId];
        return next;
      });
      return { ok: true, message: 'Estabelecimento demonstrativo removido da visualização local.' };
    }
    try {
      await deleteFoodPartnerFromFirestore(activeTenant.tenantId, partnerId);
      setFirestoreFoodPartners((prev) => prev.filter((f) => f.partnerId !== partnerId));
      return { ok: true, message: 'Estabelecimento excluído permanentemente do Cloud Firestore.' };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Apenas a Administração da Comunidade pode excluir estabelecimentos no Cloud Firestore.',
      };
    }
  };

  const loadPartnerMenuItems = useCallback(
    async (partnerId: string, isDemoRecord?: boolean) => {
      if (isDemoRecord || !firebaseUser || !firebaseUser.emailVerified) {
        return;
      }
      try {
        const items = await listPartnerMenuItemsFromFirestore(activeTenant.tenantId, partnerId);
        setMenuItemsByPartnerId((prev) => ({
          ...prev,
          [partnerId]: items,
        }));
      } catch {
        // Mantém itens atuais em caso de erro de leitura ou ausência de permissão
      }
    },
    [activeTenant.tenantId, firebaseUser],
  );

  const saveFoodMenuItem = async (
    input: FoodMenuItemInput,
    isPartnerInFirestore: boolean,
  ): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const validation = validateFoodMenuItemInput(input);
    if (!validation.valid) {
      return {
        ok: false,
        message: validation.errors.join(' '),
        persistedToFirestore: false,
      };
    }

    const existingList = menuItemsByPartnerId[input.partnerId] || [];
    const existsInFirestore = existingList.some(
      (i) => i.itemId === input.itemId && !i.isDemoData,
    );

    if (isPartnerInFirestore && firebaseUser && firebaseUser.emailVerified) {
      try {
        const saved = await saveFoodMenuItemInFirestore(input, existsInFirestore);
        setMenuItemsByPartnerId((prev) => {
          const rest = (prev[input.partnerId] || []).filter((i) => i.itemId !== saved.itemId);
          return {
            ...prev,
            [input.partnerId]: [...rest, saved],
          };
        });
        return {
          ok: true,
          message: existsInFirestore
            ? `Item "${saved.name}" atualizado no cardápio (Cloud Firestore).`
            : `Item "${saved.name}" adicionado ao cardápio (Cloud Firestore).`,
          persistedToFirestore: true,
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Falha ao salvar item do cardápio no Cloud Firestore.',
          persistedToFirestore: false,
        };
      }
    }

    const demoItem: FoodMenuItem = {
      itemId: input.itemId,
      tenantId: input.tenantId,
      partnerId: input.partnerId,
      name: input.name.trim(),
      category: input.category.trim(),
      description: input.description.trim(),
      priceLabel: input.priceLabel.trim(),
      isVegetarian: Boolean(input.isVegetarian),
      isVegan: Boolean(input.isVegan),
      allergenNote: (input.allergenNote || '').trim(),
      available: Boolean(input.available),
      authorId: 'sessao-demonstrativa',
      isDemoData: true,
    };

    setMenuItemsByPartnerId((prev) => {
      const rest = (prev[input.partnerId] || []).filter((i) => i.itemId !== demoItem.itemId);
      return {
        ...prev,
        [input.partnerId]: [...rest, demoItem],
      };
    });

    return {
      ok: true,
      message: `Item "${demoItem.name}" salvo no cardápio demonstrativo. Para persistir na nuvem, salve o estabelecimento no Cloud Firestore com conta verificada.`,
      persistedToFirestore: false,
    };
  };

  const removeFoodMenuItem = async (
    partnerId: string,
    itemId: string,
    isDemoRecord?: boolean,
  ): Promise<{ ok: boolean; message: string }> => {
    if (isDemoRecord) {
      setMenuItemsByPartnerId((prev) => ({
        ...prev,
        [partnerId]: (prev[partnerId] || []).filter((i) => i.itemId !== itemId),
      }));
      return { ok: true, message: 'Item removido do cardápio demonstrativo.' };
    }
    try {
      await deleteFoodMenuItemFromFirestore(activeTenant.tenantId, partnerId, itemId);
      setMenuItemsByPartnerId((prev) => ({
        ...prev,
        [partnerId]: (prev[partnerId] || []).filter((i) => i.itemId !== itemId),
      }));
      return { ok: true, message: 'Item excluído permanentemente da subcoleção /menuItems.' };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Falha ao remover item do cardápio no Cloud Firestore.',
      };
    }
  };

  const saveSponsor = async (
    input: SponsorUpsertInput,
  ): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const validation = validateSponsorInput(input);
    if (!validation.valid) {
      return {
        ok: false,
        message: validation.errors.join(' '),
        persistedToFirestore: false,
      };
    }

    const existsInFirestore = firestoreSponsors.some(
      (s) => s.sponsorId === input.sponsorId,
    );

    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        const saved = await saveSponsorInFirestore(input, existsInFirestore);
        setFirestoreSponsors((prev) => {
          const rest = prev.filter((s) => s.sponsorId !== saved.sponsorId);
          return [saved, ...rest];
        });
        return {
          ok: true,
          message: existsInFirestore
            ? `Patrocinador "${saved.companyName}" atualizado no Cloud Firestore.`
            : `Patrocinador "${saved.companyName}" cadastrado no Cloud Firestore.`,
          persistedToFirestore: true,
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Falha ao salvar patrocinador no Cloud Firestore (verifique suas permissões RBAC).',
          persistedToFirestore: false,
        };
      }
    }

    const localSponsor: Sponsor = {
      sponsorId: input.sponsorId,
      tenantId: input.tenantId,
      companyName: input.companyName.trim(),
      tier: input.tier,
      tierLabel: SPONSOR_TIER_LABELS[input.tier],
      category: (input.category || '').trim() || 'Parceiro Oficial',
      description: input.description.trim(),
      residentBenefit: (input.residentBenefit || '').trim(),
      contactPhone: (input.contactPhone || '').trim(),
      whatsapp: (input.whatsapp || '').trim(),
      instagram: (input.instagram || '').trim(),
      websiteUrl: (input.websiteUrl || '').trim(),
      logoUrl: (input.logoUrl || '').trim(),
      promotionalImageUrl: (input.promotionalImageUrl || '').trim(),
      validFrom: (input.validFrom || '').trim(),
      validUntil: (input.validUntil || '').trim(),
      displayOrder: Math.max(
        0,
        Math.min(999, Math.trunc(input.displayOrder ?? (input.tier === 'master' ? 0 : 1))),
      ),
      eventIds: Array.from(new Set(input.eventIds.filter(Boolean))).slice(0, 20),
      tvImpressionsCount: Math.max(0, Math.trunc(input.tvImpressionsCount ?? 0)),
      appViewsCount: Math.max(0, Math.trunc(input.appViewsCount ?? 0)),
      status: input.status,
      authorId: 'sessao-demonstrativa',
      isDemoData: true,
    };

    setDemoSponsors((prev) => {
      const rest = prev.filter((s) => s.sponsorId !== localSponsor.sponsorId);
      return [localSponsor, ...rest];
    });

    return {
      ok: true,
      message: `Patrocinador "${localSponsor.companyName}" salvo na sessão demonstrativa. Faça login com conta verificada (Comissão ou Admin) para persistir no Cloud Firestore.`,
      persistedToFirestore: false,
    };
  };

  const removeSponsor = async (
    sponsorId: string,
    isDemoRecord?: boolean,
  ): Promise<{ ok: boolean; message: string }> => {
    if (isDemoRecord) {
      setDemoSponsors((prev) => prev.filter((s) => s.sponsorId !== sponsorId));
      setCampaignsBySponsorId((prev) => {
        const next = { ...prev };
        delete next[sponsorId];
        return next;
      });
      return { ok: true, message: 'Patrocinador demonstrativo removido da visualização local.' };
    }
    try {
      await deleteSponsorFromFirestore(activeTenant.tenantId, sponsorId);
      setFirestoreSponsors((prev) => prev.filter((s) => s.sponsorId !== sponsorId));
      return { ok: true, message: 'Patrocinador excluído permanentemente do Cloud Firestore.' };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Apenas a Administração da Comunidade pode excluir patrocinadores no Cloud Firestore.',
      };
    }
  };

  const saveCommercialGuideItem = async (
    input: CommercialGuideUpsertInput,
  ): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const normalizedInput: CommercialGuideUpsertInput = {
      ...input,
      displayOrder: Math.max(0, Math.min(999, Math.trunc(input.displayOrder ?? 10))),
    };
    const validation = validateCommercialGuideInput(normalizedInput);
    if (!validation.valid) {
      return {
        ok: false,
        message: validation.errors.join(' '),
        persistedToFirestore: false,
      };
    }

    const existsInFirestore = firestoreCommercialGuide.some(
      (item) => item.businessId === normalizedInput.businessId,
    );

    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        const saved = await saveCommercialGuideItemInFirestore(normalizedInput, existsInFirestore);
        setFirestoreCommercialGuide((prev) => {
          const rest = prev.filter((item) => item.businessId !== saved.businessId);
          return sortCommercialGuideItems([saved, ...rest]);
        });
        return {
          ok: true,
          message: existsInFirestore
            ? `Estabelecimento "${saved.name}" atualizado no Guia Comercial (Cloud Firestore).`
            : `Estabelecimento "${saved.name}" cadastrado no Guia Comercial (Cloud Firestore).`,
          persistedToFirestore: true,
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Falha ao salvar estabelecimento no Guia Comercial (verifique suas permissões RBAC).',
          persistedToFirestore: false,
        };
      }
    }

    const localItem: CommercialGuideItem = {
      businessId: normalizedInput.businessId,
      tenantId: normalizedInput.tenantId,
      section: normalizedInput.section,
      listingType: normalizedInput.listingType,
      name: normalizedInput.name.trim(),
      category: normalizedInput.category.trim(),
      description: normalizedInput.description.trim(),
      address: (normalizedInput.address || '').trim(),
      openingHours: (normalizedInput.openingHours || '').trim(),
      phone: (normalizedInput.phone || '').trim(),
      whatsapp: (normalizedInput.whatsapp || '').trim(),
      instagram: (normalizedInput.instagram || '').trim(),
      websiteUrl: (normalizedInput.websiteUrl || '').trim(),
      logoUrl: (normalizedInput.logoUrl || '').trim(),
      deliveryAvailable: Boolean(normalizedInput.deliveryAvailable),
      featured: Boolean(normalizedInput.featured),
      displayOrder: normalizedInput.displayOrder,
      status: normalizedInput.status,
      authorId: 'sessao-demonstrativa',
      isDemoData: true,
    };

    setDemoCommercialGuide((prev) => {
      const rest = prev.filter((item) => item.businessId !== localItem.businessId);
      return sortCommercialGuideItems([localItem, ...rest]);
    });

    return {
      ok: true,
      message: `Estabelecimento "${localItem.name}" salvo na sessão demonstrativa. Faça login com conta verificada (Gestor Geral) para persistir no Cloud Firestore.`,
      persistedToFirestore: false,
    };
  };

  const removeCommercialGuideItem = async (
    businessId: string,
    isDemoRecord?: boolean,
  ): Promise<{ ok: boolean; message: string }> => {
    if (isDemoRecord) {
      setDemoCommercialGuide((prev) => prev.filter((item) => item.businessId !== businessId));
      return {
        ok: true,
        message: 'Estabelecimento demonstrativo removido da visualização local.',
      };
    }
    try {
      await deleteCommercialGuideItemFromFirestore(activeTenant.tenantId, businessId);
      setFirestoreCommercialGuide((prev) =>
        prev.filter((item) => item.businessId !== businessId),
      );
      return {
        ok: true,
        message: 'Estabelecimento excluído permanentemente do Guia Comercial no Cloud Firestore.',
      };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Apenas o Gestor Geral pode excluir estabelecimentos do Guia Comercial no Cloud Firestore.',
      };
    }
  };

  const saveMemoryAlbum = async (
    input: MemoryAlbumUpsertInput,
  ): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const normalizedInput: MemoryAlbumUpsertInput = {
      ...input,
      editionYear: Math.max(2024, Math.min(2035, Math.trunc(input.editionYear))),
      displayOrder: Math.max(0, Math.min(999, Math.trunc(input.displayOrder ?? 10))),
    };
    const validation = validateMemoryAlbumInput(normalizedInput);
    if (!validation.valid) {
      return {
        ok: false,
        message: validation.errors.join(' '),
        persistedToFirestore: false,
      };
    }

    const existsInFirestore = firestoreMemoryAlbums.some(
      (a) => a.albumId === normalizedInput.albumId,
    );

    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        const saved = await saveMemoryAlbumInFirestore(normalizedInput, existsInFirestore);
        setFirestoreMemoryAlbums((prev) => {
          const rest = prev.filter((a) => a.albumId !== saved.albumId);
          return sortMemoryAlbums([saved, ...rest]);
        });
        return {
          ok: true,
          message: existsInFirestore
            ? `Álbum "${saved.title}" atualizado no Cloud Firestore.`
            : `Álbum "${saved.title}" criado no Mural de Memórias (Cloud Firestore).`,
          persistedToFirestore: true,
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Falha ao salvar álbum no Cloud Firestore (verifique suas permissões RBAC).',
          persistedToFirestore: false,
        };
      }
    }

    const localAlbum: MemoryAlbum = {
      albumId: normalizedInput.albumId,
      tenantId: normalizedInput.tenantId,
      title: normalizedInput.title.trim(),
      description: normalizedInput.description.trim(),
      editionYear: normalizedInput.editionYear,
      eventId: (normalizedInput.eventId || '').trim(),
      eventTitle: (normalizedInput.eventTitle || '').trim(),
      eventDateLabel: (normalizedInput.eventDateLabel || '').trim(),
      coverPhotoUrl: (normalizedInput.coverPhotoUrl || '').trim(),
      allowResidentSubmissions: Boolean(normalizedInput.allowResidentSubmissions),
      displayOrder: normalizedInput.displayOrder,
      status: normalizedInput.status,
      authorId: 'sessao-demonstrativa',
      isDemoData: true,
    };

    setDemoMemoryAlbums((prev) => {
      const rest = prev.filter((a) => a.albumId !== localAlbum.albumId);
      return sortMemoryAlbums([localAlbum, ...rest]);
    });

    return {
      ok: true,
      message: `Álbum "${localAlbum.title}" salvo na sessão demonstrativa.`,
      persistedToFirestore: false,
    };
  };

  const removeMemoryAlbum = async (
    albumId: string,
    isDemoRecord?: boolean,
  ): Promise<{ ok: boolean; message: string }> => {
    if (isDemoRecord) {
      setDemoMemoryAlbums((prev) => prev.filter((a) => a.albumId !== albumId));
      setDemoMemoryPhotos((prev) => prev.filter((p) => p.albumId !== albumId));
      return { ok: true, message: 'Álbum demonstrativo removido da visualização local.' };
    }
    try {
      await deleteMemoryAlbumFromFirestore(activeTenant.tenantId, albumId);
      setFirestoreMemoryAlbums((prev) => prev.filter((a) => a.albumId !== albumId));
      return { ok: true, message: 'Álbum excluído permanentemente do Cloud Firestore.' };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Apenas o Gestor Geral pode excluir álbuns no Cloud Firestore.',
      };
    }
  };

  const submitMemoryPhoto = async (
    input: MemoryPhotoCreateInput,
  ): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const moderationStatus: MemoryPhotoModerationStatus =
      input.submissionOrigin === 'resident'
        ? 'pending'
        : input.moderationStatus || 'approved';
    const featured = input.submissionOrigin === 'resident' ? false : Boolean(input.featured);

    const normalizedInput: MemoryPhotoCreateInput = {
      ...input,
      moderationStatus,
      featured,
    };
    const validation = validateMemoryPhotoInput(normalizedInput);
    if (!validation.valid) {
      return {
        ok: false,
        message: validation.errors.join(' '),
        persistedToFirestore: false,
      };
    }

    const targetAlbumExistsInFirestore = firestoreMemoryAlbums.some(
      (a) => a.albumId === normalizedInput.albumId,
    );

    if (firebaseUser && firebaseUser.emailVerified && targetAlbumExistsInFirestore) {
      try {
        const saved = await createMemoryPhotoInFirestore(normalizedInput);
        setFirestoreMemoryPhotos((prev) => sortMemoryPhotos([saved, ...prev]));
        return {
          ok: true,
          message:
            saved.moderationStatus === 'pending'
              ? 'Foto enviada com sucesso! Ela passará pela moderação da gestão comunitária antes de aparecer no Mural.'
              : 'Foto oficial publicada no Mural de Memórias (Cloud Firestore).',
          persistedToFirestore: true,
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Falha ao enviar foto para o Cloud Firestore.',
          persistedToFirestore: false,
        };
      }
    }

    const localPhoto: MemoryPhoto = {
      photoId: normalizedInput.photoId,
      tenantId: normalizedInput.tenantId,
      albumId: normalizedInput.albumId,
      caption: normalizedInput.caption.trim(),
      photoUrl: normalizedInput.photoUrl.trim(),
      photographerName: normalizedInput.photographerName.trim(),
      submittedByUserId: firebaseUser?.uid || 'resident-demo-uid',
      submissionOrigin: normalizedInput.submissionOrigin,
      moderationStatus,
      moderatedByName: normalizedInput.submissionOrigin === 'admin' ? 'Gestor geral' : '',
      likesCount: 0,
      featured,
      createdAtLabel: new Date().toLocaleDateString('pt-BR'),
      isDemoData: true,
    };
    setDemoMemoryPhotos((prev) => sortMemoryPhotos([localPhoto, ...prev]));
    return {
      ok: true,
      message:
        moderationStatus === 'pending'
          ? 'Foto enviada para moderação da gestão comunitária!'
          : 'Foto oficial publicada no Mural de Memórias!',
      persistedToFirestore: false,
    };
  };

  const moderateMemoryPhoto = async (
    photoId: string,
    updates: {
      moderationStatus?: MemoryPhotoModerationStatus;
      featured?: boolean;
      caption?: string;
      photographerName?: string;
    },
    isDemoRecord?: boolean,
  ): Promise<{ ok: boolean; message: string }> => {
    const moderatorName = firebaseUser?.displayName || 'Gestor geral';
    if (isDemoRecord) {
      setDemoMemoryPhotos((prev) =>
        sortMemoryPhotos(
          prev.map((p) =>
            p.photoId === photoId
              ? {
                  ...p,
                  ...updates,
                  moderatedByName: moderatorName,
                }
              : p,
          ),
        ),
      );
      return { ok: true, message: 'Foto moderada com sucesso.' };
    }

    try {
      await moderateMemoryPhotoInFirestore(activeTenant.tenantId, photoId, {
        ...updates,
        moderatedByName: moderatorName,
      });
      setFirestoreMemoryPhotos((prev) =>
        sortMemoryPhotos(
          prev.map((p) =>
            p.photoId === photoId
              ? {
                  ...p,
                  ...updates,
                  moderatedByName: moderatorName,
                }
              : p,
          ),
        ),
      );
      return { ok: true, message: 'Moderação atualizada no Cloud Firestore.' };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Falha ao atualizar moderação da foto no Cloud Firestore.',
      };
    }
  };

  const removeMemoryPhoto = async (
    photoId: string,
    isDemoRecord?: boolean,
  ): Promise<{ ok: boolean; message: string }> => {
    if (isDemoRecord) {
      setDemoMemoryPhotos((prev) => prev.filter((p) => p.photoId !== photoId));
      return { ok: true, message: 'Foto demonstrativa removida.' };
    }
    try {
      await deleteMemoryPhotoFromFirestore(activeTenant.tenantId, photoId);
      setFirestoreMemoryPhotos((prev) => prev.filter((p) => p.photoId !== photoId));
      return { ok: true, message: 'Foto excluída do Mural de Memórias no Cloud Firestore.' };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Apenas o Gestor Geral pode excluir fotos do Mural de Memórias.',
      };
    }
  };

  const toggleMemoryPhotoLike = async (
    photoId: string,
    isDemoRecord?: boolean,
  ): Promise<{ ok: boolean; liked: boolean; message?: string }> => {
    const alreadyLiked = likedMemoryPhotoIds.includes(photoId);

    if (!isDemoRecord && firebaseUser && firebaseUser.emailVerified) {
      try {
        const res = await toggleMemoryPhotoLikeInFirestore(activeTenant.tenantId, photoId);
        setLikedMemoryPhotoIds((prev) =>
          res.liked
            ? Array.from(new Set([...prev, photoId]))
            : prev.filter((id) => id !== photoId),
        );
        setFirestoreMemoryPhotos((prev) =>
          sortMemoryPhotos(
            prev.map((p) =>
              p.photoId === photoId ? { ...p, likesCount: res.likesCount } : p,
            ),
          ),
        );
        return { ok: true, liked: res.liked };
      } catch (err) {
        return {
          ok: false,
          liked: alreadyLiked,
          message:
            err instanceof Error ? err.message : 'Falha ao registrar curtida no Cloud Firestore.',
        };
      }
    }

    const nextLiked = !alreadyLiked;
    setLikedMemoryPhotoIds((prev) =>
      nextLiked ? Array.from(new Set([...prev, photoId])) : prev.filter((id) => id !== photoId),
    );
    setDemoMemoryPhotos((prev) =>
      sortMemoryPhotos(
        prev.map((p) =>
          p.photoId === photoId
            ? { ...p, likesCount: Math.max(0, (p.likesCount || 0) + (nextLiked ? 1 : -1)) }
            : p,
        ),
      ),
    );
    return { ok: true, liked: nextLiked };
  };

  const trackSponsorAppView = useCallback(
    async (sponsorId: string, isDemoRecord?: boolean) => {
      if (trackedSponsorViewIds.includes(sponsorId)) return;
      setTrackedSponsorViewIds((prev) => [...prev, sponsorId]);

      if (isDemoRecord) {
        setDemoSponsors((prev) =>
          prev.map((s) =>
            s.sponsorId === sponsorId ? { ...s, appViewsCount: s.appViewsCount + 1 } : s,
          ),
        );
        return;
      }

      if (firebaseUser && firebaseUser.emailVerified && approvalStatus === ApprovalStatus.APPROVED) {
        try {
          await incrementSponsorAppViewInFirestore(activeTenant.tenantId, sponsorId);
          setFirestoreSponsors((prev) =>
            prev.map((s) =>
              s.sponsorId === sponsorId ? { ...s, appViewsCount: s.appViewsCount + 1 } : s,
            ),
          );
        } catch {
          // Falha silenciosa em telemetria de visualização para não interromper o morador
        }
      }
    },
    [activeTenant.tenantId, approvalStatus, firebaseUser, trackedSponsorViewIds],
  );

  const loadSponsorCampaigns = useCallback(
    async (sponsorId: string, isDemoRecord?: boolean) => {
      if (isDemoRecord || !firebaseUser || !firebaseUser.emailVerified) {
        return;
      }
      try {
        const items = await listSponsorCampaignsFromFirestore(activeTenant.tenantId, sponsorId);
        setCampaignsBySponsorId((prev) => ({
          ...prev,
          [sponsorId]: items,
        }));
      } catch {
        // Mantém campanhas atuais caso não haja permissão ou coleção vazia
      }
    },
    [activeTenant.tenantId, firebaseUser],
  );

  const saveSponsorCampaign = async (
    input: SponsorCampaignInput,
    isSponsorInFirestore: boolean,
  ): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const validation = validateSponsorCampaignInput(input);
    if (!validation.valid) {
      return {
        ok: false,
        message: validation.errors.join(' '),
        persistedToFirestore: false,
      };
    }

    const existingList = campaignsBySponsorId[input.sponsorId] || [];
    const existsInFirestore = existingList.some(
      (c) => c.campaignId === input.campaignId && !c.isDemoData,
    );

    if (isSponsorInFirestore && firebaseUser && firebaseUser.emailVerified) {
      try {
        const saved = await saveSponsorCampaignInFirestore(input, existsInFirestore);
        setCampaignsBySponsorId((prev) => {
          const rest = (prev[input.sponsorId] || []).filter(
            (c) => c.campaignId !== saved.campaignId,
          );
          return {
            ...prev,
            [input.sponsorId]: [saved, ...rest],
          };
        });
        return {
          ok: true,
          message: existsInFirestore
            ? `Campanha "${saved.title}" atualizada no Cloud Firestore.`
            : `Campanha "${saved.title}" criada na subcoleção /campaigns.`,
          persistedToFirestore: true,
        };
      } catch (err) {
        return {
          ok: false,
          message:
            err instanceof Error
              ? err.message
              : 'Falha ao salvar campanha do patrocinador no Cloud Firestore.',
          persistedToFirestore: false,
        };
      }
    }

    const demoCamp: SponsorCampaign = {
      campaignId: input.campaignId,
      tenantId: input.tenantId,
      sponsorId: input.sponsorId,
      title: input.title.trim(),
      benefitHeadline: input.benefitHeadline.trim(),
      benefitDetails: (input.benefitDetails || '').trim(),
      validFrom: (input.validFrom || '').trim(),
      validUntil: (input.validUntil || '').trim(),
      placement: input.placement,
      impressionsCount: Math.max(0, Math.trunc(input.impressionsCount)),
      appClicksCount: Math.max(0, Math.trunc(input.appClicksCount)),
      status: input.status,
      authorId: 'sessao-demonstrativa',
      isDemoData: true,
    };

    setCampaignsBySponsorId((prev) => {
      const rest = (prev[input.sponsorId] || []).filter(
        (c) => c.campaignId !== demoCamp.campaignId,
      );
      return {
        ...prev,
        [input.sponsorId]: [demoCamp, ...rest],
      };
    });

    return {
      ok: true,
      message: `Campanha "${demoCamp.title}" salva na sessão demonstrativa. Para persistir na nuvem, salve o patrocinador no Cloud Firestore com conta verificada.`,
      persistedToFirestore: false,
    };
  };

  const removeSponsorCampaign = async (
    sponsorId: string,
    campaignId: string,
    isDemoRecord?: boolean,
  ): Promise<{ ok: boolean; message: string }> => {
    if (isDemoRecord) {
      setCampaignsBySponsorId((prev) => ({
        ...prev,
        [sponsorId]: (prev[sponsorId] || []).filter((c) => c.campaignId !== campaignId),
      }));
      return { ok: true, message: 'Campanha removida da sessão demonstrativa.' };
    }
    try {
      await deleteSponsorCampaignFromFirestore(activeTenant.tenantId, sponsorId, campaignId);
      setCampaignsBySponsorId((prev) => ({
        ...prev,
        [sponsorId]: (prev[sponsorId] || []).filter((c) => c.campaignId !== campaignId),
      }));
      return { ok: true, message: 'Campanha excluída permanentemente da subcoleção /campaigns.' };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Falha ao remover campanha no Cloud Firestore.',
      };
    }
  };

  const loadEventConfirmations = useCallback(
    async (eventId: string, isDemoRecord?: boolean) => {
      if (isDemoRecord || !firebaseUser || !firebaseUser.emailVerified) return;
      try {
        const items = await listEventConfirmationsFromFirestore(activeTenant.tenantId, eventId);
        setEventConfirmationsByEventId((prev) => ({ ...prev, [eventId]: items }));
      } catch {
        // Mantém lista local caso o perfil não possua permissão de leitura no Firestore
      }
    },
    [activeTenant.tenantId, firebaseUser],
  );

  const replyToSuggestion = async (
    input: SuggestionReplyInput,
    isDemoRecord?: boolean,
  ): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const validation = validateSuggestionReplyInput(input);
    if (!validation.valid) {
      return { ok: false, message: validation.errors.join(' '), persistedToFirestore: false };
    }

    const responderName =
      (input.repliedByName || residentPrivateProfile?.fullName || firebaseUser?.displayName || 'Gestão Comunitária').trim();

    if (!isDemoRecord && firebaseUser && firebaseUser.emailVerified) {
      try {
        const updated = await replyToSuggestionInFirestore({
          ...input,
          repliedByName: responderName,
        });
        const applyUpdate = (list: ResidentSuggestion[]) =>
          list.map((s) =>
            s.suggestionId === updated.suggestionId
              ? {
                  ...s,
                  status: updated.status,
                  adminReply: updated.adminReply || undefined,
                  repliedByName: updated.repliedByName,
                }
              : s,
          );
        setAdminFirestoreSuggestions(applyUpdate);
        setFirestoreSuggestions(applyUpdate);
        return {
          ok: true,
          persistedToFirestore: true,
          message: 'Retorno oficial salvo no Cloud Firestore.',
        };
      } catch (err) {
        return {
          ok: false,
          persistedToFirestore: false,
          message:
            err instanceof Error
              ? err.message
              : 'Falha ao salvar resposta no Cloud Firestore.',
        };
      }
    }

    setDemoSuggestions((prev) =>
      prev.map((s) =>
        s.suggestionId === input.suggestionId
          ? {
              ...s,
              status: input.status,
              adminReply: (input.adminReply || '').trim() || undefined,
              repliedByName: responderName,
            }
          : s,
      ),
    );
    return {
      ok: true,
      persistedToFirestore: false,
      message: 'Retorno atualizado na sessão demonstrativa.',
    };
  };

  const removeSuggestion = async (
    suggestionId: string,
    isDemoRecord?: boolean,
  ): Promise<{ ok: boolean; message: string }> => {
    if (isDemoRecord) {
      setDemoSuggestions((prev) => prev.filter((s) => s.suggestionId !== suggestionId));
      return { ok: true, message: 'Sugestão demonstrativa removida.' };
    }
    try {
      await deleteSuggestionFromFirestore(activeTenant.tenantId, suggestionId);
      setAdminFirestoreSuggestions((prev) => prev.filter((s) => s.suggestionId !== suggestionId));
      setFirestoreSuggestions((prev) => prev.filter((s) => s.suggestionId !== suggestionId));
      return { ok: true, message: 'Sugestão removida permanentemente do Cloud Firestore.' };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Apenas o Gestor geral pode excluir sugestões no Cloud Firestore.',
      };
    }
  };

  const saveFoodTruckSchedule = async (
    input: FoodTruckScheduleInput,
  ): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const validation = validateFoodTruckScheduleInput(input);
    if (!validation.valid) {
      return { ok: false, message: validation.errors.join(' '), persistedToFirestore: false };
    }

    const existsInFirestore = firestoreFoodSchedules.some(
      (s) => s.scheduleId === input.scheduleId,
    );

    if (firebaseUser && firebaseUser.emailVerified) {
      try {
        const saved = await saveFoodTruckScheduleInFirestore(input, existsInFirestore);
        setFirestoreFoodSchedules((prev) => {
          const rest = prev.filter((s) => s.scheduleId !== saved.scheduleId);
          return [...rest, saved].sort((a, b) => a.date.localeCompare(b.date));
        });
        return {
          ok: true,
          persistedToFirestore: true,
          message: existsInFirestore
            ? `Agendamento de "${saved.partnerName}" atualizado no Cloud Firestore.`
            : `"${saved.partnerName}" agendado no calendário para ${saved.date}.`,
        };
      } catch (err) {
        return {
          ok: false,
          persistedToFirestore: false,
          message:
            err instanceof Error
              ? err.message
              : 'Falha ao salvar agendamento no Cloud Firestore.',
        };
      }
    }

    const localSchedule: FoodTruckSchedule = {
      scheduleId: input.scheduleId,
      tenantId: input.tenantId,
      partnerId: input.partnerId,
      partnerName: input.partnerName.trim(),
      date: input.date.trim(),
      timeRange: input.timeRange.trim(),
      location: input.location.trim(),
      highlightDish: (input.highlightDish || '').trim() || undefined,
      notes: (input.notes || '').trim() || undefined,
      status: input.status,
      authorId: 'sessao-demonstrativa',
      isDemoData: true,
    };

    setDemoFoodSchedules((prev) => {
      const rest = prev.filter((s) => s.scheduleId !== localSchedule.scheduleId);
      return [...rest, localSchedule].sort((a, b) => a.date.localeCompare(b.date));
    });

    return {
      ok: true,
      persistedToFirestore: false,
      message: `"${localSchedule.partnerName}" agendado para ${localSchedule.date} na sessão demonstrativa.`,
    };
  };

  const removeFoodTruckSchedule = async (
    scheduleId: string,
    isDemoRecord?: boolean,
  ): Promise<{ ok: boolean; message: string }> => {
    if (isDemoRecord) {
      setDemoFoodSchedules((prev) => prev.filter((s) => s.scheduleId !== scheduleId));
      return { ok: true, message: 'Agendamento demonstrativo removido do calendário.' };
    }
    try {
      await deleteFoodTruckScheduleFromFirestore(activeTenant.tenantId, scheduleId);
      setFirestoreFoodSchedules((prev) => prev.filter((s) => s.scheduleId !== scheduleId));
      return { ok: true, message: 'Agendamento removido permanentemente do Cloud Firestore.' };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Falha ao remover agendamento do Cloud Firestore.',
      };
    }
  };

  const saveCommunityPet = async (
    input: CommunityPetInput,
  ): Promise<{ ok: boolean; message: string; persistedToFirestore: boolean }> => {
    const validation = validateCommunityPetInput(input);
    if (!validation.valid) {
      return { ok: false, message: validation.errors.join(' '), persistedToFirestore: false };
    }

    const existsInFirestore = firestorePets.some((p) => p.petId === input.petId);

    if (firebaseUser && firebaseUser.emailVerified && approvalStatus === ApprovalStatus.APPROVED) {
      try {
        const saved = await saveCommunityPetInFirestore(input, existsInFirestore);
        setFirestorePets((prev) => {
          const rest = prev.filter((p) => p.petId !== saved.petId);
          return [saved, ...rest];
        });
        return {
          ok: true,
          persistedToFirestore: true,
          message: existsInFirestore
            ? `Cadastro do pet "${saved.petName}" atualizado no Cloud Firestore.`
            : `Pet "${saved.petName}" cadastrado no Pet do Chácara com sucesso!`,
        };
      } catch (err) {
        return {
          ok: false,
          persistedToFirestore: false,
          message:
            err instanceof Error
              ? err.message
              : 'Falha ao salvar o pet no Cloud Firestore.',
        };
      }
    }

    const localPet: CommunityPet = {
      petId: input.petId,
      tenantId: input.tenantId,
      ownerUserId: firebaseUser?.uid || 'resident-demo-uid',
      petName: input.petName.trim(),
      species: input.species,
      breed: (input.breed || '').trim() || undefined,
      ownerName: input.ownerName.trim(),
      ownerPhone: input.ownerPhone.trim(),
      address: input.address.trim(),
      photoUrl: (input.photoUrl || '').trim() || undefined,
      notes: (input.notes || '').trim() || undefined,
      status: input.status,
      createdAtLabel: new Date().toLocaleDateString('pt-BR'),
      isDemoData: true,
    };

    setDemoPets((prev) => {
      const rest = prev.filter((p) => p.petId !== localPet.petId);
      return [localPet, ...rest];
    });

    return {
      ok: true,
      persistedToFirestore: false,
      message: `Pet "${localPet.petName}" salvo na sessão local. Faça login com conta aprovada para persistir no Cloud Firestore.`,
    };
  };

  const removeCommunityPet = async (
    petId: string,
    isDemoRecord?: boolean,
  ): Promise<{ ok: boolean; message: string }> => {
    if (isDemoRecord) {
      setDemoPets((prev) => prev.filter((p) => p.petId !== petId));
      return { ok: true, message: 'Cadastro demonstrativo do pet removido.' };
    }
    try {
      await deleteCommunityPetFromFirestore(activeTenant.tenantId, petId);
      setFirestorePets((prev) => prev.filter((p) => p.petId !== petId));
      return { ok: true, message: 'Cadastro do pet excluído permanentemente do Cloud Firestore.' };
    } catch (err) {
      return {
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'Falha ao remover cadastro do pet no Cloud Firestore.',
      };
    }
  };

  const combinedDirectory: ResidentDirectoryItem[] = [
    ...firestoreDirectory,
    ...demoDirectory.filter(
      (d) =>
        d.membership.tenantId === activeTenant.tenantId &&
        !firestoreDirectory.some((f) => f.membership.userId === d.membership.userId),
    ),
  ];

  const combinedEvents: CommunityEvent[] = [
    ...firestoreEvents,
    ...demoEvents.filter(
      (d) =>
        d.tenantId === activeTenant.tenantId &&
        !firestoreEvents.some((f) => f.eventId === d.eventId),
    ),
  ].sort((a, b) => a.startDate.localeCompare(b.startDate));

  const combinedAdminAnnouncements: Announcement[] = [
    ...firestoreAnnouncements,
    ...demoAnnouncements.filter(
      (d) =>
        d.tenantId === activeTenant.tenantId &&
        !firestoreAnnouncements.some((f) => f.announcementId === d.announcementId),
    ),
  ];

  const combinedAnnouncements: Announcement[] = combinedAdminAnnouncements.filter(
    (a) => a.status === 'published',
  );

  const combinedAdminFoodPartners: FoodPartner[] = [
    ...firestoreFoodPartners,
    ...demoFoodPartners.filter(
      (d) =>
        d.tenantId === activeTenant.tenantId &&
        !firestoreFoodPartners.some((f) => f.partnerId === d.partnerId),
    ),
  ];

  const combinedFoodPartners: FoodPartner[] = combinedAdminFoodPartners.filter(
    (f) => f.status === 'active',
  );

  const combinedFoodSchedules: FoodTruckSchedule[] = [
    ...firestoreFoodSchedules,
    ...demoFoodSchedules.filter(
      (d) =>
        d.tenantId === activeTenant.tenantId &&
        !firestoreFoodSchedules.some((f) => f.scheduleId === d.scheduleId),
    ),
  ].sort((a, b) => a.date.localeCompare(b.date));

  const combinedPets: CommunityPet[] = [
    ...firestorePets,
    ...demoPets.filter(
      (d) =>
        d.tenantId === activeTenant.tenantId &&
        !firestorePets.some((f) => f.petId === d.petId),
    ),
  ];

  const combinedAdminSponsors: Sponsor[] = [
    ...firestoreSponsors,
    ...demoSponsors.filter(
      (d) =>
        d.tenantId === activeTenant.tenantId &&
        !firestoreSponsors.some((f) => f.sponsorId === d.sponsorId),
    ),
  ];

  const combinedSponsors: Sponsor[] = combinedAdminSponsors.filter(
    (s) => s.status === 'active',
  );

  const combinedAdminCommercialGuide: CommercialGuideItem[] = sortCommercialGuideItems([
    ...firestoreCommercialGuide,
    ...demoCommercialGuide.filter(
      (d) =>
        d.tenantId === activeTenant.tenantId &&
        !firestoreCommercialGuide.some((f) => f.businessId === d.businessId),
    ),
  ]);

  const combinedCommercialGuide: CommercialGuideItem[] = combinedAdminCommercialGuide.filter(
    (item) => item.status === 'active',
  );

  const combinedAdminMemoryAlbums: MemoryAlbum[] = sortMemoryAlbums([
    ...firestoreMemoryAlbums,
    ...demoMemoryAlbums.filter(
      (d) =>
        d.tenantId === activeTenant.tenantId &&
        !firestoreMemoryAlbums.some((f) => f.albumId === d.albumId),
    ),
  ]);

  const combinedMemoryAlbums: MemoryAlbum[] = combinedAdminMemoryAlbums.filter(
    (a) => a.status === 'published',
  );

  const combinedAdminMemoryPhotos: MemoryPhoto[] = sortMemoryPhotos([
    ...firestoreMemoryPhotos,
    ...demoMemoryPhotos.filter(
      (d) =>
        d.tenantId === activeTenant.tenantId &&
        !firestoreMemoryPhotos.some((f) => f.photoId === d.photoId),
    ),
  ]);

  const combinedMemoryPhotos: MemoryPhoto[] = combinedAdminMemoryPhotos.filter(
    (p) => p.moderationStatus === 'approved',
  );

  const combinedSuggestions: ResidentSuggestion[] = [
    ...firestoreSuggestions,
    ...demoSuggestions.filter((d) => d.tenantId === activeTenant.tenantId),
  ];

  const combinedAdminSuggestions: ResidentSuggestion[] = [
    ...adminFirestoreSuggestions,
    ...demoSuggestions.filter(
      (d) =>
        d.tenantId === activeTenant.tenantId &&
        !adminFirestoreSuggestions.some((f) => f.suggestionId === d.suggestionId),
    ),
  ];

  const unreadNotificationsCount = combinedAnnouncements.filter(
    (ann) => !readAnnouncementIds.includes(ann.announcementId),
  ).length;

  const markAnnouncementRead = async (announcementId: string) => {
    if (readAnnouncementIds.includes(announcementId)) return;
    const nextRead = [...readAnnouncementIds, announcementId].slice(-50);
    setReadAnnouncementIds(nextRead);
    await persistPreferencesIfAllowed(favoriteEventIds, favoritePartnerIds, nextRead);
  };

  const markAllNotificationsRead = async () => {
    const allIds = combinedAnnouncements.map((a) => a.announcementId);
    const nextRead = Array.from(new Set([...readAnnouncementIds, ...allIds])).slice(-50);
    setReadAnnouncementIds(nextRead);
    await persistPreferencesIfAllowed(favoriteEventIds, favoritePartnerIds, nextRead);
  };

  // --- Academia Conecta (Ciclo C22) ---
  const effectiveGymCategories: GymEquipmentCategory[] =
    firestoreGymCategories.length > 0
      ? firestoreGymCategories
      : buildDefaultGymCategoriesPreview(activeTenant.tenantId);

  const effectiveGymMuscleGroups: GymMuscleGroup[] =
    firestoreGymMuscleGroups.length > 0
      ? firestoreGymMuscleGroups
      : buildDefaultGymMuscleGroupsPreview(activeTenant.tenantId);

  const adminGymEquipment: GymEquipment[] = sortGymEquipment(firestoreGymEquipment);
  const residentGymEquipment: GymEquipment[] = adminGymEquipment.filter(
    (item) => item.status === 'published',
  );

  const saveGymSettings = async (input: {
    enabled: boolean;
    institutionalNotice: string;
    safetyGuidelines: string;
    allowResidentFavorites: boolean;
    currentTermVersion?: string;
    practiceTermText?: string;
    professionalTermText?: string;
    dataSharingTermText?: string;
    legalReviewPending?: boolean;
  }): Promise<{ ok: boolean; message: string }> => {
    if (!canManageGymMaster(activeRole)) {
      return { ok: false, message: 'Somente o Gestor Master pode alterar configurações da Academia Conecta.' };
    }
    try {
      const saved = await saveGymSettingsInFirestore({
        tenantId: activeTenant.tenantId,
        ...input,
      });
      setGymSettings(saved);
      return { ok: true, message: 'Configurações da Academia Conecta salvas no Cloud Firestore.' };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Falha ao salvar configurações da academia.',
      };
    }
  };

  const initializeGymTaxonomy = async (): Promise<{ ok: boolean; message: string }> => {
    if (!canManageGymMaster(activeRole)) {
      return { ok: false, message: 'Somente o Gestor Master pode inicializar a taxonomia.' };
    }
    try {
      const res = await initializeDefaultGymTaxonomyInFirestore(activeTenant.tenantId);
      setFirestoreGymCategories(res.categories);
      setFirestoreGymMuscleGroups(res.muscleGroups);
      return {
        ok: true,
        message: 'Categorias e grupos musculares padrão gravados no Cloud Firestore.',
      };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Erro ao inicializar categorias e grupos.',
      };
    }
  };

  const saveGymCategory = async (
    input: GymCategoryUpsertInput,
  ): Promise<{ ok: boolean; message: string }> => {
    if (!canManageGymMaster(activeRole)) {
      return { ok: false, message: 'Somente o Gestor Master pode gerenciar categorias.' };
    }
    const existsInFirestore = firestoreGymCategories.some(
      (c) => c.categoryId === input.categoryId && !c.isDefaultPreview,
    );
    try {
      const saved = await saveGymCategoryInFirestore(input, existsInFirestore);
      setFirestoreGymCategories((prev) =>
        sortGymCategories([
          ...prev.filter((c) => c.categoryId !== saved.categoryId),
          saved,
        ]),
      );
      return { ok: true, message: `Categoria "${saved.name}" salva com sucesso.` };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Erro ao salvar categoria.',
      };
    }
  };

  const saveGymMuscleGroup = async (
    input: GymMuscleGroupUpsertInput,
  ): Promise<{ ok: boolean; message: string }> => {
    if (!canManageGymMaster(activeRole)) {
      return { ok: false, message: 'Somente o Gestor Master pode gerenciar grupos musculares.' };
    }
    const existsInFirestore = firestoreGymMuscleGroups.some(
      (m) => m.muscleGroupId === input.muscleGroupId && !m.isDefaultPreview,
    );
    try {
      const saved = await saveGymMuscleGroupInFirestore(input, existsInFirestore);
      setFirestoreGymMuscleGroups((prev) =>
        sortGymMuscleGroups([
          ...prev.filter((m) => m.muscleGroupId !== saved.muscleGroupId),
          saved,
        ]),
      );
      return { ok: true, message: `Grupo muscular "${saved.name}" salvo com sucesso.` };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Erro ao salvar grupo muscular.',
      };
    }
  };

  const saveGymEquipment = async (
    input: GymEquipmentUpsertInput,
  ): Promise<{ ok: boolean; message: string; equipment?: GymEquipment }> => {
    if (!canManageGymMaster(activeRole)) {
      return { ok: false, message: 'Somente o Gestor Master pode cadastrar ou editar equipamentos.' };
    }
    const existsInFirestore = firestoreGymEquipment.some(
      (item) => item.equipmentId === input.equipmentId,
    );
    const actorName =
      residentMembership?.displayName ||
      firebaseUser?.displayName ||
      firebaseUser?.email ||
      'Gestor Master';
    try {
      const saved = await saveGymEquipmentInFirestore(input, existsInFirestore, actorName);
      setFirestoreGymEquipment((prev) =>
        sortGymEquipment([
          ...prev.filter((item) => item.equipmentId !== saved.equipmentId),
          saved,
        ]),
      );
      return {
        ok: true,
        message: `Equipamento "${saved.name}" ${existsInFirestore ? 'atualizado' : 'cadastrado'} no Cloud Firestore.`,
        equipment: saved,
      };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Erro ao salvar equipamento.',
      };
    }
  };

  const toggleGymEquipmentStatus = async (
    equipmentId: string,
    nextStatus: GymEquipmentStatus,
  ): Promise<{ ok: boolean; message: string }> => {
    if (!canManageGymMaster(activeRole)) {
      return { ok: false, message: 'Somente o Gestor Master pode alterar o status de equipamentos.' };
    }
    const target = firestoreGymEquipment.find((e) => e.equipmentId === equipmentId);
    if (!target) {
      return { ok: false, message: 'Equipamento não encontrado no catálogo.' };
    }
    try {
      await toggleGymEquipmentStatusInFirestore(
        activeTenant.tenantId,
        equipmentId,
        target.name,
        nextStatus,
      );
      setFirestoreGymEquipment((prev) =>
        sortGymEquipment(
          prev.map((e) =>
            e.equipmentId === equipmentId
              ? { ...e, status: nextStatus, updatedAtIso: new Date().toISOString() }
              : e,
          ),
        ),
      );
      return {
        ok: true,
        message:
          nextStatus === 'published'
            ? `"${target.name}" publicado no catálogo da academia.`
            : `"${target.name}" desativado com preservação integral do histórico.`,
      };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Erro ao atualizar status do equipamento.',
      };
    }
  };

  const reorderGymEquipment = async (
    equipmentId: string,
    nextOrder: number,
  ): Promise<{ ok: boolean; message: string }> => {
    if (!canManageGymMaster(activeRole)) {
      return { ok: false, message: 'Somente o Gestor Master pode reordenar equipamentos.' };
    }
    try {
      const clamped = Math.max(0, Math.min(999, Math.trunc(nextOrder)));
      await updateGymEquipmentOrderInFirestore(activeTenant.tenantId, equipmentId, clamped);
      setFirestoreGymEquipment((prev) =>
        sortGymEquipment(
          prev.map((e) =>
            e.equipmentId === equipmentId ? { ...e, displayOrder: clamped } : e,
          ),
        ),
      );
      return { ok: true, message: 'Ordem de exibição atualizada.' };
    } catch (error) {
      return {
        ok: false,
        message: error instanceof Error ? error.message : 'Erro ao atualizar ordem.',
      };
    }
  };

  const toggleFavoriteGymEquipment = async (equipmentId: string): Promise<void> => {
    if (!firebaseUser || !firebaseUser.emailVerified) return;
    const optimistic = favoriteGymEquipmentIds.includes(equipmentId)
      ? favoriteGymEquipmentIds.filter((id) => id !== equipmentId)
      : [...favoriteGymEquipmentIds, equipmentId];
    setFavoriteGymEquipmentIds(optimistic);
    try {
      const persisted = await toggleUserGymFavoriteInFirestore(
        activeTenant.tenantId,
        firebaseUser.uid,
        equipmentId,
        favoriteGymEquipmentIds,
      );
      setFavoriteGymEquipmentIds(persisted);
    } catch {
      // Reverte em caso de falha de persistência
      setFavoriteGymEquipmentIds(favoriteGymEquipmentIds);
    }
  };

  // =========================================================================
  // ACADEMIA CONECTA — PERSONAL TRAINERS, CREF, PORTAL & VÍNCULOS (CICLO C23)
  // =========================================================================

  const submitOwnGymProfessionalApplication = async (
    input: Omit<GymProfessionalUpsertInput, 'tenantId' | 'userId'>,
  ): Promise<{ ok: boolean; message: string; professional?: GymProfessional }> => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      return { ok: false, message: 'Faça login com e-mail verificado para enviar seu cadastro profissional.' };
    }
    try {
      const prof = await submitOwnGymProfessionalApplicationInFirestore({
        ...input,
        tenantId: activeTenant.tenantId,
        userId: firebaseUser.uid,
      });
      setOwnGymProfessional(prof);
      await refreshGymProfessionals();
      return {
        ok: true,
        message:
          prof.approvalStatus === 'approved'
            ? 'Perfil profissional atualizado com sucesso.'
            : 'Solicitação enviada! O Master realizará a verificação manual do CREF e aprovação.',
        professional: prof,
      };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  };

  const registerGymProfessionalByMaster = async (
    input: Omit<GymProfessionalUpsertInput, 'tenantId'>,
  ): Promise<{ ok: boolean; message: string; professional?: GymProfessional }> => {
    if (!canManageGymMaster(activeRole)) {
      return { ok: false, message: 'Somente o Master pode cadastrar profissionais moradores.' };
    }
    try {
      const prof = await registerGymProfessionalByMasterInFirestore({
        ...input,
        tenantId: activeTenant.tenantId,
      });
      await refreshGymProfessionals();
      return {
        ok: true,
        message: `Profissional "${prof.fullName}" registrado com sucesso. Realize a verificação manual do CREF para ativar o selo e o portal.`,
        professional: prof,
      };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  };

  const saveGymCrefVerificationByMaster = async (
    input: Omit<GymCrefVerificationInput, 'tenantId'>,
  ): Promise<{ ok: boolean; message: string; professional?: GymProfessional }> => {
    if (!canManageGymMaster(activeRole)) {
      return { ok: false, message: 'Somente o Master pode registrar verificações de CREF e controlar acessos.' };
    }
    try {
      const masterName =
        residentMembership?.displayName ||
        firebaseUser?.displayName ||
        firebaseUser?.email ||
        'Gestor Master';
      const { professional, dossier } = await saveGymCrefVerificationByMasterInFirestore(
        {
          ...input,
          tenantId: activeTenant.tenantId,
        },
        masterName,
      );
      setAdminGymVerifications((prev) => ({ ...prev, [dossier.userId]: dossier }));
      await refreshGymProfessionals();
      return {
        ok: true,
        message: professional.professionalPortalEnabled
          ? `CREF verificado e Portal do Personal Trainer ativado para ${professional.fullName}.`
          : `Status atualizado para ${professional.fullName} (Portal Profissional: bloqueado).`,
        professional,
      };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  };

  const saveOwnGymResidentProfile = async (
    input: Omit<GymResidentProfileInput, 'tenantId' | 'userId'>,
  ): Promise<{ ok: boolean; message: string; profile?: GymResidentProfile }> => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      return { ok: false, message: 'Autenticação obrigatória para salvar sua modalidade de acompanhamento.' };
    }
    try {
      const profile = await saveOwnGymResidentProfileInFirestore({
        ...input,
        tenantId: activeTenant.tenantId,
        userId: firebaseUser.uid,
      });
      setOwnGymResidentProfile(profile);
      return {
        ok: true,
        message: 'Modalidade de acompanhamento atualizada com sucesso.',
        profile,
      };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  };

  const requestProfessionalLink = async (
    professional: GymProfessional,
    requestMessage?: string,
  ): Promise<{ ok: boolean; message: string; link?: GymProfessionalLink }> => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      return { ok: false, message: 'Faça login para solicitar acompanhamento profissional.' };
    }
    try {
      const residentName =
        residentMembership?.displayName ||
        residentPrivateProfile?.fullName ||
        firebaseUser.displayName ||
        'Morador';
      const residentLotLabel = residentPrivateProfile?.houseNumber
        ? `Lote ${stripLotPrefix(residentPrivateProfile.houseNumber)}`
        : '';
      const link = await requestProfessionalLinkByResidentInFirestore({
        tenantId: activeTenant.tenantId,
        professional,
        residentUserId: firebaseUser.uid,
        residentName,
        residentLotLabel,
        requestMessage,
      });
      await refreshGymProfessionals();
      return {
        ok: true,
        message: `Solicitação enviada para ${professional.fullName}. O vínculo será ativado após aceite do profissional.`,
        link,
      };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  };

  const inviteResidentToGymLink = async (
    residentUserId: string,
    residentName: string,
    requestMessage?: string,
  ): Promise<{ ok: boolean; message: string; link?: GymProfessionalLink }> => {
    if (!firebaseUser || !ownGymProfessional || !isGymProfessionalActiveAndVerified(ownGymProfessional)) {
      return {
        ok: false,
        message: 'Apenas profissionais ativos com CREF verificado podem convidar moradores.',
      };
    }
    try {
      const link = await inviteResidentByProfessionalInFirestore({
        tenantId: activeTenant.tenantId,
        professional: ownGymProfessional,
        residentUserId,
        residentName,
        requestMessage,
      });
      await refreshGymProfessionals();
      return {
        ok: true,
        message: `Convite enviado para ${residentName}. O acompanhamento será ativado somente após aceite e autorização do morador.`,
        link,
      };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  };

  const respondToGymLink = async (params: {
    link: GymProfessionalLink;
    actorRole: 'resident' | 'professional';
    decision: 'accept' | 'decline' | 'end' | 'revoke';
    reason?: string;
  }): Promise<{ ok: boolean; message: string; link?: GymProfessionalLink }> => {
    if (!firebaseUser) {
      return { ok: false, message: 'Autenticação obrigatória.' };
    }
    try {
      const updated = await respondToGymLinkInFirestore({
        tenantId: activeTenant.tenantId,
        ...params,
      });
      if (params.actorRole === 'resident' && params.decision === 'accept') {
        await saveOwnGymResidentProfileInFirestore({
          tenantId: activeTenant.tenantId,
          userId: firebaseUser.uid,
          modality: 'community_professional',
          selfGuidedTermAccepted: ownGymResidentProfile?.selfGuidedTermAccepted || false,
          activeLinkId: updated.linkId,
          activeProfessionalUserId: updated.professionalUserId,
        }).catch(() => {});
      }
      await refreshGymProfessionals();
      const labels: Record<typeof params.decision, string> = {
        accept: 'Vínculo bilateral ativado com sucesso.',
        decline: 'Solicitação/convite recusado.',
        end: 'Acompanhamento encerrado. Histórico preservado e acesso revogado imediatamente.',
        revoke: 'Autorização revogada imediatamente. Histórico preservado.',
      };
      return { ok: true, message: labels[params.decision], link: updated };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  };

  const updateProfessionalLinkNotes = async (
    linkId: string,
    professionalNotes: string,
  ): Promise<{ ok: boolean; message: string }> => {
    try {
      await updateProfessionalLinkNotesInFirestore({
        tenantId: activeTenant.tenantId,
        linkId,
        professionalNotes,
      });
      await refreshGymProfessionals();
      return { ok: true, message: 'Observações profissionais salvas com sucesso.' };
    } catch (err) {
      return { ok: false, message: err instanceof Error ? err.message : String(err) };
    }
  };

  return (
    <TenantContext.Provider
      value={{
        tenants,
        activeTenant,
        setActiveTenantId,
        firebaseUser,
        authReady,
        profileLoading,
        activeRole,
        setActiveRole,
        approvalStatus,
        setApprovalStatus,
        firebaseStatus,
        signInWithGoogle,
        signInWithEmail,
        registerWithEmail,
        sendPasswordReset,
        resendVerification,
        refreshCurrentUserProfile,
        logout,
        residentMembership,
        residentPrivateProfile,
        saveResidentRegistration,
        residentDirectory: combinedDirectory,
        refreshResidentDirectory,
        updateResidentStatusAndRole,
        correctResidentLot,
        provisionTenantInFirestore,
        saveTenantConfig,
        events: combinedEvents,
        refreshEvents,
        saveEvent,
        removeEvent,
        eventSchedulesByEventId,
        loadEventSchedules,
        addEventSchedule,
        removeEventSchedule,
        foodPartners: combinedFoodPartners,
        adminFoodPartners: combinedAdminFoodPartners,
        refreshFoodPartners,
        saveFoodPartner,
        removeFoodPartner,
        menuItemsByPartnerId,
        loadPartnerMenuItems,
        saveFoodMenuItem,
        removeFoodMenuItem,
        foodSchedules: combinedFoodSchedules,
        refreshFoodSchedules,
        saveFoodTruckSchedule,
        removeFoodTruckSchedule,
        pets: combinedPets,
        refreshPets,
        saveCommunityPet,
        removeCommunityPet,
        eventConfirmationsByEventId,
        loadEventConfirmations,
        adminSuggestions: combinedAdminSuggestions,
        refreshAdminSuggestions,
        replyToSuggestion,
        removeSuggestion,
        sponsors: combinedSponsors,
        adminSponsors: combinedAdminSponsors,
        refreshSponsors,
        saveSponsor,
        removeSponsor,
        trackSponsorAppView,
        campaignsBySponsorId,
        loadSponsorCampaigns,
        saveSponsorCampaign,
        removeSponsorCampaign,
        commercialGuideItems: combinedCommercialGuide,
        adminCommercialGuideItems: combinedAdminCommercialGuide,
        refreshCommercialGuide,
        saveCommercialGuideItem,
        removeCommercialGuideItem,
        memoryAlbums: combinedMemoryAlbums,
        adminMemoryAlbums: combinedAdminMemoryAlbums,
        memoryPhotos: combinedMemoryPhotos,
        adminMemoryPhotos: combinedAdminMemoryPhotos,
        likedMemoryPhotoIds,
        refreshMemoryWall,
        saveMemoryAlbum,
        removeMemoryAlbum,
        submitMemoryPhoto,
        moderateMemoryPhoto,
        removeMemoryPhoto,
        toggleMemoryPhotoLike,
        announcements: combinedAnnouncements,
        adminAnnouncements: combinedAdminAnnouncements,
        refreshAnnouncements,
        saveAnnouncement,
        removeAnnouncement,
        notificationSubscription,
        tenantNotificationSubscriptions,
        saveNotificationOptIn,
        refreshNotificationSubscriptions,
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
        suggestions: combinedSuggestions,
        submitSuggestion,
        unreadNotificationsCount,
        markAllNotificationsRead,
        isResidentCloudSynced,
        gymSettings,
        gymCategories: effectiveGymCategories,
        gymMuscleGroups: effectiveGymMuscleGroups,
        gymEquipment: residentGymEquipment,
        adminGymEquipment,
        favoriteGymEquipmentIds,
        gymLoading,
        refreshGymModule,
        saveGymSettings,
        initializeGymTaxonomy,
        saveGymCategory,
        saveGymMuscleGroup,
        saveGymEquipment,
        toggleGymEquipmentStatus,
        reorderGymEquipment,
        toggleFavoriteGymEquipment,
        gymProfessionals,
        adminGymProfessionals,
        adminGymVerifications,
        ownGymProfessional,
        ownGymResidentProfile,
        residentGymLinks,
        professionalGymLinks,
        approvedMembersDirectory,
        personalBackendVerification,
        gymProfessionalsLoading,
        refreshGymProfessionals,
        verifyPersonalPortalSession,
        submitOwnGymProfessionalApplication,
        registerGymProfessionalByMaster,
        saveGymCrefVerificationByMaster,
        saveOwnGymResidentProfile,
        requestProfessionalLink,
        inviteResidentToGymLink,
        respondToGymLink,
        updateProfessionalLinkNotes,
      }}
    >
      {children}
    </TenantContext.Provider>
  );
};

export function useTenant() {
  const ctx = useContext(TenantContext);
  if (!ctx) {
    throw new Error('useTenant deve ser utilizado dentro de um TenantProvider.');
  }
  return ctx;
}
