/**
 * CHÁCARA CONECTA — ENVIO DE IMAGENS GERENCIADAS (EVENTOS E PATROCINADORES)
 * As imagens ficam no volume persistente do VPS (UPLOADS_DIR), sem Firebase Storage.
 * No Firestore fica apenas o endereço curto (/uploads/...), nunca o arquivo em base64.
 *
 *   POST /api/v1/uploads/event-cover?tenantId=..      → GET /uploads/events/:tenantId/:file
 *   POST /api/v1/uploads/sponsor-image?tenantId=..    → GET /uploads/sponsors/:tenantId/:file
 *   POST /api/v1/uploads/food-logo?tenantId=..        → GET /uploads/food/:tenantId/:file
 *   (corpo: image/png | image/jpeg | image/webp, até 3 MB)
 *
 * Quem pode enviar: os mesmos papéis que gerenciam eventos e patrocinadores nas regras
 * Firestore (isEventManager): Master, gestor da comunidade, comissão de eventos e
 * organizador — sempre com cadastro aprovado e e-mail verificado.
 */

import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { detectImageType, resolveUploadsDir } from './menuUploads';
import { authorizeTenantRole, HttpError, isSafeId, TenantAuthDeps } from './tenantAuth';

export const MANAGED_IMAGE_MAX_BYTES = 3 * 1024 * 1024;

/** Papéis de `isEventManager` nas regras Firestore (eventos e patrocinadores). */
export const EVENT_MANAGER_ROLES = new Set([
  'super_admin_modtrax',
  'community_admin',
  'event_committee_manager',
  'event_organizer',
]);

const CONTENT_TYPE_BY_EXT: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

export interface ManagedImageKind {
  /** Trecho da rota de envio: /api/v1/uploads/<route> */
  route: string;
  /** Pasta dentro de UPLOADS_DIR e trecho da URL pública: /uploads/<folder>/... */
  folder: string;
  /** Prefixo do nome do arquivo: <prefix>-<hash>.<ext> */
  prefix: string;
  /** Nome usado nos logs */
  label: string;
  roles: ReadonlySet<string>;
}

export const EVENT_COVER_KIND: ManagedImageKind = {
  route: 'event-cover',
  folder: 'events',
  prefix: 'event',
  label: 'EVENTOS',
  roles: EVENT_MANAGER_ROLES,
};

export const SPONSOR_IMAGE_KIND: ManagedImageKind = {
  route: 'sponsor-image',
  folder: 'sponsors',
  prefix: 'sponsor',
  label: 'PATROCINADORES',
  roles: EVENT_MANAGER_ROLES,
};

/**
 * Logo dos food trucks / estabelecimentos: mesmos papéis que podem gravar em
 * /foodPartners nas regras Firestore (isEventManager || isFoodScheduleManager).
 */
export const FOOD_LOGO_ROLES = new Set([...EVENT_MANAGER_ROLES, 'food_partner']);

export const FOOD_LOGO_KIND: ManagedImageKind = {
  route: 'food-logo',
  folder: 'food',
  prefix: 'food',
  label: 'FOOD TRUCKS',
  roles: FOOD_LOGO_ROLES,
};

export function registerManagedImageRoutes(
  app: express.Express,
  deps: TenantAuthDeps,
  kind: ManagedImageKind,
) {
  const dir = path.join(resolveUploadsDir(), kind.folder);
  const fileRegex = new RegExp(`^${kind.prefix}-[a-f0-9]{20}\\.(png|jpg|webp)$`);
  const uploadPath = `/api/v1/uploads/${kind.route}`;

  app.post(
    uploadPath,
    express.raw({ type: ['image/png', 'image/jpeg', 'image/webp'], limit: MANAGED_IMAGE_MAX_BYTES }),
    async (req, res) => {
      try {
        const tenantId = String(req.query.tenantId || '');
        await authorizeTenantRole(req, tenantId, kind.roles, deps);
        const body = req.body;
        if (!Buffer.isBuffer(body) || body.length === 0) {
          throw new HttpError(400, 'empty_body', 'Envie uma imagem JPG, PNG ou WebP.');
        }
        // Confere a assinatura binária real (não confia no Content-Type)
        const ext = detectImageType(body);
        if (!ext) throw new HttpError(415, 'not_image', 'O arquivo enviado não é uma imagem válida.');
        const hash = crypto.createHash('sha256').update(body).digest('hex').slice(0, 20);
        const fileName = `${kind.prefix}-${hash}.${ext}`;
        const tenantDir = path.join(dir, tenantId);
        fs.mkdirSync(tenantDir, { recursive: true });
        const finalPath = path.join(tenantDir, fileName);
        if (!fs.existsSync(finalPath)) {
          const tmp = `${finalPath}.${process.pid}.tmp`;
          fs.writeFileSync(tmp, body);
          fs.renameSync(tmp, finalPath);
        }
        res.status(201).json({ ok: true, url: `/uploads/${kind.folder}/${tenantId}/${fileName}` });
      } catch (err) {
        if (err instanceof HttpError) {
          res.status(err.status).json({ ok: false, code: err.code, error: err.message });
          return;
        }
        console.error(`[${kind.label}] Falha no upload de imagem:`, err);
        res.status(500).json({ ok: false, code: 'upload_failed', error: 'Falha ao salvar a imagem.' });
      }
    },
  );

  app.use(uploadPath, ((err, _req, res, next) => {
    if (err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ ok: false, code: 'too_large', error: 'Imagem maior que 3 MB.' });
      return;
    }
    next(err);
  }) as express.ErrorRequestHandler);

  app.get(`/uploads/${kind.folder}/:tenantId/:file`, (req, res) => {
    const { tenantId, file } = req.params;
    if (!isSafeId(tenantId, 3) || !fileRegex.test(file)) {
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

export function registerEventCoverRoutes(app: express.Express, deps: TenantAuthDeps) {
  registerManagedImageRoutes(app, deps, EVENT_COVER_KIND);
}

export function registerSponsorImageRoutes(app: express.Express, deps: TenantAuthDeps) {
  registerManagedImageRoutes(app, deps, SPONSOR_IMAGE_KIND);
}

export function registerFoodLogoRoutes(app: express.Express, deps: TenantAuthDeps) {
  registerManagedImageRoutes(app, deps, FOOD_LOGO_KIND);
}
