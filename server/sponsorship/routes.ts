/**
 * CHÁCARA CONECTA — GESTÃO DE PATROCÍNIOS (FASE 1): API
 *
 * Público (sem conta; token do convite no cabeçalho X-Invite-Token — nunca na URL):
 *   POST /api/v1/public/sponsor-invite/open          → situação do convite + rascunho
 *   PUT  /api/v1/public/sponsor-invite/draft         { data } → salva o progresso
 *   POST /api/v1/public/sponsor-invite/file?kind=image|document  (corpo binário) → { file }
 *   GET  /api/v1/public/sponsor-invite/file/:name    → arquivo do próprio convite
 *   POST /api/v1/public/sponsor-invite/submit        { data, privacyAccepted } → aguardando análise
 *
 * Somente super admin (?tenantId=):
 *   GET  /api/v1/sponsorship/overview
 *   GET  /api/v1/sponsorship/categories   POST …/categories   PUT …/categories/:id   POST …/categories/seed
 *   GET  /api/v1/sponsorship/invites      POST …/invites      GET …/invites/:id
 *   GET  /api/v1/sponsorship/invites/:id/file/:name
 *   POST /api/v1/sponsorship/invites/:id/{revoke|rotate|reject|request-correction|approve}
 *   GET  /api/v1/sponsorship/sponsors     POST …/sponsors     GET|PUT …/sponsors/:id
 *   POST /api/v1/sponsorship/sponsors/:id/{publish|unpublish|notes}
 *   GET|PUT /api/v1/sponsorship/settings
 *
 * Regras de segurança: token de 256 bits guardado só como SHA-256; link inválido, expirado,
 * revogado ou recusado respondem exatamente igual (anti-enumeração); limite por IP; arquivos do
 * cadastro ficam privados até a aprovação; nenhum dado pessoal vai para os logs.
 */

import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {
  buildDefaultSponsorCategories,
  buildSponsorInviteLink,
  buildSponsorPublicFields,
  emptyContracting,
  INVITE_TOKEN_REGEX,
  inviteAcceptsEdits,
  isValidEmail,
  normalizeCategoryInput,
  normalizeContracting,
  normalizeSignupData,
  PRIVACY_NOTICE_VERSION,
  SPONSOR_HISTORY_LABELS,
  SPONSOR_PRIVACY_NOTICE,
  SPONSOR_SIGNUP_FILE_REGEX,
  validateCategory,
  validateContracting,
  validateSignupData,
  type SponsorCategory,
  type SponsorCategoryWithUsage,
  type SponsorContracting,
  type SponsorHistoryEntry,
  type SponsorHistoryType,
  type SponsorInviteStatus,
  type SponsorInviteSummary,
  type SponsorPrivateRecord,
  type SponsorSignupData,
  type SponsorVisual,
} from '../../shared/sponsorship';
import { clientKeyFromIp, slugify } from '../foodTruckSignup/routes';
import { detectImageType, looksLikePdf, resolveUploadsDir } from '../menuUploads';
import { authorizeTenantRole, HttpError, isSafeId, type AuthorizedUser, type TenantAuthDeps } from '../tenantAuth';
import type { EmailSender } from '../approvalNotice/routes';
import {
  DEFAULT_SETTINGS,
  type SponsorInviteRecord,
  type SponsorPublicDoc,
  type SponsorshipSettings,
  type SponsorshipStore,
} from './store';

export const SPONSOR_IMAGE_MAX_BYTES = 3 * 1024 * 1024;
export const SPONSOR_DOCUMENT_MAX_BYTES = 10 * 1024 * 1024;
export const MAX_FILES_PER_INVITE = 40;
const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;
const SUPER_ADMIN_ROLES = new Set(['super_admin_modtrax']);
const CONTENT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};
const IMAGE_EXT = /\.(png|jpg|webp)$/;
const INVALID_INVITE_MESSAGE =
  'Este link de cadastro não é válido ou expirou. Peça um novo link ao responsável pelo Chácara Conecta.';

export interface SponsorshipDeps extends TenantAuthDeps {
  getStore: () => SponsorshipStore | null;
  getSender: () => EmailSender | null;
  /** Comunidade dos convites públicos. */
  tenantId: string;
  appUrl: string;
  /** Destinatário padrão do aviso de novo cadastro. */
  defaultNotifyEmail: string;
  limits?: { publicPerHour?: number; filesPerHour?: number; failedTokensPerHour?: number };
  now?: () => number;
}

// ---------------------------------------------------------------------------
// utilitários
// ---------------------------------------------------------------------------

