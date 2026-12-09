/**
 * CHÁCARA CONECTA — API DA CENTRAL DE AVISOS (SOMENTE MASTER)
 *
 * Todas as escritas em notices/* passam por aqui (o Firestore bloqueia escrita direta do app).
 *
 *   GET    /api/v1/notices/status?tenantId=
 *   POST   /api/v1/notices                     criar/editar rascunho
 *   POST   /api/v1/notices/:id/estimate        estimar destinatários
 *   POST   /api/v1/notices/:id/send            enviar agora ou programar (exige confirmação)
 *   POST   /api/v1/notices/:id/cancel          cancelar programado
 *   POST   /api/v1/notices/:id/duplicate       duplicar como novo rascunho
 *   DELETE /api/v1/notices/:id?tenantId=       excluir rascunho
 *   GET    /api/v1/notices/opened?tenantId=&ids=a,b   notificações internas abertas
 */

import crypto from 'crypto';
import express from 'express';
import { FieldValue, Timestamp, type Firestore } from 'firebase-admin/firestore';
import {
  DEFAULT_NOTICE_CATEGORIES,
  EMPTY_NOTICE_STATS,
  noticeContentFingerprint,
  validateNoticeDraft,
  type NoticeCategory,
  type NoticeDraftInput,
} from '../../shared/notices';
import { getAdminStatus } from '../firebaseAdmin';
import { authorizeTenantRole, HttpError, isSafeId, type AuthorizedUser, type TenantAuthDeps } from '../tenantAuth';
import { NOTICE_CHANNEL_REGISTRY, resolveRecipients, type PushSender } from './engine';
import { FirestoreNoticeStore, toNoticeRecord } from './firestoreStore';

const MASTER_ROLES = new Set(['super_admin_modtrax', 'community_admin']);
const MAX_SENDS_PER_HOUR = 10;
const DUPLICATE_WINDOW_MS = 30 * 60_000;
const MAX_SCHEDULE_AHEAD_MS = 90 * 24 * 3600_000;

export interface NoticeRoutesDeps extends TenantAuthDeps {
  getDb: () => Firestore | null;
  push: PushSender;
  kickScheduler: () => void;
}

function newNoticeId(): string {
  return `notice-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`;
}

async function loadCategory(db: Firestore, tenantId: string, categoryId: string): Promise<NoticeCategory> {
  const snap = await db.doc(`tenants/${tenantId}/noticeCategories/${categoryId}`).get();
  if (snap.exists) {
    const d = snap.data()!;
    if (d.active === false) throw new HttpError(400, 'category_inactive', 'Categoria desativada.');
    return {
      categoryId,
      label: String(d.label || categoryId),
      active: true,
      displayOrder: Number(d.displayOrder || 0),
      essential: Boolean(d.essential),
    };
  }
  const fallback = DEFAULT_NOTICE_CATEGORIES.find((c) => c.categoryId === categoryId);
  if (!fallback) throw new HttpError(400, 'invalid_category', 'Categoria inexistente.');
  return fallback;
}

function parseDraft(body: Record<string, unknown>): NoticeDraftInput {
  const audienceRaw = (body.audience || {}) as Record<string, unknown>;
  const draft: NoticeDraftInput = {
    title: String(body.title || '').trim(),
    body: String(body.body || '').trim(),
    imageUrl: String(body.imageUrl || '').trim() || undefined,
    categoryId: String(body.categoryId || ''),
    linkPath: String(body.linkPath || '/'),
    audience: {
      type: audienceRaw.type as NoticeDraftInput['audience']['type'],
      ...(audienceRaw.type === 'event' ? { eventId: String(audienceRaw.eventId || '') } : {}),
      ...(audienceRaw.type === 'selected'
        ? { userIds: Array.isArray(audienceRaw.userIds) ? [...new Set(audienceRaw.userIds.map(String))] : [] }
        : {}),
    },
  };
  const errors = validateNoticeDraft(draft);
  if (errors.length) throw new HttpError(400, 'invalid_notice', errors.join(' '));
  return draft;
}

