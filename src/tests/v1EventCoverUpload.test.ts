/**
 * v1.4.3 — Envio da imagem do card (capa) dos eventos
 * Servidor Express real em porta efêmera + validações do navegador.
 */
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../services/firebase', () => ({ auth: { currentUser: null } }));

import {
  EVENT_MANAGER_ROLES as EVENT_COVER_ROLES,
  MANAGED_IMAGE_MAX_BYTES as EVENT_COVER_MAX_BYTES,
  registerEventCoverRoutes,
} from '../../server/imageUploads';
import {
  computeCoverTargetSize,
  IMAGE_MAX_UPLOAD_BYTES as EVENT_COVER_MAX_UPLOAD_BYTES,
  IMAGE_PROFILES,
  uploadEventCoverImage,
  validateImageFile,
} from '../services/imageUpload';

const validateEventCoverFile = (f: { type: string; size: number; name?: string }) =>
  validateImageFile(f, IMAGE_PROFILES.eventCover);

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chacara-event-covers-'));
let baseUrl = '';
let server: ReturnType<express.Express['listen']>;

const fakeVerify = async (token: string) => {
  if (token === 'master') return { uid: 'masterUid', emailVerified: true, email: 'parrillasbrasil@gmail.com' };
  if (token === 'unverified') return { uid: 'u2', emailVerified: false, email: 'x@y.z' };
  throw new Error('Token inválido');
};

// JPEG / PNG / WebP mínimos (apenas a assinatura binária importa para o servidor)
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 1)]);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(64, 2)]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(64, 3)]);

