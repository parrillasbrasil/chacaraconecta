/**
 * CHÁCARA CONECTA — FOTOS E VÍDEOS DOS PARTICIPANTES DAS ENQUETES-CONCURSO
 * Arquivos no volume persistente do VPS (UPLOADS_DIR); no Firestore fica só o endereço curto.
 *
 *   POST /api/v1/uploads/poll-media?tenantId=..   (imagem até 3 MB)   → GET /uploads/polls/:tenantId/:file
 *   POST /api/v1/uploads/poll-video/chunk?tenantId=..&uploadId=..&index=..&total=..
 *        (corpo: parte binária de até 8 MB; a última parte devolve { url })
 *                                                                     → GET /uploads/poll-videos/:tenantId/:file
 *
 * Vídeo vai em partes para não esbarrar no tempo-limite do proxy em envios longos pelo celular.
 * As partes de cada envio ficam num arquivo temporário amarrado ao usuário; a assinatura real do
 * arquivo (MP4/MOV/WebM) é conferida ao final. Quem pode enviar: os papéis que gerenciam enquetes.
 */

import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {
  detectVideoType,
  POLL_UPLOAD_ID_REGEX,
  POLL_VIDEO_CHUNK_BYTES,
  POLL_VIDEO_FILE_REGEX,
  POLL_VIDEO_MAX_BYTES,
} from '../shared/pollContest';
import { EVENT_MANAGER_ROLES, registerManagedImageRoutes, type ManagedImageKind } from './imageUploads';
import { resolveUploadsDir } from './menuUploads';
import { authorizeTenantRole, HttpError, isSafeId, type TenantAuthDeps } from './tenantAuth';

/** Mesmos papéis de `canManagePollsAndRaffles` / isTenantAdmin para enquetes. */
export const POLL_MEDIA_ROLES = EVENT_MANAGER_ROLES;

export const POLL_IMAGE_KIND: ManagedImageKind = {
  route: 'poll-media',
  folder: 'polls',
  prefix: 'pollimg',
  label: 'ENQUETES',
  roles: POLL_MEDIA_ROLES,
};

const VIDEO_CONTENT_TYPES: Record<string, string> = {
  mp4: 'video/mp4',
  // .mov com H.264 toca nos navegadores quando servido como MP4
  mov: 'video/mp4',
  webm: 'video/webm',
};

const STALE_PART_MS = 24 * 3600_000;
const MAX_CHUNKS = Math.ceil(POLL_VIDEO_MAX_BYTES / POLL_VIDEO_CHUNK_BYTES);

function pruneStaleParts(dir: string) {
  try {
    const now = Date.now();
    for (const f of fs.readdirSync(dir)) {
      if (!f.endsWith('.part')) continue;
      const full = path.join(dir, f);
      if (now - fs.statSync(full).mtimeMs > STALE_PART_MS) fs.rmSync(full, { force: true });
    }
  } catch {
    // limpeza é oportunista
  }
}

async function hashFile(filePath: string): Promise<string> {
  const hash = crypto.createHash('sha256');
  await new Promise<void>((resolve, reject) => {
    fs.createReadStream(filePath)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve())
      .on('error', reject);
  });
  return hash.digest('hex').slice(0, 20);
}

function readHead(filePath: string): Uint8Array {
  const fd = fs.openSync(filePath, 'r');
  try {
    const buf = Buffer.alloc(16);
    const n = fs.readSync(fd, buf, 0, 16, 0);
    return new Uint8Array(buf.subarray(0, n));
  } finally {
    fs.closeSync(fd);
  }
}

