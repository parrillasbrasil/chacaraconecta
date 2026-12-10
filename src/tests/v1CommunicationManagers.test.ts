/**
 * v1.15 — Gestor de comunicados: convite por e-mail (só Master), listagem e remoção de acesso.
 */
import express from 'express';
import { readFileSync } from 'fs';
import type { AddressInfo } from 'net';
import { join } from 'path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  buildCommunicationManagerInviteEmail,
  registerCommunicationManagerRoutes,
  type CommManagerRecord,
  type CommManagerStore,
} from '../../server/communicationManagers/routes';
import type { EmailSender } from '../../server/approvalNotice/routes';

const TENANT = 'chacara-das-nascentes';
const fakeVerify = async (token: string) => {
  if (token === 'master') return { uid: 'masterUid', emailVerified: true, email: 'parrillasbrasil@gmail.com' };
  if (token === 'resident') return { uid: 'resUid', emailVerified: true, email: 'morador@exemplo.com' };
  throw new Error('Token inválido');
};

class MemoryStore implements CommManagerStore {
  users = new Map<string, { uid: string; email: string; name: string; disabled: boolean }>();
  memberships = new Map<string, { role: string; status: string; displayName: string }>();
  records = new Map<string, CommManagerRecord>();
  seq = 0;
  async findUserByEmail(email: string) {
    const u = [...this.users.values()].find((x) => x.email === email);
    return u ? { uid: u.uid, disabled: u.disabled } : null;
  }
  async createUser(email: string, name: string) {
    const uid = `new-${++this.seq}`;
    this.users.set(uid, { uid, email, name, disabled: false });
    return uid;
  }
  async setUserDisabled(uid: string, disabled: boolean) {
    this.users.get(uid)!.disabled = disabled;
  }
  async passwordLink(email: string) {
    return `https://auth.exemplo/reset?email=${encodeURIComponent(email)}`;
  }
  async getMembership(_t: string, uid: string) {
    return this.memberships.get(uid) ?? null;
  }
  async setMembership(_t: string, uid: string, m: { role: string; status: string; displayName: string }) {
    this.memberships.set(uid, { ...m });
  }
  async getRecord(_t: string, uid: string) {
    return this.records.get(uid) ?? null;
  }
  async saveRecord(_t: string, r: CommManagerRecord) {
    this.records.set(r.uid, { ...r });
  }
  async deleteRecord(_t: string, uid: string) {
    this.records.delete(uid);
  }
  async listRecords() {
    return [...this.records.values()];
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

let store: MemoryStore;
let sender: FakeSender;
let senderOn: EmailSender | null;
let server: ReturnType<express.Express['listen']>;
let url = '';

beforeAll(async () => {
  const app = express();
  app.use(express.json());
  registerCommunicationManagerRoutes(app, {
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
beforeEach(() => {
  store = new MemoryStore();
  sender = new FakeSender();
  senderOn = sender;
});

function invite(body: unknown, token = 'master') {
  return fetch(`${url}/api/v1/communication-managers/invite?tenantId=${TENANT}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
}
function revoke(uid: string, token = 'master') {
  return fetch(`${url}/api/v1/communication-managers/${uid}/revoke?tenantId=${TENANT}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
}
function list(token = 'master') {
  return fetch(`${url}/api/v1/communication-managers?tenantId=${TENANT}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

describe('v1.15 — e-mail de convite', () => {
  it('assunto, link de senha e escape de HTML', () => {
    const m = buildCommunicationManagerInviteEmail({
      name: '<b>Zé</b>',
      tenantName: 'Chácara das Nascentes',
      passwordLink: 'https://auth.exemplo/reset?x=1',
      appUrl: 'https://chacaraconecta.com.br',
    });
    expect(m.subject).toBe('Seu acesso aos Comunicados do Chácara Conecta');
    expect(m.html).not.toContain('<b>Zé</b>');
    expect(m.html).toContain('&lt;b&gt;Zé&lt;/b&gt;');
    expect(m.html).toContain('https://auth.exemplo/reset?x=1');
    expect(m.text).toContain('https://auth.exemplo/reset?x=1');
    expect(m.text).toContain('https://chacaraconecta.com.br');
  });
});

describe('v1.15 — rotas de gestor de comunicados', () => {
  it('exige token e Master', async () => {
    expect((await invite({ name: 'Zé', email: 'ze@x.com' }, '')).status).toBe(401);
    store.memberships.set('resUid', { role: 'resident', status: 'approved', displayName: 'M' });
    expect((await invite({ name: 'Zé', email: 'ze@x.com' }, 'resident')).status).toBe(403);
    expect((await list('resident')).status).toBe(403);
  });

  it('valida nome e e-mail', async () => {
    expect((await invite({ name: 'Z', email: 'ze@x.com' })).status).toBe(400);
    expect((await invite({ name: 'Zé Silva', email: 'não-é-email' })).status).toBe(400);
  });

  it('convite novo cria conta, vínculo aprovado e envia o e-mail', async () => {
    const r = await invite({ name: 'Zé Secretário', email: '  Ze@Exemplo.com ' });
    expect(r.status).toBe(200);
    const body = (await r.json()) as { ok: boolean; uid: string; emailSent: boolean };
    expect(body.emailSent).toBe(true);
    expect(store.users.get(body.uid)!.email).toBe('ze@exemplo.com');
    expect(store.memberships.get(body.uid)).toMatchObject({ role: 'communication_manager', status: 'approved' });
    const mail = sender.outbox.at(-1)!;
    expect(mail.to).toBe('ze@exemplo.com');
    expect(mail.subject).toBe('Seu acesso aos Comunicados do Chácara Conecta');
    expect(mail.html).toContain('https://auth.exemplo/reset?email=ze%40exemplo.com');
    expect(store.records.get(body.uid)).toMatchObject({ createdByInvite: true, previousRole: null });
  });

  it('não rebaixa Gestor geral', async () => {
    store.users.set('adm', { uid: 'adm', email: 'adm@x.com', name: 'A', disabled: false });
    store.memberships.set('adm', { role: 'community_admin', status: 'approved', displayName: 'A' });
    const r = await invite({ name: 'Adm', email: 'adm@x.com' });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { code: string }).code).toBe('is_admin');
    expect(store.memberships.get('adm')).toEqual({ role: 'community_admin', status: 'approved', displayName: 'A' });
  });

  it('morador aprovado: reaproveita a conta e o revoke devolve morador sem desativar', async () => {
    store.users.set('mor', { uid: 'mor', email: 'mor@x.com', name: 'M', disabled: false });
    store.memberships.set('mor', { role: 'resident', status: 'approved', displayName: 'Mor' });
    const r = await invite({ name: 'Mor Secretário', email: 'mor@x.com' });
    expect(((await r.json()) as { uid: string }).uid).toBe('mor');
    expect(store.users.size).toBe(1);
    expect(store.memberships.get('mor')!.role).toBe('communication_manager');
    expect((await revoke('mor')).status).toBe(200);
    expect(store.memberships.get('mor')).toMatchObject({ role: 'resident', status: 'approved' });
    expect(store.users.get('mor')!.disabled).toBe(false);
    expect(store.records.has('mor')).toBe(false);
  });

  it('conta criada pelo convite: revoke rejeita e desativa; novo convite reativa', async () => {
    const { uid } = (await (await invite({ name: 'Zé Silva', email: 'ze@x.com' })).json()) as { uid: string };
    expect((await revoke(uid)).status).toBe(200);
    expect(store.memberships.get(uid)!.status).toBe('rejected');
    expect(store.users.get(uid)!.disabled).toBe(true);
    const again = (await (await invite({ name: 'Zé Silva', email: 'ze@x.com' })).json()) as { uid: string };
    expect(again.uid).toBe(uid);
    expect(store.users.get(uid)!.disabled).toBe(false);
    expect(store.memberships.get(uid)).toMatchObject({ role: 'communication_manager', status: 'approved' });
    expect(store.records.get(uid)!.createdByInvite).toBe(true);
  });

  it('revoke de quem não foi convidado → 404', async () => {
    expect((await revoke('ninguem')).status).toBe(404);
  });

  it('sem envio configurado → 503', async () => {
    senderOn = null;
    const r = await invite({ name: 'Zé Silva', email: 'ze@x.com' });
    expect(r.status).toBe(503);
    expect(((await r.json()) as { code: string }).code).toBe('email_not_configured');
  });

  it('falha do provedor → 502 com o acesso já criado', async () => {
    sender.fail = true;
    const r = await invite({ name: 'Zé Silva', email: 'ze@x.com' });
    expect(r.status).toBe(502);
    expect(((await r.json()) as { code: string }).code).toBe('send_failed');
    expect([...store.memberships.values()][0]).toMatchObject({ role: 'communication_manager', status: 'approved' });
  });

  it('lista só os convidados', async () => {
    store.memberships.set('mor', { role: 'resident', status: 'approved', displayName: 'Mor' });
    await invite({ name: 'Zé Silva', email: 'ze@x.com' });
    const r = await list();
    const body = (await r.json()) as { managers: Array<{ name: string; email: string }> };
    expect(body.managers).toHaveLength(1);
    expect(body.managers[0]).toMatchObject({ name: 'Zé Silva', email: 'ze@x.com' });
  });
});

describe('v1.15 — ligação no servidor e regras', () => {
  const read = (rel: string) => readFileSync(join(__dirname, '..', '..', rel), 'utf8');

  it('registro communicationManagers é só do servidor', () => {
    const rules = read('firestore.rules');
    expect(rules).toMatch(/match \/communicationManagers\/\{uid\} \{\s*allow read, write: if false;\s*\}/);
  });

  it('server.ts registra as rotas com o Auth do Admin', () => {
    const srv = read('server.ts');
    expect(srv).toContain('registerCommunicationManagerRoutes(app');
    expect(srv).toContain('new FirestoreCommManagerStore(noticeDb, adminAuth)');
    expect(read('server/firebaseAdmin.ts')).toContain('export function getAdminAuth');
  });
});

describe('v1.15 — acesso do gestor de comunicados no app', () => {
  it('vê só o Mural de Comunicados e é levado ao painel', async () => {
    const { visibleAdminSectionIds, defaultAdminSection, shouldRedirectToAdmin } = await import('../domain/adminAccess');
    const { ROLE_LABELS, UserRole } = await import('../domain/models');
    expect(visibleAdminSectionIds(UserRole.COMMUNICATION_MANAGER)).toEqual(['communication']);
    expect(defaultAdminSection(UserRole.COMMUNICATION_MANAGER)).toBe('communication');
    expect(shouldRedirectToAdmin(UserRole.COMMUNICATION_MANAGER)).toBe(true);
    expect(visibleAdminSectionIds(UserRole.COMMUNITY_ADMIN)).toBe('all');
    expect(defaultAdminSection(UserRole.COMMUNITY_ADMIN)).toBe('dashboard');
    expect(shouldRedirectToAdmin(UserRole.RESIDENT)).toBe(false);
    expect(shouldRedirectToAdmin(UserRole.COMMUNITY_ADMIN)).toBe(false);
    expect(ROLE_LABELS[UserRole.COMMUNICATION_MANAGER]).toBe('Gestor de comunicados');
  });

  it('rota /admin, menu e app do morador usam os helpers', () => {
    const read = (rel: string) => readFileSync(join(__dirname, '..', '..', rel), 'utf8');
    const appSrc = read('src/App.tsx');
    expect(appSrc.slice(appSrc.indexOf('path="/admin"'), appSrc.indexOf('<AdminDashboard />'))).toContain(
      'UserRole.COMMUNICATION_MANAGER',
    );
    const dash = read('src/environments/AdminDashboard.tsx');
    expect(dash).toContain('visibleAdminSectionIds(activeRole)');
    expect(dash).toContain('defaultAdminSection(activeRole)');
    const resident = read('src/environments/ResidentApp.tsx');
    expect(resident).toContain('shouldRedirectToAdmin(activeRole)');
    expect(resident.slice(resident.indexOf('to="/admin"') - 600, resident.indexOf('to="/admin"'))).toContain(
      'UserRole.COMMUNICATION_MANAGER',
    );
  });
});

describe('v1.15 — cartão do Master', () => {
  it('Configurações › contas mostra o cartão só para quem gerencia moradores', () => {
    const dash = readFileSync(join(__dirname, '..', '..', 'src/environments/AdminDashboard.tsx'), 'utf8');
    expect(dash).toMatch(/canManageResidents && <CommunicationManagersCard tenantId=\{activeTenant\.tenantId\} \/>/);
  });
});