export function hashInviteToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function newInviteToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function randomId(prefix: string, bytes = 6): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(bytes).toString('hex')}`;
}

export function createLimiter(max: number) {
  const hits = new Map<string, number[]>();
  return (key: string) => {
    const now = Date.now();
    if (hits.size > 5000) {
      for (const [k, v] of hits) if (!v.some((t) => now - t < HOUR_MS)) hits.delete(k);
    }
    const recent = (hits.get(key) || []).filter((t) => now - t < HOUR_MS);
    if (recent.length >= max) {
      hits.set(key, recent);
      throw new HttpError(429, 'rate_limited', 'Muitas tentativas seguidas. Aguarde alguns minutos e tente novamente.');
    }
    recent.push(now);
    hits.set(key, recent);
  };
}

export function sendError(res: express.Response, err: unknown, label: string) {
  if (err instanceof HttpError) {
    res.status(err.status).json({ ok: false, code: err.code, error: err.message });
    return;
  }
  // Somente a mensagem técnica: nada de corpo da requisição (pode conter dados pessoais).
  console.error(`[PATROCÍNIOS] ${label}:`, err instanceof Error ? err.message : 'erro desconhecido');
  res.status(500).json({ ok: false, code: 'sponsorship_failed', error: 'Não foi possível concluir. Tente novamente.' });
}

function unavailable(): HttpError {
  return new HttpError(503, 'store_unavailable', 'Módulo de patrocínios indisponível no servidor (Service Account).');
}

export function inviteDir(tenantId: string, inviteId: string): string {
  return path.join(resolveUploadsDir(), 'sponsor-signups', tenantId, inviteId);
}

function publicSponsorDir(tenantId: string): string {
  return path.join(resolveUploadsDir(), 'sponsors', tenantId);
}

/** Copia uma imagem do cadastro para a pasta pública dos patrocinadores (mesmo padrão de nome). */
function publishImage(tenantId: string, inviteId: string, file: string): string {
  if (!file) return '';
  if (!SPONSOR_SIGNUP_FILE_REGEX.test(file) || !IMAGE_EXT.test(file)) return '';
  const src = path.join(inviteDir(tenantId, inviteId), file);
  if (!fs.existsSync(src)) throw new HttpError(410, 'files_missing', 'Uma das imagens do cadastro não existe mais.');
  const body = fs.readFileSync(src);
  const ext = file.slice(file.lastIndexOf('.') + 1);
  const name = `sponsor-${crypto.createHash('sha256').update(body).digest('hex').slice(0, 20)}.${ext}`;
  const dir = publicSponsorDir(tenantId);
  fs.mkdirSync(dir, { recursive: true });
  const dest = path.join(dir, name);
  if (!fs.existsSync(dest)) {
    const tmp = `${dest}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, body);
    fs.renameSync(tmp, dest);
  }
  return `/uploads/sponsors/${tenantId}/${name}`;
}

function removeInviteFiles(tenantId: string, inviteId: string) {
  fs.rmSync(inviteDir(tenantId, inviteId), { recursive: true, force: true });
}

function isExpired(inv: SponsorInviteRecord, now: number): boolean {
  return Date.parse(inv.expiresAt) < now;
}

function toSummary(inv: SponsorInviteRecord, now: number): SponsorInviteSummary {
  return {
    inviteId: inv.inviteId,
    companyName: inv.companyName,
    categoryId: inv.categoryId,
    categoryName: inv.categoryName,
    status: inv.status,
    expired: inviteAcceptsEdits(inv.status) && isExpired(inv, now),
    createdAt: inv.createdAt,
    expiresAt: inv.expiresAt,
    submittedAt: inv.submittedAt,
    correctionMessage: inv.correctionMessage,
    sponsorId: inv.sponsorId,
  };
}

/** Referências de arquivos do cadastro: só as que pertencem ao convite e com tipo certo. */
function sanitizeVisualRefs(data: SponsorSignupData, files: string[]): SponsorSignupData {
  const owned = new Set(files);
  const img = (f: string) => (owned.has(f) && IMAGE_EXT.test(f) ? f : '');
  const v = data.visual;
  return {
    ...data,
    visual: {
      logo: img(v.logo),
      logoTransparent: img(v.logoTransparent),
      banner: img(v.banner),
      promoImages: v.promoImages.map(img).filter(Boolean),
      photos: v.photos.map(img).filter(Boolean),
      otherFiles: v.otherFiles.filter((f) => owned.has(f)),
      videoUrls: v.videoUrls,
    },
    benefit: { ...data.benefit, image: img(data.benefit.image), status: 'proposed' },
  };
}

/** Imagens no editor do admin: só URLs do próprio volume de patrocinadores ou https. */
function sanitizeAdminImageUrl(tenantId: string, url: string, previous: string[]): string {
  if (!url) return '';
  if (previous.includes(url)) return url;
  if (new RegExp(`^/uploads/sponsors/${tenantId}/sponsor-[a-f0-9]{20}\\.(png|jpg|webp)$`).test(url)) return url;
  if (/^https:\/\/[^\s"'<>]+$/.test(url) && url.length <= 500) return url;
  throw new HttpError(400, 'invalid_image', 'Imagem inválida. Envie o arquivo pelo botão de upload.');
}

function sanitizeAdminVisual(tenantId: string, v: SponsorVisual, prev: SponsorVisual | null, prevPublic: SponsorPublicDoc | null): SponsorVisual {
  const previous = [
    ...(prev ? [prev.logo, prev.logoTransparent, prev.banner, ...prev.promoImages, ...prev.photos] : []),
    String(prevPublic?.logoUrl || ''),
    String(prevPublic?.promotionalImageUrl || ''),
  ].filter(Boolean);
  const s = (u: string) => sanitizeAdminImageUrl(tenantId, u, previous);
  return {
    logo: s(v.logo),
    logoTransparent: s(v.logoTransparent),
    banner: s(v.banner),
    promoImages: v.promoImages.map(s).filter(Boolean),
    photos: v.photos.map(s).filter(Boolean),
    otherFiles: prev ? v.otherFiles.filter((f) => prev.otherFiles.includes(f)) : [],
    videoUrls: v.videoUrls,
  };
}

function computeUsage(
  categories: SponsorCategory[],
  publicDocs: SponsorPublicDoc[],
  privateDocs: SponsorPrivateRecord[],
): SponsorCategoryWithUsage[] {
  const statusById = new Map(publicDocs.map((d) => [d.sponsorId, String(d.status || '')]));
  return categories
    .map((c) => {
      const used = privateDocs.filter(
        (p) => p.contracting?.categoryId === c.categoryId && statusById.has(p.sponsorId) && statusById.get(p.sponsorId) !== 'expired',
      ).length;
      return { ...c, usedSlots: used, availableSlots: Math.max(0, c.slots - used) };
    })
    .sort((a, b) => b.referenceYear - a.referenceYear || a.displayPriority - b.displayPriority);
}

export function historyEntry(sponsorId: string, type: SponsorHistoryType, summary: string, authorId: string): SponsorHistoryEntry {
  return {
    entryId: randomId('sh', 5),
    sponsorId,
    type,
    summary: summary.slice(0, 1000) || SPONSOR_HISTORY_LABELS[type],
    authorId,
    createdAt: new Date().toISOString(),
  };
}

const SECTION_LABELS: Array<[keyof SponsorSignupData, string]> = [
  ['company', 'Dados empresariais'],
  ['contacts', 'Contatos'],
  ['representative', 'Representante legal'],
  ['visual', 'Identidade visual'],
];

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch] as string);
}