export function registerPollMediaRoutes(app: express.Express, deps: TenantAuthDeps) {
  registerManagedImageRoutes(app, deps, POLL_IMAGE_KIND);

  const videosDir = path.join(resolveUploadsDir(), 'poll-videos');
  const uploadPath = '/api/v1/uploads/poll-video/chunk';

  app.post(
    uploadPath,
    express.raw({ type: () => true, limit: POLL_VIDEO_CHUNK_BYTES + 1024 }),
    async (req, res) => {
      try {
        const tenantId = String(req.query.tenantId || '');
        const uploadId = String(req.query.uploadId || '');
        const index = Number(req.query.index);
        const total = Number(req.query.total);
        const user = await authorizeTenantRole(req, tenantId, POLL_MEDIA_ROLES, deps);
        if (!POLL_UPLOAD_ID_REGEX.test(uploadId)) {
          throw new HttpError(400, 'invalid_upload', 'Envio inválido. Tente novamente.');
        }
        if (!Number.isInteger(total) || total < 1 || total > MAX_CHUNKS) {
          throw new HttpError(413, 'too_large', 'Vídeo maior que 500 MB.');
        }
        if (!Number.isInteger(index) || index < 0 || index >= total) {
          throw new HttpError(400, 'invalid_chunk', 'Parte do vídeo inválida.');
        }
        const body = req.body;
        if (!Buffer.isBuffer(body) || body.length === 0) {
          throw new HttpError(400, 'empty_body', 'Parte do vídeo vazia.');
        }
        const isLast = index === total - 1;
        if (!isLast && body.length !== POLL_VIDEO_CHUNK_BYTES) {
          throw new HttpError(400, 'invalid_chunk', 'Parte do vídeo com tamanho inesperado.');
        }

        const tenantDir = path.join(videosDir, tenantId);
        fs.mkdirSync(tenantDir, { recursive: true });
        const owner = crypto.createHash('sha256').update(user.uid).digest('hex').slice(0, 16);
        const partPath = path.join(tenantDir, `${owner}-${uploadId}.part`);

        if (index === 0) {
          pruneStaleParts(tenantDir);
          const head = detectVideoType(new Uint8Array(body.subarray(0, 16)));
          if (!head) {
            throw new HttpError(415, 'not_video', 'O arquivo não é um vídeo MP4, MOV ou WebM válido.');
          }
          fs.writeFileSync(partPath, body);
        } else {
          const current = fs.existsSync(partPath) ? fs.statSync(partPath).size : -1;
          const expected = index * POLL_VIDEO_CHUNK_BYTES;
          if (current === expected + body.length) {
            // Parte repetida (nova tentativa após falha de rede na resposta): aceita sem regravar
          } else if (current !== expected) {
            throw new HttpError(409, 'out_of_order', 'O envio do vídeo foi interrompido. Comece novamente.');
          } else {
            fs.appendFileSync(partPath, body);
          }
        }

        if (!isLast) {
          res.status(202).json({ ok: true, received: index + 1 });
          return;
        }

        const size = fs.statSync(partPath).size;
        if (size > POLL_VIDEO_MAX_BYTES) {
          fs.rmSync(partPath, { force: true });
          throw new HttpError(413, 'too_large', 'Vídeo maior que 500 MB.');
        }
        const ext = detectVideoType(readHead(partPath));
        if (!ext) {
          fs.rmSync(partPath, { force: true });
          throw new HttpError(415, 'not_video', 'O arquivo não é um vídeo MP4, MOV ou WebM válido.');
        }
        const hash = await hashFile(partPath);
        const fileName = `pollvid-${hash}.${ext}`;
        const finalPath = path.join(tenantDir, fileName);
        if (fs.existsSync(finalPath)) fs.rmSync(partPath, { force: true });
        else fs.renameSync(partPath, finalPath);
        res.status(201).json({ ok: true, url: `/uploads/poll-videos/${tenantId}/${fileName}` });
      } catch (err) {
        if (err instanceof HttpError) {
          res.status(err.status).json({ ok: false, code: err.code, error: err.message });
          return;
        }
        console.error('[ENQUETES] Falha no envio de vídeo:', err);
        res.status(500).json({ ok: false, code: 'upload_failed', error: 'Falha ao salvar o vídeo.' });
      }
    },
  );

  app.use(uploadPath, ((err, _req, res, next) => {
    if (err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ ok: false, code: 'too_large', error: 'Parte do vídeo maior que o permitido.' });
      return;
    }
    next(err);
  }) as express.ErrorRequestHandler);

  app.get('/uploads/poll-videos/:tenantId/:file', (req, res) => {
    const { tenantId, file } = req.params;
    if (!isSafeId(tenantId, 3) || !POLL_VIDEO_FILE_REGEX.test(file)) {
      res.status(404).end();
      return;
    }
    const filePath = path.join(videosDir, tenantId, file);
    if (!fs.existsSync(filePath)) {
      res.status(404).end();
      return;
    }
    const ext = file.split('.').pop() || '';
    // sendFile responde a pedidos com Range (avançar/voltar o vídeo)
    res.sendFile(filePath, {
      headers: {
        'Content-Type': VIDEO_CONTENT_TYPES[ext] || 'application/octet-stream',
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
  });
}
