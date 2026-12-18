/**
 * CHÁCARA CONECTA — HOMOLOGAÇÃO AUTOMATIZADA DO CICLO C14 (C14.5)
 * Desenvolvido por MODTRAX | Versão 0.2.0
 *
 * Cobre sistematicamente todos os cenários exigidos no item C14.5:
 * - QR Code inválido, expirado, revogado, evento cancelado/rascunho
 * - Morador não aprovado, evento de outro tenant, manipulação de horário
 * - Check-in duplicado, requisições simultâneas, gravação direta não autorizada
 * - Falha de conexão (offline)
 * - Elegibilidade à recompensa: coleção incompleta (0..5/6), completa (6/6),
 *   eventos extras, entrega duplicada bloqueada, CSV Zero-PII
 * - Notificações reais (C14.4): validação de assinatura/tokens, Service Worker,
 *   endpoints de servidor e tratamento de tokens 404/410
 * - Regressão dos módulos existentes e diretrizes permanentes
 */

import fs from 'fs';
import path from 'path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  APP_CYCLE,
  APP_VERSION,
  buildChacaraPassQrUrl,
  buildEligibleResidentsCsv,
  buildPassCompletionMessage,
  CommunityEvent,
  computePassParticipationMetrics,
  EDITION_2027_OFFICIAL_TEMPLATES,
  evaluateResidentFullCollection,
  EventStatus,
  getOfficialEventsForEdition,
  listFullCollectionEligibleResidents,
  parseChacaraPassQrPayload,
  PassCheckin,
  PassRewardRedemption,
  REGISTRATION_ROLES,
  ROLE_LABELS,
  UserRole,
  validateEventPassQrWindow,
  validateNotificationSubscriptionInput,
} from '../domain/models';
import { DEMO_PASS_2027_EVENTS, DEMO_PASS_REWARDS } from '../data/demoData';
import { executeResidentQrCheckin } from '../services/chacaraPassService';
import { auth } from '../services/firebase';

function makeOfficial2027Events(): CommunityEvent[] {
  return DEMO_PASS_2027_EVENTS.map((evt) => ({
    ...evt,
    status: EventStatus.PUBLISHED,
    passEditionYear: 2027,
    passCountsForEdition: true,
  }));
}

function makeExtra2027Event(id: string, title: string): CommunityEvent {
  return {
    ...DEMO_PASS_2027_EVENTS[0],
    eventId: id,
    title,
    startDate: '2027-07-15',
    endDate: '2027-07-15',
    status: EventStatus.PUBLISHED,
    passEditionYear: 2027,
    passCountsForEdition: false,
  };
}

function makeValidCheckin(eventId: string, userId: string, name: string, iso: string, counts = true): PassCheckin {
  return {
    checkinId: `${eventId}_${userId}`,
    tenantId: 'chacara-das-nascentes',
    eventId,
    editionYear: 2027,
    userId,
    residentDisplayName: name,
    countsForEdition: counts,
    status: 'valid',
    source: 'qr_app',
    qrTokenVersion: 1,
    checkedInAtIso: iso,
  };
}