// ---------------------------------------------------------------------------
// rotas
// ---------------------------------------------------------------------------

export function registerSponsorshipRoutes(app: express.Express, deps: SponsorshipDeps) {
  const now = deps.now ?? (() => Date.now());
  const limitPublic = createLimiter(deps.limits?.publicPerHour ?? 300);
  const limitFiles = createLimiter(deps.limits?.filesPerHour ?? 60);
  const limitFailed = createLimiter(deps.limits?.failedTokensPerHour ?? 20);
  const ipKey = (req: express.Request) => clientKeyFromIp(req.ip || 'unknown');

  function store(): SponsorshipStore {
    const s = deps.getStore();
    if (!s) throw unavailable();
    return s;
  }

  // ----------------------------- público -----------------------------------

  /** Encontra o convite pelo token. Qualquer falha responde igual (anti-enumeração). */
  async function resolveInvite(req: express.Request): Promise<SponsorInviteRecord> {
    const key = ipKey(req);
    limitPublic(key);
    const token = String(req.headers['x-invite-token'] || '');
    const invalid = () => {
      limitFailed(key);
      return new HttpError(404, 'invite_invalid', INVALID_INVITE_MESSAGE);
    };
    if (!INVITE_TOKEN_REGEX.test(token)) throw invalid();
    const inv = await store().findInviteByTokenHash(deps.tenantId, hashInviteToken(token));
    if (!inv || inv.status === 'revoked' || inv.status === 'rejected') throw invalid();
    if (inviteAcceptsEdits(inv.status) && isExpired(inv, now())) throw invalid();
    return inv;
  }

  function publicView(inv: SponsorInviteRecord) {
    return {
      ok: true,
      status: inv.status,
      canEdit: inviteAcceptsEdits(inv.status),
      companyName: inv.companyName,
      categoryName: inv.categoryName,
      expiresAt: inv.expiresAt,
      correctionMessage: inv.status === 'correction_requested' ? inv.correctionMessage : '',
      // Depois do envio o formulário não precisa mais dos dados: não devolve CPF etc.
      draft: inviteAcceptsEdits(inv.status) ? inv.draft : null,
      privacyNotice: SPONSOR_PRIVACY_NOTICE,
      privacyVersion: PRIVACY_NOTICE_VERSION,
    };
  }

  app.post('/api/v1/public/sponsor-invite/open', async (req, res) => {
    try {
      const inv = await resolveInvite(req);
      res.setHeader('Cache-Control', 'no-store');
      res.json(publicView(inv));
    } catch (err) {
      sendError(res, err, 'Abrir convite');
    }
  });

  app.put('/api/v1/public/sponsor-invite/draft', async (req, res) => {
    try {
      const inv = await resolveInvite(req);
      if (!inviteAcceptsEdits(inv.status)) throw new HttpError(409, 'locked', 'Este cadastro já foi enviado.');
      const data = sanitizeVisualRefs(normalizeSignupData(req.body?.data), inv.files);
      await store().updateInvite(deps.tenantId, inv.inviteId, { draft: data }, ['active', 'correction_requested']);
      const check = validateSignupData(data, 'draft');
      res.json({ ok: true, savedAt: new Date().toISOString(), warnings: check.errors });
    } catch (err) {
      sendError(res, err, 'Salvar rascunho');
    }
  });

  app.post(
    '/api/v1/public/sponsor-invite/file',
    (req, res, next) => {
      try {
        limitFiles(ipKey(req));
        next();
      } catch (err) {
        sendError(res, err, 'Limite de envio');
      }
    },
    express.raw({ type: Object.values(CONTENT_TYPES), limit: SPONSOR_DOCUMENT_MAX_BYTES }),
    async (req, res) => {
      try {
        const inv = await resolveInvite(req);
        if (!inviteAcceptsEdits(inv.status)) throw new HttpError(409, 'locked', 'Este cadastro já foi enviado.');
        if (inv.files.length >= MAX_FILES_PER_INVITE) {
          throw new HttpError(413, 'too_many_files', 'Limite de arquivos deste cadastro atingido. Remova algum material.');
        }
        const kind = String(req.query.kind || '');
        if (kind !== 'image' && kind !== 'document') throw new HttpError(400, 'invalid_kind', 'Tipo de arquivo inválido.');
        const body = req.body;
        if (!Buffer.isBuffer(body) || body.length === 0) throw new HttpError(400, 'empty_body', 'Arquivo vazio.');
        const image = detectImageType(body);
        const ext = image ?? (kind === 'document' && looksLikePdf(body) ? 'pdf' : null);
        if (!ext) {
          throw new HttpError(415, 'invalid_type', kind === 'image' ? 'Envie uma imagem JPG, PNG ou WebP.' : 'Envie PDF ou imagem (JPG, PNG, WebP).');
        }
        if (ext !== 'pdf' && body.length > SPONSOR_IMAGE_MAX_BYTES) throw new HttpError(413, 'too_large', 'Imagem maior que 3 MB.');
        const file = `sps-${crypto.randomBytes(12).toString('hex')}.${ext}`;
        const dir = inviteDir(deps.tenantId, inv.inviteId);
        fs.mkdirSync(dir, { recursive: true });
        const finalPath = path.join(dir, file);
        const tmp = `${finalPath}.${process.pid}.tmp`;
        fs.writeFileSync(tmp, body);
        fs.renameSync(tmp, finalPath);
        await store().updateInvite(deps.tenantId, inv.inviteId, { files: [...inv.files, file] }, ['active', 'correction_requested']);
        res.status(201).json({ ok: true, file });
      } catch (err) {
        sendError(res, err, 'Envio de arquivo');
      }
    },
  );

  app.use('/api/v1/public/sponsor-invite/file', ((err, _req, res, next) => {
    if (err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({ ok: false, code: 'too_large', error: 'Arquivo maior que 10 MB.' });
      return;
    }
    next(err);
  }) as express.ErrorRequestHandler);

  function sendPrivateFile(res: express.Response, tenantId: string, inv: SponsorInviteRecord, name: string) {
    if (!SPONSOR_SIGNUP_FILE_REGEX.test(name) || !inv.files.includes(name)) {
      res.status(404).end();
      return;
    }
    const filePath = path.join(inviteDir(tenantId, inv.inviteId), name);
    if (!fs.existsSync(filePath)) {
      res.status(404).end();
      return;
    }
    res.setHeader('Content-Type', CONTENT_TYPES[name.slice(name.lastIndexOf('.') + 1)]);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.sendFile(filePath);
  }

  app.get('/api/v1/public/sponsor-invite/file/:name', async (req, res) => {
    try {
      const inv = await resolveInvite(req);
      sendPrivateFile(res, deps.tenantId, inv, String(req.params.name || ''));
    } catch (err) {
      sendError(res, err, 'Ler arquivo');
    }
  });

  app.post('/api/v1/public/sponsor-invite/submit', async (req, res) => {
    try {
      const inv = await resolveInvite(req);
      if (!inviteAcceptsEdits(inv.status)) throw new HttpError(409, 'locked', 'Este cadastro já foi enviado.');
      if (req.body?.privacyAccepted !== true) {
        throw new HttpError(400, 'privacy_required', 'É preciso confirmar a leitura do aviso de privacidade.');
      }
      const data = sanitizeVisualRefs(normalizeSignupData(req.body?.data), inv.files);
      const check = validateSignupData(data, 'submit');
      if (!check.valid) throw new HttpError(400, 'invalid_input', check.errors.join(' '));
      const ts = new Date().toISOString();
      await store().updateInvite(
        deps.tenantId,
        inv.inviteId,
        { draft: data, status: 'submitted', submittedAt: ts, privacyAcceptedAt: ts, correctionMessage: '' },
        ['active', 'correction_requested'],
      );
      void notifyAdmin(inv, data).catch((err) =>
        console.error('[PATROCÍNIOS] Aviso por e-mail falhou:', err instanceof Error ? err.message : 'erro'),
      );
      res.status(201).json({ ok: true });
    } catch (err) {
      sendError(res, err, 'Enviar cadastro');
    }
  });

  async function notifyAdmin(inv: SponsorInviteRecord, data: SponsorSignupData) {
    const sender = deps.getSender();
    if (!sender) return;
    const settings = await store().getSettings(deps.tenantId);
    const to = isValidEmail(settings.notifyEmail) ? settings.notifyEmail : deps.defaultNotifyEmail;
    if (!isValidEmail(to)) return;
    const company = data.company.tradeName || inv.companyName;
    const link = `${deps.appUrl.replace(/\/+$/, '')}/admin`;
    await sender.send({
      to,
      subject: `Novo cadastro de patrocinador aguardando análise: ${company}`,
      text: `${company} enviou o cadastro de patrocinador (${inv.categoryName}). Analise em ${link} › Patrocínios › Convites.`,
      html: `<p><strong>${escapeHtml(company)}</strong> enviou o cadastro de patrocinador (${escapeHtml(inv.categoryName)}).</p><p>Analise em <a href="${link}">${link}</a> › Patrocínios › Convites.</p><p>Nada é publicado sem a sua aprovação.</p>`,
    });
  }

  // ----------------------------- super admin --------------------------------

  async function requireSuperAdmin(req: express.Request): Promise<{ tenantId: string; user: AuthorizedUser; s: SponsorshipStore }> {
    const tenantId = String(req.query.tenantId || '');
    const user = await authorizeTenantRole(req, tenantId, SUPER_ADMIN_ROLES, deps);
    if (user.role !== 'super_admin_modtrax') {
      throw new HttpError(403, 'forbidden', 'Somente o administrador responsável acessa a gestão de patrocínios.');
    }
    return { tenantId, user, s: store() };
  }

  function admin(
    method: 'get' | 'post' | 'put',
    route: string,
    label: string,
    handler: (ctx: { req: express.Request; tenantId: string; user: AuthorizedUser; s: SponsorshipStore }) => Promise<unknown>,
  ) {
    app[method](`/api/v1/sponsorship${route}`, async (req, res) => {
      try {
        const ctx = await requireSuperAdmin(req);
        const out = await handler({ req, ...ctx });
        res.setHeader('Cache-Control', 'no-store');
        res.json({ ok: true, ...(out as object) });
      } catch (err) {
        sendError(res, err, label);
      }
    });
  }

  function param(req: express.Request, name: string): string {
    const v = String(req.params[name] || '');
    if (!isSafeId(v, 3)) throw new HttpError(400, 'invalid_id', 'Identificador inválido.');
    return v;
  }

  // Configurações
  admin('get', '/settings', 'Ler configurações', async ({ tenantId, s }) => ({ settings: await s.getSettings(tenantId) }));
  admin('put', '/settings', 'Salvar configurações', async ({ req, tenantId, s }) => {
    const days = Math.trunc(Number(req.body?.inviteValidityDays));
    const email = String(req.body?.notifyEmail || '').trim().toLowerCase();
    if (!(days >= 1 && days <= 180)) throw new HttpError(400, 'invalid_input', 'A validade do convite deve ficar entre 1 e 180 dias.');
    if (email && !isValidEmail(email)) throw new HttpError(400, 'invalid_input', 'E-mail de aviso inválido.');
    const settings: SponsorshipSettings = { ...DEFAULT_SETTINGS, inviteValidityDays: days, notifyEmail: email };
    await s.saveSettings(tenantId, settings);
    return { settings };
  });

  // Categorias
  async function categoriesWithUsage(tenantId: string, s: SponsorshipStore) {
    const [cats, sp] = await Promise.all([s.listCategories(tenantId), s.listSponsors(tenantId)]);
    return { categories: computeUsage(cats, sp.publicDocs, sp.privateDocs), sponsors: sp };
  }

  admin('get', '/categories', 'Listar categorias', async ({ tenantId, s }) => ({
    categories: (await categoriesWithUsage(tenantId, s)).categories,
  }));

  async function saveCategory(tenantId: string, s: SponsorshipStore, raw: unknown, id: string | null) {
    const c = normalizeCategoryInput(raw, tenantId);
    if (id) c.categoryId = id;
    else c.categoryId = `${slugify(c.name).slice(0, 40)}-${c.referenceYear}-${crypto.randomBytes(2).toString('hex')}`;
    const check = validateCategory(c);
    if (!check.valid) throw new HttpError(400, 'invalid_input', check.errors.join(' '));
    const prev = id ? await s.getCategory(tenantId, id) : null;
    if (id && !prev) throw new HttpError(404, 'not_found', 'Categoria não encontrada.');
    const ts = new Date().toISOString();
    const doc: SponsorCategory = { ...c, createdAt: prev?.createdAt || ts, updatedAt: ts };
    await s.saveCategory(tenantId, doc);
    return { category: doc };
  }

  admin('post', '/categories', 'Criar categoria', ({ req, tenantId, s }) => saveCategory(tenantId, s, req.body, null));
  admin('put', '/categories/:id', 'Salvar categoria', ({ req, tenantId, s }) => saveCategory(tenantId, s, req.body, param(req, 'id')));
  admin('post', '/categories/seed', 'Criar categorias iniciais', async ({ req, tenantId, s }) => {
    const year = Math.trunc(Number(req.body?.year)) || new Date().getFullYear() + 1;
    if (year < 2024 || year > 2100) throw new HttpError(400, 'invalid_input', 'Ano inválido.');
    const existing = await s.listCategories(tenantId);
    if (existing.some((c) => c.referenceYear === year)) {
      throw new HttpError(409, 'already_exists', `Já existem categorias para ${year}.`);
    }
    const ts = new Date().toISOString();
    const created = buildDefaultSponsorCategories(tenantId, year).map((c) => ({ ...c, createdAt: ts, updatedAt: ts }));
    for (const c of created) await s.saveCategory(tenantId, c);
    return { categories: created };
  });

  // Painel
  admin('get', '/overview', 'Painel', async ({ tenantId, s }) => {
    const [{ categories, sponsors }, invites] = await Promise.all([categoriesWithUsage(tenantId, s), s.listInvites(tenantId)]);
    const today = new Date(now()).toISOString().slice(0, 10);
    const published = sponsors.publicDocs.filter(
      (d) => d.status === 'active' && (!d.validUntil || String(d.validUntil) >= today),
    );
    const active = categories.filter((c) => c.status === 'active');
    return {
      overview: {
        activeSponsors: published.length,
        totalSponsors: sponsors.publicDocs.length,
        unpublishedSponsors: sponsors.publicDocs.filter((d) => d.status !== 'active').length,
        slotsTotal: active.reduce((n, c) => n + c.slots, 0),
        slotsUsed: active.reduce((n, c) => n + c.usedSlots, 0),
        slotsAvailable: active.reduce((n, c) => n + c.availableSlots, 0),
        pendingReview: invites.filter((i) => i.status === 'submitted').length,
        correctionRequested: invites.filter((i) => i.status === 'correction_requested').length,
        openInvites: invites.filter((i) => i.status === 'active' && !isExpired(i, now())).length,
        categories: active.map((c) => ({
          categoryId: c.categoryId, name: c.name, color: c.color, slots: c.slots, usedSlots: c.usedSlots,
          availableSlots: c.availableSlots, referenceYear: c.referenceYear,
        })),
      },
    };
  });

  // Convites
  admin('get', '/invites', 'Listar convites', async ({ tenantId, s }) => ({
    invites: (await s.listInvites(tenantId)).map((i) => toSummary(i, now())),
  }));

  admin('post', '/invites', 'Criar convite', async ({ req, tenantId, user, s }) => {
    const companyName = String(req.body?.companyName || '').trim().slice(0, 120);
    if (companyName.length < 2) throw new HttpError(400, 'invalid_input', 'Informe o nome da empresa convidada.');
    const categoryId = String(req.body?.categoryId || '');
    const category = isSafeId(categoryId, 3) ? await s.getCategory(tenantId, categoryId) : null;
    if (!category) throw new HttpError(400, 'invalid_input', 'Escolha a categoria pretendida.');
    const settings = await s.getSettings(tenantId);
    const days = Math.trunc(Number(req.body?.validityDays)) || settings.inviteValidityDays;
    if (days < 1 || days > 180) throw new HttpError(400, 'invalid_input', 'A validade deve ficar entre 1 e 180 dias.');
    const token = newInviteToken();
    const ts = new Date(now()).toISOString();
    const rec: SponsorInviteRecord = {
      inviteId: randomId('inv'),
      tenantId,
      tokenHash: hashInviteToken(token),
      companyName,
      categoryId: category.categoryId,
      categoryName: category.name,
      status: 'active',
      createdAt: ts,
      createdBy: user.uid,
      updatedAt: ts,
      expiresAt: new Date(now() + days * DAY_MS).toISOString(),
      draft: null,
      files: [],
      submittedAt: '',
      privacyAcceptedAt: '',
      correctionMessage: '',
      rejectionReason: '',
      reviewedAt: '',
      reviewedBy: '',
      sponsorId: '',
    };
    if (tenantId !== deps.tenantId) {
      throw new HttpError(400, 'invalid_tenant', 'Convites públicos estão disponíveis apenas para a comunidade principal.');
    }
    await s.createInvite(tenantId, rec);
    // O link (com o token) só existe nesta resposta: o banco guarda apenas o hash.
    return { invite: toSummary(rec, now()), link: buildSponsorInviteLink(deps.appUrl, token) };
  });

  async function loadInvite(tenantId: string, s: SponsorshipStore, id: string) {
    const inv = await s.getInvite(tenantId, id);
    if (!inv) throw new HttpError(404, 'not_found', 'Convite não encontrado.');
    return inv;
  }

  admin('get', '/invites/:id', 'Detalhe do convite', async ({ req, tenantId, s }) => {
    const inv = await loadInvite(tenantId, s, param(req, 'id'));
    return { invite: toSummary(inv, now()), draft: inv.draft, files: inv.files, rejectionReason: inv.rejectionReason };
  });

  app.get('/api/v1/sponsorship/invites/:id/file/:name', async (req, res) => {
    try {
      const { tenantId, s } = await requireSuperAdmin(req);
      const inv = await loadInvite(tenantId, s, param(req, 'id'));
      sendPrivateFile(res, tenantId, inv, String(req.params.name || ''));
    } catch (err) {
      sendError(res, err, 'Arquivo do convite');
    }
  });

  admin('post', '/invites/:id/revoke', 'Revogar convite', async ({ req, tenantId, user, s }) => {
    const id = param(req, 'id');
    const inv = await s.updateInvite(
      tenantId, id,
      { status: 'revoked', reviewedAt: new Date().toISOString(), reviewedBy: user.uid, draft: null, files: [] },
      ['active', 'correction_requested', 'submitted'],
    );
    removeInviteFiles(tenantId, id);
    return { invite: toSummary(inv, now()) };
  });

  admin('post', '/invites/:id/rotate', 'Gerar novo link', async ({ req, tenantId, s }) => {
    const id = param(req, 'id');
    const settings = await s.getSettings(tenantId);
    const token = newInviteToken();
    const inv = await s.updateInvite(
      tenantId, id,
      { tokenHash: hashInviteToken(token), expiresAt: new Date(now() + settings.inviteValidityDays * DAY_MS).toISOString() },
      ['active', 'correction_requested', 'submitted'],
    );
    return { invite: toSummary(inv, now()), link: buildSponsorInviteLink(deps.appUrl, token) };
  });

  admin('post', '/invites/:id/request-correction', 'Pedir correção', async ({ req, tenantId, s }) => {
    const id = param(req, 'id');
    const message = String(req.body?.message || '').trim().slice(0, 800);
    if (message.length < 5) throw new HttpError(400, 'invalid_input', 'Explique o que precisa ser corrigido.');
    const settings = await s.getSettings(tenantId);
    const cur = await loadInvite(tenantId, s, id);
    const minExpiry = now() + 7 * DAY_MS;
    const expiresAt = Date.parse(cur.expiresAt) < minExpiry
      ? new Date(now() + settings.inviteValidityDays * DAY_MS).toISOString()
      : cur.expiresAt;
    const inv = await s.updateInvite(tenantId, id, { status: 'correction_requested', correctionMessage: message, expiresAt }, ['submitted']);
    return { invite: toSummary(inv, now()) };
  });

  admin('post', '/invites/:id/reject', 'Recusar cadastro', async ({ req, tenantId, user, s }) => {
    const id = param(req, 'id');
    const reason = String(req.body?.reason || '').trim().slice(0, 800);
    const inv = await s.updateInvite(
      tenantId, id,
      { status: 'rejected', rejectionReason: reason, reviewedAt: new Date().toISOString(), reviewedBy: user.uid, draft: null, files: [] },
      ['submitted', 'correction_requested', 'active'],
    );
    removeInviteFiles(tenantId, id);
    return { invite: toSummary(inv, now()) };
  });

  admin('post', '/invites/:id/approve', 'Aprovar cadastro', async ({ req, tenantId, user, s }) => {
    const id = param(req, 'id');
    const inv = await loadInvite(tenantId, s, id);
    if (inv.status !== 'submitted') throw new HttpError(409, 'invalid_status', 'Só cadastros aguardando análise podem ser aprovados.');
    const data = sanitizeVisualRefs(normalizeSignupData(inv.draft), inv.files);
    const check = validateSignupData(data, 'submit');
    if (!check.valid) throw new HttpError(400, 'invalid_input', `Cadastro incompleto: ${check.errors.join(' ')}`);

    const categoryId = String(req.body?.categoryId || inv.categoryId);
    const { categories } = await categoriesWithUsage(tenantId, s);
    const category = categories.find((c) => c.categoryId === categoryId);
    if (!category) throw new HttpError(400, 'invalid_input', 'Categoria não encontrada.');
    if (category.availableSlots <= 0) {
      throw new HttpError(409, 'no_slots', `As cotas de "${category.name}" estão esgotadas. Aumente as vagas em Categorias e cotas ou escolha outra categoria.`);
    }

    const pub = (f: string) => publishImage(tenantId, id, f);
    const visual: SponsorVisual = {
      logo: pub(data.visual.logo),
      logoTransparent: pub(data.visual.logoTransparent),
      banner: pub(data.visual.banner),
      promoImages: data.visual.promoImages.map(pub).filter(Boolean),
      photos: data.visual.photos.map(pub).filter(Boolean),
      otherFiles: data.visual.otherFiles,
      videoUrls: data.visual.videoUrls,
    };
    const approvedData: SponsorSignupData = { ...data, visual, benefit: { ...data.benefit, image: pub(data.benefit.image) } };
    const sponsorId = `sp-${slugify(data.company.tradeName || inv.companyName).slice(0, 40)}-${crypto.randomBytes(3).toString('hex')}`;
    const ts = new Date().toISOString();
    const publicDoc: SponsorPublicDoc = {
      sponsorId,
      tenantId,
      ...buildSponsorPublicFields(approvedData, category),
      validFrom: category.validFrom,
      validUntil: category.validUntil,
      displayOrder: category.displayPriority,
      eventIds: [],
      tvImpressionsCount: 0,
      appViewsCount: 0,
      // Nunca publica sozinho: o administrador publica depois de conferir.
      status: 'inactive',
      authorId: user.uid,
    };
    const privateDoc: SponsorPrivateRecord = {
      ...approvedData,
      sponsorId,
      tenantId,
      contracting: {
        ...emptyContracting(category.referenceYear),
        categoryId: category.categoryId,
        startDate: category.validFrom,
        endDate: category.validUntil,
      },
      inviteId: id,
      privacyAcceptedAt: inv.privacyAcceptedAt,
      createdAt: ts,
      updatedAt: ts,
    };
    await s.createSponsor(
      tenantId,
      publicDoc,
      privateDoc,
      historyEntry(sponsorId, 'created', `Cadastro recebido por convite e aprovado (${category.name}).`, user.uid),
      { id, patch: { status: 'approved', sponsorId, reviewedAt: ts, reviewedBy: user.uid }, allowed: ['submitted'] },
    );
    return { sponsorId };
  });

  // Patrocinadores
  function listItem(pub: SponsorPublicDoc, priv: SponsorPrivateRecord | undefined) {
    return {
      sponsorId: pub.sponsorId,
      companyName: String(pub.companyName || ''),
      legalName: priv?.company.legalName || '',
      tier: String(pub.tier || 'official'),
      category: String(pub.category || ''),
      categoryId: priv?.contracting.categoryId || String(pub.categoryId || ''),
      status: String(pub.status || 'inactive'),
      validFrom: String(pub.validFrom || ''),
      validUntil: String(pub.validUntil || ''),
      logoUrl: String(pub.logoUrl || ''),
      hasPrivateRecord: Boolean(priv),
    };
  }

  admin('get', '/sponsors', 'Listar patrocinadores', async ({ tenantId, s }) => {
    const { publicDocs, privateDocs } = await s.listSponsors(tenantId);
    const privById = new Map(privateDocs.map((p) => [p.sponsorId, p]));
    return { sponsors: publicDocs.map((p) => listItem(p, privById.get(p.sponsorId))) };
  });

  /** Patrocinador antigo (sem registro privado): monta o cadastro a partir da vitrine. */
  function privateFromPublic(tenantId: string, pub: SponsorPublicDoc): SponsorPrivateRecord {
    const base = normalizeSignupData({
      company: { tradeName: pub.companyName, description: pub.description, segment: pub.segment, productsServices: pub.productsServices },
      contacts: {
        phone: pub.contactPhone, whatsapp: pub.whatsapp, instagram: pub.instagram, facebook: pub.facebook,
        website: pub.websiteUrl, businessHours: pub.businessHours,
      },
      visual: {
        logo: pub.logoUrl, logoTransparent: pub.logoTransparentUrl, banner: pub.promotionalImageUrl,
        promoImages: pub.galleryUrls, videoUrls: pub.videoUrls,
      },
    });
    const ts = new Date().toISOString();
    return {
      ...base,
      sponsorId: pub.sponsorId,
      tenantId,
      contracting: { ...emptyContracting(), categoryId: String(pub.categoryId || ''), startDate: String(pub.validFrom || ''), endDate: String(pub.validUntil || '') },
      inviteId: '',
      privacyAcceptedAt: '',
      createdAt: ts,
      updatedAt: ts,
    };
  }

  admin('get', '/sponsors/:id', 'Detalhe do patrocinador', async ({ req, tenantId, s }) => {
    const id = param(req, 'id');
    const { publicDoc, privateDoc } = await s.getSponsor(tenantId, id);
    if (!publicDoc) throw new HttpError(404, 'not_found', 'Patrocinador não encontrado.');
    const history = await s.listHistory(tenantId, id);
    return {
      sponsor: listItem(publicDoc, privateDoc ?? undefined),
      record: privateDoc ?? privateFromPublic(tenantId, publicDoc),
      displayOrder: Number(publicDoc.displayOrder ?? 10),
      history,
    };
  });

  async function resolveCategory(tenantId: string, s: SponsorshipStore, contracting: SponsorContracting) {
    if (!contracting.categoryId) return null;
    const c = await s.getCategory(tenantId, contracting.categoryId);
    if (!c) throw new HttpError(400, 'invalid_input', 'Categoria da contratação não encontrada.');
    return c;
  }

  function validateAdminProfile(profile: SponsorSignupData, contracting: SponsorContracting) {
    const errors = [...validateSignupData(profile, 'draft').errors, ...validateContracting(contracting).errors];
    if (profile.company.tradeName.length < 2) errors.push('Informe o nome fantasia.');
    if (errors.length) throw new HttpError(400, 'invalid_input', errors.join(' '));
  }

  admin('post', '/sponsors', 'Criar patrocinador', async ({ req, tenantId, user, s }) => {
    const contracting = normalizeContracting(req.body?.contracting);
    const profileRaw = normalizeSignupData(req.body?.profile);
    const profile = { ...profileRaw, visual: sanitizeAdminVisual(tenantId, profileRaw.visual, null, null) };
    validateAdminProfile(profile, contracting);
    const category = await resolveCategory(tenantId, s, contracting);
    const sponsorId = `sp-${slugify(profile.company.tradeName).slice(0, 40)}-${crypto.randomBytes(3).toString('hex')}`;
    const ts = new Date().toISOString();
    await s.createSponsor(
      tenantId,
      {
        sponsorId, tenantId, ...buildSponsorPublicFields(profile, category),
        validFrom: contracting.startDate || category?.validFrom || '',
        validUntil: contracting.endDate || category?.validUntil || '',
        displayOrder: category?.displayPriority ?? 10,
        eventIds: [], tvImpressionsCount: 0, appViewsCount: 0, status: 'inactive', authorId: user.uid,
      },
      { ...profile, sponsorId, tenantId, contracting, inviteId: '', privacyAcceptedAt: '', createdAt: ts, updatedAt: ts },
      historyEntry(sponsorId, 'created', 'Cadastro criado pelo administrador.', user.uid),
    );
    return { sponsorId };
  });

  admin('put', '/sponsors/:id', 'Salvar patrocinador', async ({ req, tenantId, user, s }) => {
    const id = param(req, 'id');
    const { publicDoc, privateDoc } = await s.getSponsor(tenantId, id);
    if (!publicDoc) throw new HttpError(404, 'not_found', 'Patrocinador não encontrado.');
    const prev = privateDoc ?? privateFromPublic(tenantId, publicDoc);
    const contracting = normalizeContracting(req.body?.contracting);
    const raw = normalizeSignupData(req.body?.profile);
    const profile: SponsorSignupData = { ...raw, visual: sanitizeAdminVisual(tenantId, raw.visual, prev.visual, publicDoc) };
    validateAdminProfile(profile, contracting);
    const category = await resolveCategory(tenantId, s, contracting);

    const fields = buildSponsorPublicFields(profile, category);
    const publicPatch: Record<string, unknown> = category
      ? { ...fields }
      : { ...fields, tier: publicDoc.tier || 'official', category: publicDoc.category || 'Patrocinador Oficial', categoryId: '', categoryColor: '' };
    const order = Number(req.body?.displayOrder);
    if (Number.isInteger(order) && order >= 0 && order <= 999) publicPatch.displayOrder = order;
    if (contracting.startDate) publicPatch.validFrom = contracting.startDate;
    if (contracting.endDate) publicPatch.validUntil = contracting.endDate;

    const changed = SECTION_LABELS.filter(([k]) => JSON.stringify(prev[k]) !== JSON.stringify(profile[k])).map(([, l]) => l);
    const history: SponsorHistoryEntry[] = [];
    if (!privateDoc) history.push(historyEntry(id, 'profile_updated', 'Cadastro completo criado a partir da vitrine existente.', user.uid));
    if (changed.length) history.push(historyEntry(id, 'profile_updated', `Alterado: ${changed.join(', ')}.`, user.uid));
    if (JSON.stringify(prev.benefit) !== JSON.stringify(profile.benefit)) {
      history.push(historyEntry(id, 'benefit_updated', `Benefício: ${profile.benefit.participates ? profile.benefit.title || 'sem título' : 'não participa'} (${profile.benefit.status}).`, user.uid));
    }
    if (JSON.stringify(prev.contracting) !== JSON.stringify(contracting)) {
      history.push(historyEntry(id, 'contracting_updated', `Dados de contratação atualizados${category ? ` (${category.name})` : ''}.`, user.uid));
    }
    const next: SponsorPrivateRecord = { ...prev, ...profile, contracting, updatedAt: new Date().toISOString() };
    await s.updateSponsor(tenantId, id, publicPatch, next, history);
    return { saved: true, changes: history.length };
  });

  admin('post', '/sponsors/:id/publish', 'Publicar patrocinador', async ({ req, tenantId, user, s }) => {
    const id = param(req, 'id');
    const { publicDoc } = await s.getSponsor(tenantId, id);
    if (!publicDoc) throw new HttpError(404, 'not_found', 'Patrocinador não encontrado.');
    if (!publicDoc.logoUrl) throw new HttpError(400, 'invalid_input', 'Envie o logotipo antes de publicar.');
    const from = String(req.body?.validFrom ?? publicDoc.validFrom ?? '');
    const until = String(req.body?.validUntil ?? publicDoc.validUntil ?? '');
    for (const d of [from, until]) if (d && !/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new HttpError(400, 'invalid_input', 'Datas no formato AAAA-MM-DD.');
    if (from && until && until < from) throw new HttpError(400, 'invalid_input', 'Fim da exibição anterior ao início.');
    await s.updateSponsor(
      tenantId, id,
      { status: 'active', validFrom: from, validUntil: until },
      null,
      [historyEntry(id, 'published', `Publicado na vitrine${until ? ` até ${until.split('-').reverse().join('/')}` : ''}.`, user.uid)],
    );
    return { status: 'active' };
  });

  admin('post', '/sponsors/:id/unpublish', 'Retirar da vitrine', async ({ req, tenantId, user, s }) => {
    const id = param(req, 'id');
    const { publicDoc } = await s.getSponsor(tenantId, id);
    if (!publicDoc) throw new HttpError(404, 'not_found', 'Patrocinador não encontrado.');
    await s.updateSponsor(tenantId, id, { status: 'inactive' }, null, [historyEntry(id, 'unpublished', 'Retirado da vitrine.', user.uid)]);
    return { status: 'inactive' };
  });

  admin('post', '/sponsors/:id/notes', 'Observação', async ({ req, tenantId, user, s }) => {
    const id = param(req, 'id');
    const text = String(req.body?.text || '').trim();
    if (text.length < 2 || text.length > 1000) throw new HttpError(400, 'invalid_input', 'A observação deve ter entre 2 e 1000 caracteres.');
    const { publicDoc } = await s.getSponsor(tenantId, id);
    if (!publicDoc) throw new HttpError(404, 'not_found', 'Patrocinador não encontrado.');
    const entry = historyEntry(id, 'note', text, user.uid);
    await s.addHistory(tenantId, entry);
    return { entry };
  });
}

/** Status de convite visível ao admin (com expiração calculada). */
export type { SponsorInviteStatus };
