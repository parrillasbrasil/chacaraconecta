/**
 * v1 — Upload de cardápios em PDF (servidor Express real em porta efêmera).
 */
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { looksLikePdf, registerMenuUploadRoutes } from '../../server/menuUploads';
import { isValidMenuPdfPath } from '../domain/models';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chacara-uploads-'));
let baseUrl = '';
let server: ReturnType<express.Express['listen']>;

const fakeVerify = async (token: string) => {
  if (token === 'master') return { uid: 'masterUid', emailVerified: true, email: 'parrillasbrasil@gmail.com' };
  if (token === 'unverified') return { uid: 'u2', emailVerified: false, email: 'x@y.z' };
  throw new Error('Token inválido');
};

const PDF = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

beforeAll(async () => {
  process.env.UPLOADS_DIR = tmpDir;
  const app = express();
  registerMenuUploadRoutes(app, { projectId: 'test-project', databaseId: '(default)', verifyIdToken: fakeVerify });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  server?.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function upload(body: Buffer, token?: string, partnerId = 'fp-teste') {
  return fetch(`${baseUrl}/api/v1/uploads/menu-pdf?tenantId=chacara-das-nascentes&partnerId=${partnerId}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/pdf', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: new Uint8Array(body),
  });
}

describe('v1 — Cardápio em PDF', () => {
  it('reconhece a assinatura real de PDF', () => {
    expect(looksLikePdf(PDF)).toBe(true);
    expect(looksLikePdf(Buffer.from('<html>oi</html>'))).toBe(false);
  });

  it('recusa envio sem autenticação e com e-mail não verificado', async () => {
    expect((await upload(PDF)).status).toBe(401);
    expect((await upload(PDF, 'unverified')).status).toBe(403);
  });

  it('recusa arquivo que não é PDF mesmo com Content-Type de PDF', async () => {
    const resp = await upload(Buffer.from('<script>alert(1)</script> fake'), 'master');
    expect(resp.status).toBe(415);
  });

  it('salva o PDF do Master e serve com headers seguros', async () => {
    const resp = await upload(PDF, 'master');
    expect(resp.status).toBe(201);
    const data = (await resp.json()) as { url: string };
    expect(isValidMenuPdfPath(data.url)).toBe(true);

    const get = await fetch(`${baseUrl}${data.url}`);
    expect(get.status).toBe(200);
    expect(get.headers.get('content-type')).toContain('application/pdf');
    expect(get.headers.get('content-security-policy')).toContain('sandbox');
    expect(Buffer.from(await get.arrayBuffer()).equals(PDF)).toBe(true);
  });

  it('bloqueia path traversal e nomes inválidos na leitura', async () => {
    expect((await fetch(`${baseUrl}/uploads/menus/chacara-das-nascentes/..%2F..%2Fsecret.pdf`)).status).toBe(404);
    expect((await fetch(`${baseUrl}/uploads/menus/chacara-das-nascentes/arquivo.exe`)).status).toBe(404);
  });

  it('rejeita links de cardápio fora do caminho interno no modelo', () => {
    expect(isValidMenuPdfPath('https://evil.com/x.pdf')).toBe(false);
    expect(isValidMenuPdfPath('/uploads/menus/t1/../x.pdf')).toBe(false);
    expect(isValidMenuPdfPath('')).toBe(true);
  });
});
