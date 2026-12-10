/**
 * CHÁCARA CONECTA — SERVIÇO CHÁCARA PASS DIGITAL (CICLO C09)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Gerencia:
 * - Configuração secreta de QR Code por evento (`/events/{eventId}/passConfig/qr`)
 * - Edições anuais (`/passEditions/{editionId}`) e inicialização não destrutiva da Edição 2027
 * - Check-ins autoritativos atômicos e idempotentes (`/passCheckins/{eventId}_{userId}`)
 * - Recompensas integradas ao Clube de Benefícios (`/passRewards/{rewardId}`)
 * - Resgates com código digital e confirmação pelo Gestor Geral (`/passRewardRedemptions/{rewardId}_{userId}`)
 * - Trilha de auditoria imutável (`/passAuditLogs/{logId}`)
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CommunityEvent,
  EDITION_2027_OFFICIAL_TEMPLATES,
  evaluateResidentFullCollection,
  EventPassQrConfig,
  EventStatus,
  ParsedPassQrPayload,
  PassAuditAction,
  PassAuditLog,
  PassCheckin,
  PassCheckinSource,
  PassCheckinStatus,
  PassEdition,
  PassEditionStatus,
  PassQrMode,
  PassRedemptionStatus,
  PassReward,
  PassRewardRedemption,
  PassRewardStatus,
  validateEventPassQrWindow,
  validatePassEditionInput,
  validatePassRewardInput,
} from '../domain/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { saveEventInFirestore } from './eventService';

function tsToIso(val: unknown): string {
  if (!val) return new Date().toISOString();
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date().toISOString();
}

/**
 * Gera token criptograficamente aleatório e imprevisível (32 chars Base64URL).
 */
export function generateSecurePassToken(): string {
  const bytes = new Uint8Array(24);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Gera código curto legível para apresentação no resgate presencial (ex: CP27-8K4M2X).
 */
export function generateRedemptionCode(editionYear: number): string {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i += 1) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  let suffix = '';
  for (let i = 0; i < bytes.length; i += 1) {
    suffix += alphabet[bytes[i] % alphabet.length];
  }
  const yy = String(editionYear).slice(-2);
  return `CP${yy}-${suffix}`;
}

/**
 * Comprime imagem enviada (carimbo do evento ou imagem de recompensa) via Canvas
 * para garantir payload compacto e compatível com o Firestore.
 */
