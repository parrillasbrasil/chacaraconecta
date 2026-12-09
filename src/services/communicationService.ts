/**
 * CHÁCARA CONECTA — SERVIÇO DE COMUNICAÇÃO E NOTIFICAÇÕES REAIS (CICLO C05 + C14.4)
 * Desenvolvido por MODTRAX | Versão 0.2.0
 *
 * Gerencia:
 * - Comunicados oficiais (`/tenants/{tenantId}/announcements/{announcementId}`)
 * - Assinaturas reais de Web Push (PushManager + VAPID) (`/tenants/{tenantId}/notificationSubscriptions/{userId}`)
 * - Notificações em primeiro plano (Notification API / Service Worker) e segundo plano (`/sw-push.js`)
 * - Disparo real via backend (`/api/v1/notifications/dispatch`) e limpeza automática de tokens inválidos (404/410)
 */

import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  Announcement,
  AnnouncementChannel,
  ANNOUNCEMENT_PRIORITY_LABELS,
  AnnouncementUpsertInput,
  NotificationPlatform,
  NotificationPermissionState,
  NotificationSubscriptionInput,
  NotificationSubscriptionRecord,
  NotificationTokenStatus,
  NotificationTopic,
  validateAnnouncementInput,
  validateNotificationSubscriptionInput,
} from '../domain/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

function formatTimestampBr(val: unknown): string {
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toLocaleDateString('pt-BR');
  }
  return new Date().toLocaleDateString('pt-BR');
}

function normalizeChannels(raw: unknown): AnnouncementChannel[] {
  if (!Array.isArray(raw) || raw.length === 0) return ['app'];
  const allowed: AnnouncementChannel[] = ['app', 'push', 'whatsapp', 'email'];
  const filtered = raw
    .map(String)
    .filter((c): c is AnnouncementChannel => allowed.includes(c as AnnouncementChannel))
    .slice(0, 4);
  return filtered.length > 0 ? filtered : ['app'];
}

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function arrayBufferToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return '';
  const bytes = new Uint8Array(buf);
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window.btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Lista todos os comunicados de um tenant (rascunhos, publicados e expirados) com limite de cota.
 */
export async function listAllTenantAnnouncementsFromFirestore(
  tenantId: string,
): Promise<Announcement[]> {
  const path = `tenants/${tenantId}/announcements`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        announcementId: String(data.announcementId || d.id),
        tenantId: String(data.tenantId || tenantId),
        title: String(data.title || ''),
        body: String(data.body || ''),
        category: String(data.category || 'Comunicado Oficial'),
        priority:
          data.priority === 'urgent' || data.priority === 'high' ? data.priority : 'normal',
        publishedAt: formatTimestampBr(data.createdAt),
        expiresAt: String(data.expiresAt || ''),
        channels: normalizeChannels(data.channels),
        status:
          data.status === 'draft' || data.status === 'expired' ? data.status : 'published',
        authorId: String(data.authorId || ''),
        isDemoData: false,
      } satisfies Announcement;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Cria ou atualiza um comunicado oficial no Cloud Firestore.
 */
export async function saveAnnouncementInFirestore(
  input: AnnouncementUpsertInput,
  isExistingFirestoreDoc: boolean,
): Promise<Announcement> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error(
      'É necessário estar autenticado com e-mail verificado para publicar comunicados no Cloud Firestore.',
    );
  }

  const validation = validateAnnouncementInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/announcements/${input.announcementId}`;
  const annRef = doc(db, 'tenants', input.tenantId, 'announcements', input.announcementId);
  const channels = normalizeChannels(input.channels);

  try {
    if (isExistingFirestoreDoc) {
      await updateDoc(annRef, {
        title: input.title.trim(),
        body: input.body.trim(),
        category: input.category.trim(),
        priority: input.priority,
        channels,
        expiresAt: (input.expiresAt || '').trim(),
        status: input.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(annRef, {
        announcementId: input.announcementId,
        tenantId: input.tenantId,
        title: input.title.trim(),
        body: input.body.trim(),
        category: input.category.trim(),
        priority: input.priority,
        channels,
        expiresAt: (input.expiresAt || '').trim(),
        status: input.status,
        authorId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isExistingFirestoreDoc ? OperationType.UPDATE : OperationType.CREATE,
      docPath,
    );
  }

  return {
    announcementId: input.announcementId,
    tenantId: input.tenantId,
    title: input.title.trim(),
    body: input.body.trim(),
    category: input.category.trim(),
    priority: input.priority,
    publishedAt: new Date().toLocaleDateString('pt-BR'),
    expiresAt: (input.expiresAt || '').trim(),
    channels,
    status: input.status,
    authorId: user.uid,
    isDemoData: false,
  };
}

/**
 * Exclui definitivamente um comunicado do Cloud Firestore (apenas Administração Oficial).
 */
export async function deleteAnnouncementFromFirestore(
  tenantId: string,
  announcementId: string,
): Promise<void> {
  const docPath = `tenants/${tenantId}/announcements/${announcementId}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'announcements', announcementId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export interface DeviceNotificationContext {
  platform: NotificationPlatform;
  permissionStatus: NotificationPermissionState;
  deviceLabel: string;
  supportsServiceWorker: boolean;
  supportsPushManager: boolean;
  isIOS: boolean;
  isStandalone: boolean;
  iosRequiresHomeScreen: boolean;
}

