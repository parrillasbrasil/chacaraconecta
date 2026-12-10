/**
 * CHÁCARA CONECTA — CADASTRO PÚBLICO DE FOOD TRUCKS (link sem login)
 *
 * Público (sem autenticação, com limite por IP e honeypot):
 *   POST /api/v1/public/foodtruck-signup/file?kind=logo|menu   corpo: pdf/png/jpeg/webp → { file }
 *   POST /api/v1/public/foodtruck-signup                       JSON FoodTruckSubmissionInput
 *   GET  /uploads/signups/:tenantId/:file
 *
 * Os arquivos ficam em UPLOADS_DIR/signups/<tenantId>/ até o Master aprovar ou recusar.
 * Nenhuma rota pública altera um cadastro existente: só o Master edita.
 */

import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {
  normalizeWhatsapp,
  SIGNUP_FILE_REGEX,
  validateFoodTruckSubmissionInput,
  type FoodTruckSubmission,
  type FoodTruckSubmissionInput,
} from '../../src/domain/models';
import { detectImageType, looksLikePdf, MENU_PDF_MAX_BYTES, resolveUploadsDir } from '../menuUploads';
import { HttpError, isSafeId, type TenantAuthDeps } from '../tenantAuth';
import type { SignupStore } from './store';

export const SIGNUP_IMAGE_MAX_BYTES = 2 * 1024 * 1024;
export const SIGNUP_PDF_MAX_BYTES = MENU_PDF_MAX_BYTES;
const SUBMISSIONS_PER_HOUR = 5;
const FILES_PER_HOUR = 20;
const HOUR_MS = 3600_000;

export const SIGNUP_CONTENT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

export interface FoodTruckSignupDeps extends TenantAuthDeps {
  getStore: () => SignupStore | null;
  /** Comunidade que recebe os cadastros da página pública. */
  tenantId: string;
}

export function signupDir(tenantId: string): string {
  return path.join(resolveUploadsDir(), 'signups', tenantId);
}

function sendError(res: express.Response, err: unknown, label: string) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ ok: false, code: err.code, error: err.message });
    return;
  }
  console.error(`[CADASTRO FOOD TRUCK] ${label}:`, err);
  res.status(500).json({ ok: false, code: 'signup_failed', error: 'Não foi possível concluir. Tente novamente.' });
}

/** Janela deslizante de 1 hora por chave (IP). */
function createLimiter(max: number) {
  const hits = new Map<string, number[]>();
  return (key: string) => {
    const now = Date.now();
    const recent = (hits.get(key) || []).filter((t) => now - t < HOUR_MS);
    if (recent.length >= max) {
      hits.set(key, recent);
      throw new HttpError(429, 'rate_limited', 'Muitos envios seguidos. Tente novamente mais tarde.');
    }
    recent.push(now);
    hits.set(key, recent);
  };
}

function unavailable(): HttpError {
  return new HttpError(503, 'signup_unavailable', 'Cadastro temporariamente indisponível.');
}

