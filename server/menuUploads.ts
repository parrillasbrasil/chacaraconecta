/**
 * CHÁCARA CONECTA — UPLOAD DE CARDÁPIOS EM PDF (v1)
 * Os PDFs ficam em um volume persistente do VPS (UPLOADS_DIR), sem Firebase Storage.
 *
 *   POST /api/v1/uploads/menu-pdf?tenantId=..&partnerId=..   (corpo: application/pdf, até 10 MB)
 *   GET  /uploads/menus/:tenantId/:file.pdf                 (leitura pública por link)
 */

import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { authorizeTenantRole, HttpError, isSafeId, TenantAuthDeps } from './tenantAuth';

export const MENU_PDF_MAX_BYTES = 10 * 1024 * 1024;
const MENU_UPLOAD_ROLES = new Set(['super_admin_modtrax', 'community_admin', 'food_partner']);
const MAX_VERSIONS_PER_PARTNER = 3;
const FILE_REGEX = /^[a-zA-Z0-9_-]{1,160}\.(pdf|png|jpg|webp)$/;
const MENU_CONTENT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

export function resolveUploadsDir(): string {
  const fromEnv = (process.env.UPLOADS_DIR || '').trim();
  if (fromEnv) return path.resolve(fromEnv);
  return process.env.NODE_ENV === 'production'
    ? '/app/data/uploads'
    : path.resolve(process.cwd(), 'data', 'uploads');
}

/** Confere a assinatura real do arquivo (não confia no Content-Type). */
export function looksLikePdf(buf: Buffer): boolean {
  return buf.length > 8 && buf.subarray(0, 5).toString('latin1') === '%PDF-';
}

function pruneOldVersions(dir: string, partnerId: string, keepFile: string) {
  const files = fs
    .readdirSync(dir)
    .filter((f) => f.startsWith(`${partnerId}-`) && f.endsWith('.pdf') && f !== keepFile)
    .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t);
  for (const old of files.slice(MAX_VERSIONS_PER_PARTNER - 1)) {
    fs.rmSync(path.join(dir, old.f), { force: true });
  }
}

export function registerMenuUploadRoutes(app: express.Express, deps: TenantAuthDeps) {
  const uploadsDir = resolveUploadsDir();
  const menusDir = path.join(uploadsDir, 'menus');
  // Limite simples por usuário contra abuso (10 envios / 10 min)
  const recent = new Map<string, number[]>();

  app.post(
    '/api/v1/uploads/menu-pdf',
    express.raw({ type: 'application/pdf', limit: MENU_PDF_MAX_BYTES }),
    async (req, res) => {
      try {
        const tenantId = String(req.query.tenantId || '');
        const partnerId = String(req.query.partnerId || '');
        if (!isSafeId(partnerId, 3)) {
          throw new HttpError(400, 'invalid_partner', 'Estabelecimento inválido.');
        }
        const user = await authorizeTenantRole(req, tenantId, MENU_UPLOAD_ROLES, deps);

        const now = Date.now();
        const hits = (recent.get(user.uid) || []).filter((t) => now - t < 10 * 60_000);
        if (hits.length >= 10) {
          throw new HttpError(429, 'rate_limited', 'Muitos envios seguidos. Aguarde alguns minutos.');
        }
        recent.set(user.uid, [...hits, now]);

        const body = req.body;
        if (!Buffer.isBuffer(body) || body.length === 0) {
          throw new HttpError(400, 'empty_body', 'Envie o arquivo PDF (Content-Type: application/pdf).');
        }
        if (!looksLikePdf(body)) {
          throw new HttpError(415, 'not_pdf', 'O arquivo enviado não é um PDF válido.');
        }

        const hash = crypto.createHash('sha256').update(body).digest('hex').slice(0, 16);
        const fileName = `${partnerId}-${hash}.pdf`;
        const tenantDir = path.join(menusDir, tenantId);
        fs.mkdirSync(tenantDir, { recursive: true });
        const finalPath = path.join(tenantDir, fileName);
        const tmpPath = `${finalPath}.${process.pid}.tmp`;
        fs.writeFileSync(tmpPath, body);
        fs.renameSync(tmpPath, finalPath);
        pruneOldVersions(tenantDir, partnerId, fileName);

        res.status(201).json({
          ok: true,
          url: `/uploads/menus/${tenantId}/${fileName}`,
          sizeBytes: body.length,
        });
      } catch (err) {
        if (err instanceof HttpError) {
          res.status(err.status).json({ ok: false, code: err.code, error: err.message });
          return;
        }
        console.error('[MENU-PDF] Falha no upload:', err);
        res.status(500).json({ ok: false, code: 'upload_failed', error: 'Falha ao salvar o PDF.' });
      }
    },
  );

  // Erro de tamanho do express.raw (413)
  app.use('/api/v1/uploads/menu-pdf', ((err, _req, res, next) => {
    if (err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ ok: false, code: 'too_large', error: 'PDF maior que 10 MB.' });
      return;
    }
    next(err);
  }) as express.ErrorRequestHandler);

  app.get('/uploads/menus/:tenantId/:file', (req, res) => {
    const { tenantId, file } = req.params;
    if (!isSafeId(tenantId, 3) || !FILE_REGEX.test(file)) {
      res.status(404).end();
      return;
    }
    const filePath = path.join(menusDir, tenantId, file);
    if (!fs.existsSync(filePath)) {
      res.status(404).send('Cardápio não encontrado.');
      return;
    }
    const ext = file.slice(file.lastIndexOf('.') + 1);
    res.setHeader('Content-Type', MENU_CONTENT_TYPES[ext]);
    res.setHeader('Content-Disposition', `inline; filename="cardapio.${ext}"`);
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.sendFile(filePath);
  });
}

