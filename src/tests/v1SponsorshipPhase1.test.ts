/**
 * Gestão de Patrocínios — Fase 1: convites, cadastro externo, análise, publicação e segurança.
 */
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { HttpError } from '../../server/tenantAuth';
import { hashInviteToken, inviteDir, registerSponsorshipRoutes } from '../../server/sponsorship/routes';
import type { SponsorInviteRecord, SponsorPublicDoc, SponsorshipSettings, SponsorshipStore } from '../../server/sponsorship/store';
import { DEFAULT_SETTINGS } from '../../server/sponsorship/store';
import {
  buildSponsorPublicFields,
  emptySignupData,
  isValidCnpj,
  isValidCpf,
  parseVideoUrl,
  validateSignupData,
  type SponsorCategory,
  type SponsorHistoryEntry,
  type SponsorInviteStatus,
  type SponsorPrivateRecord,
  type SponsorSignupData,
} from '../../shared/sponsorship';

const TENANT = 'chacara-das-nascentes';
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chacara-sponsorship-'));

const fakeVerify = async (token: string) => {
  if (token === 'master') return { uid: 'masterUid', emailVerified: true, email: 'parrillasbrasil@gmail.com' };
  if (token === 'gestor') return { uid: 'gestorUid', emailVerified: true, email: 'gestor@x.com' };
  throw new Error('Token inválido');
};

class MemoryStore implements SponsorshipStore {
  settings: SponsorshipSettings = { ...DEFAULT_SETTINGS };
  categories = new Map<string, SponsorCategory>();
  invites = new Map<string, SponsorInviteRecord>();
  publicDocs = new Map<string, SponsorPublicDoc>();
  privateDocs = new Map<string, SponsorPrivateRecord>();
  history: SponsorHistoryEntry[] = [];
  async getSettings() { return this.settings; }
  async saveSettings(_t: string, s: SponsorshipSettings) { this.settings = s; }
  async listCategories() { return [...this.categories.values()]; }
  async getCategory(_t: string, id: string) { return this.categories.get(id) ?? null; }
  async saveCategory(_t: string, c: SponsorCategory) { this.categories.set(c.categoryId, c); }
  async listInvites() { return [...this.invites.values()]; }
  async getInvite(_t: string, id: string) { return this.invites.get(id) ?? null; }
  async findInviteByTokenHash(_t: string, hash: string) {
    return [...this.invites.values()].find((i) => i.tokenHash === hash) ?? null;
  }
  async createInvite(_t: string, rec: SponsorInviteRecord) { this.invites.set(rec.inviteId, rec); }
  async updateInvite(_t: string, id: string, patch: Partial<SponsorInviteRecord>, allowed: SponsorInviteStatus[]) {
    const cur = this.invites.get(id);
    if (!cur) throw new HttpError(404, 'not_found', 'Convite não encontrado.');
    if (!allowed.includes(cur.status)) throw new HttpError(409, 'invalid_status', 'Situação mudou.');
    const next = { ...cur, ...patch };
    this.invites.set(id, next);
    return next;
  }
  async listSponsors() { return { publicDocs: [...this.publicDocs.values()], privateDocs: [...this.privateDocs.values()] }; }
  async getSponsor(_t: string, id: string) {
    return { publicDoc: this.publicDocs.get(id) ?? null, privateDoc: this.privateDocs.get(id) ?? null };
  }
  async createSponsor(
    _t: string, pub: SponsorPublicDoc, priv: SponsorPrivateRecord, h: SponsorHistoryEntry,
    invite?: { id: string; patch: Partial<SponsorInviteRecord>; allowed: SponsorInviteStatus[] },
  ) {
    if (invite) await this.updateInvite(_t, invite.id, invite.patch, invite.allowed);
    if (this.publicDocs.has(pub.sponsorId)) throw new Error('exists');
    this.publicDocs.set(pub.sponsorId, pub);
    this.privateDocs.set(pub.sponsorId, priv);
    this.history.push(h);
  }
  async updateSponsor(_t: string, id: string, pubPatch: Record<string, unknown> | null, priv: SponsorPrivateRecord | null, h: SponsorHistoryEntry[]) {
    if (pubPatch) this.publicDocs.set(id, { ...this.publicDocs.get(id)!, ...pubPatch });
    if (priv) this.privateDocs.set(id, priv);
    this.history.push(...h);
  }
  async addHistory(_t: string, e: SponsorHistoryEntry) { this.history.push(e); }
  async listHistory(_t: string, sponsorId: string) { return this.history.filter((h) => h.sponsorId === sponsorId); }
}