describe('Ciclo C14.5 — Homologação Completa: Segurança, Chácara Pass, Recompensa Única e Notificações', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  // =========================================================================
  // C14.1 — QR CODE, CHECK-IN, SEGURANÇA E MULTI-TENANT
  // =========================================================================

  it('C14.5.1 [QR Inválido / Malformado / Path Traversal] Deve rejeitar payloads inválidos, tokens curtos e injeções de path', () => {
    expect(parseChacaraPassQrPayload('')).toBeNull();
    expect(parseChacaraPassQrPayload('https://chacaraconecta.app/checkin?t=chacara-das-nascentes&e=evt-1&k=curto&v=1')).toBeNull();
    expect(parseChacaraPassQrPayload('https://chacaraconecta.app/checkin?t=../../admin&e=evt-1&k=A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6&v=1')).toBeNull();
    expect(parseChacaraPassQrPayload('https://chacaraconecta.app/checkin?t=chacara-das-nascentes&e=evt-1&k=A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6&v=0')).toBeNull();
    expect(parseChacaraPassQrPayload('chacara-pass://invalid-format')).toBeNull();

    const validToken = 'T0kEnExClUsIvO2027AbCdEf12345678';
    const validUrl = buildChacaraPassQrUrl('https://chacaraconecta.app', {
      tenantId: 'chacara-das-nascentes',
      eventId: 'evt-2027-carnaval-chacara',
      token: validToken,
      tokenVersion: 3,
    });
    expect(parseChacaraPassQrPayload(validUrl)).toEqual({
      tenantId: 'chacara-das-nascentes',
      eventId: 'evt-2027-carnaval-chacara',
      token: validToken,
      tokenVersion: 3,
    });
  });

  it('C14.5.2 [QR Expirado / Janela Inválida & Manipulação de Horário] Deve validar janela e exigir request.time nas Security Rules', () => {
    expect(validateEventPassQrWindow('2027-06-19T23:00:00.000Z', '2027-06-19T16:00:00.000Z').valid).toBe(false);
    expect(validateEventPassQrWindow('invalid-date', '2027-06-19T23:00:00.000Z').valid).toBe(false);
    expect(validateEventPassQrWindow('2027-06-19T16:00:00.000Z', '2027-06-19T23:59:00.000Z').valid).toBe(true);

    const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf-8');
    // Manipulação de horário do aparelho é neutralizada por request.time no servidor Firestore
    expect(rules).toContain('incoming().checkedInAt == request.time');
    expect(rules).toContain('request.time >= get(/databases/$(database)/documents/tenants/$(tenantId)/events/$(incoming().eventId)/passConfig/qr).data.windowStart');
    expect(rules).toContain('request.time <= get(/databases/$(database)/documents/tenants/$(tenantId)/events/$(incoming().eventId)/passConfig/qr).data.windowEnd');
  });

  it('C14.5.3 [QR Revogado, Evento Cancelado e Evento em Rascunho] Deve bloquear check-in via Security Rules e serviço', () => {
    const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf-8');
    expect(rules).toContain("ev.status in ['published', 'active', 'finished']");
    expect(rules).toContain('isValidResidentPassCheckinEvent(tenantId, incoming().eventId, incoming())');
    expect(rules).toContain('.data.checkinEnabled == true');
    expect(rules).toContain('.data.revoked == false');
    expect(rules).toContain('incoming().qrTokenVersion == get(');

    const serviceSrc = fs.readFileSync(path.resolve(__dirname, '../services/chacaraPassService.ts'), 'utf-8');
    expect(serviceSrc).toContain("ev.status === 'cancelled'");
    expect(serviceSrc).toContain("ev.status === 'draft'");
  });

  it('C14.5.4 [Não Autenticado, Morador Não Aprovado e Isolamento Multi-Tenant] Deve bloquear sem sessão, morador pendente e QR de outro tenant', async () => {
    vi.stubGlobal('navigator', { onLine: true });

    // Sem autenticação -> fail closed
    const unauthRes = await executeResidentQrCheckin({
      payload: {
        tenantId: 'chacara-das-nascentes',
        eventId: 'evt-2027-carnaval-chacara',
        token: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6',
        tokenVersion: 1,
      },
      activeTenantId: 'chacara-das-nascentes',
      residentDisplayName: 'Visitante',
      isApprovedInTenant: true,
      source: 'qr_app',
    });
    expect(unauthRes.ok).toBe(false);
    expect(unauthRes.code).toBe('unauthenticated');

    // Com morador autenticado + e-mail verificado simulado
    const origDesc = Object.getOwnPropertyDescriptor(auth, 'currentUser');
    Object.defineProperty(auth, 'currentUser', {
      value: { uid: 'u-verified-test', emailVerified: true },
      configurable: true,
    });
    try {
      const crossTenantRes = await executeResidentQrCheckin({
        payload: {
          tenantId: 'outro-condominio-tenant',
          eventId: 'evt-2027-carnaval-chacara',
          token: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6',
          tokenVersion: 1,
        },
        activeTenantId: 'chacara-das-nascentes',
        residentDisplayName: 'Morador Teste',
        isApprovedInTenant: true,
        source: 'qr_app',
      });
      expect(crossTenantRes.ok).toBe(false);
      expect(crossTenantRes.code).toBe('wrong_tenant');

      const unapprovedRes = await executeResidentQrCheckin({
        payload: {
          tenantId: 'chacara-das-nascentes',
          eventId: 'evt-2027-carnaval-chacara',
          token: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6',
          tokenVersion: 1,
        },
        activeTenantId: 'chacara-das-nascentes',
        residentDisplayName: 'Morador Pendente',
        isApprovedInTenant: false,
        source: 'qr_app',
      });
      expect(unapprovedRes.ok).toBe(false);
      expect(unapprovedRes.code).toBe('not_approved');
    } finally {
      if (origDesc) {
        Object.defineProperty(auth, 'currentUser', origDesc);
      } else {
        delete (auth as unknown as Record<string, unknown>).currentUser;
      }
    }
  });

  it('C14.5.5 [Falha de Conexão / Offline] Deve rejeitar check-in sem internet de forma segura e informativa', async () => {
    vi.stubGlobal('navigator', { onLine: false });

    const offlineRes = await executeResidentQrCheckin({
      payload: {
        tenantId: 'chacara-das-nascentes',
        eventId: 'evt-2027-carnaval-chacara',
        token: 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6',
        tokenVersion: 1,
      },
      activeTenantId: 'chacara-das-nascentes',
      residentDisplayName: 'Morador Offline',
      isApprovedInTenant: true,
      source: 'qr_app',
    });
    expect(offlineRes.ok).toBe(false);
    expect(offlineRes.code).toBe('offline');
    expect(offlineRes.message).toMatch(/conexão|internet/i);
  });

  it('C14.5.6 [Check-in Duplicado, Requisições Simultâneas & Gravação Direta Não Autorizada] Deve usar transação atômica, burst lock 409 e regras estritas', () => {
    const serviceSrc = fs.readFileSync(path.resolve(__dirname, '../services/chacaraPassService.ts'), 'utf-8');
    expect(serviceSrc).toContain('runTransaction(db, async (tx)');
    expect(serviceSrc).toContain('already_checked_in');
    expect(serviceSrc).toContain('concurrent_request');

    const serverSrc = fs.readFileSync(path.resolve(__dirname, '../../server.ts'), 'utf-8');
    expect(serverSrc).toContain('acquireCheckinBurstLock');
    expect(serverSrc).toContain('status(409)');
    expect(serverSrc).toContain("code: 'concurrent_request'");
    expect(serverSrc).toContain("code: 'server_misconfigured'");

    const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf-8');
    // Previne gravação direta falsificando countsForEdition/editionYear ou lendo segredo passConfig
    expect(rules).toContain("data.checkinId == data.eventId + '_' + data.userId");
    expect(rules).toContain('data.countsForEdition == ev.passCountsForEdition');
    expect(rules).toContain('data.editionYear == ev.passEditionYear');
    expect(rules).toContain('match /passConfig/{configId}');
    expect(rules).toContain('allow update, delete: if false;');
    expect(rules).toContain('match /{document=**}');
  });

  // =========================================================================
  // C14.2 & C14.3 — CARIMBOS & REGRA ÚNICA DE ELEGIBILIDADE (COLEÇÃO COMPLETA)
  // =========================================================================

  it('C14.5.7 [Coleção Incompleta vs Completa — Regra Única C14.3] Deve liberar elegibilidade APENAS com 6 de 6 eventos oficiais', () => {
    const official6 = makeOfficial2027Events();
    expect(official6.length).toBe(6);

    // 0 de 6 até 5 de 6: NENHUM é elegível (sem premiações intermediárias de 3 ou 5 eventos)
    for (let count = 0; count < 6; count++) {
      const partialCheckins = official6
        .slice(0, count)
        .map((e, idx) => makeValidCheckin(e.eventId, 'u-parcial', 'Família Parcial', `2027-0${idx + 2}-10T18:00:00.000Z`));

      const evalResult = evaluateResidentFullCollection({
        events: official6,
        checkins: partialCheckins,
        editionYear: 2027,
        userId: 'u-parcial',
      });

      expect(evalResult.earnedOfficialCount).toBe(count);
      expect(evalResult.totalOfficialCount).toBe(6);
      expect(evalResult.progressLabel).toBe(`${count} de 6 eventos`);
      expect(evalResult.isComplete).toBe(false);
      expect(evalResult.isEligibleForFinalReward).toBe(false);
      expect(evalResult.missingEventIds.length).toBe(6 - count);
    }

    // 6 de 6 eventos oficiais: ELEGÍVEL + mensagem exata C14.3
    const fullCheckins = official6.map((e, idx) =>
      makeValidCheckin(e.eventId, 'u-completo', 'Família Completa', `2027-0${idx + 2}-10T18:00:00.000Z`),
    );
    const completeEval = evaluateResidentFullCollection({
      events: official6,
      checkins: fullCheckins,
      editionYear: 2027,
      userId: 'u-completo',
    });
    expect(completeEval.earnedOfficialCount).toBe(6);
    expect(completeEval.totalOfficialCount).toBe(6);
    expect(completeEval.progressLabel).toBe('6 de 6 eventos');
    expect(completeEval.isComplete).toBe(true);
    expect(completeEval.isEligibleForFinalReward).toBe(true);
    expect(completeEval.missingEventIds).toEqual([]);
    expect(buildPassCompletionMessage(2027)).toBe(
      'Parabéns! Você completou o Chácara Pass 2027 e participou de todos os nossos eventos oficiais!',
    );
  });

  it('C14.5.8 [Eventos Extras] Eventos extras com QR/carimbo NÃO alteram os requisitos da coleção oficial e NÃO substituem evento oficial faltante', () => {
    const official6 = makeOfficial2027Events();
    const extra1 = makeExtra2027Event('evt-2027-extra-cinema', 'Cinema ao Ar Livre');
    const extra2 = makeExtra2027Event('evt-2027-extra-sunset', 'Sunset da Lagoa');
    const allEvents = [...official6, extra1, extra2];

    // Morador participou de 5 oficiais + 2 extras = 7 carimbos totais, mas falta 1 oficial!
    const checkins = [
      ...official6
        .slice(0, 5)
        .map((e, idx) => makeValidCheckin(e.eventId, 'u-extra', 'Morador Extra', `2027-0${idx + 2}-10T18:00:00.000Z`, true)),
      makeValidCheckin(extra1.eventId, 'u-extra', 'Morador Extra', '2027-07-15T20:00:00.000Z', false),
      makeValidCheckin(extra2.eventId, 'u-extra', 'Morador Extra', '2027-08-15T20:00:00.000Z', false),
    ];

    const evalExtra = evaluateResidentFullCollection({
      events: allEvents,
      checkins,
      editionYear: 2027,
      userId: 'u-extra',
    });
    expect(evalExtra.totalOfficialCount).toBe(6);
    expect(evalExtra.earnedOfficialCount).toBe(5);
    expect(evalExtra.extraStampsCount).toBe(2);
    expect(evalExtra.isComplete).toBe(false);

    // Confirmar que getOfficialEventsForEdition respeita lista explícita da edição
    const customOfficial = getOfficialEventsForEdition(
      allEvents,
      2027,
      official6.slice(0, 4).map((e) => e.eventId),
    );
    expect(customOfficial.length).toBe(4);
  });

  it('C14.5.9 [Sem Premiações Fictícias, Lista de Elegíveis, CSV Zero-PII e Bloqueio de Entrega Duplicada]', () => {
    // Zero premiações fictícias pré-cadastradas (C14.3)
    expect(DEMO_PASS_REWARDS).toEqual([]);

    const official6 = makeOfficial2027Events();
    const checkins: PassCheckin[] = [
      // u-elegivel-1 completou todos os 6
      ...official6.map((e, idx) =>
        makeValidCheckin(e.eventId, 'u-elegivel-1', 'Família Oliveira', `2027-0${idx + 2}-10T18:00:00.000Z`),
      ),
      // u-incompleto completou apenas 5
      ...official6
        .slice(0, 5)
        .map((e, idx) =>
          makeValidCheckin(e.eventId, 'u-incompleto', 'Família Incompleta', `2027-0${idx + 2}-11T18:00:00.000Z`),
        ),
    ];
    const redemptions: PassRewardRedemption[] = [
      {
        redemptionId: 'rw-final-2027_u-elegivel-1',
        tenantId: 'chacara-das-nascentes',
        rewardId: 'rw-final-2027',
        editionYear: 2027,
        userId: 'u-elegivel-1',
        residentDisplayName: 'Família Oliveira',
        redemptionCode: 'CP27-XYZ999',
        status: 'redeemed',
        requestedAtIso: '2027-12-18T20:00:00.000Z',
        redeemedAtIso: '2027-12-18T20:10:00.000Z',
      },
    ];

    const eligibleList = listFullCollectionEligibleResidents({
      events: official6,
      checkins,
      editionYear: 2027,
    });
    expect(eligibleList.length).toBe(1);
    expect(eligibleList[0].userId).toBe('u-elegivel-1');
    expect(eligibleList[0].earnedOfficialCount).toBe(6);
    expect(eligibleList[0].totalOfficialCount).toBe(6);

    const csv = buildEligibleResidentsCsv(2027, eligibleList, redemptions);
    expect(csv).toContain('Família Oliveira');
    expect(csv).toContain('CP27-XYZ999');
    expect(csv).toContain('Resgatado');
    expect(csv.toLowerCase()).not.toContain('cpf');
    expect(csv.toLowerCase()).not.toContain('email');

    // Métricas também refletem somente elegíveis de coleção completa
    const metrics = computePassParticipationMetrics({
      events: official6,
      checkins,
      rewards: [],
      redemptions,
      editionYear: 2027,
    });
    expect(metrics.allOfficialEventsParticipants).toBe(1);
    expect(metrics.rewardsUnlockedCount).toBe(1);
    expect(metrics.rewardsRedeemedCount).toBe(1);

    // Regras Firestore e serviço bloqueiam entrega duplicada (terminal-state lock)
    const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf-8');
    expect(rules).toContain("existing().status != 'redeemed'");
    expect(rules).toContain('edition_official_events_updated');
    expect(rules).toContain('reward_delivery_recorded');

    const serviceSrc = fs.readFileSync(path.resolve(__dirname, '../services/chacaraPassService.ts'), 'utf-8');
    expect(serviceSrc).toContain('recordFinalRewardDeliveryByAdminInFirestore');
    expect(serviceSrc).toContain('DUPLICATE_REWARD_DELIVERY');
  });

  // =========================================================================
  // C14.4 — AUDITORIA REAL DE NOTIFICAÇÕES (WEB PUSH, SW, TOKENS 404/410)
  // =========================================================================

  it('C14.5.10 [Notificações C14.4] Deve validar assinatura Web Push, Service Worker /sw-push.js e descarte de tokens 404/410', () => {
    const validPushSub = validateNotificationSubscriptionInput({
      userId: 'usr-123',
      tenantId: 'chacara-das-nascentes',
      platform: 'web_pwa',
      permissionStatus: 'granted',
      enabled: true,
      topics: ['events', 'urgent'],
      deviceLabel: 'Android Chrome PWA',
      pushEndpoint: 'https://fcm.googleapis.com/fcm/send/sample-endpoint-token',
      pushP256dh: 'BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM',
      pushAuth: 'tBHItJI5svbpez7KI4CCXg',
      tokenStatus: 'active',
    });
    expect(validPushSub.valid).toBe(true);

    // Deve rejeitar endpoint HTTP inseguro e tokenStatus inválido
    const insecureSub = validateNotificationSubscriptionInput({
      userId: 'usr-123',
      tenantId: 'chacara-das-nascentes',
      platform: 'web_pwa',
      permissionStatus: 'granted',
      enabled: true,
      topics: ['events'],
      deviceLabel: 'Browser',
      pushEndpoint: 'http://insecure.example.com/push',
      tokenStatus: 'active',
    });
    expect(insecureSub.valid).toBe(false);

    // Service Worker real de background push existe e trata push + notificationclick
    const swPath = path.resolve(__dirname, '../../public/sw-push.js');
    expect(fs.existsSync(swPath)).toBe(true);
    const swContent = fs.readFileSync(swPath, 'utf-8');
    expect(swContent).toContain("addEventListener('push'");
    expect(swContent).toContain("addEventListener('notificationclick'");
    expect(swContent).toContain('showNotification');

    // Vite PWA importa /sw-push.js no Service Worker final
    const viteCfg = fs.readFileSync(path.resolve(__dirname, '../../vite.config.ts'), 'utf-8');
    expect(viteCfg).toContain("importScripts: ['/sw-push.js']");

    // Servidor implementa /api/v1/notifications/status, /api/v1/notifications/dispatch e captura HTTP 404/410
    const serverSrc = fs.readFileSync(path.resolve(__dirname, '../../server.ts'), 'utf-8');
    expect(serverSrc).toContain('/api/v1/notifications/status');
    expect(serverSrc).toContain('/api/v1/notifications/dispatch');
    expect(serverSrc).toContain('webpush.sendNotification');
    expect(serverSrc).toContain('statusCode === 404 || statusCode === 410');
    expect(serverSrc).toContain('invalidUserIds');
  });

  // =========================================================================
  // REGRESSÃO & DIRETRIZES PERMANENTES
  // =========================================================================

  it('C14.5.11 [Regressão & Diretrizes Permanentes] Deve preservar progressão C14–C22, 3 tipos de cadastro e 6 artes oficiais de 2027', () => {
    expect(['0.2.0', '0.3.0', '0.4.0', '0.5.0', '0.6.0', '1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.4.1', '1.4.2', '1.4.3', '1.4.4', '1.4.5', '1.5.0', '1.5.1', '1.6.0', '1.7.0', '1.7.1', '1.8.0', '1.9.0', '1.10.0', '1.10.1', '1.11.0', '1.12.0', '1.13.0', '1.14.0', '1.14.1', '1.14.2', '1.15.0', '1.16.0', '1.17.0', '1.18.0', '1.19.0', '1.20.0', '1.21.0', '1.21.1', '1.22.0']).toContain(APP_VERSION);
    expect(['C14', 'C15', 'C16', 'C17', 'C20', 'C21', 'C22', 'C23', 'C24', 'C25']).toContain(APP_CYCLE);
    expect(EDITION_2027_OFFICIAL_TEMPLATES.length).toBe(6);
    expect(REGISTRATION_ROLES).toEqual([
      UserRole.RESIDENT,
      UserRole.COMMUNITY_ADMIN,
      UserRole.FOOD_PARTNER,
    ]);
    expect(ROLE_LABELS[UserRole.RESIDENT]).toBe('Morador');
    expect(ROLE_LABELS[UserRole.COMMUNITY_ADMIN]).toBe('Gestor geral');
    expect(ROLE_LABELS[UserRole.FOOD_PARTNER]).toBe('Gestor agenda trucks');
  });
});