// ============================================================================
// IMAGENS DOS AVISOS (Central de Avisos v1) — somente Master, PNG/JPEG/WebP até 2 MB
//   POST /api/v1/uploads/notice-image?tenantId=..   (corpo: image/png|image/jpeg|image/webp)
//   GET  /uploads/notices/:tenantId/:file
// ============================================================================

export const NOTICE_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
const NOTICE_IMAGE_ROLES = new Set(['super_admin_modtrax', 'community_admin']);
const IMAGE_FILE_REGEX = /^[a-zA-Z0-9_-]{1,160}\.(png|jpg|webp)$/;

/** Detecta o formato pela assinatura binária real. */
export function detectImageType(buf: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0x89 && buf.subarray(1, 4).toString('latin1') === 'PNG') return 'png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'webp';
  return null;
}

export function registerNoticeImageRoutes(app: express.Express, deps: TenantAuthDeps) {
  const dir = path.join(resolveUploadsDir(), 'notices');
  app.post(
    '/api/v1/uploads/notice-image',
    express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: NOTICE_IMAGE_MAX_BYTES }),
    async (req, res) => {
      try {
        const tenantId = String(req.query.tenantId || '');
        const user = await authorizeTenantRole(req, tenantId, NOTICE_IMAGE_ROLES, deps);
        if (!user.isMaster) throw new HttpError(403, 'forbidden', 'Somente o Master envia imagens de avisos.');
        const body = req.body;
        if (!Buffer.isBuffer(body) || body.length === 0) {
          throw new HttpError(400, 'empty_body', 'Envie uma imagem PNG, JPG ou WebP.');
        }
        const ext = detectImageType(body);
        if (!ext) throw new HttpError(415, 'not_image', 'Arquivo de imagem inválido.');
        const hash = crypto.createHash('sha256').update(body).digest('hex').slice(0, 20);
        const fileName = `notice-${hash}.${ext}`;
        const tenantDir = path.join(dir, tenantId);
        fs.mkdirSync(tenantDir, { recursive: true });
        const finalPath = path.join(tenantDir, fileName);
        if (!fs.existsSync(finalPath)) {
          const tmp = `${finalPath}.${process.pid}.tmp`;
          fs.writeFileSync(tmp, body);
          fs.renameSync(tmp, finalPath);
        }
        res.status(201).json({ ok: true, url: `/uploads/notices/${tenantId}/${fileName}` });
      } catch (err) {
        if (err instanceof HttpError) {
          res.status(err.status).json({ ok: false, code: err.code, error: err.message });
          return;
        }
        console.error('[AVISOS] Falha no upload de imagem:', err);
        res.status(500).json({ ok: false, code: 'upload_failed', error: 'Falha ao salvar a imagem.' });
      }
    },
  );
  app.use('/api/v1/uploads/notice-image', ((err, _req, res, next) => {
    if (err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ ok: false, code: 'too_large', error: 'Imagem maior que 2 MB.' });
      return;
    }
    next(err);
  }) as express.ErrorRequestHandler);

  app.get('/uploads/notices/:tenantId/:file', (req, res) => {
    const { tenantId, file } = req.params;
    if (!isSafeId(tenantId, 3) || !IMAGE_FILE_REGEX.test(file)) {
      res.status(404).end();
      return;
    }
    const filePath = path.join(dir, tenantId, file);
    if (!fs.existsSync(filePath)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(filePath);
  });
}
