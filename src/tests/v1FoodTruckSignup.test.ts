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
import { isValidMenuPdfPath } from '../domain/models';

const TENANT = 'chacara-das-nascentes';
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chacara-signup-'));
let baseUrl = '';
let server: ReturnType<express.Express['listen']>;

const fakeVerify = async (token: string) => {
  if (token === 'master') return { uid: 'masterUid', emailVerified: true, email: 'parrillasbrasil@gmail.com' };
  throw new Error('Token inválido');
};
const authDeps = { projectId: 'test-project', databaseId: '(default)', verifyIdToken: fakeVerify };

const PNG = Buffer.concat([Buffer.from([0x89]), Buffer.from('PNG\r\n\x1a\n'), Buffer.alloc(32, 1)]);

beforeAll(async () => {
  process.env.UPLOADS_DIR = tmpDir;
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  registerMenuUploadRoutes(app, authDeps);
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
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