async function writeAudit(db: Firestore, tenantId: string, user: AuthorizedUser, action: string, summary: string, targetId: string) {
  const logId = `notices-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`;
  await db.doc(`tenants/${tenantId}/auditLogs/${logId}`).set({
    logId,
    tenantId,
    module: 'notices',
    action,
    summary: summary.slice(0, 500),
    targetId,
    actorUserId: user.uid,
    actorDisplayName: (user.email || 'Master').slice(0, 120),
    createdAt: FieldValue.serverTimestamp(),
  });
}

export function registerNoticeRoutes(app: express.Express, deps: NoticeRoutesDeps) {
  const sendHistory = new Map<string, number[]>();

  const withMaster =
    (handler: (req: express.Request, res: express.Response, ctx: { db: Firestore; user: AuthorizedUser; tenantId: string }) => Promise<void>) =>
    async (req: express.Request, res: express.Response) => {
      try {
        const tenantId = String((req.body && req.body.tenantId) || req.query.tenantId || '');
        const user = await authorizeTenantRole(req, tenantId, MASTER_ROLES, deps);
        if (!user.isMaster) throw new HttpError(403, 'forbidden', 'Somente o Master pode usar a Central de Avisos.');
        const db = deps.getDb();
        if (!db) {
          throw new HttpError(503, 'admin_not_configured', getAdminStatus().error || 'Central de Avisos indisponível no servidor.');
        }
        await handler(req, res, { db, user, tenantId });
      } catch (err) {
        if (err instanceof HttpError) {
          res.status(err.status).json({ ok: false, code: err.code, error: err.message });
          return;
        }
        console.error('[AVISOS] Erro na API:', err);
        res.status(500).json({ ok: false, code: 'internal', error: 'Erro interno na Central de Avisos.' });
      }
    };

  app.get('/api/v1/notices/status', async (req, res) => {
    try {
      const tenantId = String(req.query.tenantId || '');
      await authorizeTenantRole(req, tenantId, MASTER_ROLES, deps);
      deps.getDb();
      const admin = getAdminStatus();
      res.json({
        ok: true,
        adminConfigured: admin.configured,
        adminError: admin.error,
        pushConfigured: deps.push.configured,
        channels: NOTICE_CHANNEL_REGISTRY,
      });
    } catch (err) {
      const e = err instanceof HttpError ? err : new HttpError(500, 'internal', 'Erro interno.');
      res.status(e.status).json({ ok: false, code: e.code, error: e.message });
    }
  });

  app.post(
    '/api/v1/notices',
    withMaster(async (req, res, { db, user, tenantId }) => {
      const draft = parseDraft(req.body || {});
      const category = await loadCategory(db, tenantId, draft.categoryId);
      const requestedId = String(req.body.noticeId || '');
      const noticeId = requestedId && isSafeId(requestedId) ? requestedId : newNoticeId();
      const ref = db.doc(`tenants/${tenantId}/notices/${noticeId}`);
      const fields = {
        title: draft.title,
        body: draft.body,
        imageUrl: draft.imageUrl || '',
        categoryId: category.categoryId,
        categoryLabel: category.label,
        categoryEssential: Boolean(category.essential),
        linkPath: draft.linkPath,
        audience: draft.audience,
        fingerprint: noticeContentFingerprint(draft),
        updatedBy: { uid: user.uid, email: user.email || '' },
        updatedAt: FieldValue.serverTimestamp(),
      };
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (snap.exists) {
          if (snap.get('status') !== 'draft') {
            throw new HttpError(409, 'not_draft', 'Somente rascunhos podem ser editados.');
          }
          tx.update(ref, fields);
        } else {
          tx.set(ref, {
            ...fields,
            noticeId,
            tenantId,
            channels: ['inapp', 'push'],
            status: 'draft',
            scheduledAt: null,
            attempts: 0,
            stats: EMPTY_NOTICE_STATS,
            createdBy: { uid: user.uid, email: user.email || '' },
            createdAt: FieldValue.serverTimestamp(),
          });
        }
      });
      res.json({ ok: true, noticeId });
    }),
  );

  app.post(
    '/api/v1/notices/:id/estimate',
    withMaster(async (req, res, { db, tenantId }) => {
      const id = String(req.params.id);
      if (!isSafeId(id)) throw new HttpError(400, 'invalid_id', 'Aviso inválido.');
      const snap = await db.doc(`tenants/${tenantId}/notices/${id}`).get();
      if (!snap.exists) throw new HttpError(404, 'not_found', 'Aviso não encontrado.');
      const store = new FirestoreNoticeStore(db);
      const notice = toNoticeRecord(tenantId, id, snap.data()!);
      const recipients = await resolveRecipients(store, notice);
      const subs = await store.getPushSubscriptions(tenantId, recipients);
      const withPush = [...subs.values()].filter(
        (s) => s.enabled && s.permissionStatus === 'granted' && s.tokenStatus !== 'invalid',
      ).length;
      res.json({ ok: true, recipients: recipients.length, withPush });
    }),
  );

  app.post(
    '/api/v1/notices/:id/send',
    withMaster(async (req, res, { db, user, tenantId }) => {
      const id = String(req.params.id);
      if (!isSafeId(id)) throw new HttpError(400, 'invalid_id', 'Aviso inválido.');
      const mode = req.body.mode === 'schedule' ? 'schedule' : 'now';
      const nowMs = Date.now();
      let scheduledAtMs = nowMs;
      if (mode === 'schedule') {
        scheduledAtMs = Date.parse(String(req.body.scheduledAtIso || ''));
        if (!Number.isFinite(scheduledAtMs)) throw new HttpError(400, 'invalid_date', 'Data de envio inválida.');
        if (scheduledAtMs < nowMs + 60_000) throw new HttpError(400, 'past_date', 'Programe com pelo menos 1 minuto de antecedência.');
        if (scheduledAtMs > nowMs + MAX_SCHEDULE_AHEAD_MS) throw new HttpError(400, 'too_far', 'Programe no máximo 90 dias à frente.');
      }

      // Limite por Master (anti-spam)
      const hits = (sendHistory.get(user.uid) || []).filter((t) => nowMs - t < 3600_000);
      if (hits.length >= MAX_SENDS_PER_HOUR) {
        throw new HttpError(429, 'rate_limited', `Limite de ${MAX_SENDS_PER_HOUR} disparos por hora atingido.`);
      }

      const ref = db.doc(`tenants/${tenantId}/notices/${id}`);
      const current = await ref.get();
      if (!current.exists) throw new HttpError(404, 'not_found', 'Aviso não encontrado.');
      const data = current.data()!;

      // Confirmação obrigatória: o app precisa reenviar o título e a quantidade que o Master viu
      if (req.body.confirmTitle !== data.title || !Number.isInteger(req.body.confirmRecipients)) {
        throw new HttpError(400, 'confirmation_required', 'Confirme o título e a quantidade de destinatários antes do envio.');
      }

      // Prevenção de duplicidade: mesmo conteúdo e público enviado/programado nos últimos 30 min
      const recent = await db
        .collection(`tenants/${tenantId}/notices`)
        .where('fingerprint', '==', data.fingerprint)
        .limit(20)
        .get();
      const duplicate = recent.docs.find((d) => {
        if (d.id === id) return false;
        const st = d.get('status');
        const when = (d.get('scheduledAt') as Timestamp | null)?.toMillis() ?? 0;
        return ['scheduled', 'processing', 'sent'].includes(st) && Math.abs(when - scheduledAtMs) < DUPLICATE_WINDOW_MS;
      });
      if (duplicate && req.body.allowDuplicate !== true) {
        throw new HttpError(409, 'duplicate', 'Um aviso idêntico para o mesmo público já foi enviado ou programado nos últimos 30 minutos.');
      }

      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (snap.get('status') !== 'draft') {
          throw new HttpError(409, 'not_draft', 'Este aviso já foi enviado, programado ou cancelado.');
        }
        tx.update(ref, {
          status: 'scheduled',
          scheduledAt: Timestamp.fromMillis(scheduledAtMs),
          originalScheduledAt: Timestamp.fromMillis(scheduledAtMs),
          sendMode: mode,
          confirmedRecipients: req.body.confirmRecipients,
          sentBy: { uid: user.uid, email: user.email || '' },
          requestedAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
      });
      sendHistory.set(user.uid, [...hits, nowMs]);
      await writeAudit(
        db,
        tenantId,
        user,
        mode === 'now' ? 'notice_send_now' : 'notice_scheduled',
        `${mode === 'now' ? 'Envio imediato' : `Programado para ${new Date(scheduledAtMs).toISOString()}`}: "${data.title}" (${req.body.confirmRecipients} destinatários estimados)`,
        id,
      );
      if (mode === 'now') deps.kickScheduler();
      res.json({ ok: true, status: 'scheduled', scheduledAtIso: new Date(scheduledAtMs).toISOString() });
    }),
  );

  app.post(
    '/api/v1/notices/:id/cancel',
    withMaster(async (req, res, { db, user, tenantId }) => {
      const id = String(req.params.id);
      if (!isSafeId(id)) throw new HttpError(400, 'invalid_id', 'Aviso inválido.');
      const ref = db.doc(`tenants/${tenantId}/notices/${id}`);
      const title = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) throw new HttpError(404, 'not_found', 'Aviso não encontrado.');
        if (snap.get('status') !== 'scheduled') {
          throw new HttpError(409, 'not_cancellable', 'Somente avisos programados (ainda não iniciados) podem ser cancelados.');
        }
        tx.update(ref, {
          status: 'cancelled',
          cancelledBy: { uid: user.uid, email: user.email || '' },
          cancelledAt: FieldValue.serverTimestamp(),
          updatedAt: FieldValue.serverTimestamp(),
        });
        return String(snap.get('title'));
      });
      await writeAudit(db, tenantId, user, 'notice_cancelled', `Envio cancelado: "${title}"`, id);
      res.json({ ok: true });
    }),
  );

  app.post(
    '/api/v1/notices/:id/duplicate',
    withMaster(async (req, res, { db, user, tenantId }) => {
      const id = String(req.params.id);
      if (!isSafeId(id)) throw new HttpError(400, 'invalid_id', 'Aviso inválido.');
      const snap = await db.doc(`tenants/${tenantId}/notices/${id}`).get();
      if (!snap.exists) throw new HttpError(404, 'not_found', 'Aviso não encontrado.');
      const d = snap.data()!;
      const noticeId = newNoticeId();
      await db.doc(`tenants/${tenantId}/notices/${noticeId}`).set({
        noticeId,
        tenantId,
        title: d.title,
        body: d.body,
        imageUrl: d.imageUrl || '',
        categoryId: d.categoryId,
        categoryLabel: d.categoryLabel,
        categoryEssential: Boolean(d.categoryEssential),
        linkPath: d.linkPath,
        audience: d.audience,
        fingerprint: d.fingerprint,
        channels: ['inapp', 'push'],
        status: 'draft',
        scheduledAt: null,
        attempts: 0,
        stats: EMPTY_NOTICE_STATS,
        duplicatedFrom: id,
        createdBy: { uid: user.uid, email: user.email || '' },
        updatedBy: { uid: user.uid, email: user.email || '' },
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });
      res.json({ ok: true, noticeId });
    }),
  );

  app.delete(
    '/api/v1/notices/:id',
    withMaster(async (req, res, { db, tenantId }) => {
      const id = String(req.params.id);
      if (!isSafeId(id)) throw new HttpError(400, 'invalid_id', 'Aviso inválido.');
      const ref = db.doc(`tenants/${tenantId}/notices/${id}`);
      await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        if (!snap.exists) throw new HttpError(404, 'not_found', 'Aviso não encontrado.');
        if (snap.get('status') !== 'draft') {
          throw new HttpError(409, 'not_draft', 'Somente rascunhos podem ser excluídos; o histórico de envios é preservado.');
        }
        tx.delete(ref);
      });
      res.json({ ok: true });
    }),
  );

  app.get(
    '/api/v1/notices/opened',
    withMaster(async (req, res, { db, tenantId }) => {
      const ids = String(req.query.ids || '')
        .split(',')
        .filter((x) => isSafeId(x))
        .slice(0, 50);
      const counts: Record<string, number> = {};
      await Promise.all(
        ids.map(async (id) => {
          const agg = await db
            .collection(`tenants/${tenantId}/inboxNotifications`)
            .where('noticeId', '==', id)
            .where('read', '==', true)
            .count()
            .get();
          counts[id] = agg.data().count;
        }),
      );
      res.json({ ok: true, opened: counts });
    }),
  );
}
