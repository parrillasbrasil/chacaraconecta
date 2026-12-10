/**
 * v1 — Aviso "Cadastro aprovado!" por e-mail ao aprovar um morador.
 */
import express from 'express';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildApprovalEmail,
  buildApprovalWhatsappLink,
  registerApprovalNoticeRoutes,
  type ApprovalNoticeStore,
  type EmailSender,
} from '../../server/approvalNotice/routes';

const TENANT = 'chacara-das-nascentes';
const fakeVerify = async (token: string) => {
  if (token === 'master') return { uid: 'masterUid', emailVerified: true, email: 'parrillasbrasil@gmail.com' };
  if (token === 'unverified') return { uid: 'u2', emailVerified: false, email: 'x@y.z' };
  throw new Error('Token inválido');
};

class MemoryStore implements ApprovalNoticeStore {
  residents = new Map<string, { status: string; email: string; name: string }>();
  sent = new Set<string>();
  async getResident(_t: string, uid: string) {
    return this.residents.get(uid) ?? null;
  }
  async markSent(_t: string, uid: string) {
    if (this.sent.has(uid)) return false;
    this.sent.add(uid);
    return true;
  }
  async unmarkSent(_t: string, uid: string) {
    this.sent.delete(uid);
  }
}

class FakeSender implements EmailSender {
  outbox: Array<{ to: string; subject: string; html: string; text: string }> = [];
  fail = false;
  async send(m: { to: string; subject: string; html: string; text: string }) {
    if (this.fail) throw new Error('provedor fora');
    this.outbox.push(m);
  }
}

const store = new MemoryStore();
const sender = new FakeSender();
let senderOn: EmailSender | null = sender;
let server: ReturnType<express.Express['listen']>;
let url = '';