let store = new MemoryStore();
let clock = Date.parse('2026-12-12T12:00:00Z');
const sentEmails: Array<{ to: string; subject: string; text: string }> = [];
let baseUrl = '';
let server: ReturnType<express.Express['listen']>;

beforeAll(async () => {
  process.env.UPLOADS_DIR = tmpDir;
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  registerSponsorshipRoutes(app, {
    projectId: 'test-project',
    databaseId: '(default)',
    verifyIdToken: fakeVerify,
    getStore: () => store,
    getSender: () => ({ send: async (m) => { sentEmails.push(m); } }),
    tenantId: TENANT,
    appUrl: 'https://chacaraconecta.com.br',
    defaultNotifyEmail: 'parrillasbrasil@gmail.com',
    limits: { publicPerHour: 10_000, filesPerHour: 10_000, failedTokensPerHour: 10_000 },
    now: () => clock,
  });
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server?.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

beforeEach(() => {
  store = new MemoryStore();
  clock = Date.parse('2026-12-12T12:00:00Z');
  sentEmails.length = 0;
});

function adminCall(method: string, route: string, body?: unknown, token = 'master') {
  return fetch(`${baseUrl}/api/v1/sponsorship${route}${route.includes('?') ? '&' : '?'}tenantId=${TENANT}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function publicCall(method: string, route: string, token: string, body?: unknown, contentType = 'application/json') {
  return fetch(`${baseUrl}/api/v1/public/sponsor-invite${route}`, {
    method,
    headers: { 'X-Invite-Token': token, 'Content-Type': contentType },
    body: body === undefined ? undefined : body instanceof Uint8Array ? (body as unknown as BodyInit) : JSON.stringify(body),
  });
}

const PNG = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n'), Buffer.alloc(64, 7)]);

async function seedAndInvite(companyName = 'Padaria Nascente') {
  await adminCall('POST', '/categories/seed', { year: 2027 });
  const resp = await adminCall('POST', '/invites', { companyName, categoryId: 'oficial-2027', validityDays: 15 });
  const json = (await resp.json()) as { link: string; invite: { inviteId: string } };
  const token = json.link.split('#c=')[1];
  return { token, inviteId: json.invite.inviteId, link: json.link };
}

function completeData(logo: string): SponsorSignupData {
  const d = emptySignupData();
  d.company = {
    ...d.company,
    legalName: 'Padaria Nascente LTDA', tradeName: 'Padaria Nascente', documentType: 'cnpj', document: '11.222.333/0001-81',
    segment: 'Alimentação', street: 'Rua das Flores', number: '100', district: 'Lomba do Pinheiro', city: 'Porto Alegre',
    state: 'RS', zip: '91550-000', description: 'Padaria artesanal do bairro com pães de fermentação natural.',
    productsServices: 'Pães, bolos e cafés',
  };
  d.contacts = { ...d.contacts, whatsapp: '(51) 99999-1234', email: 'contato@padaria.com.br', instagram: '@padaria' };
  d.representative = { fullName: 'Maria da Silva', cpf: '529.982.247-25', role: 'Sócia', phone: '51999991234', email: 'maria@padaria.com.br' };
  d.visual = { ...d.visual, logo, videoUrls: ['https://youtu.be/dQw4w9WgXcQ'] };
  d.benefit = { ...d.benefit, participates: true, title: '10% em pães', description: 'Desconto para moradores do bairro.', discountType: 'percent', discountValue: '10' };
  return d;
}

async function submitFull(token: string) {
  const up = await publicCall('POST', '/file?kind=image', token, new Uint8Array(PNG), 'image/png');
  expect(up.status).toBe(201);
  const { file } = (await up.json()) as { file: string };
  const r = await publicCall('POST', '/submit', token, { data: completeData(file), privacyAccepted: true });
  expect(r.status).toBe(201);
  return file;
}

describe('Validações', () => {
  it('valida CPF e CNPJ (numérico e alfanumérico)', () => {
    expect(isValidCpf('529.982.247-25')).toBe(true);
    expect(isValidCpf('111.111.111-11')).toBe(false);
    expect(isValidCnpj('11.222.333/0001-81')).toBe(true);
    expect(isValidCnpj('11.222.333/0001-82')).toBe(false);
    expect(isValidCnpj('12.ABC.345/01DE-35')).toBe(true);
  });

  it('aceita só YouTube e Vimeo em https', () => {
    expect(parseVideoUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')?.provider).toBe('youtube');
    expect(parseVideoUrl('https://vimeo.com/123456789')?.provider).toBe('vimeo');
    expect(parseVideoUrl('http://youtu.be/dQw4w9WgXcQ')).toBeNull();
    expect(parseVideoUrl('https://evil.com/watch?v=dQw4w9WgXcQ')).toBeNull();
  });

  it('exige os campos obrigatórios só no envio', () => {
    expect(validateSignupData(emptySignupData(), 'draft').valid).toBe(true);
    expect(validateSignupData(emptySignupData(), 'submit').valid).toBe(false);
    expect(validateSignupData(completeData('sps-aaaaaaaaaaaaaaaaaaaaaaaa.png'), 'submit').errors).toEqual([]);
  });

  it('a vitrine nunca recebe dados privados', () => {
    const fields = buildSponsorPublicFields(completeData('/uploads/x.png'), null) as unknown as Record<string, unknown>;
    const json = JSON.stringify(fields);
    expect(json).not.toContain('529.982.247-25');
    expect(json).not.toContain('11.222.333');
    expect(json).not.toContain('Maria da Silva');
    expect(json).not.toContain('Rua das Flores');
  });
});

describe('Acesso restrito ao super admin', () => {
  it('nega sem token, com token inválido e para gestor geral', async () => {
    const none = await fetch(`${baseUrl}/api/v1/sponsorship/overview?tenantId=${TENANT}`);
    expect(none.status).toBe(401);
    expect((await adminCall('GET', '/overview', undefined, 'invalido')).status).toBe(401);
  });

  it('nega gestor geral (community_admin) mesmo com vínculo aprovado', async () => {
    const realFetch = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith('https://firestore.googleapis.com/')) {
        if (url.includes('/admins/')) return new Response('{}', { status: 404 });
        return new Response(
          JSON.stringify({ fields: { status: { stringValue: 'approved' }, role: { stringValue: 'community_admin' } } }),
          { status: 200 },
        );
      }
      return realFetch(input, init);
    }) as typeof fetch;
    try {
      const gestor = await adminCall('GET', '/sponsors', undefined, 'gestor');
      expect(gestor.status).toBe(403);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe('Convites', () => {
  it('gera link com token que não fica salvo no banco', async () => {
    const { token, inviteId, link } = await seedAndInvite();
    expect(link).toMatch(/^https:\/\/chacaraconecta\.com\.br\/patrocinadores\/cadastro#c=[A-Za-z0-9_-]{43}$/);
    const rec = store.invites.get(inviteId)!;
    expect(JSON.stringify(rec)).not.toContain(token);
    expect(rec.tokenHash).toBe(hashInviteToken(token));
    const list = (await (await adminCall('GET', '/invites')).json()) as { invites: Array<Record<string, unknown>> };
    expect(JSON.stringify(list)).not.toContain(rec.tokenHash);
  });

  it('responde igual para token inexistente, expirado e revogado', async () => {
    const a = await seedAndInvite('Empresa A');
    const b = await seedAndInvite('Empresa B');
    const fake = 'x'.repeat(43);
    const r1 = await publicCall('POST', '/open', fake);
    await adminCall('POST', `/invites/${a.inviteId}/revoke`);
    const r2 = await publicCall('POST', '/open', a.token);
    clock += 16 * 24 * 3600_000;
    const r3 = await publicCall('POST', '/open', b.token);
    const bodies = await Promise.all([r1, r2, r3].map((r) => r.json()));
    expect([r1.status, r2.status, r3.status]).toEqual([404, 404, 404]);
    expect(new Set(bodies.map((b) => JSON.stringify(b))).size).toBe(1);
  });

  it('salva rascunho, envia, notifica e bloqueia edição', async () => {
    const { token, inviteId } = await seedAndInvite();
    const open = (await (await publicCall('POST', '/open', token)).json()) as { canEdit: boolean; privacyNotice: string };
    expect(open.canEdit).toBe(true);
    expect(open.privacyNotice).toContain('AMBCN');
    const draft = emptySignupData();
    draft.company.tradeName = 'Padaria Nascente';
    draft.visual.logo = 'sps-ffffffffffffffffffffffff.png'; // arquivo que não é deste convite
    expect((await publicCall('PUT', '/draft', token, { data: draft })).status).toBe(200);
    expect(store.invites.get(inviteId)!.draft!.company.tradeName).toBe('Padaria Nascente');
    expect(store.invites.get(inviteId)!.draft!.visual.logo).toBe('');

    const noPrivacy = await publicCall('POST', '/submit', token, { data: completeData('') });
    expect(noPrivacy.status).toBe(400);
    await submitFull(token);
    expect(store.invites.get(inviteId)!.status).toBe('submitted');
    await new Promise((r) => setTimeout(r, 20));
    expect(sentEmails).toHaveLength(1);
    expect(sentEmails[0].text).not.toContain('529.982.247-25');
    const after = (await (await publicCall('POST', '/open', token)).json()) as { canEdit: boolean; draft: unknown };
    expect(after.canEdit).toBe(false);
    expect(after.draft).toBeNull();
    expect((await publicCall('PUT', '/draft', token, { data: draft })).status).toBe(409);
  });

  it('rejeita arquivo que não é imagem', async () => {
    const { token } = await seedAndInvite();
    const bad = await publicCall('POST', '/file?kind=image', token, new Uint8Array(Buffer.from('<script>x</script>')), 'image/png');
    expect(bad.status).toBe(415);
  });

  it('pedido de correção reabre o mesmo link', async () => {
    const { token, inviteId } = await seedAndInvite();
    await submitFull(token);
    const r = await adminCall('POST', `/invites/${inviteId}/request-correction`, { message: 'Envie o logo em fundo transparente.' });
    expect(r.status).toBe(200);
    const open = (await (await publicCall('POST', '/open', token)).json()) as { canEdit: boolean; correctionMessage: string };
    expect(open.canEdit).toBe(true);
    expect(open.correctionMessage).toContain('transparente');
  });
});

describe('Aprovação e vitrine', () => {
  it('aprova sem publicar, separa dados privados e copia o logo para a pasta pública', async () => {
    const { token, inviteId } = await seedAndInvite();
    const file = await submitFull(token);
    const r = await adminCall('POST', `/invites/${inviteId}/approve`, {});
    expect(r.status).toBe(200);
    const { sponsorId } = (await r.json()) as { sponsorId: string };
    const pub = store.publicDocs.get(sponsorId)!;
    expect(pub.status).toBe('inactive');
    expect(pub.tier).toBe('official');
    expect(String(pub.logoUrl)).toMatch(new RegExp(`^/uploads/sponsors/${TENANT}/sponsor-[a-f0-9]{20}\\.png$`));
    expect(pub.residentBenefit).toBe('');
    expect(JSON.stringify(pub)).not.toContain('529.982.247-25');
    const priv = store.privateDocs.get(sponsorId)!;
    expect(priv.representative.cpf).toBe('529.982.247-25');
    expect(priv.contracting.categoryId).toBe('oficial-2027');
    expect(fs.existsSync(path.join(inviteDir(TENANT, inviteId), file))).toBe(true);
    expect((await adminCall('POST', `/invites/${inviteId}/approve`, {})).status).toBe(409);

    const pubResp = await adminCall('POST', `/sponsors/${sponsorId}/publish`, { validFrom: '2027-01-01', validUntil: '2027-12-31' });
    expect(pubResp.status).toBe(200);
    expect(store.publicDocs.get(sponsorId)!.status).toBe('active');
    expect(store.history.map((h) => h.type)).toEqual(['created', 'published']);
  });

  it('respeita o limite de cotas da categoria', async () => {
    await adminCall('POST', '/categories/seed', { year: 2027 });
    const ids: string[] = [];
    for (let i = 0; i < 2; i++) {
      const resp = await adminCall('POST', '/invites', { companyName: `Empresa ${i}`, categoryId: 'master-2027' });
      const json = (await resp.json()) as { link: string; invite: { inviteId: string } };
      await submitFull(json.link.split('#c=')[1]);
      ids.push(json.invite.inviteId);
    }
    expect((await adminCall('POST', `/invites/${ids[0]}/approve`, {})).status).toBe(200);
    const second = await adminCall('POST', `/invites/${ids[1]}/approve`, {});
    expect(second.status).toBe(409);
    const ov = (await (await adminCall('GET', '/overview')).json()) as { overview: { slotsTotal: number; slotsUsed: number; pendingReview: number } };
    expect(ov.overview).toMatchObject({ slotsTotal: 7, slotsUsed: 1, pendingReview: 1 });
  });

  it('edição pelo admin registra histórico por seção e preserva o tier de patrocinador antigo', async () => {
    store.publicDocs.set('sp-antigo', {
      sponsorId: 'sp-antigo', tenantId: TENANT, companyName: 'Antigo Master', tier: 'master', category: 'Patrocinador Master',
      description: 'Patrocinador existente antes do módulo.', status: 'active', logoUrl: 'data:image/png;base64,AAA',
    });
    const detail = (await (await adminCall('GET', '/sponsors/sp-antigo')).json()) as { record: SponsorPrivateRecord };
    expect(detail.record.company.tradeName).toBe('Antigo Master');
    const profile = { ...detail.record, contacts: { ...detail.record.contacts, whatsapp: '51988887777' } };
    const r = await adminCall('PUT', '/sponsors/sp-antigo', { profile, contracting: detail.record.contracting });
    expect(r.status).toBe(200);
    const pub = store.publicDocs.get('sp-antigo')!;
    expect(pub.tier).toBe('master');
    expect(pub.whatsapp).toBe('51988887777');
    expect(pub.logoUrl).toBe('data:image/png;base64,AAA');
    expect(store.history.some((h) => h.summary.includes('Contatos'))).toBe(true);
    const bad = await adminCall('PUT', '/sponsors/sp-antigo', {
      profile: { ...profile, visual: { ...profile.visual, logo: 'javascript:alert(1)' } },
      contracting: detail.record.contracting,
    });
    expect(bad.status).toBe(400);
  });
});

describe('Regras do Firestore', () => {
  const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf-8');
  it('fecha as coleções privadas do módulo ao app', () => {
    for (const col of ['sponsorsPrivate', 'sponsorHistory', 'sponsorCategories', 'sponsorInvites', 'sponsorshipSettings']) {
      const at = rules.indexOf(`match /${col}/{`);
      expect(at).toBeGreaterThan(0);
      const body = rules.slice(at, rules.indexOf('}', rules.indexOf('{', at + `match /${col}/{`.length + 1)) + 1);
      expect(body.replace(/\s+/g, ' ')).toContain('allow read, write: if false;');
      expect(body).not.toMatch(/allow (get|list|create|update|delete)/);
    }
  });
  it('aceita na vitrine só os campos públicos novos', () => {
    for (const key of ['categoryId', 'productsServices', 'facebook', 'galleryUrls', 'videoUrls']) {
      expect(rules).toContain(`'${key}'`);
    }
    const sponsorBlock = rules.slice(rules.indexOf('function isValidSponsor('), rules.indexOf('function isValidSponsorCampaign('));
    for (const forbidden of ['representative', 'cpf', 'contracting', 'internalNotes', 'legalName']) {
      expect(sponsorBlock).not.toContain(forbidden);
    }
  });
});
