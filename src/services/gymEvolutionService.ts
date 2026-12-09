/**
 * CHÁCARA CONECTA — ACADEMIA CONECTA: EVOLUÇÃO, NOTIFICAÇÕES, PRIVACIDADE LGPD
 * E INDICADORES AGREGADOS DO MASTER (CICLO C25)
 * Desenvolvido por MODTRAX | Versão 1.4.0
 *
 * Persistência real no Cloud Firestore com privacidade por padrão (Zero-Trust):
 * - `/tenants/{tenantId}/gymNotifications/{notificationId}` (privado ao destinatário)
 * - `/tenants/{tenantId}/gymNotificationPreferences/{userId}` (privado ao titular)
 * - `/tenants/{tenantId}/gymAggregatedMetrics/{metricId}` (agregado k-anônimo, zero PII)
 * - Exclusão LGPD pelo titular em `gymWorkoutSessions` e fichas próprias (`resident_self` / `resident_external`)
 * - Trilha de auditoria em `/tenants/{tenantId}/auditLogs` (`module: 'gym'`)
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  ALL_GYM_NOTIFICATION_EVENT_TYPES,
  buildDefaultGymNotificationPreferences,
  buildNeutralLockScreenNotificationCopy,
  GymAggregatedMetricsSummary,
  GymEquipmentAggregatedMetric,
  GymNotificationEventType,
  GymNotificationPreferences,
  GymNotificationRecord,
  GymWeekday,
  GymWorkoutPlan,
  TenantAuditLogRecord,
  validateGymNotificationInput,
  validateGymNotificationPreferencesInput,
} from '../domain/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

function toIsoString(val: unknown): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    const fn = (val as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') {
      try {
        return fn().toISOString();
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

function generateUnpredictableId(prefix: string): string {
  const randomPart =
    typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID
      ? globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;
  return `${prefix}-${randomPart}`;
}

function mapGymNotificationDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymNotificationRecord {
  const rawType = String(data.eventType || 'workout_reminder');
  const eventType: GymNotificationEventType = ALL_GYM_NOTIFICATION_EVENT_TYPES.includes(
    rawType as GymNotificationEventType,
  )
    ? (rawType as GymNotificationEventType)
    : 'workout_reminder';

  const neutralFallback = buildNeutralLockScreenNotificationCopy(eventType);

  return {
    notificationId: String(data.notificationId || docId),
    tenantId: String(data.tenantId || tenantId),
    recipientUserId: String(data.recipientUserId || ''),
    senderUserId: String(data.senderUserId || ''),
    eventType,
    title: String(data.title || neutralFallback.lockScreenTitle),
    body: String(data.body || neutralFallback.lockScreenBody),
    lockScreenPreview: String(data.lockScreenPreview || neutralFallback.lockScreenBody),
    relatedEntityId: data.relatedEntityId ? String(data.relatedEntityId) : undefined,
    read: data.read === true,
    readAtIso: data.readAtIso ? String(data.readAtIso) : undefined,
    createdAtIso: toIsoString(data.createdAt),
  };
}

function mapGymNotificationPreferencesDoc(
  userId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymNotificationPreferences {
  const defaults = buildDefaultGymNotificationPreferences(tenantId, userId);
  const rawEvents = (data.enabledEvents || {}) as Record<string, unknown>;
  const enabledEvents = { ...defaults.enabledEvents };
  for (const key of ALL_GYM_NOTIFICATION_EVENT_TYPES) {
    if (typeof rawEvents[key] === 'boolean') {
      enabledEvents[key] = rawEvents[key] as boolean;
    }
  }
  const validWeekdays: GymWeekday[] = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];
  const reminderDays = Array.isArray(data.reminderDays)
    ? data.reminderDays
        .map((d) => String(d) as GymWeekday)
        .filter((d) => validWeekdays.includes(d))
    : defaults.reminderDays;

  return {
    userId: String(data.userId || userId),
    tenantId: String(data.tenantId || tenantId),
    enabled: data.enabled !== false,
    lockScreenPrivateMode: true,
    enabledEvents,
    reminderEnabled: data.reminderEnabled === true,
    reminderDays,
    reminderTime:
      typeof data.reminderTime === 'string' && /^\d{2}:\d{2}$/.test(data.reminderTime)
        ? data.reminderTime
        : defaults.reminderTime,
    updatedAtIso: toIsoString(data.updatedAt),
  };
}

async function recordGymC25AuditLog(
  tenantId: string,
  action: string,
  summary: string,
  targetId?: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const logId = generateUnpredictableId('gym25');
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'auditLogs', logId), {
      logId,
      tenantId,
      module: 'gym',
      action: action.slice(0, 80),
      summary: summary.slice(0, 500),
      ...(targetId ? { targetId: targetId.slice(0, 128) } : {}),
      actorUserId: user.uid,
      actorDisplayName: (user.displayName || user.email || 'Usuário Academia').slice(0, 120),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Log secundário não-bloqueante
  }
}

// ============================================================================
// 1. NOTIFICAÇÕES DA ACADEMIA CONECTA (C25.3)
// ============================================================================

export async function listUserGymNotificationsFromFirestore(
  tenantId: string,
  recipientUserId: string,
): Promise<GymNotificationRecord[]> {
  const path = `tenants/${tenantId}/gymNotifications`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('recipientUserId', '==', recipientUserId),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapGymNotificationDoc(d.id, tenantId, d.data()))
      .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function sendGymNotificationInFirestore(params: {
  tenantId: string;
  recipientUserId: string;
  eventType: GymNotificationEventType;
  title: string;
  body: string;
  relatedEntityId?: string;
}): Promise<GymNotificationRecord> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Autenticação obrigatória para registrar notificação da Academia Conecta.');
  }
  const notificationId = generateUnpredictableId('gymn');
  const neutral = buildNeutralLockScreenNotificationCopy(params.eventType);
  const payload = {
    notificationId,
    tenantId: params.tenantId,
    recipientUserId: params.recipientUserId,
    senderUserId: user.uid,
    eventType: params.eventType,
    title: params.title.trim().slice(0, 140),
    body: params.body.trim().slice(0, 500),
    lockScreenPreview: neutral.lockScreenBody.slice(0, 140),
    ...(params.relatedEntityId ? { relatedEntityId: params.relatedEntityId.slice(0, 128) } : {}),
    read: false,
  };

  const validation = validateGymNotificationInput(payload);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const ref = doc(db, 'tenants', params.tenantId, 'gymNotifications', notificationId);
  const path = `tenants/${params.tenantId}/gymNotifications/${notificationId}`;
  try {
    await setDoc(ref, {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      ...payload,
      createdAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

/**
 * Helper não-bloqueante para disparar notificações secundárias em mutações de treino/vínculo.
 */