/**
 * Detecta plataforma, suporte real a PushManager/Service Worker e permissão de notificações.
 */
export function detectDeviceNotificationContext(): DeviceNotificationContext {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      platform: 'web_pwa',
      permissionStatus: 'unsupported',
      deviceLabel: 'Navegador Web',
      supportsServiceWorker: false,
      supportsPushManager: false,
      isIOS: false,
      isStandalone: false,
      iosRequiresHomeScreen: false,
    };
  }
  const ua = navigator.userAgent || '';
  const isIOS = /iPad|iPhone|iPod/.test(ua);
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches ||
    Boolean((navigator as { standalone?: boolean }).standalone);
  const isAndroid = /Android/.test(ua);

  const platform: NotificationPlatform = isIOS
    ? 'ios_pwa'
    : isAndroid && isStandalone
      ? 'android_capacitor'
      : 'web_pwa';

  const deviceLabel = isIOS
    ? isStandalone
      ? 'iPhone PWA (Tela de Início)'
      : 'iPhone Safari Web'
    : isAndroid
      ? isStandalone
        ? 'Android PWA Instalado'
        : 'Dispositivo Android'
      : 'Navegador Desktop/Web';

  const supportsServiceWorker = 'serviceWorker' in navigator;
  const supportsPushManager = 'PushManager' in window && supportsServiceWorker;
  const permissionStatus: NotificationPermissionState =
    'Notification' in window
      ? (window.Notification.permission as NotificationPermissionState)
      : 'unsupported';

  return {
    platform,
    permissionStatus,
    deviceLabel,
    supportsServiceWorker,
    supportsPushManager,
    isIOS,
    isStandalone,
    iosRequiresHomeScreen: isIOS && !isStandalone,
  };
}

export interface PushServerStatusResponse {
  vapidConfigured: boolean;
  publicKey: string | null;
  serviceWorkerPushScript: string;
  supportedPlatforms: {
    webDesktop: boolean;
    androidPwa: boolean;
    iosPwa: string;
  };
  checkedAtIso?: string;
}

/**
 * Consulta no servidor Express se as chaves VAPID de Web Push estão configuradas.
 */
export async function fetchPushServerStatus(): Promise<PushServerStatusResponse> {
  try {
    const resp = await fetch('/api/v1/notifications/status');
    if (!resp.ok) {
      throw new Error('Falha ao consultar status Web Push.');
    }
    return (await resp.json()) as PushServerStatusResponse;
  } catch {
    return {
      vapidConfigured: false,
      publicKey: null,
      serviceWorkerPushScript: '/sw-push.js',
      supportedPlatforms: {
        webDesktop: true,
        androidPwa: true,
        iosPwa: 'Requer iOS 16.4+ instalado na Tela de Início',
      },
    };
  }
}

/**
 * Inscreve o navegador/PWA no PushManager real usando a chave pública VAPID do servidor.
 */
