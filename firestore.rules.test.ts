/**
 * CHÁCARA CONECTA — TESTES AUTOMATIZADOS DE ARQUITETURA, SEGURANÇA E MODELAGEM (CICLOS C00, C01 & C02)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 */

import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  ApprovalStatus,
  BLUEPRINT_CONSTRAINTS,
  buildChacaraPassQrUrl,
  canAccessAdminEnvironment,
  canApproveResidents,
  canDeviceAccessResidentPII,
  canManageChacaraPass,
  canManageCommunications,
  canManageEvents,
  canManageGastronomy,
  canManageParticipation,
  canManagePollsAndRaffles,
  canManageSponsors,
  canViewOperationalReports,
  computeOperationalMetrics,
  computePassParticipationMetrics,
  EDITION_2027_OFFICIAL_TEMPLATES,
  EventStatus,
  FIRESTORE_ENTITIES_CATALOG,
  isValidResourceId,
  parseChacaraPassQrPayload,
  pickCryptographicRaffleWinners,
  REGISTRATION_ROLES,
  ROLE_LABELS,
  UserRole,
  validateAnnouncementInput,
  validateCommunityPetInput,
  validateEventConfirmationInput,
  validateEventInput,
  validateEventPassQrWindow,
  validateEventScheduleInput,
  validateFoodMenuItemInput,
  validateFoodPartnerInput,
  validateFoodTruckScheduleInput,
  validateNotificationSubscriptionInput,
  validatePassEditionInput,
  validatePassRewardInput,
  validatePollInput,
  validateRaffleInput,
  validateResidentPreferenceInput,
  validateResidentRegistrationInput,
  validateSponsorCampaignInput,
  validateSponsorInput,
  validateSuggestionInput,
  validateSuggestionReplyInput,
} from './src/domain/models';
import {
  buildAttendanceCsv,
  computeEventAttendanceSummary,
} from './src/services/participationService';

