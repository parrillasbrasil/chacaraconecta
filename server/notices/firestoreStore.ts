/**
 * CHÁCARA CONECTA — ARMAZENAMENTO DA CENTRAL DE AVISOS (FIRESTORE ADMIN SDK)
 */

import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import { NOTICE_SENDER_LABEL, type NoticeAudience } from '../../shared/notices';
import {
  canClaimNotice,
  LEASE_MS,
  type DeliveryRecord,
  type NoticeRecord,
  type NoticeStore,
  type PushSubscriptionInfo,
} from './engine';

const ms = (v: unknown): number | null => (v instanceof Timestamp ? v.toMillis() : null);

async function getAllInChunks(db: Firestore, paths: string[]) {
  const out = [];
  for (let i = 0; i < paths.length; i += 100) {
    const refs = paths.slice(i, i + 100).map((p) => db.doc(p));
    if (refs.length) out.push(...(await db.getAll(...refs)));
  }
  return out;
}

export function toNoticeRecord(tenantId: string, noticeId: string, d: FirebaseFirestore.DocumentData): NoticeRecord {
  return {
    noticeId,
    tenantId,
    title: String(d.title || ''),
    body: String(d.body || ''),
    imageUrl: d.imageUrl ? String(d.imageUrl) : undefined,
    categoryId: String(d.categoryId || ''),
    categoryLabel: String(d.categoryLabel || ''),
    categoryEssential: Boolean(d.categoryEssential),
    linkPath: String(d.linkPath || '/'),
    audience: (d.audience || { type: 'all' }) as NoticeAudience,
    attempts: Number(d.attempts || 0),
  };
}

export class FirestoreNoticeStore implements NoticeStore {
  constructor(private readonly db: Firestore) {}

  private noticeRef(t: string, id: string) {
    return this.db.doc(`tenants/${t}/notices/${id}`);
  }

  async listDueNotices(nowMs: number, limit: number) {
    const now = Timestamp.fromMillis(nowMs);
    const [scheduled, stale] = await Promise.all([
      this.db.collectionGroup('notices').where('status', '==', 'scheduled').where('scheduledAt', '<=', now).limit(limit).get(),
      this.db.collectionGroup('notices').where('status', '==', 'processing').where('leaseExpiresAt', '<=', now).limit(limit).get(),
    ]);
    return [...scheduled.docs, ...stale.docs].map((d) => ({
      tenantId: String(d.get('tenantId')),
      noticeId: d.id,
    }));
  }

