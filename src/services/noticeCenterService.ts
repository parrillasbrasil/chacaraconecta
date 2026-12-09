/**
 * CHÁCARA CONECTA — CENTRAL DE AVISOS (CLIENTE)
 * - Master: chamadas à API do backend (toda escrita de avisos passa pelo servidor)
 * - Morador: notificações internas em tempo real, marcação de lidas e preferências
 */

import { useEffect, useMemo, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  Timestamp,
} from 'firebase/firestore';
import {
  DEFAULT_NOTICE_CATEGORIES,
  EMPTY_NOTICE_STATS,
  type NoticeAudience,
  type NoticeCategory,
  type NoticeDraftInput,
  type NoticeStats,
  type NoticeStatus,
} from '../../shared/notices';
import { auth, db } from './firebase';

// ----------------------------------------------------------------------------
// Tipos
// ----------------------------------------------------------------------------

export interface NoticeDoc {
  noticeId: string;
  title: string;
  body: string;
  imageUrl: string;
  categoryId: string;
  categoryLabel: string;
  linkPath: string;
  audience: NoticeAudience;
  status: NoticeStatus;
  scheduledAtIso: string | null;
  processedAtIso: string | null;
  createdAtIso: string | null;
  createdByEmail: string;
  sentByEmail: string;
  cancelledByEmail: string;
  attempts: number;
  lastError: string;
  stats: NoticeStats;
  duplicatedFrom?: string;
}

export interface InboxNotification {
  notificationId: string;
  noticeId: string;
  title: string;
  body: string;
  imageUrl: string;
  categoryId: string;
  categoryLabel: string;
  linkPath: string;
  senderLabel: string;
  read: boolean;
  createdAtIso: string | null;
}

const toIso = (v: unknown): string | null => (v instanceof Timestamp ? v.toDate().toISOString() : null);

function mapNotice(id: string, d: Record<string, unknown>): NoticeDoc {
  const by = (k: string) => String(((d[k] as { email?: string }) || {}).email || '');
  return {
    noticeId: id,
    title: String(d.title || ''),
    body: String(d.body || ''),
    imageUrl: String(d.imageUrl || ''),
    categoryId: String(d.categoryId || ''),
    categoryLabel: String(d.categoryLabel || ''),
    linkPath: String(d.linkPath || '/'),
    audience: (d.audience as NoticeAudience) || { type: 'all' },
    status: (d.status as NoticeStatus) || 'draft',
    scheduledAtIso: toIso(d.scheduledAt),
    processedAtIso: toIso(d.processedAt),
    createdAtIso: toIso(d.createdAt),
    createdByEmail: by('createdBy'),
    sentByEmail: by('sentBy'),
    cancelledByEmail: by('cancelledBy'),
    attempts: Number(d.attempts || 0),
    lastError: String(d.lastError || ''),
    stats: { ...EMPTY_NOTICE_STATS, ...((d.stats as NoticeStats) || {}) },
    duplicatedFrom: d.duplicatedFrom ? String(d.duplicatedFrom) : undefined,
  };
}

// ----------------------------------------------------------------------------
// API do Master
// ----------------------------------------------------------------------------

async function api<T>(method: string, url: string, body?: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) throw new Error('Entre com a conta Master verificada.');
  const token = await user.getIdToken();
  const resp = await fetch(url, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = (await resp.json().catch(() => ({}))) as T & { ok?: boolean; error?: string; code?: string };
  if (!resp.ok || data.ok === false) {
    const err = new Error(data.error || `Falha na Central de Avisos (HTTP ${resp.status}).`) as Error & { code?: string };
    err.code = data.code;
    throw err;
  }
  return data;
}

export const noticeApi = {
  status: (tenantId: string) =>
    api<{ adminConfigured: boolean; adminError: string | null; pushConfigured: boolean }>(
      'GET',
      `/api/v1/notices/status?tenantId=${encodeURIComponent(tenantId)}`,
    ),
  saveDraft: (tenantId: string, draft: NoticeDraftInput, noticeId?: string) =>
    api<{ noticeId: string }>('POST', '/api/v1/notices', { tenantId, noticeId, ...draft }),
  estimate: (tenantId: string, noticeId: string) =>
    api<{ recipients: number; withPush: number }>('POST', `/api/v1/notices/${noticeId}/estimate`, { tenantId }),
  send: (
    tenantId: string,
    noticeId: string,
    opts: { mode: 'now' | 'schedule'; scheduledAtIso?: string; confirmTitle: string; confirmRecipients: number; allowDuplicate?: boolean },
  ) => api<{ scheduledAtIso: string }>('POST', `/api/v1/notices/${noticeId}/send`, { tenantId, ...opts }),
  cancel: (tenantId: string, noticeId: string) => api('POST', `/api/v1/notices/${noticeId}/cancel`, { tenantId }),
  duplicate: (tenantId: string, noticeId: string) =>
    api<{ noticeId: string }>('POST', `/api/v1/notices/${noticeId}/duplicate`, { tenantId }),
  remove: (tenantId: string, noticeId: string) =>
    api('DELETE', `/api/v1/notices/${noticeId}?tenantId=${encodeURIComponent(tenantId)}`),
  opened: (tenantId: string, ids: string[]) =>
    api<{ opened: Record<string, number> }>(
      'GET',
      `/api/v1/notices/opened?tenantId=${encodeURIComponent(tenantId)}&ids=${ids.join(',')}`,
    ),
};