export async function trySendGymNotificationInFirestore(params: {
  tenantId: string;
  recipientUserId: string;
  eventType: GymNotificationEventType;
  title: string;
  body: string;
  relatedEntityId?: string;
}): Promise<void> {
  try {
    await sendGymNotificationInFirestore(params);
  } catch {
    // Notificação secundária nunca bloqueia a operação principal já persistida
  }
}

export async function markGymNotificationReadInFirestore(
  tenantId: string,
  notificationId: string,
): Promise<void> {
  const ref = doc(db, 'tenants', tenantId, 'gymNotifications', notificationId);
  const path = `tenants/${tenantId}/gymNotifications/${notificationId}`;
  try {
    await updateDoc(ref, {
      read: true,
      readAtIso: new Date().toISOString(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function markAllGymNotificationsReadInFirestore(
  tenantId: string,
  notifications: GymNotificationRecord[],
): Promise<void> {
  const unread = notifications.filter((n) => !n.read);
  if (unread.length === 0) return;
  const batch = writeBatch(db);
  const nowIso = new Date().toISOString();
  for (const n of unread.slice(0, 50)) {
    const ref = doc(db, 'tenants', tenantId, 'gymNotifications', n.notificationId);
    batch.update(ref, {
      read: true,
      readAtIso: nowIso,
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

export async function deleteGymNotificationInFirestore(
  tenantId: string,
  notificationId: string,
): Promise<void> {
  const ref = doc(db, 'tenants', tenantId, 'gymNotifications', notificationId);
  const path = `tenants/${tenantId}/gymNotifications/${notificationId}`;
  try {
    await deleteDoc(ref);
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// 2. PREFERÊNCIAS PRIVADAS DE NOTIFICAÇÃO E LEMBRETE (C25.3)
// ============================================================================

export async function getGymNotificationPreferencesFromFirestore(
  tenantId: string,
  userId: string,
): Promise<GymNotificationPreferences> {
  const path = `tenants/${tenantId}/gymNotificationPreferences/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId, 'gymNotificationPreferences', userId));
    if (!snap.exists()) {
      return buildDefaultGymNotificationPreferences(tenantId, userId);
    }
    return mapGymNotificationPreferencesDoc(userId, tenantId, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function saveGymNotificationPreferencesInFirestore(
  prefs: GymNotificationPreferences,
): Promise<GymNotificationPreferences> {
  const user = auth.currentUser;
  if (!user || user.uid !== prefs.userId) {
    throw new Error('Somente o próprio titular pode salvar suas preferências de notificação.');
  }

  const normalized: GymNotificationPreferences = {
    ...prefs,
    lockScreenPrivateMode: true,
    reminderDays: Array.from(new Set(prefs.reminderDays)).slice(0, 7),
    reminderTime: (prefs.reminderTime || '07:00').trim(),
  };
  const validation = validateGymNotificationPreferencesInput(normalized);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const ref = doc(db, 'tenants', normalized.tenantId, 'gymNotificationPreferences', normalized.userId);
  const path = `tenants/${normalized.tenantId}/gymNotificationPreferences/${normalized.userId}`;
  try {
    const existing = await getDoc(ref);
    const fields = {
      enabled: Boolean(normalized.enabled),
      lockScreenPrivateMode: true,
      enabledEvents: normalized.enabledEvents,
      reminderEnabled: Boolean(normalized.reminderEnabled),
      reminderDays: normalized.reminderDays,
      reminderTime: normalized.reminderTime,
    };

    if (existing.exists()) {
      await updateDoc(ref, {
        ...fields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: normalized.userId,
        tenantId: normalized.tenantId,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await recordGymC25AuditLog(
      normalized.tenantId,
      'gym_notification_prefs_updated',
      `Titular atualizou preferências de notificação da Academia Conecta (ativo=${fields.enabled}, lembrete=${fields.reminderEnabled}).`,
      normalized.userId,
    );

    return {
      ...normalized,
      updatedAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ============================================================================
// 3. EXCLUSÃO E EXPORTAÇÃO LGPD PELO PRÓPRIO TITULAR (C25.2 & C25.4)
// ============================================================================

export async function deleteOwnGymWorkoutSessionInFirestore(
  tenantId: string,
  sessionId: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Autenticação obrigatória para excluir registro pessoal de treino.');
  }
  const ref = doc(db, 'tenants', tenantId, 'gymWorkoutSessions', sessionId);
  const path = `tenants/${tenantId}/gymWorkoutSessions/${sessionId}`;
  try {
    await deleteDoc(ref);
    await recordGymC25AuditLog(
      tenantId,
      'gym_workout_session_deleted_lgpd',
      'Morador excluiu registro individual de sessão de treino conforme solicitação LGPD.',
      sessionId,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function deleteOwnSelfWorkoutPlanInFirestore(
  tenantId: string,
  plan: GymWorkoutPlan,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || user.uid !== plan.residentUserId) {
    throw new Error('Somente o morador titular pode excluir suas fichas pessoais.');
  }
  if (plan.origin === 'professional_prescribed') {
    throw new Error(
      'Prescrições emitidas por Personal Trainer não podem ser excluídas definitivamente para preservar autoria e trilha de responsabilidade. Utilize a opção Arquivar.',
    );
  }
  const ref = doc(db, 'tenants', tenantId, 'gymWorkoutPlans', plan.planId);
  const path = `tenants/${tenantId}/gymWorkoutPlans/${plan.planId}`;
  try {
    await deleteDoc(ref);
    await recordGymC25AuditLog(
      tenantId,
      'gym_workout_plan_deleted_lgpd',
      `Morador excluiu ficha pessoal ("${plan.title.slice(0, 80)}") conforme solicitação LGPD.`,
      plan.planId,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordGymLgpdExportAuditInFirestore(
  tenantId: string,
  format: 'json' | 'csv',
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  await recordGymC25AuditLog(
    tenantId,
    'gym_lgpd_data_exported',
    `Morador realizou exportação estruturada LGPD dos próprios dados da Academia Conecta (${format.toUpperCase()}).`,
    user.uid,
  );
}

// ============================================================================
// 4. INDICADORES AGREGADOS PRIVACIDADE-PRESERVADA & AUDITORIA MASTER (C25.5)
// ============================================================================

export async function recordGymAggregatedEventInFirestore(params: {
  tenantId: string;
  event: 'equipment_view' | 'video_view' | 'session_recorded' | 'link_activated';
  equipmentId?: string;
  equipmentName?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;

  const summaryRef = doc(db, 'tenants', params.tenantId, 'gymAggregatedMetrics', 'summary');
  try {
    const snap = await getDoc(summaryRef);
    const incSession = params.event === 'session_recorded' ? 1 : 0;
    const incEquipView = params.event === 'equipment_view' ? 1 : 0;
    const incVideoView = params.event === 'video_view' ? 1 : 0;
    const incLinks = params.event === 'link_activated' ? 1 : 0;

    if (snap.exists()) {
      await updateDoc(summaryRef, {
        ...(incSession ? { totalSessionsRecorded: increment(1) } : {}),
        ...(incEquipView ? { totalEquipmentViews: increment(1) } : {}),
        ...(incVideoView ? { totalVideoViews: increment(1) } : {}),
        ...(incLinks ? { activeLinksDelta: increment(1) } : {}),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(summaryRef, {
        metricId: 'summary',
        tenantId: params.tenantId,
        metricKind: 'summary',
        totalSessionsRecorded: incSession,
        totalEquipmentViews: incEquipView,
        totalVideoViews: incVideoView,
        activeLinksDelta: incLinks,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    if (
      (params.event === 'equipment_view' || params.event === 'video_view') &&
      params.equipmentId &&
      params.equipmentName
    ) {
      const equipMetricId = `eq_${params.equipmentId}`.slice(0, 120);
      const eqRef = doc(db, 'tenants', params.tenantId, 'gymAggregatedMetrics', equipMetricId);
      const eqSnap = await getDoc(eqRef);
      if (eqSnap.exists()) {
        await updateDoc(eqRef, {
          equipmentName: params.equipmentName.trim().slice(0, 140),
          ...(params.event === 'equipment_view' ? { viewsCount: increment(1) } : {}),
          ...(params.event === 'video_view' ? { videoViewsCount: increment(1) } : {}),
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(eqRef, {
          metricId: equipMetricId,
          tenantId: params.tenantId,
          metricKind: 'equipment',
          equipmentId: params.equipmentId,
          equipmentName: params.equipmentName.trim().slice(0, 140),
          viewsCount: params.event === 'equipment_view' ? 1 : 0,
          videoViewsCount: params.event === 'video_view' ? 1 : 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    }
  } catch {
    // Contadores agregados nunca interrompem a experiência do morador
  }
}

export async function getGymAggregatedMetricsForMasterFromFirestore(tenantId: string): Promise<{
  summary: GymAggregatedMetricsSummary;
  equipmentMetrics: GymEquipmentAggregatedMetric[];
}> {
  const path = `tenants/${tenantId}/gymAggregatedMetrics`;
  const emptySummary: GymAggregatedMetricsSummary = {
    metricId: 'summary',
    tenantId,
    metricKind: 'summary',
    totalSessionsRecorded: 0,
    totalEquipmentViews: 0,
    totalVideoViews: 0,
    activeLinksDelta: 0,
  };

  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(150));
    const snap = await getDocs(q);
    let summary = emptySummary;
    const equipmentMetrics: GymEquipmentAggregatedMetric[] = [];

    for (const d of snap.docs) {
      const data = d.data();
      if (data.metricKind === 'summary' || d.id === 'summary') {
        summary = {
          metricId: 'summary',
          tenantId,
          metricKind: 'summary',
          totalSessionsRecorded: Math.max(0, Math.trunc(Number(data.totalSessionsRecorded) || 0)),
          totalEquipmentViews: Math.max(0, Math.trunc(Number(data.totalEquipmentViews) || 0)),
          totalVideoViews: Math.max(0, Math.trunc(Number(data.totalVideoViews) || 0)),
          activeLinksDelta: Math.max(0, Math.trunc(Number(data.activeLinksDelta) || 0)),
          updatedAtIso: toIsoString(data.updatedAt),
        };
      } else if (data.metricKind === 'equipment') {
        equipmentMetrics.push({
          metricId: String(data.metricId || d.id),
          tenantId,
          metricKind: 'equipment',
          equipmentId: String(data.equipmentId || ''),
          equipmentName: String(data.equipmentName || 'Equipamento'),
          viewsCount: Math.max(0, Math.trunc(Number(data.viewsCount) || 0)),
          videoViewsCount: Math.max(0, Math.trunc(Number(data.videoViewsCount) || 0)),
          updatedAtIso: toIsoString(data.updatedAt),
        });
      }
    }

    return {
      summary,
      equipmentMetrics: equipmentMetrics.sort(
        (a, b) => b.viewsCount + b.videoViewsCount - (a.viewsCount + a.videoViewsCount),
      ),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listGymAuditLogsForMasterFromFirestore(
  tenantId: string,
): Promise<TenantAuditLogRecord[]> {
  const path = `tenants/${tenantId}/auditLogs`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('module', '==', 'gym'),
      limit(80),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          logId: String(data.logId || d.id),
          tenantId: String(data.tenantId || tenantId),
          module: 'gym' as const,
          action: String(data.action || ''),
          summary: String(data.summary || ''),
          targetId: data.targetId ? String(data.targetId) : undefined,
          actorUserId: String(data.actorUserId || ''),
          actorDisplayName: String(data.actorDisplayName || 'Usuário'),
          createdAtIso: toIsoString(data.createdAt),
        };
      })
      .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