describe('Chácara Conecta — Ciclos C00–C13: Suite Completa (Chácara Pass, Sorteios/Enquetes, Operacional/Auditoria, PWA & Produção)', () => {
  it('1. Deve modelar o catálogo de entidades Firestore sem módulos financeiros/IA e incluindo foodSchedules e pets', () => {
    expect(FIRESTORE_ENTITIES_CATALOG.length).toBeGreaterThanOrEqual(30);
    const collectionNames = FIRESTORE_ENTITIES_CATALOG.map((e) => e.collection);
    expect(collectionNames).toContain('tenants');
    expect(collectionNames).toContain('users');
    expect(collectionNames).toContain('memberships');
    expect(collectionNames).toContain('residents');
    expect(collectionNames).toContain('events');
    expect(collectionNames).toContain('eventSchedules');
    expect(collectionNames).toContain('eventConfirmations');
    expect(collectionNames).toContain('foodPartners');
    expect(collectionNames).toContain('foodSchedules');
    expect(collectionNames).toContain('pets');
    expect(collectionNames).toContain('sponsors');
    expect(collectionNames).toContain('auditLogs');
    expect(collectionNames).not.toContain('financialTransactions');
    expect(collectionNames).not.toContain('aiLogs');
  });

  it('2. Deve garantir que todas as coleções comunitárias possuam isolamento por tenantId no path', () => {
    const tenantScopedEntities = FIRESTORE_ENTITIES_CATALOG.filter(
      (e) => e.collection !== 'tenants' && e.collection !== 'users',
    );
    for (const entity of tenantScopedEntities) {
      expect(entity.path.startsWith('/tenants/{tenantId}/')).toBe(true);
    }
  });

  it('3. Deve restringir acesso a PII de moradores apenas à Administração Oficial (LGPD Seção 22)', () => {
    expect(canDeviceAccessResidentPII(UserRole.DIGITAL_SIGNAGE_DEVICE)).toBe(false);
    expect(canDeviceAccessResidentPII(UserRole.RESIDENT)).toBe(false);
    expect(canDeviceAccessResidentPII(UserRole.FOOD_PARTNER)).toBe(false);
    expect(canDeviceAccessResidentPII(UserRole.SPONSOR)).toBe(false);
    expect(canDeviceAccessResidentPII(UserRole.COMMUNITY_ADMIN)).toBe(true);
    expect(canDeviceAccessResidentPII(UserRole.SUPER_ADMIN_MODTRAX)).toBe(true);
  });

  it('4. Deve restringir a gestão do Chácara Pass exclusivamente ao Gestor geral e Super Admin (sem escopo financeiro)', () => {
    expect(canManageChacaraPass(UserRole.RESIDENT)).toBe(false);
    expect(canManageChacaraPass(UserRole.FOOD_PARTNER)).toBe(false);
    expect(canManageChacaraPass(UserRole.COMMUNICATION_MANAGER)).toBe(false);
    expect(canManageChacaraPass(UserRole.EVENT_ORGANIZER)).toBe(false);
    expect(canManageChacaraPass(UserRole.COMMUNITY_ADMIN)).toBe(true);
    expect(canManageChacaraPass(UserRole.SUPER_ADMIN_MODTRAX)).toBe(true);
  });

  it('5. Deve separar permissões de aprovação de moradores entre Administração Oficial e Comissão de Eventos (Ciclo C01 — Seção 20)', () => {
    expect(canApproveResidents(UserRole.COMMUNITY_ADMIN)).toBe(true);
    expect(canApproveResidents(UserRole.SUPER_ADMIN_MODTRAX)).toBe(true);
    expect(canApproveResidents(UserRole.EVENT_COMMITTEE_MANAGER)).toBe(false);
    expect(canApproveResidents(UserRole.EVENT_ORGANIZER)).toBe(false);
    expect(canApproveResidents(UserRole.COMMUNICATION_MANAGER)).toBe(false);
    expect(canApproveResidents(UserRole.RESIDENT)).toBe(false);
  });

  it('6. Deve permitir gestão de eventos apenas à Administração Oficial e Comissão de Eventos (Ciclo C02 — Seção 9 e 20)', () => {
    expect(canManageEvents(UserRole.COMMUNITY_ADMIN)).toBe(true);
    expect(canManageEvents(UserRole.SUPER_ADMIN_MODTRAX)).toBe(true);
    expect(canManageEvents(UserRole.EVENT_COMMITTEE_MANAGER)).toBe(true);
    expect(canManageEvents(UserRole.EVENT_ORGANIZER)).toBe(true);
    expect(canManageEvents(UserRole.RESIDENT)).toBe(false);
    expect(canManageEvents(UserRole.FOOD_PARTNER)).toBe(false);
    expect(canManageEvents(UserRole.SPONSOR)).toBe(false);
    expect(canManageEvents(UserRole.FINANCIAL_MANAGER)).toBe(false);
  });

  it('7. Deve separar permissões de acesso administrativo (Gestor geral e Gestor agenda trucks acessam painel; Morador não)', () => {
    expect(canAccessAdminEnvironment(UserRole.RESIDENT)).toBe(false);
    expect(canAccessAdminEnvironment(UserRole.SPONSOR)).toBe(false);
    expect(canAccessAdminEnvironment(UserRole.FOOD_PARTNER)).toBe(true);
    expect(canAccessAdminEnvironment(UserRole.COMMUNITY_ADMIN)).toBe(true);
  });

  it('8. Deve rejeitar Resource IDs maliciosos ou maiores que 128 caracteres (Dirty Dozen Payload 07)', () => {
    expect(isValidResourceId('chacara-das-nascentes')).toBe(true);
    expect(isValidResourceId('evt_natal_2026')).toBe(true);
    expect(isValidResourceId('')).toBe(false);
    expect(isValidResourceId('id com espaco')).toBe(false);
    expect(isValidResourceId('../etc/passwd')).toBe(false);
    expect(isValidResourceId('a'.repeat(BLUEPRINT_CONSTRAINTS.ID_MAX_LEN + 1))).toBe(false);
  });

  it('9. Deve validar o cadastro de morador C01 exigindo consentimento LGPD, endereço e limites de tamanho (Seção 8 e 22)', () => {
    const validSignup = validateResidentRegistrationInput({
      tenantId: 'chacara-das-nascentes',
      userId: 'usr_helena_costa',
      fullName: 'Helena Costa',
      email: 'helena.costa@exemplo.com.br',
      phone: '(51) 99812-3400',
      street: 'Alameda das Figueiras',
      houseNumber: '142',
      photoUrl: '',
      commPush: true,
      commEmail: true,
      commWhatsapp: false,
      lgpdConsent: true,
    });
    expect(validSignup.valid).toBe(true);

    const missingLgpdAndAddress = validateResidentRegistrationInput({
      tenantId: 'chacara-das-nascentes',
      userId: 'usr_helena_costa',
      fullName: 'H',
      email: 'invalido',
      phone: '123',
      street: '',
      houseNumber: '',
      photoUrl: '',
      commPush: true,
      commEmail: true,
      commWhatsapp: false,
      lgpdConsent: false,
    });
    expect(missingLgpdAndAddress.valid).toBe(false);
    expect(missingLgpdAndAddress.errors.length).toBeGreaterThanOrEqual(4);
  });

  it('10. Deve validar criação/edição de Evento Comunitário e Programação por Horários C02 (Seção 9)', () => {
    const validEvent = validateEventInput({
      eventId: 'evt-festa-junina-2027',
      tenantId: 'chacara-das-nascentes',
      title: 'Festa Junina das Nascentes',
      description: 'Tradicional arraial da comunidade com comidas típicas, quadrilha e música ao vivo.',
      category: 'Celebração Comunitária',
      location: 'Praça do Coreto',
      startDate: '2027-06-19',
      endDate: '2027-06-19',
      timeRange: '16h00 às 23h00',
      estimatedAudience: 600,
      audienceClassification: 'Livre para todas as idades',
      attractions: ['Quadrilha Comunitária', 'Trio Pé de Serra'],
      foodPartnersIds: ['fp-parrilla-brasa'],
      sponsorIds: ['sp-verdesolar'],
      visibility: 'residents_only',
      status: EventStatus.SCHEDULED,
    });
    expect(validEvent.valid).toBe(true);

    const invalidEvent = validateEventInput({
      eventId: '../bad',
      tenantId: 'chacara-das-nascentes',
      title: 'Oi',
      description: 'Curta',
      category: '',
      location: '',
      startDate: '2027-06-20',
      endDate: '2027-06-19',
      timeRange: '1h',
      estimatedAudience: 99999,
      audienceClassification: '',
      attractions: Array.from({ length: 16 }, (_, i) => `Atração ${i}`),
      foodPartnersIds: [],
      sponsorIds: [],
      visibility: 'residents_only',
      status: EventStatus.DRAFT,
    });
    expect(invalidEvent.valid).toBe(false);
    expect(invalidEvent.errors.length).toBeGreaterThanOrEqual(5);

    const validSchedule = validateEventScheduleInput({
      scheduleId: 'sch-junina-01',
      tenantId: 'chacara-das-nascentes',
      eventId: 'evt-festa-junina-2027',
      timeSlot: '18h30',
      title: 'Quadrilha das Famílias',
      location: 'Praça do Coreto',
      notes: 'Traje típico opcional',
    });
    expect(validSchedule.valid).toBe(true);
  });

  it('11. Deve garantir os 4 estados de aprovação de moradores previstos na Seção 8 (Ciclo C01)', () => {
    expect(ApprovalStatus.PENDING_APPROVAL).toBe('pending_approval');
    expect(ApprovalStatus.APPROVED).toBe('approved');
    expect(ApprovalStatus.REJECTED).toBe('rejected');
    expect(ApprovalStatus.SUSPENDED).toBe('suspended');
  });

  it('12. Deve rejeitar confirmações de presença com quantidades negativas ou excessivas (Dirty Dozen Payload 11)', () => {
    const validResult = validateEventConfirmationInput({
      tenantId: 'chacara-das-nascentes',
      eventId: 'evt-natal-encantado-2026',
      userId: 'user_123',
      adultsCount: 2,
      childrenCount: 2,
      guestsCount: 1,
    });
    expect(validResult.valid).toBe(true);

    const invalidNegative = validateEventConfirmationInput({
      tenantId: 'chacara-das-nascentes',
      eventId: 'evt-natal-encantado-2026',
      userId: 'user_123',
      adultsCount: -1,
      childrenCount: 999,
      guestsCount: 0,
    });
    expect(invalidNegative.valid).toBe(false);
    expect(invalidNegative.errors.length).toBeGreaterThanOrEqual(2);
  });

  it('13. Deve validar que firestore.rules contém Default-Deny Catch-All, email_verified == true e proteções Zero-Trust C01/C02', () => {
    const rulesPath = path.resolve(__dirname, 'firestore.rules');
    const rulesContent = fs.readFileSync(rulesPath, 'utf-8');

    // Pillar 1: Global Safety Net default-deny
    expect(rulesContent).toContain('match /{document=**}');
    expect(rulesContent).toContain('allow read, write: if false;');

    // Verified email enforcement (Dirty Dozen Payload 09)
    expect(rulesContent).toContain('request.auth.token.email_verified == true');

    // Self-approval block on membership creation (Dirty Dozen Payload 01 & 02)
    expect(rulesContent).toContain("incoming().role == 'resident'");
    expect(rulesContent).toContain("incoming().status == 'pending_approval'");

    // Action-based update with affectedKeys().hasOnly()
    expect(rulesContent).toContain('affectedKeys().hasOnly(');

    // C01 communication preferences & LGPD fields
    expect(rulesContent).toContain('data.lgpdConsent is bool && data.lgpdConsent == true');
    expect(rulesContent).toContain('data.commPush is bool');

    // C02 Event & EventSchedule rules + array bounding (Pillar 5)
    expect(rulesContent).toContain('function isValidEventSchedule(');
    expect(rulesContent).toContain('match /schedules/{scheduleId}');
    expect(rulesContent).toContain('data.attractions.size() <= 15');

    // C04 Suggestion & ResidentPreference rules + array bounding (Pillar 5)
    expect(rulesContent).toContain('function isValidSuggestion(');
    expect(rulesContent).toContain('match /suggestions/{suggestionId}');
    expect(rulesContent).toContain('function isValidResidentPreference(');
    expect(rulesContent).toContain('match /residentPreferences/{userId}');
    expect(rulesContent).toContain('data.favoriteEventIds.size() <= 30');
    expect(rulesContent).toContain('data.readAnnouncementIds.size() <= 50');
  });

  it('14. Deve validar a conformidade estrutural do firebase-blueprint.json nos Ciclos C02 e C04', () => {
    const blueprintPath = path.resolve(__dirname, 'firebase-blueprint.json');
    const blueprint = JSON.parse(fs.readFileSync(blueprintPath, 'utf-8'));

    expect(blueprint.entities).toBeDefined();
    expect(blueprint.firestore).toBeDefined();
    expect(blueprint.entities.Tenant).toBeDefined();
    expect(blueprint.entities.Membership).toBeDefined();
    expect(blueprint.entities.ResidentPrivate).toBeDefined();
    expect(blueprint.entities.Event.properties.timeRange).toBeDefined();
    expect(blueprint.entities.Event.properties.estimatedAudience).toBeDefined();
    expect(blueprint.entities.EventSchedule).toBeDefined();
    expect(blueprint.entities.Suggestion).toBeDefined();
    expect(blueprint.entities.ResidentPreference).toBeDefined();
    expect(
      blueprint.firestore['/tenants/{tenantId}/events/{eventId}/schedules/{scheduleId}'],
    ).toBeDefined();
    expect(
      blueprint.firestore['/tenants/{tenantId}/suggestions/{suggestionId}'],
    ).toBeDefined();
    expect(
      blueprint.firestore['/tenants/{tenantId}/residentPreferences/{userId}'],
    ).toBeDefined();
  });

  it('15. Deve validar sugestões comunitárias do Ciclo C04 exigindo tamanho mínimo, tema e tenantId válido', () => {
    const validSuggestion = validateSuggestionInput({
      suggestionId: 'sug-2026-01',
      tenantId: 'chacara-das-nascentes',
      userId: 'usr_helena_costa',
      category: 'Eventos & Programação',
      message: 'Adicionar espaço coberto para carrinhos de bebê perto da praça de alimentação.',
    });
    expect(validSuggestion.valid).toBe(true);

    const invalidSuggestion = validateSuggestionInput({
      suggestionId: 'a',
      tenantId: 'chacara-das-nascentes',
      userId: 'usr_helena_costa',
      category: '',
      message: 'Oi',
    });
    expect(invalidSuggestion.valid).toBe(false);
    expect(invalidSuggestion.errors.length).toBeGreaterThanOrEqual(3);
  });

  it('16. Deve aplicar limites de array nas preferências do morador C04 (favoritos e comunicados lidos)', () => {
    const validPrefs = validateResidentPreferenceInput({
      userId: 'usr_helena_costa',
      tenantId: 'chacara-das-nascentes',
      favoriteEventIds: ['evt-natal-encantado-2026'],
      favoritePartnerIds: ['fp-parrilla-brasa'],
      readAnnouncementIds: ['ann-01'],
    });
    expect(validPrefs.valid).toBe(true);

    const exceededPrefs = validateResidentPreferenceInput({
      userId: 'usr_helena_costa',
      tenantId: 'chacara-das-nascentes',
      favoriteEventIds: Array.from({ length: 31 }, (_, i) => `evt-${i}`),
      favoritePartnerIds: Array.from({ length: 31 }, (_, i) => `fp-${i}`),
      readAnnouncementIds: Array.from({ length: 51 }, (_, i) => `ann-${i}`),
    });
    expect(exceededPrefs.valid).toBe(false);
    expect(exceededPrefs.errors.length).toBe(3);
  });

  it('17. Deve separar permissões RBAC de comunicação oficial no Ciclo C05 (Gestor de Comunicação e Administração Oficial)', () => {
    expect(canManageCommunications(UserRole.COMMUNITY_ADMIN)).toBe(true);
    expect(canManageCommunications(UserRole.COMMUNICATION_MANAGER)).toBe(true);
    expect(canManageCommunications(UserRole.SUPER_ADMIN_MODTRAX)).toBe(true);
    expect(canManageCommunications(UserRole.EVENT_ORGANIZER)).toBe(false);
    expect(canManageCommunications(UserRole.FINANCIAL_MANAGER)).toBe(false);
    expect(canManageCommunications(UserRole.RESIDENT)).toBe(false);
    expect(canManageCommunications(UserRole.SPONSOR)).toBe(false);
  });

  it('18. Deve validar criação/edição de comunicados e inscrições Web Push/FCM do Ciclo C05', () => {
    const validAnn = validateAnnouncementInput({
      announcementId: 'ann-portaria-natal-2026',
      tenantId: 'chacara-das-nascentes',
      title: 'Horário especial da portaria no Natal Encantado',
      body: 'Informamos que o acesso de visitantes credenciados contará com fluxo dedicado das 17h às 22h.',
      category: 'Portaria & Segurança',
      priority: 'high',
      channels: ['app', 'push', 'whatsapp'],
      expiresAt: '2026-12-21',
      status: 'published',
    });
    expect(validAnn.valid).toBe(true);

    const invalidAnn = validateAnnouncementInput({
      announcementId: '../invalid',
      tenantId: 'chacara-das-nascentes',
      title: 'Oi',
      body: 'Curto',
      category: '',
      priority: 'urgent',
      channels: ['app', 'push', 'whatsapp', 'email', 'app'],
      status: 'published',
    });
    expect(invalidAnn.valid).toBe(false);
    expect(invalidAnn.errors.length).toBeGreaterThanOrEqual(4);

    const validSub = validateNotificationSubscriptionInput({
      userId: 'usr_helena_costa',
      tenantId: 'chacara-das-nascentes',
      platform: 'web_pwa',
      permissionStatus: 'granted',
      enabled: true,
      topics: ['events', 'urgent', 'general'],
      deviceLabel: 'Navegador Desktop/Web',
    });
    expect(validSub.valid).toBe(true);

    const invalidSub = validateNotificationSubscriptionInput({
      userId: 'usr_helena_costa',
      tenantId: 'chacara-das-nascentes',
      platform: 'web_pwa',
      permissionStatus: 'granted',
      enabled: true,
      topics: ['events', 'urgent', 'gastronomy', 'general', 'events', 'urgent', 'general'],
      deviceLabel: 'a'.repeat(85),
    });
    expect(invalidSub.valid).toBe(false);
    expect(invalidSub.errors.length).toBeGreaterThanOrEqual(2);
  });

  it('19. Deve validar as regras Firestore e o Blueprint do Ciclo C05 (Announcement expandido e NotificationSubscription)', () => {
    const rulesContent = fs.readFileSync(path.resolve(__dirname, 'firestore.rules'), 'utf-8');
    expect(rulesContent).toContain('function isValidNotificationSubscription(');
    expect(rulesContent).toContain('match /notificationSubscriptions/{userId}');
    expect(rulesContent).toContain('data.topics.size() <= 6');
    expect(rulesContent).toContain('data.channels.size() <= 4');

    const blueprint = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, 'firebase-blueprint.json'), 'utf-8'),
    );
    expect(blueprint.entities.Announcement.properties.category).toBeDefined();
    expect(blueprint.entities.Announcement.properties.channels).toBeDefined();
    expect(blueprint.entities.Announcement.properties.expiresAt).toBeDefined();
    expect(blueprint.entities.NotificationSubscription).toBeDefined();
    expect(
      blueprint.firestore['/tenants/{tenantId}/notificationSubscriptions/{userId}'],
    ).toBeDefined();
  });

  it('20. Deve separar permissões RBAC de gastronomia no Ciclo C06 (Admin, Comissão de Eventos e Parceiro Gastronômico)', () => {
    expect(canManageGastronomy(UserRole.COMMUNITY_ADMIN)).toBe(true);
    expect(canManageGastronomy(UserRole.EVENT_COMMITTEE_MANAGER)).toBe(true);
    expect(canManageGastronomy(UserRole.EVENT_ORGANIZER)).toBe(true);
    expect(canManageGastronomy(UserRole.FOOD_PARTNER)).toBe(true);
    expect(canManageGastronomy(UserRole.SUPER_ADMIN_MODTRAX)).toBe(true);
    expect(canManageGastronomy(UserRole.RESIDENT)).toBe(false);
    expect(canManageGastronomy(UserRole.SPONSOR)).toBe(false);
    expect(canManageGastronomy(UserRole.FINANCIAL_MANAGER)).toBe(false);
  });

  it('21. Deve validar estabelecimentos gastronômicos e itens de cardápio do Ciclo C06 exigindo declaração de alergênicos (Seção 10)', () => {
    const validPartner = validateFoodPartnerInput({
      partnerId: 'fp-parrilla-nascentes',
      tenantId: 'chacara-das-nascentes',
      name: 'Brasa & Mata Parrilla Artesanal',
      category: 'food_truck',
      description: 'Cortes selecionados preparados na lenha de árvores frutíferas e legumes tostados.',
      servingToday: true,
      scheduleSummary: 'Sextas e Sábados na Praça do Coreto',
      hours: '18h00 às 22h30',
      whatsapp: '5551999990101',
      instagram: '@brasaemata.parrilla',
      hasVegetarian: true,
      hasVegan: false,
      glutenInfo: 'Pães contêm glúten; grelha compartilhada.',
      lactoseInfo: 'Contém queijos em pratos selecionados.',
      allergenDisclaimer:
        'Informações declaradas pelo estabelecimento. Consulte o responsável antes do consumo.',
      eventIds: ['evt-natal-encantado-2026'],
      status: 'active',
    });
    expect(validPartner.valid).toBe(true);

    const invalidPartner = validateFoodPartnerInput({
      partnerId: '../bad-partner',
      tenantId: 'chacara-das-nascentes',
      name: 'A',
      category: 'food_truck',
      description: 'Oi',
      servingToday: true,
      scheduleSummary: '',
      hours: '',
      whatsapp: '',
      instagram: '',
      hasVegetarian: false,
      hasVegan: false,
      glutenInfo: '',
      lactoseInfo: '',
      allergenDisclaimer: 'Sem',
      eventIds: Array.from({ length: 21 }, (_, i) => `evt-${i}`),
      status: 'active',
    });
    expect(invalidPartner.valid).toBe(false);
    expect(invalidPartner.errors.length).toBeGreaterThanOrEqual(4);

    const validItem = validateFoodMenuItemInput({
      itemId: 'item-ancho-lenha',
      tenantId: 'chacara-das-nascentes',
      partnerId: 'fp-parrilla-nascentes',
      name: 'Ancho na Lenha com Chimichurri',
      category: 'Cortes na Brasa',
      description: '350g de bife ancho acompanhado de batatas rústicas e farofa crocante.',
      priceLabel: 'R$ 68,00',
      isVegetarian: false,
      isVegan: false,
      allergenNote: 'Farofa pode conter traços de glúten.',
      available: true,
    });
    expect(validItem.valid).toBe(true);

    const invalidItem = validateFoodMenuItemInput({
      itemId: 'a',
      tenantId: 'chacara-das-nascentes',
      partnerId: 'fp-parrilla-nascentes',
      name: 'X',
      category: '',
      description: 'Oi',
      priceLabel: '',
      isVegetarian: false,
      isVegan: false,
      allergenNote: 'a'.repeat(305),
      available: true,
    });
    expect(invalidItem.valid).toBe(false);
    expect(invalidItem.errors.length).toBeGreaterThanOrEqual(4);
  });

  it('22. Deve validar as regras Firestore e o Blueprint do Ciclo C06 (FoodPartner expandido e subcoleção MenuItem)', () => {
    const rulesContent = fs.readFileSync(path.resolve(__dirname, 'firestore.rules'), 'utf-8');
    expect(rulesContent).toContain('function isValidMenuItem(');
    expect(rulesContent).toContain('match /menuItems/{itemId}');
    expect(rulesContent).toContain('data.eventIds.size() <= 20');
    expect(rulesContent).toContain('data.allergenDisclaimer is string');

    const blueprint = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, 'firebase-blueprint.json'), 'utf-8'),
    );
    expect(blueprint.entities.FoodPartner.properties.servingToday).toBeDefined();
    expect(blueprint.entities.FoodPartner.properties.allergenDisclaimer).toBeDefined();
    expect(blueprint.entities.FoodPartner.properties.eventIds).toBeDefined();
    expect(blueprint.entities.MenuItem).toBeDefined();
    expect(
      blueprint.firestore['/tenants/{tenantId}/foodPartners/{partnerId}/menuItems/{itemId}'],
    ).toBeDefined();
  });

  it('23. Deve separar permissões RBAC de patrocinadores no Ciclo C07 (Administração Oficial e Comissão de Eventos)', () => {
    expect(canManageSponsors(UserRole.SUPER_ADMIN_MODTRAX)).toBe(true);
    expect(canManageSponsors(UserRole.COMMUNITY_ADMIN)).toBe(true);
    expect(canManageSponsors(UserRole.EVENT_COMMITTEE_MANAGER)).toBe(true);
    expect(canManageSponsors(UserRole.EVENT_ORGANIZER)).toBe(true);
    expect(canManageSponsors(UserRole.RESIDENT)).toBe(false);
    expect(canManageSponsors(UserRole.SPONSOR)).toBe(false);
    expect(canManageSponsors(UserRole.FOOD_PARTNER)).toBe(false);
    expect(canManageSponsors(UserRole.FINANCIAL_MANAGER)).toBe(false);
  });

  it('24. Deve validar patrocinadores e campanhas do Ciclo C07 (limites de arrays, contadores não negativos e campos obrigatórios)', () => {
    const validSponsor = validateSponsorInput({
      sponsorId: 'sp-verdesolar-2027',
      tenantId: 'chacara-das-nascentes',
      companyName: 'Verde Solar Energia Residencial',
      tier: 'master',
      category: 'Energia Limpa & Engenharia',
      description: 'Projetos fotovoltaicos residenciais com suporte dedicado aos moradores do bairro.',
      residentBenefit: '10% de desconto na instalação + vistoria técnica gratuita.',
      contactPhone: '(51) 99988-7766',
      whatsapp: '5551999887766',
      instagram: '@verdesolar.rs',
      websiteUrl: 'https://verdesolar.exemplo.com.br',
      logoUrl: 'https://cdn.exemplo.com.br/verdesolar-oficial.png',
      validUntil: '2027-12-31',
      eventIds: ['evt-natal-encantado-2026'],
      tvImpressionsCount: 4200,
      appViewsCount: 315,
      status: 'active',
    });
    expect(validSponsor.valid).toBe(true);

    const invalidSponsor = validateSponsorInput({
      sponsorId: '../bad',
      tenantId: 'chacara-das-nascentes',
      companyName: 'A',
      tier: 'master',
      description: 'Oi',
      eventIds: Array.from({ length: 21 }, (_, i) => `evt-${i}`),
      tvImpressionsCount: -10,
      appViewsCount: -5,
      status: 'active',
    });
    expect(invalidSponsor.valid).toBe(false);
    expect(invalidSponsor.errors.length).toBeGreaterThanOrEqual(5);

    const validCampaign = validateSponsorCampaignInput({
      campaignId: 'camp-verao-2027',
      tenantId: 'chacara-das-nascentes',
      sponsorId: 'sp-verdesolar-2027',
      title: 'Campanha Energia Limpa Verão 2027',
      benefitHeadline: 'Vistoria gratuita + 10% OFF para moradores aprovados',
      benefitDetails: 'Apresente o perfil aprovado no aplicativo Chácara Conecta.',
      validFrom: '2027-01-01',
      validUntil: '2027-03-31',
      placement: 'resident_home',
      impressionsCount: 1200,
      appClicksCount: 84,
      status: 'active',
    });
    expect(validCampaign.valid).toBe(true);

    const invalidCampaign = validateSponsorCampaignInput({
      campaignId: 'x',
      tenantId: 'chacara-das-nascentes',
      sponsorId: 'sp-verdesolar-2027',
      title: 'Oi',
      benefitHeadline: 'No',
      placement: 'resident_home',
      impressionsCount: -1,
      appClicksCount: -2,
      status: 'active',
    });
    expect(invalidCampaign.valid).toBe(false);
    expect(invalidCampaign.errors.length).toBeGreaterThanOrEqual(5);
  });

  it('25. Deve validar as regras Firestore e o Blueprint do Ciclo C07 (Sponsor expandido, incremento appViewsCount +1 e subcoleção SponsorCampaign)', () => {
    const rulesContent = fs.readFileSync(path.resolve(__dirname, 'firestore.rules'), 'utf-8');
    expect(rulesContent).toContain('function isValidSponsorCampaign(');
    expect(rulesContent).toContain('match /campaigns/{campaignId}');
    expect(rulesContent).toContain('existing().appViewsCount + 1');
    expect(rulesContent).toContain("existing().status != 'expired'");

    const blueprint = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, 'firebase-blueprint.json'), 'utf-8'),
    );
    expect(blueprint.entities.Sponsor.properties.residentBenefit).toBeDefined();
    expect(blueprint.entities.Sponsor.properties.logoUrl).toBeDefined();
    expect(blueprint.entities.Sponsor.properties.appViewsCount).toBeDefined();
    expect(blueprint.entities.SponsorCampaign).toBeDefined();
    expect(
      blueprint.firestore['/tenants/{tenantId}/sponsors/{sponsorId}/campaigns/{campaignId}'],
    ).toBeDefined();
  });

  it('26. Deve restringir os tipos de cadastro oficiais a exatamente 3 perfis (Morador, Gestor geral, Gestor agenda trucks)', () => {
    expect(REGISTRATION_ROLES).toEqual([
      UserRole.RESIDENT,
      UserRole.COMMUNITY_ADMIN,
      UserRole.FOOD_PARTNER,
    ]);
    expect(ROLE_LABELS[UserRole.RESIDENT]).toBe('Morador');
    expect(ROLE_LABELS[UserRole.COMMUNITY_ADMIN]).toBe('Gestor geral');
    expect(ROLE_LABELS[UserRole.FOOD_PARTNER]).toBe('Gestor agenda trucks');
  });

  it('27. Deve calcular resumo operacional de presença, gerar CSV Zero-PII e validar respostas de sugestões (Ciclo C08)', () => {
    expect(canManageParticipation(UserRole.COMMUNITY_ADMIN)).toBe(true);
    expect(canManageParticipation(UserRole.RESIDENT)).toBe(false);

    const summary = computeEventAttendanceSummary(
      { eventId: 'evt-natal-encantado-2026', estimatedAudience: 100 },
      [
        {
          confirmationId: 'c1',
          tenantId: 'chacara-das-nascentes',
          eventId: 'evt-natal-encantado-2026',
          userId: 'u1',
          displayName: 'Família Silva',
          adultsCount: 2,
          childrenCount: 2,
          guestsCount: 1,
          notes: 'Carrinho de bebê',
          status: 'confirmed',
          confirmedAt: '05/12/2026',
        },
        {
          confirmationId: 'c2',
          tenantId: 'chacara-das-nascentes',
          eventId: 'evt-natal-encantado-2026',
          userId: 'u2',
          displayName: 'Família Souza',
          adultsCount: 3,
          childrenCount: 0,
          guestsCount: 0,
          status: 'cancelled',
          confirmedAt: '06/12/2026',
        },
      ],
    );
    expect(summary.totalPeople).toBe(5);
    expect(summary.confirmedRecordsCount).toBe(1);
    expect(summary.cancelledRecordsCount).toBe(1);
    expect(summary.occupancyPercent).toBe(5);

    const csv = buildAttendanceCsv('Natal Encantado', [
      {
        confirmationId: 'c1',
        tenantId: 'chacara-das-nascentes',
        eventId: 'evt-natal-encantado-2026',
        userId: 'u1',
        displayName: 'Família Silva',
        adultsCount: 2,
        childrenCount: 2,
        guestsCount: 1,
        notes: 'Carrinho de bebê',
        status: 'confirmed',
        confirmedAt: '05/12/2026',
      },
    ]);
    expect(csv).toContain('Família Silva');
    expect(csv).toContain('Carrinho de bebê');
    expect(csv.toLowerCase()).not.toContain('cpf');

    expect(
      validateSuggestionReplyInput({
        suggestionId: 'sug-01',
        tenantId: 'chacara-das-nascentes',
        status: 'answered',
        adminReply: 'Obrigado pela sugestão! Vamos providenciar a cobertura.',
        repliedByName: 'Gestor geral',
      }).valid,
    ).toBe(true);

    expect(
      validateSuggestionReplyInput({
        suggestionId: 'sug-01',
        tenantId: 'chacara-das-nascentes',
        status: 'answered',
        adminReply: '',
      }).valid,
    ).toBe(false);
  });

  it('28. Deve validar o Calendário de Food Trucks (validador, regras isFoodScheduleManager e Blueprint)', () => {
    expect(
      validateFoodTruckScheduleInput({
        scheduleId: 'fts-2026-12-18',
        tenantId: 'chacara-das-nascentes',
        partnerId: 'fp-parrilla-brasa',
        partnerName: 'Brasa & Mata Parrilla Artesanal',
        date: '2026-12-18',
        timeRange: '18h00 às 22h30',
        location: 'Praça do Coreto',
        highlightDish: 'Choripán na Brasa',
        status: 'confirmed',
      }).valid,
    ).toBe(true);

    expect(
      validateFoodTruckScheduleInput({
        scheduleId: 'x',
        tenantId: 'chacara-das-nascentes',
        partnerId: 'a',
        partnerName: '',
        date: '18/12/2026',
        timeRange: '',
        location: '',
        status: 'confirmed',
      }).valid,
    ).toBe(false);

    const rulesContent = fs.readFileSync(path.resolve(__dirname, 'firestore.rules'), 'utf-8');
    expect(rulesContent).toContain('function isFoodScheduleManager(');
    expect(rulesContent).toContain('function isValidFoodSchedule(');
    expect(rulesContent).toContain('match /foodSchedules/{scheduleId}');

    const blueprint = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, 'firebase-blueprint.json'), 'utf-8'),
    );
    expect(blueprint.entities.FoodSchedule).toBeDefined();
    expect(
      blueprint.firestore['/tenants/{tenantId}/foodSchedules/{scheduleId}'],
    ).toBeDefined();
  });

  it('29. Deve validar o módulo Pet do Chácara (validador, isolamento LGPD isApprovedMember nas regras e Blueprint)', () => {
    expect(
      validateCommunityPetInput({
        petId: 'pet-bento-01',
        tenantId: 'chacara-das-nascentes',
        petName: 'Bento',
        species: 'dog',
        breed: 'Golden Retriever',
        ownerName: 'Fernanda Lemos',
        ownerPhone: '(51) 99912-3456',
        address: 'Alameda das Nascentes, Casa 142',
        status: 'active',
      }).valid,
    ).toBe(true);

    expect(
      validateCommunityPetInput({
        petId: 'a',
        tenantId: 'chacara-das-nascentes',
        petName: 'A',
        species: 'dog',
        ownerName: '',
        ownerPhone: '123',
        address: 'R',
        status: 'active',
      }).valid,
    ).toBe(false);

    const rulesContent = fs.readFileSync(path.resolve(__dirname, 'firestore.rules'), 'utf-8');
    expect(rulesContent).toContain('function isValidCommunityPet(');
    expect(rulesContent).toContain('match /pets/{petId}');

    const blueprint = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, 'firebase-blueprint.json'), 'utf-8'),
    );
    expect(blueprint.entities.CommunityPet).toBeDefined();
    expect(blueprint.firestore['/tenants/{tenantId}/pets/{petId}']).toBeDefined();
  });

  it('30. Deve construir e interpretar URLs de QR Code do Chácara Pass sem PII e rejeitar tokens fracos ou inválidos (C09)', () => {
    const token = 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6';
    const url = buildChacaraPassQrUrl('https://chacaraconecta.app/', {
      tenantId: 'chacara-das-nascentes',
      eventId: 'evt-2027-festa-junina',
      token,
      tokenVersion: 2,
    });
    expect(url).toContain('/checkin?');
    expect(url).not.toContain('email');
    expect(url).not.toContain('phone');
    expect(url).not.toContain('userId');

    const parsed = parseChacaraPassQrPayload(url);
    expect(parsed).toEqual({
      tenantId: 'chacara-das-nascentes',
      eventId: 'evt-2027-festa-junina',
      token,
      tokenVersion: 2,
    });

    // Rejeita token curto, payload malformado ou path traversal
    expect(parseChacaraPassQrPayload('https://chacaraconecta.app/checkin?t=chacara-das-nascentes&e=evt-1&k=short&v=1')).toBeNull();
    expect(parseChacaraPassQrPayload('https://chacaraconecta.app/checkin?t=../evil&e=evt-2027&k=A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6&v=1')).toBeNull();
    expect(parseChacaraPassQrPayload('texto-qualquer-invalido')).toBeNull();
  });

  it('31. Deve configurar os 6 grandes eventos oficiais da Edição 2027 com carimbos ilustrados (C09)', () => {
    expect(EDITION_2027_OFFICIAL_TEMPLATES.length).toBe(6);
    const titles = EDITION_2027_OFFICIAL_TEMPLATES.map((t) => t.title);
    expect(titles).toEqual([
      'Carnaval da Chácara',
      'Saint Patrick’s Day',
      'Festa Junina',
      'Piquete do Chácara',
      'Halloween',
      'Natal Encantado',
    ]);
    for (const tpl of EDITION_2027_OFFICIAL_TEMPLATES) {
      expect(tpl.stampImageUrl.startsWith('/src/assets/images/stamp_')).toBe(true);
      expect(tpl.startDate.startsWith('2027-')).toBe(true);
    }
  });

  it('32. Deve validar edições anuais, recompensas do Clube de Benefícios e janela de check-in do Chácara Pass (C09)', () => {
    expect(
      validatePassEditionInput({
        editionId: '2027',
        tenantId: 'chacara-das-nascentes',
        editionYear: 2027,
        title: 'Chácara Pass — Edição 2027',
        regulationText: 'Regulamento oficial de participação nos eventos comunitários de 2027.',
        status: 'active',
      }).valid,
    ).toBe(true);

    expect(
      validatePassRewardInput({
        rewardId: 'rw-2027-final',
        tenantId: 'chacara-das-nascentes',
        editionYear: 2027,
        name: 'Benefício Especial no Evento de Encerramento',
        description: 'Benefício concedido no último evento do ano aos moradores elegíveis.',
        requiredStamps: 4,
        eligibleEventIds: ['evt-2027-carnaval-chacara'],
        totalQuantity: 0,
        status: 'active',
      }).valid,
    ).toBe(true);

    expect(
      validatePassRewardInput({
        rewardId: 'x',
        tenantId: 'chacara-das-nascentes',
        editionYear: 2020,
        name: 'A',
        description: 'Curta',
        requiredStamps: 0,
        eligibleEventIds: [],
        totalQuantity: -5,
        status: 'active',
      }).valid,
    ).toBe(false);

    expect(
      validateEventPassQrWindow('2027-06-19T16:00:00.000Z', '2027-06-19T23:00:00.000Z').valid,
    ).toBe(true);
    expect(
      validateEventPassQrWindow('2027-06-19T23:00:00.000Z', '2027-06-19T16:00:00.000Z').valid,
    ).toBe(false);
  });

  it('33. Deve calcular os 8 indicadores exclusivos de participação do Chácara Pass sem métricas financeiras (C09)', () => {
    const metrics = computePassParticipationMetrics({
      editionYear: 2027,
      events: [
        {
          eventId: 'evt-1',
          tenantId: 'chacara-das-nascentes',
          title: 'Carnaval da Chácara',
          description: 'Desc',
          category: 'Festa',
          location: 'Praça',
          startDate: '2027-02-06',
          endDate: '2027-02-06',
          timeRange: '16h-22h',
          coverImage: '',
          visibility: 'residents_only',
          status: EventStatus.PUBLISHED,
          estimatedAudience: 300,
          confirmedAdults: 0,
          confirmedChildren: 0,
          confirmedGuests: 0,
          attractions: [],
          foodPartnersIds: [],
          sponsorIds: [],
          regulationSummary: '',
          audienceClassification: 'Livre',
          passEditionYear: 2027,
          passCountsForEdition: true,
          authorId: 'admin-demo',
        },
        {
          eventId: 'evt-2',
          tenantId: 'chacara-das-nascentes',
          title: 'Natal Encantado',
          description: 'Desc',
          category: 'Festa',
          location: 'Praça',
          startDate: '2027-12-18',
          endDate: '2027-12-18',
          timeRange: '18h-23h',
          coverImage: '',
          visibility: 'residents_only',
          status: EventStatus.PUBLISHED,
          estimatedAudience: 400,
          confirmedAdults: 0,
          confirmedChildren: 0,
          confirmedGuests: 0,
          attractions: [],
          foodPartnersIds: [],
          sponsorIds: [],
          regulationSummary: '',
          audienceClassification: 'Livre',
          passEditionYear: 2027,
          passCountsForEdition: true,
          authorId: 'admin-demo',
        },
      ],
      checkins: [
        {
          checkinId: 'evt-1_u1',
          tenantId: 'chacara-das-nascentes',
          eventId: 'evt-1',
          editionYear: 2027,
          userId: 'u1',
          residentDisplayName: 'Morador 1',
          countsForEdition: true,
          status: 'valid',
          source: 'qr_app',
          qrTokenVersion: 1,
          checkedInAtIso: '2027-02-06T18:00:00.000Z',
        },
        {
          checkinId: 'evt-2_u1',
          tenantId: 'chacara-das-nascentes',
          eventId: 'evt-2',
          editionYear: 2027,
          userId: 'u1',
          residentDisplayName: 'Morador 1',
          countsForEdition: true,
          status: 'valid',
          source: 'qr_native_camera',
          qrTokenVersion: 1,
          checkedInAtIso: '2027-12-18T19:00:00.000Z',
        },
        {
          checkinId: 'evt-1_u2',
          tenantId: 'chacara-das-nascentes',
          eventId: 'evt-1',
          editionYear: 2027,
          userId: 'u2',
          residentDisplayName: 'Morador 2',
          countsForEdition: true,
          status: 'valid',
          source: 'qr_app',
          qrTokenVersion: 1,
          checkedInAtIso: '2027-02-06T18:30:00.000Z',
        },
        {
          checkinId: 'evt-2_u2',
          tenantId: 'chacara-das-nascentes',
          eventId: 'evt-2',
          editionYear: 2027,
          userId: 'u2',
          residentDisplayName: 'Morador 2',
          countsForEdition: true,
          status: 'revoked_by_admin',
          source: 'qr_app',
          qrTokenVersion: 1,
          checkedInAtIso: '2027-12-18T19:30:00.000Z',
        },
      ],
      rewards: [
        {
          rewardId: 'rw-final',
          tenantId: 'chacara-das-nascentes',
          editionYear: 2027,
          name: 'Benefício Final',
          description: 'Benefício entregue no encerramento',
          requiredStamps: 2,
          eligibleEventIds: [],
          isFinalEventBenefit: true,
          totalQuantity: 0,
          redeemedCount: 1,
          status: 'active',
          authorId: 'admin',
        },
      ],
      redemptions: [
        {
          redemptionId: 'rw-final_u1',
          tenantId: 'chacara-das-nascentes',
          rewardId: 'rw-final',
          editionYear: 2027,
          userId: 'u1',
          residentDisplayName: 'Morador 1',
          redemptionCode: 'CP27-ABCD12',
          status: 'redeemed',
          requestedAtIso: '2027-12-18T19:10:00.000Z',
          redeemedAtIso: '2027-12-18T19:15:00.000Z',
        },
      ],
    });

    expect(metrics.uniqueParticipants).toBe(2);
    expect(metrics.activePassports).toBe(2);
    expect(metrics.totalStampsDistributed).toBe(3);
    expect(metrics.recurringParticipants).toBe(1);
    expect(metrics.allOfficialEventsParticipants).toBe(1);
    expect(metrics.officialEventsTotal).toBe(2);
    expect(metrics.rewardsUnlockedCount).toBe(1);
    expect(metrics.rewardsRedeemedCount).toBe(1);
    expect(metrics.checkinsByEvent[0].validCount).toBe(2);
    expect(metrics.checkinsByEvent[1].validCount).toBe(1);
    expect(metrics.checkinsByEvent[1].revokedCount).toBe(1);
  });

  it('34. Deve garantir em firestore.rules segurança antifraude do Chácara Pass (passConfig secreto, request.time, ID atômico e auditoria imutável)', () => {
    const rulesContent = fs.readFileSync(path.resolve(__dirname, 'firestore.rules'), 'utf-8');
    expect(rulesContent).toContain('match /passConfig/{configId}');
    expect(rulesContent).toContain('match /passEditions/{editionId}');
    expect(rulesContent).toContain('match /passCheckins/{checkinId}');
    expect(rulesContent).toContain('match /passRewards/{rewardId}');
    expect(rulesContent).toContain('match /passRewardRedemptions/{redemptionId}');
    expect(rulesContent).toContain('match /passAuditLogs/{logId}');
    // Validação autoritativa de horário no servidor e token secreto
    expect(rulesContent).toContain('incoming().checkedInAt == request.time');
    expect(rulesContent).toContain('.data.windowStart');
    expect(rulesContent).toContain('.data.windowEnd');
    expect(rulesContent).toContain('request.time >= get(');
    expect(rulesContent).toContain('request.time <= get(');
    expect(rulesContent).toContain('incoming().qrTokenSubmitted == get(');
    expect(rulesContent).toContain(".data.activeToken");
    expect(rulesContent).toContain("data.checkinId == data.eventId + '_' + data.userId");
    // Trilha de auditoria append-only
    expect(rulesContent).toContain('allow update, delete: if false;');
  });

  it('35. Deve conter todas as entidades Chácara Pass em firebase-blueprint.json e índices compostos em firestore.indexes.json (C09)', () => {
    const blueprint = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, 'firebase-blueprint.json'), 'utf-8'),
    );
    expect(blueprint.entities.EventPassQrConfig).toBeDefined();
    expect(blueprint.entities.PassEdition).toBeDefined();
    expect(blueprint.entities.PassCheckin).toBeDefined();
    expect(blueprint.entities.PassReward).toBeDefined();
    expect(blueprint.entities.PassRewardRedemption).toBeDefined();
    expect(blueprint.entities.PassAuditLog).toBeDefined();
    expect(blueprint.entities.Event.properties.passStampImageUrl).toBeDefined();
    expect(blueprint.entities.Event.properties.passCountsForEdition).toBeDefined();

    const indexes = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, 'firestore.indexes.json'), 'utf-8'),
    );
    expect(Array.isArray(indexes.indexes)).toBe(true);
    expect(indexes.indexes.length).toBeGreaterThanOrEqual(6);
    const groups = indexes.indexes.map((i: { collectionGroup: string }) => i.collectionGroup);
    expect(groups).toContain('passCheckins');
    expect(groups).toContain('passRewards');
    expect(groups).toContain('passRewardRedemptions');
    expect(groups).toContain('passAuditLogs');
  });

  it('36. Deve expor o guardião backend /api/v1/chacara-pass/guard com rate limiting e verificação de token em server.ts (C09)', () => {
    const serverContent = fs.readFileSync(path.resolve(__dirname, 'server.ts'), 'utf-8');
    expect(serverContent).toContain('/api/v1/chacara-pass/guard');
    expect(serverContent).toContain('verifyFirebaseIdToken');
    expect(serverContent).toContain('serverTimeMs');
    expect(serverContent).toContain('MAX_ATTEMPTS_PER_USER');
    expect(serverContent).toContain('MAX_ATTEMPTS_PER_IP');
  });

  it('37. Deve validar enquetes, sorteios gratuitos e executar sorteio criptográfico sem duplicidades (C10)', () => {
    expect(canManagePollsAndRaffles(UserRole.COMMUNITY_ADMIN)).toBe(true);
    expect(canManagePollsAndRaffles(UserRole.RESIDENT)).toBe(false);
    expect(canManagePollsAndRaffles(UserRole.FOOD_PARTNER)).toBe(false);

    expect(
      validatePollInput({
        pollId: 'poll-verao-2027',
        tenantId: 'chacara-das-nascentes',
        question: 'Qual horário você prefere para o Sunset de Verão?',
        category: 'Eventos',
        closesAt: '2027-01-20',
        status: 'open',
        options: [
          { optionId: 'opt-1', label: '16h00', votes: 0 },
          { optionId: 'opt-2', label: '18h00', votes: 0 },
        ],
      }).valid,
    ).toBe(true);

    expect(
      validateRaffleInput({
        raffleId: 'raffle-junina-2027',
        tenantId: 'chacara-das-nascentes',
        title: 'Sorteio Cesta Festa Junina',
        description: 'Sorteio gratuito para moradores aprovados no encerramento da festa.',
        prizeDescription: 'Cesta artesanal de produtos da serra',
        eligibilityMode: 'all_approved_residents',
        winnersCount: 2,
        drawDate: '2027-06-19',
        status: 'open',
      }).valid,
    ).toBe(true);

    const draw = pickCryptographicRaffleWinners(
      [
        { entryId: 'u1', tenantId: 'chacara-das-nascentes', raffleId: 'r1', userId: 'u1', residentDisplayName: 'Morador 1', ticketCode: 'SRT-AAAAAA' },
        { entryId: 'u1', tenantId: 'chacara-das-nascentes', raffleId: 'r1', userId: 'u1', residentDisplayName: 'Morador 1 Dup', ticketCode: 'SRT-AAAAAA' },
        { entryId: 'u2', tenantId: 'chacara-das-nascentes', raffleId: 'r1', userId: 'u2', residentDisplayName: 'Morador 2', ticketCode: 'SRT-BBBBBB' },
        { entryId: 'u3', tenantId: 'chacara-das-nascentes', raffleId: 'r1', userId: 'u3', residentDisplayName: 'Morador 3', ticketCode: 'SRT-CCCCCC' },
      ],
      2,
    );
    expect(draw.winners.length).toBe(2);
    expect(new Set(draw.winners.map((w) => w.userId)).size).toBe(2);
    expect(draw.seedFingerprint.startsWith('DRAW-')).toBe(true);
  });

  it('38. Deve garantir em firestore.rules voto único anônimo, inscrição única em sorteio e trava de estado selado (C10)', () => {
    const rulesContent = fs.readFileSync(path.resolve(__dirname, 'firestore.rules'), 'utf-8');
    expect(rulesContent).toContain('match /polls/{pollId}');
    expect(rulesContent).toContain('match /votes/{userId}');
    expect(rulesContent).toContain('incoming().totalVotes == existing().totalVotes + 1');
    expect(rulesContent).toContain('match /raffles/{raffleId}');
    expect(rulesContent).toContain('match /entries/{userId}');
    expect(rulesContent).toContain('incoming().entriesCount == existing().entriesCount + 1');
    expect(rulesContent).toContain("existing().status != 'drawn'");
  });

  it('39. Deve calcular indicadores estritamente operacionais sem campos financeiros e restringir acesso ao Gestor Geral (C11)', () => {
    expect(canViewOperationalReports(UserRole.COMMUNITY_ADMIN)).toBe(true);
    expect(canViewOperationalReports(UserRole.RESIDENT)).toBe(false);
    expect(canViewOperationalReports(UserRole.FOOD_PARTNER)).toBe(false);

    const snapshot = computeOperationalMetrics({
      residents: [],
      events: [],
      foodSchedules: [],
      sponsors: [],
      pets: [],
      announcements: [],
      polls: [
        {
          pollId: 'p1',
          tenantId: 'chacara-das-nascentes',
          question: 'Teste',
          category: 'Geral',
          closesAt: '2027-01-31',
          status: 'open',
          totalVotes: 42,
          options: [
            { optionId: 'a', label: 'A', votes: 20 },
            { optionId: 'b', label: 'B', votes: 22 },
          ],
        },
      ],
      raffles: [
        {
          raffleId: 'r1',
          tenantId: 'chacara-das-nascentes',
          title: 'Sorteio',
          description: 'Descrição teste',
          prizeDescription: 'Brinde',
          eligibilityMode: 'all_approved_residents',
          winnersCount: 1,
          drawDate: '2027-06-19',
          status: 'drawn',
          entriesCount: 18,
          winners: [],
          authorId: 'admin',
        },
      ],
      passCheckins: [],
      passRedemptions: [],
    });

    expect(snapshot.pollsOpenCount).toBe(1);
    expect(snapshot.pollsTotalVotes).toBe(42);
    expect(snapshot.rafflesDrawnCount).toBe(1);
    expect(snapshot.rafflesTotalEntries).toBe(18);
    expect(Object.keys(snapshot).join(',')).not.toMatch(/revenue|expense|budget|balance|payment/i);
  });

  it('40. Deve manter auditoria operacional append-only em firestore.rules, blueprint e índices (C11)', () => {
    const rulesContent = fs.readFileSync(path.resolve(__dirname, 'firestore.rules'), 'utf-8');
    expect(rulesContent).toContain('match /auditLogs/{logId}');
    expect(rulesContent).toContain('isValidTenantAuditLog');

    const blueprint = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, 'firebase-blueprint.json'), 'utf-8'),
    );
    expect(blueprint.entities.CommunityPoll).toBeDefined();
    expect(blueprint.entities.PollVote).toBeDefined();
    expect(blueprint.entities.CommunityRaffle).toBeDefined();
    expect(blueprint.entities.RaffleEntry).toBeDefined();
    expect(blueprint.entities.TenantAuditLog).toBeDefined();

    const indexes = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, 'firestore.indexes.json'), 'utf-8'),
    );
    const groups = indexes.indexes.map((i: { collectionGroup: string }) => i.collectionGroup);
    expect(groups).toContain('polls');
    expect(groups).toContain('raffles');
    expect(groups).toContain('auditLogs');
  });

  it('41. Deve atender todos os requisitos PWA, ícones Android/iOS e Empacotamento Capacitor (C12)', () => {
    const html = fs.readFileSync(path.resolve(__dirname, 'index.html'), 'utf-8');
    expect(html).toContain('lang="pt-BR"');
    expect(html).toContain('apple-touch-icon.png');
    expect(fs.existsSync(path.resolve(__dirname, 'public/pwa-192x192.png'))).toBe(true);
    expect(fs.existsSync(path.resolve(__dirname, 'public/pwa-512x512.png'))).toBe(true);
    expect(fs.existsSync(path.resolve(__dirname, 'public/pwa-maskable-512x512.png'))).toBe(true);
    expect(fs.existsSync(path.resolve(__dirname, 'public/apple-touch-icon.png'))).toBe(true);
    expect(fs.existsSync(path.resolve(__dirname, 'docs/MOBILE_PWA_CAPACITOR.md'))).toBe(true);

    const cap = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'capacitor.config.json'), 'utf-8'));
    expect(cap.appId).toBe('br.com.modtrax.chacaraconecta');
    expect(cap.webDir).toBe('dist');
  });

  it('42. Deve estar pronto para homologação e produção Coolify/VPS com /api/ready, headers de segurança e container não-root (C13)', () => {
    const serverContent = fs.readFileSync(path.resolve(__dirname, 'server.ts'), 'utf-8');
    expect(serverContent).toContain('/api/ready');
    expect(serverContent).toContain('X-Content-Type-Options');
    expect(serverContent).toContain('Permissions-Policy');
    expect(serverContent).toContain('financialScopeExcluded: true');

    const dockerfile = fs.readFileSync(path.resolve(__dirname, 'Dockerfile'), 'utf-8');
    expect(dockerfile).toContain('USER node');
    expect(dockerfile).toContain('/api/ready');
    expect(fs.existsSync(path.resolve(__dirname, 'docs/DEPLOY_COOLIFY_MODTRAX.md'))).toBe(true);
  });
});