export async function compressStampOrRewardImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler o arquivo de imagem.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Formato de imagem não suportado.'));
      img.onload = () => {
        const maxSide = 512;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Falha ao processar imagem no navegador.'));
          return;
        }
        ctx.fillStyle = '#F1F6F6';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        if (dataUrl.length > 380_000) {
          resolve(canvas.toDataURL('image/jpeg', 0.65));
        } else {
          resolve(dataUrl);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function defaultWindowForEvent(event: Pick<CommunityEvent, 'startDate' | 'endDate'>): {
  startIso: string;
  endIso: string;
} {
  const startBase = event.startDate && event.startDate.length >= 10
    ? `${event.startDate.slice(0, 10)}T08:00:00`
    : new Date().toISOString();
  const endBase = event.endDate && event.endDate.length >= 10
    ? `${event.endDate.slice(0, 10)}T23:59:00`
    : new Date(Date.now() + 8 * 3600 * 1000).toISOString();
  const startDateObj = new Date(startBase);
  const endDateObj = new Date(endBase);
  if (Number.isNaN(startDateObj.getTime()) || Number.isNaN(endDateObj.getTime()) || endDateObj <= startDateObj) {
    const now = new Date();
    return {
      startIso: now.toISOString(),
      endIso: new Date(now.getTime() + 12 * 3600 * 1000).toISOString(),
    };
  }
  return {
    startIso: startDateObj.toISOString(),
    endIso: endDateObj.toISOString(),
  };
}

// ============================================================================
// 1. AUDITORIA IMUTÁVEL (`/tenants/{tenantId}/passAuditLogs/{logId}`)
// ============================================================================
export async function appendPassAuditLogInFirestore(params: {
  tenantId: string;
  eventId?: string;
  targetUserId?: string;
  action: PassAuditAction;
  reason: string;
  actorDisplayName: string;
}): Promise<PassAuditLog> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para registrar auditoria.');
  }
  const logId = `audit-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `tenants/${params.tenantId}/passAuditLogs/${logId}`;
  const payload: Record<string, unknown> = {
    logId,
    tenantId: params.tenantId,
    action: params.action,
    reason: params.reason.trim().slice(0, 500),
    actorUserId: user.uid,
    actorDisplayName: (params.actorDisplayName || user.displayName || 'Gestor Geral').trim().slice(0, 120),
    createdAt: serverTimestamp(),
  };
  if (params.eventId) payload.eventId = params.eventId;
  if (params.targetUserId) payload.targetUserId = params.targetUserId;

  try {
    await setDoc(doc(db, 'tenants', params.tenantId, 'passAuditLogs', logId), payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  return {
    logId,
    tenantId: params.tenantId,
    eventId: params.eventId,
    targetUserId: params.targetUserId,
    action: params.action,
    reason: params.reason.trim(),
    actorUserId: user.uid,
    actorDisplayName: (params.actorDisplayName || user.displayName || 'Gestor Geral').trim(),
    createdAtIso: new Date().toISOString(),
    isDemoData: false,
  };
}

export async function listPassAuditLogsFromFirestore(tenantId: string): Promise<PassAuditLog[]> {
  const path = `tenants/${tenantId}/passAuditLogs`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(100));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          logId: String(data.logId || d.id),
          tenantId: String(data.tenantId || tenantId),
          eventId: data.eventId ? String(data.eventId) : undefined,
          targetUserId: data.targetUserId ? String(data.targetUserId) : undefined,
          action: data.action as PassAuditAction,
          reason: String(data.reason || ''),
          actorUserId: String(data.actorUserId || ''),
          actorDisplayName: String(data.actorDisplayName || 'Gestor Geral'),
          createdAtIso: tsToIso(data.createdAt),
          isDemoData: false,
        } satisfies PassAuditLog;
      })
      .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ============================================================================
// 2. CONFIGURAÇÃO SECRETA DE QR CODE DO EVENTO (`/events/{eventId}/passConfig/qr`)
// ============================================================================
export async function getEventPassQrConfigFromFirestore(
  tenantId: string,
  eventId: string,
): Promise<EventPassQrConfig | null> {
  const path = `tenants/${tenantId}/events/${eventId}/passConfig/qr`;
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId, 'events', eventId, 'passConfig', 'qr'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      configId: 'qr',
      tenantId: String(data.tenantId || tenantId),
      eventId: String(data.eventId || eventId),
      activeToken: String(data.activeToken || ''),
      tokenVersion: Number(data.tokenVersion) || 1,
      checkinEnabled: Boolean(data.checkinEnabled),
      revoked: Boolean(data.revoked),
      windowStartIso: tsToIso(data.windowStart),
      windowEndIso: tsToIso(data.windowEnd),
      qrMode: data.qrMode === 'dynamic_totp' ? 'dynamic_totp' : 'static',
      rotationIntervalSeconds: Number(data.rotationIntervalSeconds) || 0,
      updatedBy: String(data.updatedBy || ''),
      updatedAtIso: tsToIso(data.updatedAt),
      isDemoData: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

async function syncEventPublicPassMetadata(params: {
  tenantId: string;
  eventId: string;
  checkinEnabled: boolean;
  windowStartIso: string;
  windowEndIso: string;
}): Promise<void> {
  const eventRef = doc(db, 'tenants', params.tenantId, 'events', params.eventId);
  try {
    await updateDoc(eventRef, {
      passCheckinEnabled: params.checkinEnabled,
      passCheckinWindowStart: Timestamp.fromMillis(Date.parse(params.windowStartIso)),
      passCheckinWindowEnd: Timestamp.fromMillis(Date.parse(params.windowEndIso)),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Evento pode estar em status terminal ou recém-criado — configuração principal já foi salva
  }
}

/**
 * Garante que todo evento possua um QR Code exclusivo gerado automaticamente.
 */
export async function ensureEventPassQrConfigInFirestore(params: {
  tenantId: string;
  event: Pick<CommunityEvent, 'eventId' | 'startDate' | 'endDate' | 'title'>;
  actorDisplayName: string;
}): Promise<EventPassQrConfig> {
  const existing = await getEventPassQrConfigFromFirestore(params.tenantId, params.event.eventId);
  if (existing) return existing;

  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para gerar QR Code.');
  }

  const win = defaultWindowForEvent(params.event);
  const activeToken = generateSecurePassToken();
  const path = `tenants/${params.tenantId}/events/${params.event.eventId}/passConfig/qr`;

  try {
    await setDoc(doc(db, 'tenants', params.tenantId, 'events', params.event.eventId, 'passConfig', 'qr'), {
      configId: 'qr',
      tenantId: params.tenantId,
      eventId: params.event.eventId,
      activeToken,
      tokenVersion: 1,
      checkinEnabled: false,
      revoked: false,
      windowStart: Timestamp.fromMillis(Date.parse(win.startIso)),
      windowEnd: Timestamp.fromMillis(Date.parse(win.endIso)),
      qrMode: 'static',
      rotationIntervalSeconds: 0,
      updatedBy: user.uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  await syncEventPublicPassMetadata({
    tenantId: params.tenantId,
    eventId: params.event.eventId,
    checkinEnabled: false,
    windowStartIso: win.startIso,
    windowEndIso: win.endIso,
  });

  await appendPassAuditLogInFirestore({
    tenantId: params.tenantId,
    eventId: params.event.eventId,
    action: 'qr_generated',
    reason: `QR Code exclusivo gerado automaticamente para o evento "${params.event.title}".`,
    actorDisplayName: params.actorDisplayName,
  });

  return {
    configId: 'qr',
    tenantId: params.tenantId,
    eventId: params.event.eventId,
    activeToken,
    tokenVersion: 1,
    checkinEnabled: false,
    revoked: false,
    windowStartIso: win.startIso,
    windowEndIso: win.endIso,
    qrMode: 'static',
    rotationIntervalSeconds: 0,
    updatedBy: user.uid,
    updatedAtIso: new Date().toISOString(),
    isDemoData: false,
  };
}

export async function updateEventPassQrConfigInFirestore(params: {
  tenantId: string;
  eventId: string;
  current: EventPassQrConfig;
  checkinEnabled: boolean;
  revoked: boolean;
  windowStartIso: string;
  windowEndIso: string;
  qrMode: PassQrMode;
  rotationIntervalSeconds: number;
  regenerateToken?: boolean;
  auditAction: PassAuditAction;
  auditReason: string;
  actorDisplayName: string;
}): Promise<EventPassQrConfig> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória.');
  }

  const winCheck = validateEventPassQrWindow(params.windowStartIso, params.windowEndIso);
  if (!winCheck.valid) {
    throw new Error(winCheck.errors.join(' '));
  }

  const nextToken = params.regenerateToken ? generateSecurePassToken() : params.current.activeToken;
  const nextVersion = params.regenerateToken ? params.current.tokenVersion + 1 : params.current.tokenVersion;
  const path = `tenants/${params.tenantId}/events/${params.eventId}/passConfig/qr`;

  try {
    await updateDoc(doc(db, 'tenants', params.tenantId, 'events', params.eventId, 'passConfig', 'qr'), {
      activeToken: nextToken,
      tokenVersion: nextVersion,
      checkinEnabled: params.checkinEnabled,
      revoked: params.revoked,
      windowStart: Timestamp.fromMillis(Date.parse(params.windowStartIso)),
      windowEnd: Timestamp.fromMillis(Date.parse(params.windowEndIso)),
      qrMode: params.qrMode,
      rotationIntervalSeconds: Math.max(0, Math.min(3600, Math.trunc(params.rotationIntervalSeconds))),
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await syncEventPublicPassMetadata({
    tenantId: params.tenantId,
    eventId: params.eventId,
    checkinEnabled: params.checkinEnabled && !params.revoked,
    windowStartIso: params.windowStartIso,
    windowEndIso: params.windowEndIso,
  });

  await appendPassAuditLogInFirestore({
    tenantId: params.tenantId,
    eventId: params.eventId,
    action: params.auditAction,
    reason: params.auditReason,
    actorDisplayName: params.actorDisplayName,
  });

  return {
    ...params.current,
    activeToken: nextToken,
    tokenVersion: nextVersion,
    checkinEnabled: params.checkinEnabled,
    revoked: params.revoked,
    windowStartIso: params.windowStartIso,
    windowEndIso: params.windowEndIso,
    qrMode: params.qrMode,
    rotationIntervalSeconds: Math.max(0, Math.min(3600, Math.trunc(params.rotationIntervalSeconds))),
    updatedBy: user.uid,
    updatedAtIso: new Date().toISOString(),
  };
}

// ============================================================================
// 3. EDIÇÕES ANUAIS & INICIALIZAÇÃO NÃO DESTRUTIVA DOS 6 RASCUNHOS 2027
// ============================================================================
export const DEFAULT_EDITION_2027_REGULATION =
  '1. O Chácara Pass Digital é o passaporte oficial de participação nos eventos comunitários da Chácara das Nascentes.\n' +
  '2. A confirmação antecipada de presença (RSVP) auxilia no planejamento, mas não gera carimbos. Somente o check-in validado via QR Code oficial no evento garante o carimbo digital.\n' +
  '3. Cada morador autenticado e aprovado pode receber apenas 1 (um) carimbo por evento, dentro da janela de horário configurada pela organização.\n' +
  '4. Regra única de elegibilidade: somente os moradores que participarem de TODOS os eventos oficiais da edição anual (6 de 6 na Edição 2027) estarão elegíveis à recompensa final, a ser definida pela organização.\n' +
  '5. Eventos extras também possuem QR Code e carimbo comemorativo, mas não alteram os requisitos da coleção oficial.\n' +
  '6. O check-in registra a participação no programa de convivência da comunidade e poderá ser auditado ou corrigido pela gestão mediante justificativa registrada.';

export async function listPassEditionsFromFirestore(tenantId: string): Promise<PassEdition[]> {
  const path = `tenants/${tenantId}/passEditions`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(15));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          editionId: String(data.editionId || d.id),
          tenantId: String(data.tenantId || tenantId),
          editionYear: Number(data.editionYear) || 2027,
          title: String(data.title || 'Chácara Pass — Edição 2027'),
          coverSubtitle: data.coverSubtitle ? String(data.coverSubtitle) : undefined,
          regulationText: String(data.regulationText || DEFAULT_EDITION_2027_REGULATION),
          finalRewardHighlight: data.finalRewardHighlight ? String(data.finalRewardHighlight) : undefined,
          officialEventIds: Array.isArray(data.officialEventIds)
            ? data.officialEventIds.map(String).slice(0, 30)
            : undefined,
          status: (data.status as PassEditionStatus) || 'active',
          updatedBy: String(data.updatedBy || ''),
          updatedAtIso: tsToIso(data.updatedAt),
          isDemoData: false,
        } satisfies PassEdition;
      })
      .sort((a, b) => b.editionYear - a.editionYear);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function savePassEditionInFirestore(params: {
  tenantId: string;
  editionYear: number;
  title: string;
  coverSubtitle?: string;
  regulationText: string;
  finalRewardHighlight?: string;
  officialEventIds?: string[];
  status: PassEditionStatus;
  isExisting: boolean;
  actorDisplayName: string;
}): Promise<PassEdition> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória.');
  }
  const editionId = String(params.editionYear);
  const check = validatePassEditionInput({
    editionId,
    tenantId: params.tenantId,
    editionYear: params.editionYear,
    title: params.title,
    coverSubtitle: params.coverSubtitle,
    regulationText: params.regulationText,
    finalRewardHighlight: params.finalRewardHighlight,
    status: params.status,
  });
  if (!check.valid) throw new Error(check.errors.join(' '));

  const docRef = doc(db, 'tenants', params.tenantId, 'passEditions', editionId);
  const path = `tenants/${params.tenantId}/passEditions/${editionId}`;
  const sanitizedOfficialIds = Array.isArray(params.officialEventIds)
    ? Array.from(new Set(params.officialEventIds.filter(Boolean))).slice(0, 30)
    : undefined;

  try {
    if (params.isExisting) {
      const updatePayload: Record<string, unknown> = {
        editionYear: params.editionYear,
        title: params.title.trim(),
        coverSubtitle: (params.coverSubtitle || '').trim(),
        regulationText: params.regulationText.trim(),
        finalRewardHighlight: (params.finalRewardHighlight || '').trim(),
        status: params.status,
        updatedBy: user.uid,
        updatedAt: serverTimestamp(),
      };
      if (sanitizedOfficialIds !== undefined) {
        updatePayload.officialEventIds = sanitizedOfficialIds;
      }
      await updateDoc(docRef, updatePayload);
    } else {
      const createPayload: Record<string, unknown> = {
        editionId,
        tenantId: params.tenantId,
        editionYear: params.editionYear,
        title: params.title.trim(),
        coverSubtitle: (params.coverSubtitle || '').trim(),
        regulationText: params.regulationText.trim(),
        finalRewardHighlight: (params.finalRewardHighlight || '').trim(),
        status: params.status,
        updatedBy: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (sanitizedOfficialIds !== undefined) {
        createPayload.officialEventIds = sanitizedOfficialIds;
      }
      await setDoc(docRef, createPayload);
    }
  } catch (error) {
    handleFirestoreError(error, params.isExisting ? OperationType.UPDATE : OperationType.CREATE, path);
  }

  await appendPassAuditLogInFirestore({
    tenantId: params.tenantId,
    action: 'edition_updated',
    reason: `Edição ${params.editionYear} ("${params.title.trim()}") salva com status "${params.status}".`,
    actorDisplayName: params.actorDisplayName,
  });

  return {
    editionId,
    tenantId: params.tenantId,
    editionYear: params.editionYear,
    title: params.title.trim(),
    coverSubtitle: (params.coverSubtitle || '').trim() || undefined,
    regulationText: params.regulationText.trim(),
    finalRewardHighlight: (params.finalRewardHighlight || '').trim() || undefined,
    officialEventIds: sanitizedOfficialIds,
    status: params.status,
    updatedBy: user.uid,
    updatedAtIso: new Date().toISOString(),
    isDemoData: false,
  };
}

/**
 * C14.3: Atualiza a lista de eventos oficiais obrigatórios de uma edição anual
 * com justificativa obrigatória e trilha de auditoria imutável (nunca remove check-ins existentes).
 */
export async function updateEditionOfficialEventsInFirestore(params: {
  tenantId: string;
  edition: PassEdition;
  officialEventIds: string[];
  editionEvents: CommunityEvent[];
  reason: string;
  actorDisplayName: string;
  isExistingEditionDoc: boolean;
}): Promise<PassEdition> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória.');
  }
  const cleanReason = params.reason.trim();
  if (cleanReason.length < 5) {
    throw new Error('Informe uma justificativa com pelo menos 5 caracteres para auditar a alteração dos eventos oficiais.');
  }
  const sanitizedIds = Array.from(new Set(params.officialEventIds.filter(Boolean))).slice(0, 30);
  if (sanitizedIds.length === 0) {
    throw new Error('Selecione ao menos 1 evento oficial para compor a coleção da edição.');
  }

  const savedEdition = await savePassEditionInFirestore({
    tenantId: params.tenantId,
    editionYear: params.edition.editionYear,
    title: params.edition.title,
    coverSubtitle: params.edition.coverSubtitle,
    regulationText: params.edition.regulationText,
    finalRewardHighlight: params.edition.finalRewardHighlight,
    officialEventIds: sanitizedIds,
    status: params.edition.status,
    isExisting: params.isExistingEditionDoc,
    actorDisplayName: params.actorDisplayName,
  });

  // Sincroniza flag passCountsForEdition nos eventos não terminais sem apagar check-ins anteriores
  const selectedSet = new Set(sanitizedIds);
  for (const evt of params.editionEvents) {
    if (evt.isDemoData || evt.status === EventStatus.CANCELLED || evt.status === EventStatus.COMPLETED) {
      continue;
    }
    const shouldCount = selectedSet.has(evt.eventId);
    if ((evt.passCountsForEdition !== false) !== shouldCount) {
      try {
        await updateDoc(doc(db, 'tenants', params.tenantId, 'events', evt.eventId), {
          passCountsForEdition: shouldCount,
          updatedAt: serverTimestamp(),
        });
      } catch {
        // Preserva integridade mesmo se algum evento estiver bloqueado
      }
    }
  }

  await appendPassAuditLogInFirestore({
    tenantId: params.tenantId,
    action: 'edition_official_events_updated',
    reason: `Edição ${params.edition.editionYear} atualizada para ${sanitizedIds.length} evento(s) oficial(is). Justificativa: ${cleanReason}`,
    actorDisplayName: params.actorDisplayName,
  });

  return savedEdition;
}

/**
 * Migração não destrutiva: cria como RASCUNHO apenas os eventos da Edição 2027
 * que ainda não existem no tenant, já com carimbo ilustrado e QR Code exclusivo.
 */
export async function initializeEdition2027DraftsInFirestore(params: {
  tenantId: string;
  existingEvents: CommunityEvent[];
  actorDisplayName: string;
}): Promise<{ createdEvents: CommunityEvent[]; skippedCount: number }> {
  const existingIds = new Set(params.existingEvents.map((e) => e.eventId));
  const createdEvents: CommunityEvent[] = [];
  let skippedCount = 0;

  for (const tpl of EDITION_2027_OFFICIAL_TEMPLATES) {
    if (existingIds.has(tpl.eventId)) {
      skippedCount += 1;
      continue;
    }
    const created = await saveEventInFirestore(
      {
        eventId: tpl.eventId,
        tenantId: params.tenantId,
        title: tpl.title,
        description: tpl.description,
        category: tpl.category,
        location: tpl.location,
        startDate: tpl.startDate,
        endDate: tpl.endDate,
        timeRange: tpl.timeRange,
        coverImage: '/src/assets/images/chacara_landscape_aerial_1796588530129.jpg',
        estimatedAudience: 400,
        audienceClassification: 'Livre para todas as idades · Moradores',
        regulationSummary:
          'Evento oficial da Edição 2027 do Chácara Pass Digital. Faça o check-in no local via QR Code para conquistar seu carimbo.',
        attractions: [],
        foodPartnersIds: [],
        sponsorIds: [],
        visibility: 'residents_only',
        status: EventStatus.DRAFT,
        passEditionYear: 2027,
        passCountsForEdition: true,
        passStampImageUrl: tpl.stampImageUrl,
        passStampSubtitle: tpl.stampSubtitle,
        passCheckinEnabled: false,
      },
      false,
    );
    await ensureEventPassQrConfigInFirestore({
      tenantId: params.tenantId,
      event: created,
      actorDisplayName: params.actorDisplayName,
    });
    createdEvents.push(created);
  }

  return { createdEvents, skippedCount };
}

// ============================================================================
// 4. CHECK-IN AUTORITATIVO DO MORADOR & CONSULTAS (`/passCheckins`)
// ============================================================================
export interface ResidentCheckinResult {
  ok: boolean;
  checkin?: PassCheckin;
  eventTitle?: string;
  stampImageUrl?: string;
  code:
    | 'success'
    | 'offline'
    | 'unauthenticated'
    | 'not_approved'
    | 'wrong_tenant'
    | 'event_not_found'
    | 'event_draft'
    | 'event_cancelled'
    | 'already_checked_in'
    | 'checkin_disabled'
    | 'outside_window'
    | 'invalid_or_revoked_qr'
    | 'concurrent_request'
    | 'rate_limited'
    | 'error';
  message: string;
}

export async function executeResidentQrCheckin(params: {
  payload: ParsedPassQrPayload;
  activeTenantId: string;
  residentDisplayName: string;
  isApprovedInTenant: boolean;
  source: Exclude<PassCheckinSource, 'manual_admin'>;
}): Promise<ResidentCheckinResult> {
  // 1. Nunca confirmar check-in offline
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return {
      ok: false,
      code: 'offline',
      message:
        'Você está sem conexão com a internet. O check-in do Chácara Pass exige validação online no servidor e não pode ser confirmado offline.',
    };
  }

  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return {
      ok: false,
      code: 'unauthenticated',
      message: 'Faça login com sua conta verificada para concluir o check-in e receber seu carimbo.',
    };
  }

  if (params.payload.tenantId !== params.activeTenantId) {
    return {
      ok: false,
      code: 'wrong_tenant',
      message: 'Este QR Code pertence a outra comunidade e não pode ser validado neste passaporte.',
    };
  }

  if (!params.isApprovedInTenant) {
    return {
      ok: false,
      code: 'not_approved',
      message:
        'Seu cadastro de morador precisa estar aprovado pela administração para receber carimbos no Chácara Pass.',
    };
  }

  // 2. Validação no backend Express (Firebase ID Token + Rate Limit + Burst Dedup + Relógio Oficial do Servidor)
  let serverTimeMs = Date.now();
  try {
    const idToken = await user.getIdToken();
    const guardResp = await fetch('/api/v1/chacara-pass/guard', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        tenantId: params.payload.tenantId,
        eventId: params.payload.eventId,
        token: params.payload.token,
        tokenVersion: params.payload.tokenVersion,
      }),
    });
    const guardJson = (await guardResp.json()) as {
      allowed?: boolean;
      serverTimeMs?: number;
      code?: string;
      error?: string;
    };
    if (!guardResp.ok || !guardJson.allowed) {
      if (guardResp.status === 429) {
        return {
          ok: false,
          code: 'rate_limited',
          message:
            guardJson.error ||
            'Muitas tentativas de check-in em sequência. Aguarde alguns instantes antes de tentar novamente.',
        };
      }
      if (guardResp.status === 409) {
        return {
          ok: false,
          code: 'concurrent_request',
          message:
            guardJson.error ||
            'Um check-in para este evento já está em andamento. Aguarde um instante.',
        };
      }
      return {
        ok: false,
        code: guardResp.status === 401 ? 'unauthenticated' : 'invalid_or_revoked_qr',
        message: guardJson.error || 'Não foi possível validar o QR Code no servidor.',
      };
    }
    if (typeof guardJson.serverTimeMs === 'number') {
      serverTimeMs = guardJson.serverTimeMs;
    }
  } catch {
    return {
      ok: false,
      code: 'offline',
      message:
        'Não foi possível conectar ao servidor de validação. Verifique sua internet e tente novamente — nenhum carimbo foi gravado offline.',
    };
  }

  const tenantId = params.payload.tenantId;
  const eventId = params.payload.eventId;
  const checkinId = `${eventId}_${user.uid}`;
  const displayName = (params.residentDisplayName || user.displayName || 'Morador').trim().slice(0, 120);
  const safeDisplayName = displayName.length >= 2 ? displayName : 'Morador';
  const checkinRef = doc(db, 'tenants', tenantId, 'passCheckins', checkinId);
  const eventRef = doc(db, 'tenants', tenantId, 'events', eventId);

  // 3. Transação atômica no Cloud Firestore (previne race conditions simultâneas + valida regras autoritativas no servidor)
  let eventTitle = 'Evento da Comunidade';
  let stampImageUrl: string | undefined;
  let editionYear = 2027;
  let countsForEdition = true;

  try {
    await runTransaction(db, async (tx) => {
      const existingCheckinSnap = await tx.get(checkinRef);
      if (existingCheckinSnap.exists()) {
        const existingData = existingCheckinSnap.data();
        throw new Error(
          existingData.status === 'revoked_by_admin'
            ? 'PASS_REVOKED_PREVIOUS'
            : 'PASS_ALREADY_CHECKED_IN',
        );
      }

      const eventSnap = await tx.get(eventRef);
      if (!eventSnap.exists()) {
        throw new Error('PASS_EVENT_NOT_FOUND');
      }
      const ev = eventSnap.data();
      eventTitle = String(ev.title || eventTitle);
      stampImageUrl = ev.passStampImageUrl ? String(ev.passStampImageUrl) : undefined;
      const startYear = Number(String(ev.startDate || '').slice(0, 4));
      editionYear =
        typeof ev.passEditionYear === 'number'
          ? ev.passEditionYear
          : Number.isInteger(startYear) && startYear >= 2025
            ? startYear
            : 2027;
      countsForEdition = typeof ev.passCountsForEdition === 'boolean' ? ev.passCountsForEdition : true;

      if (ev.status === 'cancelled') {
        throw new Error('PASS_EVENT_CANCELLED');
      }
      if (ev.status === 'draft') {
        throw new Error('PASS_EVENT_DRAFT');
      }
      if (ev.passCheckinEnabled === false) {
        throw new Error('PASS_CHECKIN_DISABLED');
      }
      const winStartIso = ev.passCheckinWindowStart ? tsToIso(ev.passCheckinWindowStart) : undefined;
      const winEndIso = ev.passCheckinWindowEnd ? tsToIso(ev.passCheckinWindowEnd) : undefined;
      if (winStartIso && serverTimeMs < Date.parse(winStartIso)) {
        throw new Error('PASS_BEFORE_WINDOW');
      }
      if (winEndIso && serverTimeMs > Date.parse(winEndIso)) {
        throw new Error('PASS_AFTER_WINDOW');
      }

      tx.set(checkinRef, {
        checkinId,
        tenantId,
        eventId,
        editionYear,
        userId: user.uid,
        residentDisplayName: safeDisplayName,
        countsForEdition,
        status: 'valid',
        source: params.source,
        qrTokenSubmitted: params.payload.token,
        qrTokenVersion: params.payload.tokenVersion,
        checkedInAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    const codeMsg = err instanceof Error ? err.message : '';
    if (codeMsg === 'PASS_ALREADY_CHECKED_IN') {
      return {
        ok: false,
        code: 'already_checked_in',
        message:
          'Você já garantiu o carimbo deste evento no seu Chácara Pass! Cada morador pode registrar apenas um carimbo por evento.',
      };
    }
    if (codeMsg === 'PASS_REVOKED_PREVIOUS') {
      return {
        ok: false,
        code: 'already_checked_in',
        message:
          'Existe um registro anterior anulado pela organização para este evento. Procure o Gestor Geral se precisar de revisão.',
      };
    }
    if (codeMsg === 'PASS_EVENT_NOT_FOUND') {
      return {
        ok: false,
        code: 'event_not_found',
        message: 'Evento não encontrado nesta comunidade.',
      };
    }
    if (codeMsg === 'PASS_EVENT_CANCELLED') {
      return {
        ok: false,
        code: 'event_cancelled',
        message: `O evento "${eventTitle}" foi cancelado e não aceita check-in.`,
      };
    }
    if (codeMsg === 'PASS_EVENT_DRAFT') {
      return {
        ok: false,
        code: 'event_draft',
        message: `O evento "${eventTitle}" ainda está em rascunho e não foi ativado para check-in.`,
      };
    }
    if (codeMsg === 'PASS_CHECKIN_DISABLED') {
      return {
        ok: false,
        code: 'checkin_disabled',
        message: `O check-in do evento "${eventTitle}" ainda não foi ativado ou foi pausado pelo Gestor Geral.`,
      };
    }
    if (codeMsg === 'PASS_BEFORE_WINDOW') {
      return {
        ok: false,
        code: 'outside_window',
        message: `A janela de check-in de "${eventTitle}" ainda não começou (horário oficial do servidor).`,
      };
    }
    if (codeMsg === 'PASS_AFTER_WINDOW') {
      return {
        ok: false,
        code: 'outside_window',
        message: `A janela de check-in de "${eventTitle}" já foi encerrada.`,
      };
    }

    const rawMsg = codeMsg.toLowerCase();
    if (rawMsg.includes('permission') || rawMsg.includes('missing or insufficient')) {
      return {
        ok: false,
        code: 'invalid_or_revoked_qr',
        message:
          'QR Code inválido, revogado, fora da janela oficial de validação ou check-in já realizado para este evento.',
      };
    }
    return {
      ok: false,
      code: 'error',
      message: 'Não foi possível concluir o check-in agora. Verifique sua conexão e tente novamente.',
    };
  }

  return {
    ok: true,
    code: 'success',
    eventTitle,
    stampImageUrl,
    message: 'Parabéns! Você garantiu mais um carimbo no seu Chácara Pass!',
    checkin: {
      checkinId,
      tenantId,
      eventId,
      editionYear,
      userId: user.uid,
      residentDisplayName: safeDisplayName,
      countsForEdition,
      status: 'valid',
      source: params.source,
      qrTokenVersion: params.payload.tokenVersion,
      checkedInAtIso: new Date(serverTimeMs).toISOString(),
      isDemoData: false,
    },
  };
}

export async function listMyPassCheckinsFromFirestore(
  tenantId: string,
  userId: string,
): Promise<PassCheckin[]> {
  const path = `tenants/${tenantId}/passCheckins`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('userId', '==', userId),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          checkinId: String(data.checkinId || d.id),
          tenantId: String(data.tenantId || tenantId),
          eventId: String(data.eventId || ''),
          editionYear: Number(data.editionYear) || 2027,
          userId: String(data.userId || userId),
          residentDisplayName: String(data.residentDisplayName || 'Morador'),
          countsForEdition: Boolean(data.countsForEdition),
          status: (data.status as PassCheckinStatus) || 'valid',
          source: (data.source as PassCheckinSource) || 'qr_app',
          qrTokenVersion: Number(data.qrTokenVersion) || 1,
          manualAdjustmentReason: data.manualAdjustmentReason ? String(data.manualAdjustmentReason) : undefined,
          adjustedByAdminId: data.adjustedByAdminId ? String(data.adjustedByAdminId) : undefined,
          checkedInAtIso: tsToIso(data.checkedInAt),
          isDemoData: false,
        } satisfies PassCheckin;
      })
      .sort((a, b) => b.checkedInAtIso.localeCompare(a.checkedInAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listAllTenantPassCheckinsFromFirestore(tenantId: string): Promise<PassCheckin[]> {
  const path = `tenants/${tenantId}/passCheckins`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(500));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          checkinId: String(data.checkinId || d.id),
          tenantId: String(data.tenantId || tenantId),
          eventId: String(data.eventId || ''),
          editionYear: Number(data.editionYear) || 2027,
          userId: String(data.userId || ''),
          residentDisplayName: String(data.residentDisplayName || 'Morador'),
          countsForEdition: Boolean(data.countsForEdition),
          status: (data.status as PassCheckinStatus) || 'valid',
          source: (data.source as PassCheckinSource) || 'qr_app',
          qrTokenVersion: Number(data.qrTokenVersion) || 1,
          manualAdjustmentReason: data.manualAdjustmentReason ? String(data.manualAdjustmentReason) : undefined,
          adjustedByAdminId: data.adjustedByAdminId ? String(data.adjustedByAdminId) : undefined,
          checkedInAtIso: tsToIso(data.checkedInAt),
          isDemoData: false,
        } satisfies PassCheckin;
      })
      .sort((a, b) => b.checkedInAtIso.localeCompare(a.checkedInAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Inclusão manual de check-in pelo Gestor Geral mediante justificativa e auditoria.
 */
export async function addManualPassCheckinInFirestore(params: {
  tenantId: string;
  event: CommunityEvent;
  targetUserId: string;
  targetDisplayName: string;
  reason: string;
  actorDisplayName: string;
}): Promise<PassCheckin> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória.');
  }
  const cleanReason = params.reason.trim();
  if (cleanReason.length < 5) {
    throw new Error('Informe uma justificativa com pelo menos 5 caracteres para a trilha de auditoria.');
  }
  const checkinId = `${params.event.eventId}_${params.targetUserId}`;
  const editionYear = params.event.passEditionYear ?? 2027;
  const countsForEdition = params.event.passCountsForEdition !== false;
  const path = `tenants/${params.tenantId}/passCheckins/${checkinId}`;
  const docRef = doc(db, 'tenants', params.tenantId, 'passCheckins', checkinId);

  const existing = await getDoc(docRef);
  try {
    if (existing.exists()) {
      await updateDoc(docRef, {
        status: 'valid',
        countsForEdition,
        manualAdjustmentReason: cleanReason,
        adjustedByAdminId: user.uid,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(docRef, {
        checkinId,
        tenantId: params.tenantId,
        eventId: params.event.eventId,
        editionYear,
        userId: params.targetUserId,
        residentDisplayName: params.targetDisplayName.trim().slice(0, 120) || 'Morador',
        countsForEdition,
        status: 'valid',
        source: 'manual_admin',
        qrTokenVersion: 0,
        manualAdjustmentReason: cleanReason,
        adjustedByAdminId: user.uid,
        checkedInAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, existing.exists() ? OperationType.UPDATE : OperationType.CREATE, path);
  }

  await appendPassAuditLogInFirestore({
    tenantId: params.tenantId,
    eventId: params.event.eventId,
    targetUserId: params.targetUserId,
    action: existing.exists() ? 'manual_checkin_restored' : 'manual_checkin_added',
    reason: `${params.targetDisplayName}: ${cleanReason}`,
    actorDisplayName: params.actorDisplayName,
  });

  return {
    checkinId,
    tenantId: params.tenantId,
    eventId: params.event.eventId,
    editionYear,
    userId: params.targetUserId,
    residentDisplayName: params.targetDisplayName.trim(),
    countsForEdition,
    status: 'valid',
    source: 'manual_admin',
    qrTokenVersion: 0,
    manualAdjustmentReason: cleanReason,
    adjustedByAdminId: user.uid,
    checkedInAtIso: new Date().toISOString(),
    isDemoData: false,
  };
}

/**
 * Correção/anulação ou restauração de um check-in pelo Gestor Geral com justificativa obrigatória.
 */
export async function updatePassCheckinStatusInFirestore(params: {
  tenantId: string;
  checkin: PassCheckin;
  nextStatus: PassCheckinStatus;
  reason: string;
  actorDisplayName: string;
}): Promise<PassCheckin> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória.');
  }
  const cleanReason = params.reason.trim();
  if (cleanReason.length < 5) {
    throw new Error('Informe uma justificativa com pelo menos 5 caracteres.');
  }
  const path = `tenants/${params.tenantId}/passCheckins/${params.checkin.checkinId}`;
  try {
    await updateDoc(doc(db, 'tenants', params.tenantId, 'passCheckins', params.checkin.checkinId), {
      status: params.nextStatus,
      manualAdjustmentReason: cleanReason,
      adjustedByAdminId: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await appendPassAuditLogInFirestore({
    tenantId: params.tenantId,
    eventId: params.checkin.eventId,
    targetUserId: params.checkin.userId,
    action: params.nextStatus === 'revoked_by_admin' ? 'manual_checkin_revoked' : 'manual_checkin_restored',
    reason: `${params.checkin.residentDisplayName}: ${cleanReason}`,
    actorDisplayName: params.actorDisplayName,
  });

  return {
    ...params.checkin,
    status: params.nextStatus,
    manualAdjustmentReason: cleanReason,
    adjustedByAdminId: user.uid,
  };
}

// ============================================================================
// 5. RECOMPENSAS & RESGATES (INTEGRADOS AO CLUBE DE BENEFÍCIOS)
// ============================================================================
export async function listPassRewardsFromFirestore(tenantId: string): Promise<PassReward[]> {
  const path = `tenants/${tenantId}/passRewards`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(60));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          rewardId: String(data.rewardId || d.id),
          tenantId: String(data.tenantId || tenantId),
          editionYear: Number(data.editionYear) || 2027,
          name: String(data.name || ''),
          description: String(data.description || ''),
          imageUrl: data.imageUrl ? String(data.imageUrl) : undefined,
          sponsorId: data.sponsorId ? String(data.sponsorId) : undefined,
          sponsorName: data.sponsorName ? String(data.sponsorName) : undefined,
          requiredStamps: Number(data.requiredStamps) || 1,
          eligibleEventIds: Array.isArray(data.eligibleEventIds) ? data.eligibleEventIds.map(String) : [],
          isFinalEventBenefit: Boolean(data.isFinalEventBenefit),
          totalQuantity: Number(data.totalQuantity) || 0,
          redeemedCount: Number(data.redeemedCount) || 0,
          validUntil: data.validUntil ? String(data.validUntil) : undefined,
          redemptionCriteria: data.redemptionCriteria ? String(data.redemptionCriteria) : undefined,
          status: (data.status as PassRewardStatus) || 'active',
          authorId: String(data.authorId || ''),
          isDemoData: false,
        } satisfies PassReward;
      })
      .sort((a, b) => a.requiredStamps - b.requiredStamps);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function savePassRewardInFirestore(
  input: Omit<PassReward, 'authorId' | 'isDemoData'>,
  isExisting: boolean,
): Promise<PassReward> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória.');
  }
  const check = validatePassRewardInput(input);
  if (!check.valid) throw new Error(check.errors.join(' '));

  const path = `tenants/${input.tenantId}/passRewards/${input.rewardId}`;
  const docRef = doc(db, 'tenants', input.tenantId, 'passRewards', input.rewardId);
  const sanitizedEligible = input.eligibleEventIds.filter(Boolean).slice(0, 30);

  const commonFields = {
    editionYear: Math.trunc(input.editionYear),
    name: input.name.trim(),
    description: input.description.trim(),
    imageUrl: (input.imageUrl || '').trim(),
    sponsorId: (input.sponsorId || '').trim(),
    sponsorName: (input.sponsorName || '').trim(),
    requiredStamps: Math.trunc(input.requiredStamps),
    eligibleEventIds: sanitizedEligible,
    isFinalEventBenefit: Boolean(input.isFinalEventBenefit),
    totalQuantity: Math.trunc(input.totalQuantity),
    redeemedCount: Math.trunc(input.redeemedCount),
    validUntil: (input.validUntil || '').trim(),
    redemptionCriteria: (input.redemptionCriteria || '').trim(),
    status: input.status,
    updatedAt: serverTimestamp(),
  };

  try {
    if (isExisting) {
      await updateDoc(docRef, commonFields);
    } else {
      await setDoc(docRef, {
        rewardId: input.rewardId,
        tenantId: input.tenantId,
        ...commonFields,
        authorId: user.uid,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isExisting ? OperationType.UPDATE : OperationType.CREATE, path);
  }

  return {
    ...input,
    name: input.name.trim(),
    description: input.description.trim(),
    imageUrl: (input.imageUrl || '').trim() || undefined,
    sponsorId: (input.sponsorId || '').trim() || undefined,
    sponsorName: (input.sponsorName || '').trim() || undefined,
    eligibleEventIds: sanitizedEligible,
    validUntil: (input.validUntil || '').trim() || undefined,
    redemptionCriteria: (input.redemptionCriteria || '').trim() || undefined,
    authorId: user.uid,
    isDemoData: false,
  };
}

export async function deletePassRewardFromFirestore(tenantId: string, rewardId: string): Promise<void> {
  const path = `tenants/${tenantId}/passRewards/${rewardId}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'passRewards', rewardId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function listMyPassRedemptionsFromFirestore(
  tenantId: string,
  userId: string,
): Promise<PassRewardRedemption[]> {
  const path = `tenants/${tenantId}/passRewardRedemptions`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('userId', '==', userId),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        redemptionId: String(data.redemptionId || d.id),
        tenantId: String(data.tenantId || tenantId),
        rewardId: String(data.rewardId || ''),
        editionYear: Number(data.editionYear) || 2027,
        userId: String(data.userId || userId),
        residentDisplayName: String(data.residentDisplayName || 'Morador'),
        redemptionCode: String(data.redemptionCode || ''),
        status: (data.status as PassRedemptionStatus) || 'unlocked_requested',
        validatedByAdminId: data.validatedByAdminId ? String(data.validatedByAdminId) : undefined,
        notes: data.notes ? String(data.notes) : undefined,
        requestedAtIso: tsToIso(data.requestedAt),
        redeemedAtIso: data.redeemedAt ? tsToIso(data.redeemedAt) : undefined,
        isDemoData: false,
      } satisfies PassRewardRedemption;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listAllTenantPassRedemptionsFromFirestore(
  tenantId: string,
): Promise<PassRewardRedemption[]> {
  const path = `tenants/${tenantId}/passRewardRedemptions`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(300));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          redemptionId: String(data.redemptionId || d.id),
          tenantId: String(data.tenantId || tenantId),
          rewardId: String(data.rewardId || ''),
          editionYear: Number(data.editionYear) || 2027,
          userId: String(data.userId || ''),
          residentDisplayName: String(data.residentDisplayName || 'Morador'),
          redemptionCode: String(data.redemptionCode || ''),
          status: (data.status as PassRedemptionStatus) || 'unlocked_requested',
          validatedByAdminId: data.validatedByAdminId ? String(data.validatedByAdminId) : undefined,
          notes: data.notes ? String(data.notes) : undefined,
          requestedAtIso: tsToIso(data.requestedAt),
          redeemedAtIso: data.redeemedAt ? tsToIso(data.redeemedAt) : undefined,
          isDemoData: false,
        } satisfies PassRewardRedemption;
      })
      .sort((a, b) => b.requestedAtIso.localeCompare(a.requestedAtIso));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function requestPassRewardRedemptionInFirestore(params: {
  tenantId: string;
  reward: PassReward;
  residentDisplayName: string;
  editionEvents?: CommunityEvent[];
  userCheckins?: PassCheckin[];
  configuredOfficialEventIds?: string[];
}): Promise<PassRewardRedemption> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para solicitar o código de resgate.');
  }

  // C14.3: valida estritamente a regra única de coleção completa
  if (params.editionEvents && params.userCheckins) {
    const eligibility = evaluateResidentFullCollection({
      events: params.editionEvents,
      checkins: params.userCheckins,
      editionYear: params.reward.editionYear,
      userId: user.uid,
      configuredOfficialEventIds: params.configuredOfficialEventIds,
    });
    if (!eligibility.isEligibleForFinalReward) {
      throw new Error(
        `Apenas moradores que completaram todos os eventos oficiais da Edição ${params.reward.editionYear} (${eligibility.progressLabel}) podem solicitar a recompensa final.`,
      );
    }
  }

  const redemptionId = `${params.reward.rewardId}_${user.uid}`;
  const path = `tenants/${params.tenantId}/passRewardRedemptions/${redemptionId}`;
  const docRef = doc(db, 'tenants', params.tenantId, 'passRewardRedemptions', redemptionId);
  const redemptionCode = generateRedemptionCode(params.reward.editionYear);
  const displayName = (params.residentDisplayName || user.displayName || 'Morador').trim().slice(0, 120);
  const safeDisplayName = displayName.length >= 2 ? displayName : 'Morador';

  try {
    let resultRecord: PassRewardRedemption | null = null;
    await runTransaction(db, async (tx) => {
      const existing = await tx.get(docRef);
      if (existing.exists()) {
        const data = existing.data();
        resultRecord = {
          redemptionId,
          tenantId: params.tenantId,
          rewardId: params.reward.rewardId,
          editionYear: params.reward.editionYear,
          userId: user.uid,
          residentDisplayName: String(data.residentDisplayName || safeDisplayName),
          redemptionCode: String(data.redemptionCode || ''),
          status: (data.status as PassRedemptionStatus) || 'unlocked_requested',
          validatedByAdminId: data.validatedByAdminId ? String(data.validatedByAdminId) : undefined,
          notes: data.notes ? String(data.notes) : undefined,
          requestedAtIso: tsToIso(data.requestedAt),
          redeemedAtIso: data.redeemedAt ? tsToIso(data.redeemedAt) : undefined,
          isDemoData: false,
        };
        return;
      }

      tx.set(docRef, {
        redemptionId,
        tenantId: params.tenantId,
        rewardId: params.reward.rewardId,
        editionYear: params.reward.editionYear,
        userId: user.uid,
        residentDisplayName: safeDisplayName,
        redemptionCode,
        status: 'unlocked_requested',
        requestedAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      resultRecord = {
        redemptionId,
        tenantId: params.tenantId,
        rewardId: params.reward.rewardId,
        editionYear: params.reward.editionYear,
        userId: user.uid,
        residentDisplayName: safeDisplayName,
        redemptionCode,
        status: 'unlocked_requested',
        requestedAtIso: new Date().toISOString(),
        isDemoData: false,
      };
    });

    return resultRecord!;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function confirmOrCancelPassRedemptionInFirestore(params: {
  tenantId: string;
  redemption: PassRewardRedemption;
  reward?: PassReward;
  nextStatus: 'redeemed' | 'cancelled';
  notes?: string;
  actorDisplayName: string;
}): Promise<PassRewardRedemption> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória.');
  }
  const path = `tenants/${params.tenantId}/passRewardRedemptions/${params.redemption.redemptionId}`;
  const redemptionRef = doc(
    db,
    'tenants',
    params.tenantId,
    'passRewardRedemptions',
    params.redemption.redemptionId,
  );
  const rewardRef = params.reward
    ? doc(db, 'tenants', params.tenantId, 'passRewards', params.reward.rewardId)
    : null;

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(redemptionRef);
      if (!snap.exists()) {
        throw new Error('REDEMPTION_NOT_FOUND');
      }
      const currentStatus = String(snap.data().status || '');
      if (currentStatus === 'redeemed') {
        throw new Error('DUPLICATE_REWARD_DELIVERY');
      }
      if (currentStatus === 'cancelled') {
        throw new Error('REDEMPTION_ALREADY_CANCELLED');
      }

      const updatePayload: Record<string, unknown> = {
        status: params.nextStatus,
        validatedByAdminId: user.uid,
        notes: (params.notes || '').trim(),
        updatedAt: serverTimestamp(),
      };
      if (params.nextStatus === 'redeemed') {
        updatePayload.redeemedAt = serverTimestamp();
      }

      if (params.nextStatus === 'redeemed' && rewardRef) {
        const rwSnap = await tx.get(rewardRef);
        if (rwSnap.exists()) {
          const currentCount = Number(rwSnap.data().redeemedCount) || 0;
          const totalQty = Number(rwSnap.data().totalQuantity) || 0;
          if (totalQty > 0 && currentCount >= totalQty) {
            throw new Error('REWARD_OUT_OF_STOCK');
          }
          tx.update(rewardRef, {
            redeemedCount: Math.min(5000, currentCount + 1),
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.update(redemptionRef, updatePayload);
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'DUPLICATE_REWARD_DELIVERY') {
      throw new Error('A recompensa final já foi entregue para este morador. Entregas duplicadas são bloqueadas.');
    }
    if (msg === 'REDEMPTION_ALREADY_CANCELLED') {
      throw new Error('Este código de resgate já foi cancelado anteriormente.');
    }
    if (msg === 'REWARD_OUT_OF_STOCK') {
      throw new Error('A quantidade disponível desta recompensa foi esgotada.');
    }
    if (msg === 'REDEMPTION_NOT_FOUND') {
      throw new Error('Registro de resgate não encontrado.');
    }
    handleFirestoreError(error, OperationType.UPDATE, path);
  }

  await appendPassAuditLogInFirestore({
    tenantId: params.tenantId,
    targetUserId: params.redemption.userId,
    action: 'reward_redeemed',
    reason:
      params.nextStatus === 'redeemed'
        ? `Entrega da recompensa (${params.redemption.redemptionCode}) confirmada para ${params.redemption.residentDisplayName}.`
        : `Solicitação de resgate (${params.redemption.redemptionCode}) cancelada para ${params.redemption.residentDisplayName}.`,
    actorDisplayName: params.actorDisplayName,
  });

  return {
    ...params.redemption,
    status: params.nextStatus,
    validatedByAdminId: user.uid,
    notes: (params.notes || '').trim() || undefined,
    redeemedAtIso: params.nextStatus === 'redeemed' ? new Date().toISOString() : undefined,
  };
}

/**
 * C14.3: Registra diretamente a entrega da recompensa final ao morador elegível
 * de forma atômica e à prova de entregas duplicadas (mesmo se o morador não gerou código antes).
 */
export async function recordFinalRewardDeliveryByAdminInFirestore(params: {
  tenantId: string;
  editionYear: number;
  reward: PassReward;
  targetUserId: string;
  residentDisplayName: string;
  notes?: string;
  actorDisplayName: string;
}): Promise<PassRewardRedemption> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória.');
  }

  const redemptionId = `${params.reward.rewardId}_${params.targetUserId}`;
  const path = `tenants/${params.tenantId}/passRewardRedemptions/${redemptionId}`;
  const redemptionRef = doc(db, 'tenants', params.tenantId, 'passRewardRedemptions', redemptionId);
  const rewardRef = doc(db, 'tenants', params.tenantId, 'passRewards', params.reward.rewardId);
  const generatedCode = generateRedemptionCode(params.editionYear);
  const safeName = (params.residentDisplayName || 'Morador').trim().slice(0, 120) || 'Morador';
  const cleanNotes = (params.notes || 'Entrega registrada pelo Gestor Geral (coleção completa).').trim().slice(0, 400);

  let finalCode = generatedCode;
  try {
    await runTransaction(db, async (tx) => {
      const existingSnap = await tx.get(redemptionRef);
      const rwSnap = await tx.get(rewardRef);
      const currentCount = rwSnap.exists() ? Number(rwSnap.data().redeemedCount) || 0 : 0;
      const totalQty = rwSnap.exists() ? Number(rwSnap.data().totalQuantity) || 0 : 0;

      if (existingSnap.exists()) {
        const existingData = existingSnap.data();
        if (existingData.status === 'redeemed') {
          throw new Error('DUPLICATE_REWARD_DELIVERY');
        }
        finalCode = String(existingData.redemptionCode || generatedCode);
        if (totalQty > 0 && currentCount >= totalQty) {
          throw new Error('REWARD_OUT_OF_STOCK');
        }
        tx.update(redemptionRef, {
          status: 'redeemed',
          validatedByAdminId: user.uid,
          notes: cleanNotes,
          redeemedAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        if (totalQty > 0 && currentCount >= totalQty) {
          throw new Error('REWARD_OUT_OF_STOCK');
        }
        tx.set(redemptionRef, {
          redemptionId,
          tenantId: params.tenantId,
          rewardId: params.reward.rewardId,
          editionYear: params.editionYear,
          userId: params.targetUserId,
          residentDisplayName: safeName,
          redemptionCode: generatedCode,
          status: 'redeemed',
          validatedByAdminId: user.uid,
          notes: cleanNotes,
          requestedAt: serverTimestamp(),
          redeemedAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      if (rwSnap.exists()) {
        tx.update(rewardRef, {
          redeemedCount: Math.min(5000, currentCount + 1),
          updatedAt: serverTimestamp(),
        });
      }
    });
  } catch (error) {
    const msg = error instanceof Error ? error.message : '';
    if (msg === 'DUPLICATE_REWARD_DELIVERY') {
      throw new Error('Entrega bloqueada: este morador já recebeu a recompensa final desta edição.');
    }
    if (msg === 'REWARD_OUT_OF_STOCK') {
      throw new Error('A quantidade disponível desta recompensa foi esgotada.');
    }
    handleFirestoreError(error, OperationType.WRITE, path);
  }

  await appendPassAuditLogInFirestore({
    tenantId: params.tenantId,
    targetUserId: params.targetUserId,
    action: 'reward_delivery_recorded',
    reason: `Recompensa final "${params.reward.name}" (${finalCode}) entregue para ${safeName}. ${cleanNotes}`,
    actorDisplayName: params.actorDisplayName,
  });

  const nowIso = new Date().toISOString();
  return {
    redemptionId,
    tenantId: params.tenantId,
    rewardId: params.reward.rewardId,
    editionYear: params.editionYear,
    userId: params.targetUserId,
    residentDisplayName: safeName,
    redemptionCode: finalCode,
    status: 'redeemed',
    validatedByAdminId: user.uid,
    notes: cleanNotes,
    requestedAtIso: nowIso,
    redeemedAtIso: nowIso,
    isDemoData: false,
  };
}
