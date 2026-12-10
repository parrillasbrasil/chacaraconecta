/**
 * CHÁCARA CONECTA — UPLOAD DA IMAGEM DO CARD (CAPA) DOS EVENTOS
 * As imagens ficam no volume persistente do VPS (UPLOADS_DIR), sem Firebase Storage.
 *
 *   POST /api/v1/uploads/event-cover?tenantId=..   (corpo: image/png|image/jpeg|image/webp, até 3 MB)
 *   GET  /uploads/events/:tenantId/:file           (leitura pública por link, cache imutável)
 *
 * Quem pode enviar: os mesmos papéis que gerenciam eventos nas regras Firestore
 * (isEventManager): Master, gestor da comunidade, comissão de eventos e organizador,
 * sempre com cadastro aprovado e e-mail verificado.
 */

import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { detectImageType, resolveUploadsDir } from './menuUploads';
import { authorizeTenantRole, HttpError, isSafeId, TenantAuthDeps } from './tenantAuth';

export const EVENT_COVER_MAX_BYTES = 3 * 1024 * 1024;
export const EVENT_COVER_ROLES = new Set([
  'super_admin_modtrax',
  'community_admin',
  'event_committee_manager',
  'event_organizer',
]);
const EVENT_COVER_FILE_REGEX = /^event-[a-f0-9]{20}\.(png|jpg|webp)$/;
const CONTENT_TYPE_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

export function registerEventCoverRoutes(app: express.Express, deps: TenantAuthDeps) {
  const dir = path.join(resolveUploadsDir(), 'events');

  app.post(
    '/api/v1/uploads/event-cover',
    express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: EVENT_COVER_MAX_BYTES }),
    async (req, res) => {
      try {
        const tenantId = String(req.query.tenantId || '');
        await authorizeTenantRole(req, tenantId, EVENT_COVER_ROLES, deps);
        const body = req.body;
        if (!Buffer.isBuffer(body) || body.length === 0) {
          throw new HttpError(400, 'empty_body', 'Envie uma imagem JPG, PNG ou WebP.');
        }
        // Confere a assinatura binária real (não confia no Content-Type)
        const ext = detectImageType(body);
        if (!ext) throw new HttpError(415, 'not_image', 'O arquivo enviado não é uma imagem válida.');
        const hash = crypto.createHash('sha256').update(body).digest('hex').slice(0, 20);
        const fileName = `event-${hash}.${ext}`;
        const tenantDir = path.join(dir, tenantId);
        fs.mkdirSync(tenantDir, { recursive: true });
        const finalPath = path.join(tenantDir, fileName);
        if (!fs.existsSync(finalPath)) {
          const tmp = `${finalPath}.${process.pid}.tmp`;
          fs.writeFileSync(tmp, body);
          fs.renameSync(tmp, finalPath);
        }
        res.status(201).json({ ok: true, url: `/uploads/events/${tenantId}/${fileName}` });
      } catch (err) {
        if (err instanceof HttpError) {
          res.status(err.status).json({ ok: false, code: err.code, error: err.message });
          return;
        }
        console.error('[EVENTOS] Falha no upload da imagem do card:', err);
        res.status(500).json({ ok: false, code: 'upload_failed', error: 'Falha ao salvar a imagem.' });
      }
    },
  );

  app.use('/api/v1/uploads/event-cover', ((err, _req, res, next) => {
    if (err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ ok: false, code: 'too_large', error: 'Imagem maior que 3 MB.' });
      return;
    }
    next(err);
  }) as express.ErrorRequestHandler);

  app.get('/uploads/events/:tenantId/:file', (req, res) => {
    const { tenantId, file } = req.params;
    if (!isSafeId(tenantId, 3) || !EVENT_COVER_FILE_REGEX.test(file)) {
      res.status(404).end();
      return;
    }
    const filePath = path.join(dir, tenantId, file);
    if (!fs.existsSync(filePath)) {
      res.status(404).end();
      return;
    }
    const ext = file.split('.').pop() || '';
    res.setHeader('Content-Type', CONTENT_TYPE_BY_EXT[ext] || 'application/octet-stream');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(filePath);
  });
}