// ----------------------------------------------------------------------------
// Leitura em tempo real
// ----------------------------------------------------------------------------

/** Avisos do tenant (somente Master consegue ler pelas regras). */
export function useTenantNotices(tenantId: string, enabled: boolean) {
  const [items, setItems] = useState<NoticeDoc[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const q = query(
      collection(db, 'tenants', tenantId, 'notices'),
      where('tenantId', '==', tenantId),
      orderBy('createdAt', 'desc'),
      limit(200),
    );
    return onSnapshot(
      q,
      (snap) => {
        setItems(snap.docs.map((d) => mapNotice(d.id, d.data())));
        setError(null);
      },
      () => setError('Não foi possível carregar o histórico de avisos.'),
    );
  }, [enabled, tenantId]);
  return { items, error };
}

/** Categorias do tenant mescladas com as padrão (o Master pode renomear/desativar/criar). */
export function useNoticeCategories(tenantId: string, enabled: boolean) {
  const [overrides, setOverrides] = useState<NoticeCategory[]>([]);
  useEffect(() => {
    if (!enabled) return;
    return onSnapshot(
      collection(db, 'tenants', tenantId, 'noticeCategories'),
      (snap) =>
        setOverrides(
          snap.docs.map((d) => ({
            categoryId: d.id,
            label: String(d.get('label') || d.id),
            active: d.get('active') !== false,
            displayOrder: Number(d.get('displayOrder') || 0),
            essential: Boolean(d.get('essential')),
          })),
        ),
      () => setOverrides([]),
    );
  }, [enabled, tenantId]);
  return useMemo(() => {
    const map = new Map(DEFAULT_NOTICE_CATEGORIES.map((c) => [c.categoryId, c]));
    for (const o of overrides) map.set(o.categoryId, { ...map.get(o.categoryId), ...o });
    return [...map.values()].sort((a, b) => a.displayOrder - b.displayOrder);
  }, [overrides]);
}

export async function saveNoticeCategory(tenantId: string, category: NoticeCategory): Promise<void> {
  await setDoc(doc(db, 'tenants', tenantId, 'noticeCategories', category.categoryId), {
    categoryId: category.categoryId,
    tenantId,
    label: category.label.trim(),
    active: category.active,
    displayOrder: Math.max(0, Math.min(999, Math.trunc(category.displayOrder))),
    essential: Boolean(category.essential),
    updatedAt: serverTimestamp(),
  });
}

/** Notificações internas do morador em tempo real. */
export function useInboxNotifications(tenantId: string, user: FirebaseUser | null) {
  const [items, setItems] = useState<InboxNotification[]>([]);
  useEffect(() => {
    if (!user || !user.emailVerified) {
      setItems([]);
      return;
    }
    const q = query(
      collection(db, 'tenants', tenantId, 'inboxNotifications'),
      where('userId', '==', user.uid),
      orderBy('createdAt', 'desc'),
      limit(100),
    );
    return onSnapshot(
      q,
      (snap) =>
        setItems(
          snap.docs.map((d) => ({
            notificationId: d.id,
            noticeId: String(d.get('noticeId') || ''),
            title: String(d.get('title') || ''),
            body: String(d.get('body') || ''),
            imageUrl: String(d.get('imageUrl') || ''),
            categoryId: String(d.get('categoryId') || ''),
            categoryLabel: String(d.get('categoryLabel') || ''),
            linkPath: String(d.get('linkPath') || '/'),
            senderLabel: String(d.get('senderLabel') || 'Chácara Conecta'),
            read: d.get('read') === true,
            createdAtIso: toIso(d.get('createdAt')),
          })),
        ),
      () => setItems([]),
    );
  }, [tenantId, user]);
  const unreadCount = items.filter((i) => !i.read).length;
  return { items, unreadCount };
}

export async function markInboxRead(tenantId: string, notificationId: string): Promise<void> {
  await updateDoc(doc(db, 'tenants', tenantId, 'inboxNotifications', notificationId), {
    read: true,
    readAt: serverTimestamp(),
  });
}

export async function markAllInboxRead(tenantId: string, notificationIds: string[]): Promise<void> {
  for (let i = 0; i < notificationIds.length; i += 400) {
    const batch = writeBatch(db);
    for (const id of notificationIds.slice(i, i + 400)) {
      batch.update(doc(db, 'tenants', tenantId, 'inboxNotifications', id), { read: true, readAt: serverTimestamp() });
    }
    await batch.commit();
  }
}

export async function loadMutedCategories(tenantId: string, userId: string): Promise<string[]> {
  const snap = await getDoc(doc(db, 'tenants', tenantId, 'noticePreferences', userId));
  const muted = snap.exists() ? snap.get('mutedCategoryIds') : [];
  return Array.isArray(muted) ? muted.map(String) : [];
}

export async function saveMutedCategories(tenantId: string, userId: string, muted: string[]): Promise<void> {
  await setDoc(doc(db, 'tenants', tenantId, 'noticePreferences', userId), {
    userId,
    tenantId,
    mutedCategoryIds: [...new Set(muted)].slice(0, 30),
    updatedAt: serverTimestamp(),
  });
}
