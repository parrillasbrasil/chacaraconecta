/**
 * CHÁCARA CONECTA — GESTOR DE COMUNICADOS (convite por e-mail, somente Master)
 *
 *   POST /api/v1/communication-managers/invite?tenantId=     { name, email }
 *   GET  /api/v1/communication-managers?tenantId=
 *   POST /api/v1/communication-managers/:uid/revoke?tenantId=
 *
 * O convite cria (ou reaproveita) a conta no Firebase Auth, grava o vínculo
 * communication_manager aprovado e envia o link de criar senha pelo Resend.
 * Registro servidor-only em tenants/{tenantId}/communicationManagers/{uid}
 * guarda o papel anterior para o "Remover acesso" devolver a pessoa ao que era.
 */

import express from 'express';
import type { Auth } from 'firebase-admin/auth';
import { FieldValue, type Firestore } from 'firebase-admin/firestore';
import { buildCommunicationManagerInviteEmail } from '../../shared/communicationManagerInvite';
import type { EmailSender } from '../approvalNotice/routes';
import { authorizeTenantRole, HttpError, isSafeId, type TenantAuthDeps } from '../tenantAuth';

export { buildCommunicationManagerInviteEmail } from '../../shared/communicationManagerInvite';

const MASTER_ROLES = new Set(['super_admin_modtrax', 'community_admin']);
const ADMIN_ROLES = new Set(['community_admin', 'super_admin_modtrax']);
const ROLE = 'communication_manager';
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const INVITES_PER_HOUR = 10;

export interface CommManagerRecord {
  uid: string;
  name: string;
  email: string;
  /** true quando a conta existe só por causa do convite (o revoke a desativa). */
  createdByInvite: boolean;
  previousRole: string | null;
  previousStatus: string | null;
  invitedAt: string;
}

export interface CommManagerStore {
  findUserByEmail(email: string): Promise<{ uid: string; disabled: boolean } | null>;
  createUser(email: string, name: string): Promise<string>;
  setUserDisabled(uid: string, disabled: boolean): Promise<void>;
  passwordLink(email: string): Promise<string>;
  getMembership(tenantId: string, uid: string): Promise<{ role: string; status: string; displayName?: string } | null>;
  setMembership(tenantId: string, uid: string, m: { role: string; status: string; displayName: string }): Promise<void>;
  getRecord(tenantId: string, uid: string): Promise<CommManagerRecord | null>;
  saveRecord(tenantId: string, r: CommManagerRecord): Promise<void>;
  deleteRecord(tenantId: string, uid: string): Promise<void>;
  listRecords(tenantId: string): Promise<CommManagerRecord[]>;
}

export interface CommManagerDeps extends TenantAuthDeps {
  getStore: () => CommManagerStore | null;
  getSender: () => EmailSender | null;
  appUrl: string;
  tenantName: string;
}

export class FirestoreCommManagerStore implements CommManagerStore {
  constructor(
    private readonly db: Firestore,
    private readonly auth: Auth,
  ) {}

  async findUserByEmail(email: string) {
    try {
      const u = await this.auth.getUserByEmail(email);
      return { uid: u.uid, disabled: u.disabled };
    } catch (err) {
      if ((err as { code?: string }).code === 'auth/user-not-found') return null;
      throw err;
    }
  }

  async createUser(email: string, name: string) {
    const u = await this.auth.createUser({ email, emailVerified: true, displayName: name, disabled: false });
    return u.uid;
  }

  async setUserDisabled(uid: string, disabled: boolean) {
    await this.auth.updateUser(uid, { disabled });
  }

  async passwordLink(email: string) {
    return this.auth.generatePasswordResetLink(email);
  }

  async getMembership(tenantId: string, uid: string) {
    const snap = await this.db.doc(`tenants/${tenantId}/memberships/${uid}`).get();
    if (!snap.exists) return null;
    const d = snap.data() || {};
    return { role: String(d.role || ''), status: String(d.status || ''), displayName: String(d.displayName || '') };
  }

  async setMembership(tenantId: string, uid: string, m: { role: string; status: string; displayName: string }) {
    const ref = this.db.doc(`tenants/${tenantId}/memberships/${uid}`);
    const snap = await ref.get();
    await ref.set(
      {
        membershipId: `${tenantId}_${uid}`.slice(0, 128),
        tenantId,
        userId: uid,
        displayName: m.displayName,
        role: m.role,
        status: m.status,
        ...(snap.exists ? {} : { createdAt: FieldValue.serverTimestamp() }),
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
  }

  async getRecord(tenantId: string, uid: string) {
    const snap = await this.db.doc(`tenants/${tenantId}/communicationManagers/${uid}`).get();
    return snap.exists ? (snap.data() as CommManagerRecord) : null;
  }

  async saveRecord(tenantId: string, r: CommManagerRecord) {
    await this.db.doc(`tenants/${tenantId}/communicationManagers/${r.uid}`).set(r);
  }

  async deleteRecord(tenantId: string, uid: string) {
    await this.db.doc(`tenants/${tenantId}/communicationManagers/${uid}`).delete();
  }

  async listRecords(tenantId: string) {
    const snap = await this.db.collection(`tenants/${tenantId}/communicationManagers`).get();
    return snap.docs.map((d) => d.data() as CommManagerRecord);
  }
}

function sendError(res: express.Response, err: unknown) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ ok: false, code: err.code, error: err.message });
    return;
  }
  console.error('[GESTOR DE COMUNICADOS] Erro:', err);
  res.status(500).json({ ok: false, code: 'comm_manager_failed', error: 'Não foi possível concluir a operação.' });
}

