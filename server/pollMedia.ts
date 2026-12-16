/**
 * CHÁCARA CONECTA — FOTOS DOS PARTICIPANTES DAS ENQUETES-CONCURSO
 * Fotos no volume persistente do VPS (UPLOADS_DIR); no Firestore fica só o endereço curto.
 * Vídeos entram somente como link do YouTube (nenhum arquivo de vídeo é aceito pelo servidor).
 *
 *   POST /api/v1/uploads/poll-media?tenantId=..   (imagem até 3 MB)   → GET /uploads/polls/:tenantId/:file
 *
 * Quem pode enviar: os papéis que gerenciam enquetes.
 */

import express from 'express';
import { EVENT_MANAGER_ROLES, registerManagedImageRoutes, type ManagedImageKind } from './imageUploads';
import type { TenantAuthDeps } from './tenantAuth';

/** Mesmos papéis de `canManagePollsAndRaffles` / isTenantAdmin para enquetes. */
export const POLL_MEDIA_ROLES = EVENT_MANAGER_ROLES;

export const POLL_IMAGE_KIND: ManagedImageKind = {
  route: 'poll-media',
  folder: 'polls',
  prefix: 'pollimg',
  label: 'ENQUETES',
  roles: POLL_MEDIA_ROLES,
};

export function registerPollMediaRoutes(app: express.Express, deps: TenantAuthDeps) {
  registerManagedImageRoutes(app, deps, POLL_IMAGE_KIND);
}