export function registerFoodTruckSignupRoutes(app: express.Express, deps: FoodTruckSignupDeps) {
  const limitFiles = createLimiter(FILES_PER_HOUR);
  const limitSubmissions = createLimiter(SUBMISSIONS_PER_HOUR);
  const clientKey = (req: express.Request) => req.ip || 'unknown';

  app.post(
    '/api/v1/public/foodtruck-signup/file',
    express.raw({ type: Object.values(SIGNUP_CONTENT_TYPES), limit: SIGNUP_PDF_MAX_BYTES }),
    (req, res) => {
      try {
        limitFiles(clientKey(req));
        const kind = String(req.query.kind || '');
        if (kind !== 'logo' && kind !== 'menu') {
          throw new HttpError(400, 'invalid_kind', 'Tipo de arquivo inválido.');
        }
        const body = req.body;
        if (!Buffer.isBuffer(body) || body.length === 0) {
          throw new HttpError(400, 'empty_body', 'Arquivo vazio.');
        }
        const image = detectImageType(body);
        const ext = image ?? (kind === 'menu' && looksLikePdf(body) ? 'pdf' : null);
        if (!ext) {
          throw new HttpError(
            415,
            'invalid_type',
            kind === 'logo' ? 'O logo precisa ser uma imagem JPG, PNG ou WebP.' : 'O cardápio precisa ser PDF ou foto (JPG, PNG, WebP).',
          );
        }
        if (ext !== 'pdf' && body.length > SIGNUP_IMAGE_MAX_BYTES) {
          throw new HttpError(413, 'too_large', 'Imagem maior que 2 MB.');
        }
        const hash = crypto.createHash('sha256').update(body).digest('hex').slice(0, 20);
        const file = `signup-${hash}.${ext}`;
        const dir = signupDir(deps.tenantId);
        fs.mkdirSync(dir, { recursive: true });
        const finalPath = path.join(dir, file);
        if (!fs.existsSync(finalPath)) {
          const tmp = `${finalPath}.${process.pid}.tmp`;
          fs.writeFileSync(tmp, body);
          fs.renameSync(tmp, finalPath);
        }
        res.status(201).json({ ok: true, file });
      } catch (err) {
        sendError(res, err, 'Falha no envio de arquivo');
      }
    },
  );

  app.use('/api/v1/public/foodtruck-signup/file', ((err, _req, res, next) => {
    if (err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ ok: false, code: 'too_large', error: 'Arquivo maior que 10 MB.' });
      return;
    }
    next(err);
  }) as express.ErrorRequestHandler);

  app.post('/api/v1/public/foodtruck-signup', async (req, res) => {
    try {
      const store = deps.getStore();
      if (!store) throw unavailable();
      const input = (req.body || {}) as FoodTruckSubmissionInput;
      const key = clientKey(req);

      // Honeypot: robôs preenchem o campo escondido. Finge sucesso e não grava nada.
      if (String(input.website || '').trim()) {
        limitSubmissions(key);
        res.status(201).json({ ok: true });
        return;
      }

      const dir = signupDir(deps.tenantId);
      for (const f of [input.logoFile, input.menuFile]) {
        if (!SIGNUP_FILE_REGEX.test(String(f || '')) || !fs.existsSync(path.join(dir, f))) {
          throw new HttpError(400, 'invalid_file', 'Arquivo não encontrado. Envie o logo e o cardápio novamente.');
        }
      }
      const validation = validateFoodTruckSubmissionInput(input);
      if (!validation.valid) {
        throw new HttpError(400, 'invalid_input', validation.errors.join(' '));
      }
      limitSubmissions(key);

      const submission: FoodTruckSubmission = {
        submissionId: `fts-${Date.now().toString(36)}-${crypto.randomBytes(4).toString('hex')}`,
        tenantId: deps.tenantId,
        name: input.name.trim(),
        category: input.category,
        ...(input.category === 'other' ? { categoryOther: String(input.categoryOther || '').trim() } : {}),
        whatsapp: normalizeWhatsapp(input.whatsapp),
        logoFile: input.logoFile,
        menuFile: input.menuFile,
        logoUrl: `/uploads/signups/${deps.tenantId}/${input.logoFile}`,
        menuUrl: `/uploads/signups/${deps.tenantId}/${input.menuFile}`,
        status: 'pending',
        createdAt: new Date().toISOString(),
      };
      await store.create(deps.tenantId, submission);
      res.status(201).json({ ok: true });
    } catch (err) {
      sendError(res, err, 'Falha ao gravar cadastro');
    }
  });

  app.get('/uploads/signups/:tenantId/:file', (req, res) => {
    const { tenantId, file } = req.params;
    if (!isSafeId(tenantId, 3) || !SIGNUP_FILE_REGEX.test(file)) {
      res.status(404).end();
      return;
    }
    const filePath = path.join(signupDir(tenantId), file);
    if (!fs.existsSync(filePath)) {
      res.status(404).send('Arquivo não encontrado.');
      return;
    }
    const ext = file.slice(file.lastIndexOf('.') + 1);
    res.setHeader('Content-Type', SIGNUP_CONTENT_TYPES[ext]);
    res.setHeader('Content-Disposition', 'inline');
    res.setHeader('Cache-Control', 'private, max-age=3600');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.sendFile(filePath);
  });
}
