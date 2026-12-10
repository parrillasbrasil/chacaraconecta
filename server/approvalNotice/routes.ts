/**
 * CHÁCARA CONECTA — AVISO "CADASTRO APROVADO!" POR E-MAIL (somente Master)
 *
 *   POST /api/v1/residents/:userId/notify-approved?tenantId=
 *
 * Confere que o vínculo está aprovado, pega o e-mail do cadastro privado e envia uma única vez
 * (registro em tenants/{tenantId}/approvalNotices/{userId}, só o servidor acessa).
 * Envio pelo Resend (RESEND_API_KEY). Sem chave → 503 email_not_configured.
 */

import express from 'express';
import type { Firestore } from 'firebase-admin/firestore';
import { buildApprovalEmail } from '../../shared/approvalNotice';
import { authorizeTenantRole, HttpError, isSafeId, type TenantAuthDeps } from '../tenantAuth';

export { buildApprovalEmail, buildApprovalWhatsappLink } from '../../shared/approvalNotice';

const MASTER_ROLES = new Set(['super_admin_modtrax', 'community_admin']);

export interface ApprovalNoticeStore {
  getResident(tenantId: string, userId: string): Promise<{ status: string; email: string; name: string } | null>;
  /** true se registrou agora; false se já havia sido enviado. */
  markSent(tenantId: string, userId: string): Promise<boolean>;
  unmarkSent(tenantId: string, userId: string): Promise<void>;
}

export interface EmailSender {
  send(m: { to: string; subject: string; html: string; text: string }): Promise<void>;
}

export interface ApprovalNoticeDeps extends TenantAuthDeps {
  getStore: () => ApprovalNoticeStore | null;
  getSender: () => EmailSender | null;
  appUrl: string;
  tenantName: string;
}

export class FirestoreApprovalNoticeStore implements ApprovalNoticeStore {
  constructor(private readonly db: Firestore) {}

  async getResident(tenantId: string, userId: string) {
    const [mem, priv] = await Promise.all([
      this.db.doc(`tenants/${tenantId}/memberships/${userId}`).get(),
      this.db.doc(`tenants/${tenantId}/residentsPrivate/${userId}`).get(),
    ]);
    if (!mem.exists) return null;
    const m = mem.data() || {};
    const p = priv.exists ? priv.data() || {} : {};
    return {
      status: String(m.status || ''),
      email: String(p.email || ''),
      name: String(p.fullName || m.displayName || ''),
    };
  }

  async markSent(tenantId: string, userId: string) {
    try {
      await this.db.doc(`tenants/${tenantId}/approvalNotices/${userId}`).create({ sentAt: new Date().toISOString() });
      return true;
    } catch (err) {
      if ((err as { code?: number }).code === 6) return false; // ALREADY_EXISTS
      throw err;
    }
  }

  async unmarkSent(tenantId: string, userId: string) {
    await this.db.doc(`tenants/${tenantId}/approvalNotices/${userId}`).delete();
  }
}

/** Envio pela API HTTP do Resend. */
export function createResendSender(apiKey: string, from: string): EmailSender {
  return {
    async send(m) {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to: [m.to], subject: m.subject, html: m.html, text: m.text }),
      });
      if (!resp.ok) {
        const body = await resp.text().catch(() => '');
        throw new Error(`Resend respondeu ${resp.status}: ${body.slice(0, 200)}`);
      }
    },
  };
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function registerApprovalNoticeRoutes(app: express.Express, deps: ApprovalNoticeDeps) {
  app.post('/api/v1/residents/:userId/notify-approved', async (req, res) => {
    try {
      const tenantId = String(req.query.tenantId || '');
      const user = await authorizeTenantRole(req, tenantId, MASTER_ROLES, deps);
      if (!user.isMaster) throw new HttpError(403, 'forbidden', 'Somente o Master envia este aviso.');
      const userId = String(req.params.userId || '');
      if (!isSafeId(userId, 3)) throw new HttpError(400, 'invalid_user', 'Morador inválido.');

      const sender = deps.getSender();
      if (!sender) throw new HttpError(503, 'email_not_configured', 'Envio de e-mail ainda não configurado.');
      const store = deps.getStore();
      if (!store) throw new HttpError(503, 'store_unavailable', 'Servidor sem acesso ao banco (Service Account).');

      const resident = await store.getResident(tenantId, userId);
      if (!resident) throw new HttpError(404, 'not_found', 'Morador não encontrado.');
      if (resident.status !== 'approved') throw new HttpError(409, 'not_approved', 'O cadastro ainda não está aprovado.');
      if (!EMAIL_REGEX.test(resident.email)) throw new HttpError(422, 'no_email', 'Cadastro sem e-mail válido.');

      if (!(await store.markSent(tenantId, userId))) {
        res.json({ ok: true, sent: false, reason: 'already_sent' });
        return;
      }
      const message = buildApprovalEmail({ name: resident.name, tenantName: deps.tenantName, appUrl: deps.appUrl });
      try {
        await sender.send({ to: resident.email, ...message });
      } catch (err) {
        await store.unmarkSent(tenantId, userId).catch(() => undefined);
        console.error('[APROVAÇÃO] Falha ao enviar e-mail:', err);
        throw new HttpError(502, 'send_failed', 'O provedor de e-mail recusou o envio. Tente novamente.');
      }
      res.json({ ok: true, sent: true, to: resident.email });
    } catch (err) {
      if (err instanceof HttpError) {
        res.status(err.status).json({ ok: false, code: err.code, error: err.message });
        return;
      }
      console.error('[APROVAÇÃO] Erro:', err);
      // Rota só do Master: mostrar o motivo técnico ajuda a diagnosticar sem abrir o log do servidor.
      const detail = (err instanceof Error ? err.message : String(err)).replace(/\s+/g, ' ').slice(0, 300);
      res.status(500).json({ ok: false, code: 'notify_failed', error: `Não foi possível enviar o aviso (${detail})` });
    }
  });
}