export async function subscribeBrowserToWebPush(
  vapidPublicKey: string,
): Promise<{ endpoint: string; p256dh: string; auth: string } | null> {
  if (
    typeof window === 'undefined' ||
    !('serviceWorker' in navigator) ||
    !('PushManager' in window) ||
    !vapidPublicKey
  ) {
    return null;
  }

  try {
    const registration = await navigator.serviceWorker.ready;
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      const appServerKey = urlBase64ToUint8Array(vapidPublicKey);
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: appServerKey as BufferSource,
      });
    }
    const endpoint = subscription.endpoint;
    const p256dh = arrayBufferToBase64Url(subscription.getKey('p256dh'));
    const authKey = arrayBufferToBase64Url(subscription.getKey('auth'));
    if (!endpoint || !p256dh || !authKey) return null;
    return { endpoint, p256dh, auth: authKey };
  } catch {
    return null;
  }
}

export async function unsubscribeBrowserFromWebPush(): Promise<void> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  try {
    const registration = await navigator.serviceWorker.ready;
    const existing = await registration.pushManager.getSubscription();
    if (existing) {
      await existing.unsubscribe();
    }
  } catch {
    // Sem assinatura ativa
  }
}

/**
 * Exibe notificação real em primeiro plano quando o morador já concedeu permissão.
 */
export async function showForegroundNotification(params: {
  title: string;
  body: string;
  url?: string;
  tag?: string;
}): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (window.Notification.permission !== 'granted') return false;
  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === 'function') {
        await reg.showNotification(params.title, {
          body: params.body,
          icon: '/pwa-192x192.png',
          badge: '/pwa-192x192.png',
          tag: params.tag || 'chacara-conecta-fg',
          data: { url: params.url || '/' },
        });
        return true;
      }
    }
    new window.Notification(params.title, {
      body: params.body,
      icon: '/pwa-192x192.png',
      tag: params.tag || 'chacara-conecta-fg',
    });
    return true;
  } catch {
    return false;
  }
}

/**
 * Busca a inscrição de notificações Web Push / FCM do morador atual no Cloud Firestore.
 */
