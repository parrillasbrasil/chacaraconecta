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
import { HttpError } from '../../server/tenantAuth';
import type { SignupStore } from '../../server/foodTruckSignup/store';
import { registerFoodTruckSignupRoutes } from '../../server/foodTruckSignup/routes';
import { isValidMenuPdfPath, type FoodTruckSubmission } from '../domain/models';

const TENANT = 'chacara-das-nascentes';
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chacara-signup-'));
let baseUrl = '';
let server: ReturnType<express.Express['listen']>;

const fakeVerify = async (token: string) => {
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
  async review(_tenantId: string, id: string, patch: Partial<FoodTruckSubmission>, partner?: Record<string, unknown>) {
    const cur = this.submissions.get(id);
    if (!cur) throw new HttpError(404, 'not_found', 'Cadastro não encontrado.');
    if (cur.status !== 'pending') throw new HttpError(409, 'already_reviewed', 'Cadastro já analisado.');
    this.submissions.set(id, { ...cur, ...patch });
    if (partner) this.partners.set(String(partner.partnerId), partner);
  }
}

const store = new MemorySignupStore();

async function startApp(getStore: () => SignupStore | null) {
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  registerMenuUploadRoutes(app, authDeps);
  registerFoodTruckSignupRoutes(app, { ...authDeps, getStore, tenantId: TENANT });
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
    const r = await submit(baseUrl, { name: 'Burger do Zé', category: 'burger', whatsapp: '(11) 98888-7777', ...files });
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
    const bad1 = await submit(baseUrl, { name: 'X Truck', category: 'burger', ...files, logoFile: '../../x.png' });
    expect(bad1.status).toBe(400);
    expect(((await bad1.json()) as { code: string }).code).toBe('invalid_file');
    const bad2 = await submit(baseUrl, { name: 'X Truck', category: 'burger', ...files, menuFile: 'signup-0000000000aaaaaaaaaa.pdf' });
    expect(bad2.status).toBe(400);
  });

  it('valida tipo "Outro" e WhatsApp', async () => {
    const files = await sendValidFiles(baseUrl);
    expect((await submit(baseUrl, { name: 'X Truck', category: 'other', ...files })).status).toBe(400);
    expect((await submit(baseUrl, { name: 'X Truck', category: 'burger', whatsapp: 'abc', ...files })).status).toBe(400);
    expect((await submit(baseUrl, { name: 'X Truck', category: 'sushi', ...files })).status).toBe(400);
  });

  it('honeypot preenchido responde 201 sem gravar', async () => {
    const before = store.submissions.size;
    const files = await sendValidFiles(baseUrl);
    const r = await submit(baseUrl, { name: 'Robô', category: 'burger', website: 'http://spam', ...files });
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
          subs.push((await submit(url2, { name: `Truck ${i}`, category: 'burger', logoFile: logo, menuFile: menu })).status);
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
      const r = await submit(url, { name: 'X Truck', category: 'burger', logoFile: 'a.png', menuFile: 'b.pdf' });
      expect(r.status).toBe(503);
      expect(((await r.json()) as { code: string }).code).toBe('signup_unavailable');
    } finally {
      srv.close();
    }
  });
});