  async claimNotice(tenantId: string, noticeId: string, owner: string, nowMs: number) {
    const ref = this.noticeRef(tenantId, noticeId);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists) return null;
      const d = snap.data()!;
      const claimable = canClaimNotice(
        { status: d.status, scheduledAtMs: ms(d.scheduledAt), leaseExpiresAtMs: ms(d.leaseExpiresAt) },
        nowMs,
      );
      if (!claimable) return null;
      const attempts = Number(d.attempts || 0) + 1;
      tx.update(ref, {
        status: 'processing',
        leaseOwner: owner,
        leaseExpiresAt: Timestamp.fromMillis(nowMs + LEASE_MS),
        attempts,
        processingStartedAt: d.processingStartedAt || FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      return { ...toNoticeRecord(tenantId, noticeId, d), attempts };
    });
  }

  async renewLease(tenantId: string, noticeId: string, owner: string, nowMs: number) {
    const ref = this.noticeRef(tenantId, noticeId);
    return this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists || snap.get('status') !== 'processing' || snap.get('leaseOwner') !== owner) return false;
      tx.update(ref, { leaseExpiresAt: Timestamp.fromMillis(nowMs + LEASE_MS) });
      return true;
    });
  }

  async listApprovedMemberIds(tenantId: string) {
    const snap = await this.db.collection(`tenants/${tenantId}/memberships`).where('status', '==', 'approved').select().get();
    return new Set(snap.docs.map((d) => d.id));
  }

  async listEventAttendeeIds(tenantId: string, eventId: string) {
    const snap = await this.db
      .collection(`tenants/${tenantId}/events/${eventId}/confirmations`)
      .where('status', '==', 'confirmed')
      .get();
    return snap.docs.map((d) => String(d.get('userId') || d.id));
  }

  async getMutedCategories(tenantId: string, userIds: string[]) {
    const docs = await getAllInChunks(this.db, userIds.map((u) => `tenants/${tenantId}/noticePreferences/${u}`));
    const out = new Map<string, string[]>();
    for (const d of docs) {
      if (!d.exists) continue;
      const muted = d.get('mutedCategoryIds');
      if (Array.isArray(muted)) out.set(d.id, muted.map(String));
    }
    return out;
  }

  async getPushSubscriptions(tenantId: string, userIds: string[]) {
    const docs = await getAllInChunks(this.db, userIds.map((u) => `tenants/${tenantId}/notificationSubscriptions/${u}`));
    const out = new Map<string, PushSubscriptionInfo>();
    for (const d of docs) {
      if (!d.exists) continue;
      out.set(d.id, {
        endpoint: String(d.get('pushEndpoint') || ''),
        p256dh: String(d.get('pushP256dh') || ''),
        auth: String(d.get('pushAuth') || ''),
        enabled: d.get('enabled') === true,
        permissionStatus: String(d.get('permissionStatus') || ''),
        tokenStatus: d.get('tokenStatus') ? String(d.get('tokenStatus')) : undefined,
      });
    }
    return out;
  }

  async listDeliveries(tenantId: string, noticeId: string) {
    const snap = await this.noticeRef(tenantId, noticeId).collection('deliveries').get();
    return snap.docs.map((d) => ({ ...(d.data() as DeliveryRecord), userId: d.id }));
  }

  async writeDelivery(tenantId: string, noticeId: string, record: DeliveryRecord) {
    await this.noticeRef(tenantId, noticeId)
      .collection('deliveries')
      .doc(record.userId)
      .set({ ...record, updatedAt: FieldValue.serverTimestamp() });
  }

  async createInboxNotification(tenantId: string, notice: NoticeRecord, userId: string) {
    const id = `${notice.noticeId}_${userId}`;
    try {
      await this.db.doc(`tenants/${tenantId}/inboxNotifications/${id}`).create({
        notificationId: id,
        tenantId,
        userId,
        noticeId: notice.noticeId,
        title: notice.title,
        body: notice.body,
        imageUrl: notice.imageUrl || '',
        categoryId: notice.categoryId,
        categoryLabel: notice.categoryLabel,
        linkPath: notice.linkPath,
        senderLabel: NOTICE_SENDER_LABEL,
        read: false,
        readAt: null,
        createdAt: FieldValue.serverTimestamp(),
      });
      return 'created' as const;
    } catch (err) {
      if ((err as { code?: number }).code === 6) return 'exists' as const; // ALREADY_EXISTS
      throw err;
    }
  }

  async markSubscriptionExpired(tenantId: string, userId: string, reason: string) {
    await this.db.doc(`tenants/${tenantId}/notificationSubscriptions/${userId}`).set(
      { tokenStatus: 'invalid', lastDispatchError: reason.slice(0, 200), updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    );
  }

  async finishNotice(
    tenantId: string,
    noticeId: string,
    owner: string,
    outcome: Parameters<NoticeStore['finishNotice']>[3],
  ) {
    const ref = this.noticeRef(tenantId, noticeId);
    await this.db.runTransaction(async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists || snap.get('leaseOwner') !== owner) return;
      const base = { leaseOwner: null, leaseExpiresAt: null, updatedAt: FieldValue.serverTimestamp() };
      if (outcome.status === 'sent') {
        tx.update(ref, { ...base, status: 'sent', stats: outcome.stats, processedAt: Timestamp.fromMillis(outcome.nowMs), lastError: null });
      } else if (outcome.status === 'scheduled') {
        tx.update(ref, { ...base, status: 'scheduled', scheduledAt: Timestamp.fromMillis(outcome.retryAtMs), lastError: outcome.error.slice(0, 500) });
      } else {
        tx.update(ref, { ...base, status: 'failed', processedAt: Timestamp.fromMillis(outcome.nowMs), lastError: outcome.error.slice(0, 500) });
      }
    });
  }
}