export async function fetchNotificationSubscriptionFromFirestore(
  tenantId: string,
  userId: string,
): Promise<NotificationSubscriptionRecord | null> {
  const docPath = `tenants/${tenantId}/notificationSubscriptions/${userId}`;
  try {
    const snap = await getDoc(
      doc(db, 'tenants', tenantId, 'notificationSubscriptions', userId),
    );
    if (!snap.exists()) return null;
    const data = snap.data();
    const allowedTopics: NotificationTopic[] = ['events', 'urgent', 'gastronomy', 'general'];
    const tokenStatus: NotificationTokenStatus =
      data.tokenStatus === 'active' || data.tokenStatus === 'invalid'
        ? data.tokenStatus
        : data.pushEndpoint
          ? 'active'
          : 'missing';
    return {
      userId: String(data.userId || userId),
      tenantId: String(data.tenantId || tenantId),
      platform: (data.platform as NotificationPlatform) || 'web_pwa',
      permissionStatus: (data.permissionStatus as NotificationPermissionState) || 'default',
      enabled: Boolean(data.enabled),
      topics: Array.isArray(data.topics)
        ? data.topics
            .map(String)
            .filter((t): t is NotificationTopic => allowedTopics.includes(t as NotificationTopic))
            .slice(0, 6)
        : ['events', 'urgent', 'general'],
      deviceLabel: String(data.deviceLabel || 'Navegador Web'),
      pushEndpoint: data.pushEndpoint ? String(data.pushEndpoint) : undefined,
      pushP256dh: data.pushP256dh ? String(data.pushP256dh) : undefined,
      pushAuth: data.pushAuth ? String(data.pushAuth) : undefined,
      tokenStatus,
      lastDispatchError: data.lastDispatchError ? String(data.lastDispatchError) : undefined,
      updatedAtLabel: formatTimestampBr(data.updatedAt || data.createdAt),
      isDemoData: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

/**
 * Persiste a inscrição real de notificações Web Push / preferências do morador no Cloud Firestore.
 */
export async function saveNotificationSubscriptionInFirestore(
  input: Omit<NotificationSubscriptionInput, 'userId'>,
): Promise<NotificationSubscriptionRecord> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para salvar preferências de push.');
  }

  const sanitizedTopics = Array.from(new Set(input.topics)).slice(0, 6);
  const resolvedTokenStatus: NotificationTokenStatus =
    input.tokenStatus || (input.pushEndpoint && input.pushP256dh && input.pushAuth ? 'active' : 'missing');

  const fullInput: NotificationSubscriptionInput = {
    ...input,
    userId: user.uid,
    topics: sanitizedTopics,
    deviceLabel: input.deviceLabel.trim().slice(0, 80) || 'Navegador Web',
    pushEndpoint: input.pushEndpoint?.trim() || undefined,
    pushP256dh: input.pushP256dh?.trim() || undefined,
    pushAuth: input.pushAuth?.trim() || undefined,
    tokenStatus: resolvedTokenStatus,
    lastDispatchError: input.lastDispatchError?.trim().slice(0, 200) || undefined,
  };

  const validation = validateNotificationSubscriptionInput(fullInput);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${fullInput.tenantId}/notificationSubscriptions/${user.uid}`;
  const ref = doc(db, 'tenants', fullInput.tenantId, 'notificationSubscriptions', user.uid);

  const persistFields: Record<string, unknown> = {
    platform: fullInput.platform,
    permissionStatus: fullInput.permissionStatus,
    enabled: fullInput.enabled,
    topics: fullInput.topics,
    deviceLabel: fullInput.deviceLabel,
    pushEndpoint: fullInput.pushEndpoint || '',
    pushP256dh: fullInput.pushP256dh || '',
    pushAuth: fullInput.pushAuth || '',
    tokenStatus: resolvedTokenStatus,
    lastDispatchError: fullInput.lastDispatchError || '',
    updatedAt: serverTimestamp(),
  };

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, persistFields);
    } else {
      await setDoc(ref, {
        userId: user.uid,
        tenantId: fullInput.tenantId,
        ...persistFields,
        createdAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }

  return {
    ...fullInput,
    updatedAtLabel: new Date().toLocaleDateString('pt-BR'),
    isDemoData: false,
  };
}

/**
 * Lista assinaturas de notificação do tenant (apenas para Gestor de Comunicação / Admin, Zero PII).
 */
export async function listTenantNotificationSubscriptionsFromFirestore(
  tenantId: string,
): Promise<NotificationSubscriptionRecord[]> {
  const path = `tenants/${tenantId}/notificationSubscriptions`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const tokenStatus: NotificationTokenStatus =
        data.tokenStatus === 'active' || data.tokenStatus === 'invalid'
          ? data.tokenStatus
          : data.pushEndpoint
            ? 'active'
            : 'missing';
      return {
        userId: String(data.userId || d.id),
        tenantId: String(data.tenantId || tenantId),
        platform: (data.platform as NotificationPlatform) || 'web_pwa',
        permissionStatus: (data.permissionStatus as NotificationPermissionState) || 'default',
        enabled: Boolean(data.enabled),
        topics: Array.isArray(data.topics) ? (data.topics as NotificationTopic[]) : [],
        deviceLabel: String(data.deviceLabel || 'Dispositivo'),
        pushEndpoint: data.pushEndpoint ? String(data.pushEndpoint) : undefined,
        pushP256dh: data.pushP256dh ? String(data.pushP256dh) : undefined,
        pushAuth: data.pushAuth ? String(data.pushAuth) : undefined,
        tokenStatus,
        lastDispatchError: data.lastDispatchError ? String(data.lastDispatchError) : undefined,
        updatedAtLabel: formatTimestampBr(data.updatedAt || data.createdAt),
        isDemoData: false,
      } satisfies NotificationSubscriptionRecord;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Marca assinaturas Web Push rejeitadas (HTTP 404/410) como inválidas no Cloud Firestore.
 */
export async function markInvalidPushSubscriptionsInFirestore(
  tenantId: string,
  invalidUserIds: string[],
): Promise<void> {
  for (const uid of invalidUserIds) {
    if (!uid) continue;
    try {
      await updateDoc(doc(db, 'tenants', tenantId, 'notificationSubscriptions', uid), {
        tokenStatus: 'invalid',
        pushEndpoint: '',
        pushP256dh: '',
        pushAuth: '',
        lastDispatchError: 'Assinatura expirada ou revogada pelo navegador (HTTP 404/410).',
        updatedAt: serverTimestamp(),
      });
    } catch {
      // Continua limpeza dos demais registros
    }
  }
}

export interface WebPushDispatchResult {
  ok: boolean;
  code?: string;
  sentCount: number;
  failedCount: number;
  invalidUserIds: string[];
  message: string;
}

/**
 * Dispara notificações Web Push reais pelo servidor Express (`/api/v1/notifications/dispatch`)
 * filtrando por tópico e tratando tokens inválidos (404/410).
 */
export async function dispatchServerWebPushNotification(params: {
  tenantId: string;
  title: string;
  body: string;
  url?: string;
  tag?: string;
  topic?: NotificationTopic;
  subscriptions: NotificationSubscriptionRecord[];
}): Promise<WebPushDispatchResult> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    return {
      ok: false,
      code: 'unauthenticated',
      sentCount: 0,
      failedCount: 0,
      invalidUserIds: [],
      message: 'Autenticação com e-mail verificado obrigatória para disparar Web Push.',
    };
  }

  const eligible = params.subscriptions.filter(
    (s) =>
      s.enabled &&
      s.permissionStatus === 'granted' &&
      s.tokenStatus === 'active' &&
      Boolean(s.pushEndpoint && s.pushP256dh && s.pushAuth) &&
      (!params.topic || s.topics.includes(params.topic)),
  );

  if (eligible.length === 0) {
    return {
      ok: false,
      code: 'no_active_tokens',
      sentCount: 0,
      failedCount: 0,
      invalidUserIds: [],
      message:
        'Nenhum dispositivo com assinatura Web Push ativa (endpoint/chaves) para este tópico no momento.',
    };
  }

  try {
    const idToken = await user.getIdToken();
    const resp = await fetch('/api/v1/notifications/dispatch', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        tenantId: params.tenantId,
        title: params.title,
        body: params.body,
        url: params.url || '/',
        tag: params.tag || 'chacara-conecta-announcement',
        subscriptions: eligible.map((s) => ({
          userId: s.userId,
          endpoint: s.pushEndpoint,
          p256dh: s.pushP256dh,
          auth: s.pushAuth,
        })),
      }),
    });

    const json = (await resp.json()) as {
      ok?: boolean;
      code?: string;
      error?: string;
      sentCount?: number;
      failedCount?: number;
      invalidUserIds?: string[];
    };

    if (!resp.ok || !json.ok) {
      return {
        ok: false,
        code: json.code || 'dispatch_failed',
        sentCount: 0,
        failedCount: eligible.length,
        invalidUserIds: [],
        message: json.error || 'Falha ao disparar notificações Web Push no servidor.',
      };
    }

    const invalidUserIds = Array.isArray(json.invalidUserIds) ? json.invalidUserIds : [];
    if (invalidUserIds.length > 0) {
      await markInvalidPushSubscriptionsInFirestore(params.tenantId, invalidUserIds);
    }

    const sentCount = json.sentCount || 0;
    const failedCount = json.failedCount || 0;
    return {
      ok: true,
      sentCount,
      failedCount,
      invalidUserIds,
      message: `Disparo Web Push concluído: ${sentCount} entregue(s), ${failedCount} falha(s)${
        invalidUserIds.length > 0 ? `, ${invalidUserIds.length} token(s) expirado(s) invalidado(s)` : ''
      }.`,
    };
  } catch {
    return {
      ok: false,
      code: 'network_error',
      sentCount: 0,
      failedCount: eligible.length,
      invalidUserIds: [],
      message: 'Erro de conexão com o servidor ao tentar enviar Web Push.',
    };
  }
}

/**
 * Formata texto estruturado e seguro (Zero PII) pronto para compartilhamento nos grupos de WhatsApp.
 */
export function buildWhatsAppAnnouncementText(
  tenantName: string,
  announcement: Announcement,
): string {
  const priorityTag =
    announcement.priority === 'urgent'
      ? '[URGENTE] '
      : announcement.priority === 'high'
        ? '[IMPORTANTE] '
        : '';

  return [
    `*${tenantName} — Chácara Conecta*`,
    `${priorityTag}*${announcement.title}*`,
    `Categoria: ${announcement.category} · Prioridade: ${ANNOUNCEMENT_PRIORITY_LABELS[announcement.priority]}`,
    '',
    announcement.body,
    '',
    announcement.expiresAt ? `Validade: ${announcement.expiresAt}` : null,
    '_Comunicado oficial centralizado no aplicativo Chácara Conecta._',
  ]
    .filter((line) => line !== null)
    .join('\n');
}
