/**
 * v1 — Cadastro público de food trucks (link sem login) + aprovação pelo Master.
 */
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { registerMenuUploadRoutes } from '../../server/menuUploads';
import { registerFoodLogoRoutes } from '../../server/imageUploads';
import { HttpError } from '../../server/tenantAuth';
import type { SignupStore } from '../../server/foodTruckSignup/store';
import {
  clientKeyFromIp,
  registerFoodTruckSignupRoutes,
  signupDir,
  sweepSignupFiles,
} from '../../server/foodTruckSignup/routes';
import { fitWithin } from '../services/imageResize';
import {
  isValidMenuPdfPath,
  validateFoodPartnerInput,
  type FoodPartnerUpsertInput,
  type FoodTruckSubmission,
} from '../domain/models';

const TENANT = 'chacara-das-nascentes';
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chacara-signup-'));
let baseUrl = '';
let server: ReturnType<express.Express['listen']>;

const fakeVerify = async (token: string) => {
  if (token === 'unverified') return { uid: 'u2', emailVerified: false, email: 'x@y.z' };
  if (token === 'master') return { uid: 'masterUid', emailVerified: true, email: 'parrillasbrasil@gmail.com' };
  throw new Error('Token inválido');
};
const authDeps = { projectId: 'test-project', databaseId: '(default)', verifyIdToken: fakeVerify };

class MemorySignupStore implements SignupStore {
  submissions = new Map<string, FoodTruckSubmission>();
  partners = new Map<string, Record<string, unknown>>();
  async create(_tenantId: string, s: FoodTruckSubmission) {
    this.submissions.set(s.submissionId, s);
  }
  async get(_tenantId: string, id: string) {
    return this.submissions.get(id) ?? null;
  }
  async listPendingFiles(_tenantId: string) {
    const files = new Set<string>();
    for (const s of this.submissions.values()) {
      if (s.status === 'pending') {
        files.add(s.logoFile);
        files.add(s.menuFile);
      }
    }
    return files;
  }
  async review(_tenantId: string, id: string, patch: Partial<FoodTruckSubmission>, partner?: Record<string, unknown>) {
    const cur = this.submissions.get(id);
    if (!cur) throw new HttpError(404, 'not_found', 'Cadastro não encontrado.');
    if (cur.status !== 'pending') throw new HttpError(409, 'already_reviewed', 'Cadastro já analisado.');
    this.submissions.set(id, { ...cur, ...patch });
    if (partner) this.partners.set(String(partner.partnerId), partner);
  }
}

const store = new MemorySignupStore();

async function startApp(
  getStore: () => SignupStore | null,
  limits?: { globalFilesPerHour?: number; globalBytesPerHour?: number },
) {
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  registerMenuUploadRoutes(app, authDeps);
  registerFoodLogoRoutes(app, authDeps);
  registerFoodTruckSignupRoutes(app, { ...authDeps, getStore, tenantId: TENANT, limits });
  const srv = await new Promise<ReturnType<express.Express['listen']>>((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s));
  });
  return { srv, url: `http://127.0.0.1:${(srv.address() as AddressInfo).port}` };
}

function uploadFile(url: string, kind: string, body: Buffer, type: string) {
  return fetch(`${url}/api/v1/public/foodtruck-signup/file?kind=${kind}`, {
    method: 'POST',
    headers: { 'Content-Type': type },
    body: new Uint8Array(body),
  });
}