beforeAll(async () => {
  const app = express();
  registerApprovalNoticeRoutes(app, {
    projectId: 'test-project',
    databaseId: '(default)',
    verifyIdToken: fakeVerify,
    getStore: () => store,
    getSender: () => senderOn,
    appUrl: 'https://chacaraconecta.com.br',
    tenantName: 'Chácara das Nascentes',
  });
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => server?.close());

function notify(uid: string, token?: string) {
  return fetch(`${url}/api/v1/residents/${uid}/notify-approved?tenantId=${TENANT}`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
}

describe('v1 — E-mail de cadastro aprovado', () => {
  it('monta o e-mail em português com nome e link do app', () => {
    const m = buildApprovalEmail({ name: 'Ana Souza', tenantName: 'Chácara das Nascentes', appUrl: 'https://chacaraconecta.com.br' });
    expect(m.subject).toBe('Cadastro aprovado! Bem-vindo(a) ao Chácara Conecta');
    expect(m.html).toContain('Olá, Ana Souza');
    expect(m.html).toContain('https://chacaraconecta.com.br');
    expect(m.text).toContain('Seu cadastro na Chácara das Nascentes foi aprovado');
  });

  it('escapa HTML no nome', () => {
    const m = buildApprovalEmail({ name: '<b>x</b>', tenantName: 'T', appUrl: 'https://a.b' });
    expect(m.html).not.toContain('<b>x</b>');
    expect(m.html).toContain('&lt;b&gt;x&lt;/b&gt;');
  });

  it('monta link de WhatsApp com DDI 55 e mensagem', () => {
    const link = buildApprovalWhatsappLink('(11) 98888-7777', 'Ana', 'https://chacaraconecta.com.br');
    expect(link.startsWith('https://wa.me/5511988887777?text=')).toBe(true);
    expect(decodeURIComponent(link.split('text=')[1])).toContain('cadastro no Chácara Conecta foi aprovado');
    expect(buildApprovalWhatsappLink('', 'Ana', 'x')).toBe('');
  });

  it('exige Master', async () => {
    expect((await notify('res-1')).status).toBe(401);
    expect((await notify('res-1', 'unverified')).status).toBe(403);
  });

  it('envia uma única vez para morador aprovado', async () => {
    store.residents.set('res-1', { status: 'approved', email: 'ana@exemplo.com', name: 'Ana' });
    const r = await notify('res-1', 'master');
    expect(r.status).toBe(200);
    expect(((await r.json()) as { sent: boolean }).sent).toBe(true);
    expect(sender.outbox.at(-1)!.to).toBe('ana@exemplo.com');
    const again = await notify('res-1', 'master');
    expect(((await again.json()) as { sent: boolean; reason: string }).reason).toBe('already_sent');
    expect(sender.outbox.filter((m) => m.to === 'ana@exemplo.com')).toHaveLength(1);
  });

  it('não envia para quem não está aprovado ou sem e-mail', async () => {
    store.residents.set('res-2', { status: 'pending', email: 'b@exemplo.com', name: 'B' });
    expect((await notify('res-2', 'master')).status).toBe(409);
    store.residents.set('res-3', { status: 'approved', email: '', name: 'C' });
    expect((await notify('res-3', 'master')).status).toBe(422);
    expect((await notify('nao-existe', 'master')).status).toBe(404);
  });

  it('falha no provedor libera para tentar de novo', async () => {
    store.residents.set('res-4', { status: 'approved', email: 'd@exemplo.com', name: 'D' });
    sender.fail = true;
    expect((await notify('res-4', 'master')).status).toBe(502);
    sender.fail = false;
    const ok = await notify('res-4', 'master');
    expect(((await ok.json()) as { sent: boolean }).sent).toBe(true);
  });

  it('sem chave de e-mail configurada responde 503', async () => {
    senderOn = null;
    store.residents.set('res-5', { status: 'approved', email: 'e@exemplo.com', name: 'E' });
    const r = await notify('res-5', 'master');
    expect(r.status).toBe(503);
    expect(((await r.json()) as { code: string }).code).toBe('email_not_configured');
    senderOn = sender;
  });

  it('erro inesperado do banco mostra o motivo técnico ao Master', async () => {
    const original = store.getResident;
    store.getResident = async () => {
      throw new Error('16 UNAUTHENTICATED: invalid_grant');
    };
    const r = await notify('res-6', 'master');
    expect(r.status).toBe(500);
    expect(((await r.json()) as { error: string }).error).toBe(
      'Não foi possível enviar o aviso (16 UNAUTHENTICATED: invalid_grant)',
    );
    store.getResident = original;
  });
});

describe('v1 — WhatsApp de food truck aprovado', () => {
  it('monta mensagem com o nome do truck', async () => {
    const { buildFoodTruckApprovedWhatsappLink } = await import('../../shared/approvalNotice');
    const link = buildFoodTruckApprovedWhatsappLink('11988887777', 'Pastel da Vila', 'https://chacaraconecta.com.br');
    expect(link.startsWith('https://wa.me/5511988887777?text=')).toBe(true);
    expect(decodeURIComponent(link.split('text=')[1])).toContain('O cadastro do Pastel da Vila no Chácara Conecta foi aprovado');
    expect(buildFoodTruckApprovedWhatsappLink('', 'X', 'y')).toBe('');
  });
});

describe('v1.15.1 — Reenviar e-mail de aprovação no painel', () => {
  it('botão aparece para morador aprovado (não exemplo) e chama o mesmo aviso', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const dash = fs.readFileSync(path.resolve(__dirname, '..', 'environments', 'AdminDashboard.tsx'), 'utf8');
    expect(dash).toContain('Reenviar e-mail de aprovação');
    expect(dash).toContain('membership.status === ApprovalStatus.APPROVED && !membership.isDemoData');
    const handler = dash.slice(dash.indexOf('const handleResendApprovalEmail'), dash.indexOf('const handleSaveTenantSettings'));
    expect(handler).toContain('notifyResidentApproved(activeTenant.tenantId, targetUserId)');
  });
});
