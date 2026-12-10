/**
 * v1.4.4 — Envio de logotipo e imagem promocional dos patrocinadores
 * Servidor Express real em porta efêmera + perfis de imagem do navegador.
 */
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../services/firebase', () => ({ auth: { currentUser: null } }));

import {
  EVENT_MANAGER_ROLES,
  registerEventCoverRoutes,
  registerSponsorImageRoutes,
  SPONSOR_IMAGE_KIND,
} from '../../server/imageUploads';
import {
  computeCoverTargetSize,
  IMAGE_PROFILES,
  uploadManagedImage,
  validateImageFile,
} from '../services/imageUpload';

const root = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chacara-sponsor-images-'));
let baseUrl = '';
let server: ReturnType<express.Express['listen']>;

const fakeVerify = async (token: string) => {
  if (token === 'master') return { uid: 'masterUid', emailVerified: true, email: 'parrillasbrasil@gmail.com' };
  if (token === 'unverified') return { uid: 'u2', emailVerified: false, email: 'x@y.z' };
  throw new Error('Token inválido');
};

const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 7)]);
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 8)]);

beforeAll(async () => {
  process.env.UPLOADS_DIR = tmpDir;
  const app = express();
  const deps = { projectId: 'test-project', databaseId: '(default)', verifyIdToken: fakeVerify };
  registerEventCoverRoutes(app, deps);
  registerSponsorImageRoutes(app, deps);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server?.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function upload(body: Buffer, token?: string, type = 'image/png') {
  return fetch(`${baseUrl}/api/v1/uploads/sponsor-image?tenantId=chacara-das-nascentes`, {
    method: 'POST',
    headers: { 'Content-Type': type, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: new Uint8Array(body),
  });
}

describe('Servidor — POST /api/v1/uploads/sponsor-image', () => {
  it('recusa envio sem login, com e-mail não verificado e arquivo falso', async () => {
    expect((await upload(PNG)).status).toBe(401);
    expect((await upload(PNG, 'unverified')).status).toBe(403);
    expect((await upload(Buffer.from('<svg onload=alert(1)>não é imagem</svg>'), 'master')).status).toBe(415);
  });

  it('salva logotipo PNG (transparência preservada) e banner JPG com URL curta', async () => {
    for (const [buf, type, ext] of [
      [PNG, 'image/png', 'png'],
      [JPEG, 'image/jpeg', 'jpg'],
    ] as const) {
      const resp = await upload(buf, 'master', type);
      expect(resp.status).toBe(201);
      const { url } = (await resp.json()) as { url: string };
      expect(url).toMatch(new RegExp(`^/uploads/sponsors/chacara-das-nascentes/sponsor-[a-f0-9]{20}\\.${ext}$`));
      expect(url.length).toBeLessThan(200); // nada de base64 no Firestore
      const get = await fetch(`${baseUrl}${url}`);
      expect(get.status).toBe(200);
      expect(get.headers.get('content-type')).toContain(type);
      expect(Buffer.from(await get.arrayBuffer()).equals(buf)).toBe(true);
    }
  });

  it('pastas de eventos e patrocinadores são separadas', async () => {
    const { url } = (await (await upload(PNG, 'master')).json()) as { url: string };
    const file = url.split('/').pop()!;
    expect((await fetch(`${baseUrl}/uploads/events/chacara-das-nascentes/${file}`)).status).toBe(404);
    expect(fs.existsSync(path.join(tmpDir, 'sponsors', 'chacara-das-nascentes', file))).toBe(true);
  });

  it('bloqueia path traversal e nomes fora do padrão', async () => {
    expect((await fetch(`${baseUrl}/uploads/sponsors/chacara-das-nascentes/..%2F..%2Fsecret.png`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/uploads/sponsors/chacara-das-nascentes/logo.svg`)).status).toBe(404);
  });

  it('mesmas permissões das regras Firestore para patrocinadores (isEventManager)', () => {
    expect(SPONSOR_IMAGE_KIND.roles).toBe(EVENT_MANAGER_ROLES);
    const rules = read('firestore.rules');
    const sponsors = rules.slice(rules.indexOf('match /sponsors/{sponsorId}'));
    expect(sponsors.slice(0, 1500)).toContain('isEventManager(tenantId)');
    expect(read('server.ts')).toContain('registerSponsorImageRoutes(app, {');
  });
});

describe('Navegador — perfis de imagem dos patrocinadores', () => {
  it('logotipo sai em PNG (transparência) e aceita SVG; banner sai em JPEG', () => {
    expect(IMAGE_PROFILES.sponsorLogo.output).toBe('image/png');
    expect(IMAGE_PROFILES.sponsorLogo.route).toBe('sponsor-image');
    expect(validateImageFile({ type: 'image/svg+xml', size: 900 }, IMAGE_PROFILES.sponsorLogo)).toBeNull();
    expect(IMAGE_PROFILES.sponsorBanner.output).toBe('image/jpeg');
    expect(validateImageFile({ type: 'image/svg+xml', size: 900 }, IMAGE_PROFILES.sponsorBanner)).toContain(
      'JPG, PNG ou WebP',
    );
  });

  it('reduz logotipos para no máximo 800 px e banners para 1600 px', () => {
    const logo = IMAGE_PROFILES.sponsorLogo;
    expect(computeCoverTargetSize(3000, 1500, logo.maxWidth, logo.maxHeight)).toEqual({ width: 800, height: 400 });
    const banner = IMAGE_PROFILES.sponsorBanner;
    expect(computeCoverTargetSize(4000, 2250, banner.maxWidth, banner.maxHeight)).toEqual({ width: 1600, height: 900 });
  });

  it('recusa HEIC, arquivo vazio e acima de 15 MB com mensagem em português', () => {
    const p = IMAGE_PROFILES.sponsorBanner;
    expect(validateImageFile({ type: 'image/heic', size: 10 }, p)).toContain('iPhone');
    expect(validateImageFile({ type: 'image/png', size: 0 }, p)).toContain('vazio');
    expect(validateImageFile({ type: 'image/png', size: 16 * 1024 * 1024 }, p)).toContain('15 MB');
  });

  it('sem sessão, o envio é recusado antes de chamar o servidor', async () => {
    const file = new File([new Uint8Array(PNG)], 'logo.png', { type: 'image/png' });
    await expect(uploadManagedImage('sponsorLogo', 'chacara-das-nascentes', file)).rejects.toThrow(
      'Sua sessão expirou',
    );
  });

  it('tela de patrocinadores envia ao servidor (sem base64 no Firestore)', () => {
    const src = read('src/components/admin/AdminSponsorsManager.tsx');
    expect(src).toContain("mode === 'logo' ? 'sponsorLogo' : 'sponsorBanner'");
    expect(src).not.toContain('compressSponsorImageFile');
    expect(src).not.toContain('toDataURL');
    expect(read('src/services/sponsorService.ts')).not.toContain('toDataURL');
  });
});