async function requireMaster(req: express.Request, deps: CommManagerDeps) {
  const tenantId = String(req.query.tenantId || '');
  const user = await authorizeTenantRole(req, tenantId, MASTER_ROLES, deps);
  if (!user.isMaster) throw new HttpError(403, 'forbidden', 'Somente o Master gerencia este acesso.');
  return { tenantId, user };
}

export function registerCommunicationManagerRoutes(app: express.Express, deps: CommManagerDeps) {
  const inviteLog = new Map<string, number[]>();

  app.post('/api/v1/communication-managers/invite', express.json({ limit: '10kb' }), async (req, res) => {
    try {
      const { tenantId, user } = await requireMaster(req, deps);
      const name = String(req.body?.name ?? '').trim().replace(/\s+/g, ' ');
      const email = String(req.body?.email ?? '').trim().toLowerCase();
      if (name.length < 2 || name.length > 120) throw new HttpError(400, 'invalid_name', 'Informe o nome (2 a 120 letras).');
      if (email.length > 254 || !EMAIL_REGEX.test(email)) throw new HttpError(400, 'invalid_email', 'E-mail inválido.');

      const sender = deps.getSender();
      if (!sender) throw new HttpError(503, 'email_not_configured', 'Envio de e-mail ainda não configurado.');
      const store = deps.getStore();
      if (!store) throw new HttpError(503, 'store_unavailable', 'Servidor sem acesso ao banco (Service Account).');

      const now = Date.now();
      const recent = (inviteLog.get(user.uid) || []).filter((t) => now - t < 3_600_000);
      if (recent.length >= INVITES_PER_HOUR) {
        throw new HttpError(429, 'rate_limited', 'Muitos convites em pouco tempo. Tente de novo mais tarde.');
      }
      recent.push(now);
      inviteLog.set(user.uid, recent);

      const existingUser = await store.findUserByEmail(email);
      const uid = existingUser ? existingUser.uid : await store.createUser(email, name);
      const membership = existingUser ? await store.getMembership(tenantId, uid) : null;
      if (membership && ADMIN_ROLES.has(membership.role)) {
        throw new HttpError(409, 'is_admin', 'Esta pessoa já é Gestor geral e tem acesso completo.');
      }

      const prior = await store.getRecord(tenantId, uid);
      const keepsOtherRole = Boolean(membership && membership.role !== ROLE);
      const record: CommManagerRecord = {
        uid,
        name,
        email,
        createdByInvite: prior
          ? prior.createdByInvite
          : !existingUser || Boolean(existingUser.disabled && membership?.role === ROLE),
        previousRole: prior ? prior.previousRole : keepsOtherRole ? membership!.role : null,
        previousStatus: prior ? prior.previousStatus : keepsOtherRole ? membership!.status : null,
        invitedAt: new Date(now).toISOString(),
      };
      await store.saveRecord(tenantId, record);
      await store.setMembership(tenantId, uid, {
        role: ROLE,
        status: 'approved',
        displayName: (membership?.displayName || name).slice(0, 120),
      });
      if (existingUser?.disabled) await store.setUserDisabled(uid, false);

      try {
        const passwordLink = await store.passwordLink(email);
        const message = buildCommunicationManagerInviteEmail({
          name,
          tenantName: deps.tenantName,
          passwordLink,
          appUrl: deps.appUrl,
        });
        await sender.send({ to: email, ...message });
      } catch (err) {
        console.error('[GESTOR DE COMUNICADOS] Falha ao enviar convite:', err);
        throw new HttpError(502, 'send_failed', 'Acesso criado, mas o e-mail não saiu. Convide de novo para reenviar.');
      }
      res.json({ ok: true, uid, emailSent: true });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.get('/api/v1/communication-managers', async (req, res) => {
    try {
      const { tenantId } = await requireMaster(req, deps);
      const store = deps.getStore();
      if (!store) throw new HttpError(503, 'store_unavailable', 'Servidor sem acesso ao banco (Service Account).');
      const records = await store.listRecords(tenantId);
      const managers = records
        .map(({ uid, name, email, invitedAt }) => ({ uid, name, email, invitedAt }))
        .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
      res.json({ ok: true, managers });
    } catch (err) {
      sendError(res, err);
    }
  });

  app.post('/api/v1/communication-managers/:uid/revoke', async (req, res) => {
    try {
      const { tenantId } = await requireMaster(req, deps);
      const uid = String(req.params.uid || '');
      if (!isSafeId(uid, 3)) throw new HttpError(400, 'invalid_user', 'Pessoa inválida.');
      const store = deps.getStore();
      if (!store) throw new HttpError(503, 'store_unavailable', 'Servidor sem acesso ao banco (Service Account).');

      const record = await store.getRecord(tenantId, uid);
      if (!record) throw new HttpError(404, 'not_found', 'Esta pessoa não é gestor de comunicados.');
      const membership = await store.getMembership(tenantId, uid);
      if (membership && membership.role === ROLE) {
        const displayName = (membership.displayName || record.name).slice(0, 120);
        if (record.previousRole) {
          await store.setMembership(tenantId, uid, {
            role: record.previousRole,
            status: record.previousStatus || 'approved',
            displayName,
          });
        } else {
          await store.setMembership(tenantId, uid, { role: ROLE, status: 'rejected', displayName });
        }
      }
      if (record.createdByInvite && !record.previousRole) await store.setUserDisabled(uid, true);
      await store.deleteRecord(tenantId, uid);
      res.json({ ok: true });
    } catch (err) {
      sendError(res, err);
    }
  });
}