function submit(url: string, input: Record<string, unknown>) {
  return fetch(`${url}/api/v1/public/foodtruck-signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
}

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');
const PNG = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n'), Buffer.alloc(32, 1)]);

beforeAll(async () => {
  process.env.UPLOADS_DIR = tmpDir;
  const started = await startApp(() => store);
  server = started.srv;
  baseUrl = started.url;
});

afterAll(() => {
  server?.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

describe('v1 — Cardápio também em imagem', () => {
  it('aceita cardápio em imagem no caminho de menus', () => {
    expect(isValidMenuPdfPath(`/uploads/menus/${TENANT}/fp-x-abc.jpg`)).toBe(true);
    expect(isValidMenuPdfPath(`/uploads/menus/${TENANT}/fp-x-abc.webp`)).toBe(true);
    expect(isValidMenuPdfPath(`/uploads/menus/${TENANT}/fp-x-abc.exe`)).toBe(false);
  });

  it('serve cardápio em imagem com content-type de imagem', async () => {
    const dir = path.join(tmpDir, 'menus', TENANT);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'fp-x-0123456789abcdef.png'), PNG);
    const r = await fetch(`${baseUrl}/uploads/menus/${TENANT}/fp-x-0123456789abcdef.png`);
    expect(r.status).toBe(200);
    expect(r.headers.get('content-type')).toContain('image/png');
    expect(r.headers.get('content-security-policy')).toContain('sandbox');
  });
});

async function sendValidFiles(url: string) {
  const logo = (await (await uploadFile(url, 'logo', PNG, 'image/png')).json()) as { file: string };
  const menu = (await (await uploadFile(url, 'menu', PDF, 'application/pdf')).json()) as { file: string };
  return { logoFile: logo.file, menuFile: menu.file };
}

describe('v1 — Cadastro público de food truck', () => {
  it('envia logo e cardápio e cria cadastro pendente', async () => {
    const files = await sendValidFiles(baseUrl);
    const r = await submit(baseUrl, { name: 'Burger do Zé', foodType: 'Hambúrguer artesanal', whatsapp: '(11) 98888-7777', ...files });
    expect(r.status).toBe(201);
    const all = [...store.submissions.values()];
    expect(all).toHaveLength(1);
    expect(all[0].status).toBe('pending');
    expect(all[0].whatsapp).toBe('11988887777');
    expect(all[0].logoUrl.startsWith(`/uploads/signups/${TENANT}/`)).toBe(true);
    expect(all[0].menuUrl.endsWith('.pdf')).toBe(true);
    const logo = await fetch(`${baseUrl}${all[0].logoUrl}`);
    expect(logo.status).toBe(200);
    expect(logo.headers.get('content-type')).toContain('image/png');
  });

  it('recusa logo em PDF e arquivos grandes demais', async () => {
    expect((await uploadFile(baseUrl, 'logo', PDF, 'application/pdf')).status).toBe(415);
    const bigPdf = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024 + 1)]);
    expect((await uploadFile(baseUrl, 'menu', bigPdf, 'application/pdf')).status).toBe(413);
    const bigPng = Buffer.concat([PNG, Buffer.alloc(2 * 1024 * 1024 + 1)]);
    expect((await uploadFile(baseUrl, 'logo', bigPng, 'image/png')).status).toBe(413);
    expect((await uploadFile(baseUrl, 'outro', PNG, 'image/png')).status).toBe(400);
  });

  it('recusa arquivo inexistente ou fora da pasta de cadastros', async () => {
    const files = await sendValidFiles(baseUrl);
    const bad1 = await submit(baseUrl, { name: 'X Truck', foodType: 'Hambúrguer', ...files, logoFile: '../../x.png' });
    expect(bad1.status).toBe(400);
    expect(((await bad1.json()) as { code: string }).code).toBe('invalid_file');
    const bad2 = await submit(baseUrl, { name: 'X Truck', foodType: 'Hambúrguer', ...files, menuFile: 'signup-0000000000aaaaaaaaaa.pdf' });
    expect(bad2.status).toBe(400);
  });

  it('exige tipo de comida digitado e valida WhatsApp', async () => {
    const files = await sendValidFiles(baseUrl);
    expect((await submit(baseUrl, { name: 'X Truck', category: 'other', ...files })).status).toBe(400);
    expect((await submit(baseUrl, { name: 'X Truck', foodType: 'Hambúrguer', whatsapp: 'abc', ...files })).status).toBe(400);
    expect((await submit(baseUrl, { name: 'X Truck', category: 'sushi', ...files })).status).toBe(400);
  });

  it('honeypot preenchido responde 201 sem gravar', async () => {
    const before = store.submissions.size;
    const files = await sendValidFiles(baseUrl);
    const r = await submit(baseUrl, { name: 'Robô', foodType: 'Hambúrguer', website: 'http://spam', ...files });
    expect(r.status).toBe(201);
    expect(store.submissions.size).toBe(before);
  });

  it('limita cadastros e arquivos por IP', async () => {
    const local = new MemorySignupStore();
    const { srv, url } = await startApp(() => local);
    try {
      const statuses: number[] = [];
      for (let i = 0; i < 21; i++) statuses.push((await uploadFile(url, 'logo', PNG, 'image/png')).status);
      expect(statuses.slice(0, 20).every((s) => s === 201)).toBe(true);
      expect(statuses[20]).toBe(429);
      const { srv: srv2, url: url2 } = await startApp(() => local);
      try {
        const logo = ((await (await uploadFile(url2, 'logo', PNG, 'image/png')).json()) as { file: string }).file;
        const menu = ((await (await uploadFile(url2, 'menu', PDF, 'application/pdf')).json()) as { file: string }).file;
        const subs: number[] = [];
        for (let i = 0; i < 6; i++) {
          subs.push((await submit(url2, { name: `Truck ${i}`, foodType: 'Hambúrguer', logoFile: logo, menuFile: menu })).status);
        }
        expect(subs.slice(0, 5)).toEqual([201, 201, 201, 201, 201]);
        expect(subs[5]).toBe(429);
      } finally {
        srv2.close();
      }
    } finally {
      srv.close();
    }
  });

  it('sem Service Account responde 503', async () => {
    const { srv, url } = await startApp(() => null);
    try {
      const r = await submit(url, { name: 'X Truck', foodType: 'Hambúrguer', logoFile: 'a.png', menuFile: 'b.pdf' });
      expect(r.status).toBe(503);
      expect(((await r.json()) as { code: string }).code).toBe('signup_unavailable');
    } finally {
      srv.close();
    }
  });
});

describe('v1 — Aprovação de cadastros pelo Master', () => {
  async function newPending(url: string, local: MemorySignupStore, name: string, foodType = 'Hambúrguer', extra: Record<string, unknown> = {}) {
    const files = await sendValidFiles(url);
    const r = await submit(url, { name, foodType, ...files, ...extra });
    expect(r.status).toBe(201);
    return [...local.submissions.values()].find((s) => s.name === name)!;
  }
  function review(url: string, id: string, action: 'approve' | 'reject', token?: string) {
    return fetch(`${url}/api/v1/foodtruck-submissions/${id}/${action}?tenantId=${TENANT}`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  }

  it('exige Master', async () => {
    const local = new MemorySignupStore();
    const { srv, url } = await startApp(() => local);
    try {
      const sub = await newPending(url, local, 'Truck Auth');
      expect((await review(url, sub.submissionId, 'approve')).status).toBe(401);
      expect((await review(url, sub.submissionId, 'approve', 'unverified')).status).toBe(403);
      expect(local.partners.size).toBe(0);
    } finally {
      srv.close();
    }
  });

  it('aprovar cria o food truck com logo e cardápio e não duplica', async () => {
    const local = new MemorySignupStore();
    const { srv, url } = await startApp(() => local);
    try {
      const sub = await newPending(url, local, 'Pastel da Vila', 'Pastel e caldo de cana', { whatsapp: '11 98888-7777' });
      const r = await review(url, sub.submissionId, 'approve', 'master');
      expect(r.status).toBe(200);
      const { partnerId } = (await r.json()) as { partnerId: string };
      const partner = local.partners.get(partnerId)!;
      expect(partner).toBeTruthy();
      expect(String(partner.coverImage)).toMatch(new RegExp(`^/uploads/food/${TENANT}/food-[a-f0-9]{20}\.png$`));
      expect(isValidMenuPdfPath(String(partner.menuPdfUrl))).toBe(true);
      expect(partner.description).toBe('Pastel e caldo de cana');
      expect(partner.category).toBe('food_truck');
      expect(partner.whatsapp).toBe('11988887777');
      expect(partner.status).toBe('active');
      expect(partner.ownerId).toBe('masterUid');
      expect(validateFoodPartnerInput(partner as unknown as FoodPartnerUpsertInput).valid).toBe(true);
      expect((await fetch(`${url}${partner.coverImage}`)).status).toBe(200);
      expect((await fetch(`${url}${partner.menuPdfUrl}`)).status).toBe(200);
      expect(local.submissions.get(sub.submissionId)!.status).toBe('approved');
      expect(local.submissions.get(sub.submissionId)!.partnerId).toBe(partnerId);

      const again = await review(url, sub.submissionId, 'approve', 'master');
      expect(again.status).toBe(409);
      expect(((await again.json()) as { code: string }).code).toBe('already_reviewed');
      expect(local.partners.size).toBe(1);
    } finally {
      srv.close();
    }
  });

  it('recusar marca como recusado e apaga os arquivos enviados', async () => {
    const local = new MemorySignupStore();
    const { srv, url } = await startApp(() => local);
    try {
      const sub = await newPending(url, local, 'Truck Recusado');
      const r = await review(url, sub.submissionId, 'reject', 'master');
      expect(r.status).toBe(200);
      expect(local.submissions.get(sub.submissionId)!.status).toBe('rejected');
      expect((await fetch(`${url}${sub.logoUrl}`)).status).toBe(404);
      expect(local.partners.size).toBe(0);
    } finally {
      srv.close();
    }
  });
});

describe('v1 — Correções da revisão final', () => {
  it('regras do Firestore aceitam cardápio em imagem no foodPartners', () => {
    const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf-8');
    expect(rules).toContain("data.menuPdfUrl.matches('^/uploads/menus/[a-zA-Z0-9_-]+/[a-zA-Z0-9_-]+[.](pdf|png|jpg|webp)$')");
    expect(rules).not.toContain("[a-zA-Z0-9_-]+[.]pdf$')");
  });

  it('o mesmo arquivo enviado duas vezes gera arquivos separados (recusar um não quebra o outro)', async () => {
    const local = new MemorySignupStore();
    const { srv, url } = await startApp(() => local);
    try {
      const a = ((await (await uploadFile(url, 'logo', PNG, 'image/png')).json()) as { file: string }).file;
      const b = ((await (await uploadFile(url, 'logo', PNG, 'image/png')).json()) as { file: string }).file;
      expect(a).not.toBe(b);
      const menu1 = ((await (await uploadFile(url, 'menu', PDF, 'application/pdf')).json()) as { file: string }).file;
      const menu2 = ((await (await uploadFile(url, 'menu', PDF, 'application/pdf')).json()) as { file: string }).file;
      await submit(url, { name: 'Dup Um', foodType: 'Hambúrguer', logoFile: a, menuFile: menu1 });
      await submit(url, { name: 'Dup Dois', foodType: 'Hambúrguer', logoFile: b, menuFile: menu2 });
      const [one, two] = [...local.submissions.values()];
      const rej = await fetch(`${url}/api/v1/foodtruck-submissions/${one.submissionId}/reject?tenantId=${TENANT}`, {
        method: 'POST',
        headers: { Authorization: 'Bearer master' },
      });
      expect(rej.status).toBe(200);
      const ok = await fetch(`${url}/api/v1/foodtruck-submissions/${two.submissionId}/approve?tenantId=${TENANT}`, {
        method: 'POST',
        headers: { Authorization: 'Bearer master' },
      });
      expect(ok.status).toBe(200);
    } finally {
      srv.close();
    }
  });

  it('limite global de arquivos por hora vale para todos os IPs', async () => {
    const local = new MemorySignupStore();
    const { srv, url } = await startApp(() => local, { globalFilesPerHour: 3 });
    try {
      const st: number[] = [];
      for (let i = 0; i < 4; i++) st.push((await uploadFile(url, 'logo', PNG, 'image/png')).status);
      expect(st).toEqual([201, 201, 201, 429]);
    } finally {
      srv.close();
    }
  });

  it('agrupa IPv6 por /64 e normaliza IPv4 mapeado', () => {
    expect(clientKeyFromIp('2001:db8:1:2:3:4:5:6')).toBe('2001:db8:1:2::/64');
    expect(clientKeyFromIp('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(clientKeyFromIp('::ffff:10.0.0.7')).toBe('10.0.0.7');
    expect(clientKeyFromIp('10.0.0.7')).toBe('10.0.0.7');
  });

  it('limpeza apaga só arquivos antigos que nenhum cadastro pendente usa', async () => {
    const local = new MemorySignupStore();
    const dir = signupDir(TENANT);
    fs.mkdirSync(dir, { recursive: true });
    const old = Date.now() / 1000 - 3 * 24 * 3600;
    const orphan = 'signup-aaaaaaaaaaaaaaaaaaaa.png';
    const used = 'signup-bbbbbbbbbbbbbbbbbbbb.png';
    const fresh = 'signup-cccccccccccccccccccc.png';
    for (const f of [orphan, used, fresh]) fs.writeFileSync(path.join(dir, f), PNG);
    fs.utimesSync(path.join(dir, orphan), old, old);
    fs.utimesSync(path.join(dir, used), old, old);
    local.submissions.set('fts-x', {
      submissionId: 'fts-x', tenantId: TENANT, name: 'Usado', category: 'food_truck', foodType: 'Hambúrguer', whatsapp: '',
      logoFile: used, menuFile: used, logoUrl: '', menuUrl: '', status: 'pending', createdAt: '',
    });
    const removed = await sweepSignupFiles(TENANT, local, 48 * 3600_000);
    expect(removed).toBe(1);
    expect(fs.existsSync(path.join(dir, orphan))).toBe(false);
    expect(fs.existsSync(path.join(dir, used))).toBe(true);
    expect(fs.existsSync(path.join(dir, fresh))).toBe(true);
  });

  it('tipo de comida curto ainda gera descrição válida', async () => {
    const local = new MemorySignupStore();
    const { srv, url } = await startApp(() => local);
    try {
      const files = await sendValidFiles(url);
      expect((await submit(url, { name: 'Açaí da Praça', foodType: 'Açaí', ...files })).status).toBe(201);
      const sub = [...local.submissions.values()][0];
      const r = await fetch(`${url}/api/v1/foodtruck-submissions/${sub.submissionId}/approve?tenantId=${TENANT}`, {
        method: 'POST',
        headers: { Authorization: 'Bearer master' },
      });
      const { partnerId } = (await r.json()) as { partnerId: string };
      const partner = local.partners.get(partnerId)!;
      expect(String(partner.description).length).toBeGreaterThanOrEqual(5);
      expect(String(partner.description)).toContain('Açaí');
      expect(validateFoodPartnerInput(partner as unknown as FoodPartnerUpsertInput).valid).toBe(true);
    } finally {
      srv.close();
    }
  });

  it('reduz foto grande do celular mantendo a proporção', () => {
    expect(fitWithin(4000, 3000, 2000)).toEqual({ width: 2000, height: 1500 });
    expect(fitWithin(3000, 4000, 2000)).toEqual({ width: 1500, height: 2000 });
    expect(fitWithin(800, 600, 2000)).toEqual({ width: 800, height: 600 });
  });
});