beforeAll(async () => {
  process.env.UPLOADS_DIR = tmpDir;
  const app = express();
  registerEventCoverRoutes(app, {
    projectId: 'test-project',
    databaseId: '(default)',
    verifyIdToken: fakeVerify,
  });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server?.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function upload(body: Buffer, token?: string, type = 'image/jpeg', tenantId = 'chacara-das-nascentes') {
  return fetch(`${baseUrl}/api/v1/uploads/event-cover?tenantId=${tenantId}`, {
    method: 'POST',
    headers: { 'Content-Type': type, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: new Uint8Array(body),
  });
}

describe('Servidor — POST /api/v1/uploads/event-cover', () => {
  it('recusa envio sem login e com e-mail não verificado', async () => {
    expect((await upload(JPEG)).status).toBe(401);
    expect((await upload(JPEG, 'unverified')).status).toBe(403);
  });

  it('recusa arquivo que não é imagem, mesmo com Content-Type de imagem', async () => {
    const resp = await upload(Buffer.from('<script>alert(1)</script> nada de imagem aqui'), 'master');
    expect(resp.status).toBe(415);
  });

  it('recusa comunidade com identificador inválido', async () => {
    expect((await upload(JPEG, 'master', 'image/jpeg', '../etc')).status).toBe(400);
  });

  it('recusa imagem acima do limite com mensagem em português', async () => {
    const big = Buffer.concat([JPEG, Buffer.alloc(EVENT_COVER_MAX_BYTES + 10)]);
    const resp = await upload(big, 'master');
    expect(resp.status).toBe(413);
    expect(((await resp.json()) as { error: string }).error).toContain('3 MB');
  });

  it('salva JPG, PNG e WebP e serve a imagem com o tipo correto', async () => {
    for (const [buf, type, ext] of [
      [JPEG, 'image/jpeg', 'jpg'],
      [PNG, 'image/png', 'png'],
      [WEBP, 'image/webp', 'webp'],
    ] as const) {
      const resp = await upload(buf, 'master', type);
      expect(resp.status).toBe(201);
      const { url } = (await resp.json()) as { url: string };
      expect(url).toMatch(new RegExp(`^/uploads/events/chacara-das-nascentes/event-[a-f0-9]{20}\\.${ext}$`));
      expect(url.length).toBeLessThanOrEqual(500); // cabe em coverImage (regras/validação)

      const get = await fetch(`${baseUrl}${url}`);
      expect(get.status).toBe(200);
      expect(get.headers.get('content-type')).toContain(type);
      expect(get.headers.get('x-content-type-options')).toBe('nosniff');
      expect(Buffer.from(await get.arrayBuffer()).equals(buf)).toBe(true);
    }
  });

  it('mesma imagem enviada duas vezes gera a mesma URL (sem duplicar arquivos)', async () => {
    const a = (await (await upload(JPEG, 'master')).json()) as { url: string };
    const b = (await (await upload(JPEG, 'master')).json()) as { url: string };
    expect(a.url).toBe(b.url);
  });

  it('bloqueia path traversal e nomes fora do padrão na leitura', async () => {
    expect((await fetch(`${baseUrl}/uploads/events/chacara-das-nascentes/..%2F..%2Fsecret.jpg`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/uploads/events/chacara-das-nascentes/arquivo.svg`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/uploads/events/chacara-das-nascentes/event-0000000000000000000a.jpg`)).status).toBe(404);
  });

  it('somente quem gerencia eventos nas regras Firestore pode enviar', () => {
    expect([...EVENT_COVER_ROLES].sort()).toEqual(
      ['community_admin', 'event_committee_manager', 'event_organizer', 'super_admin_modtrax'].sort(),
    );
    const rules = fs.readFileSync(path.resolve(__dirname, '..', '..', 'firestore.rules'), 'utf8');
    const fn = rules.slice(rules.indexOf('function isEventManager'), rules.indexOf('function isCommunicationManager'));
    for (const role of EVENT_COVER_ROLES) expect(fn).toContain(`'${role}'`);
  });

  it('rota está registrada no servidor de produção', () => {
    const src = fs.readFileSync(path.resolve(__dirname, '..', '..', 'server.ts'), 'utf8');
    expect(src).toContain('registerEventCoverRoutes(app, {');
  });
});

describe('Navegador — validação e redução da imagem', () => {
  it('aceita JPG, PNG e WebP e recusa outros formatos com mensagem clara', () => {
    expect(validateEventCoverFile({ type: 'image/jpeg', size: 2_000_000 })).toBeNull();
    expect(validateEventCoverFile({ type: 'image/png', size: 500 })).toBeNull();
    expect(validateEventCoverFile({ type: 'image/webp', size: 500 })).toBeNull();
    expect(validateEventCoverFile({ type: 'image/gif', size: 500 })).toContain('JPG, PNG ou WebP');
    expect(validateEventCoverFile({ type: 'application/pdf', size: 500 })).toContain('JPG, PNG ou WebP');
  });

  it('explica o caso de fotos HEIC do iPhone', () => {
    expect(validateEventCoverFile({ type: 'image/heic', size: 500 })).toContain('iPhone');
    expect(validateEventCoverFile({ type: '', size: 500, name: 'IMG_0001.HEIC' })).toContain('iPhone');
  });

  it('recusa arquivo vazio ou acima de 15 MB', () => {
    expect(validateEventCoverFile({ type: 'image/jpeg', size: 0 })).toContain('vazio');
    expect(validateEventCoverFile({ type: 'image/jpeg', size: 16 * 1024 * 1024 })).toContain('15 MB');
  });

  it('reduz fotos grandes mantendo a proporção e nunca amplia imagens pequenas', () => {
    expect(computeCoverTargetSize(4032, 3024)).toEqual({ width: 1600, height: 1200 });
    expect(computeCoverTargetSize(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(computeCoverTargetSize(1200, 675)).toEqual({ width: 1200, height: 675 });
    expect(computeCoverTargetSize(0, 100)).toEqual({ width: 0, height: 0 });
  });

  it('envio após redução respeita o limite do servidor', () => {
    expect(EVENT_COVER_MAX_UPLOAD_BYTES).toBeLessThanOrEqual(EVENT_COVER_MAX_BYTES);
  });

  it('sem sessão, o envio é recusado em português antes de chamar o servidor', async () => {
    const file = new File([new Uint8Array(JPEG)], 'capa.jpg', { type: 'image/jpeg' });
    await expect(uploadEventCoverImage('chacara-das-nascentes', file)).rejects.toThrow(
      'Sua sessão expirou',
    );
  });

  it('tela de cadastro de evento tem o botão de envio e atualiza a capa', () => {
    const src = fs.readFileSync(
      path.resolve(__dirname, '..', 'components', 'admin', 'AdminEventsManager.tsx'),
      'utf8',
    );
    expect(src).toContain('Enviar imagem do card');
    expect(src).toContain('accept="image/jpeg,image/png,image/webp"');
    expect(src).toContain('const url = await uploadEventCoverImage(activeTenant.tenantId, file);');
    expect(src).toContain('setCoverImage(url);');
  });
});
