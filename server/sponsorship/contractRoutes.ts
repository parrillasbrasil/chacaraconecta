/**
 * CHÁCARA CONECTA — GESTÃO DE PATROCÍNIOS (FASE 2): CONTRATOS E FINANCEIRO — API
 *
 * Somente super admin (?tenantId=), prefixo /api/v1/sponsorship:
 *   GET|PUT  /contractor                         dados privados do contratado, foro, alertas
 *   GET      /templates   POST /templates/seed   PUT /templates/:id   POST /templates/:id/approve
 *   GET      /contracts   POST /contracts {sponsorId}
 *   GET|PUT  /contracts/:id                      (PUT só em rascunho / aguardando aprovação)
 *   POST     /contracts/:id/status {to, note}    transições (congela o texto em "aguardando assinatura")
 *   GET      /contracts/:id/pdf                  PDF gerado (rascunho sai com marca "MINUTA")
 *   POST     /contracts/:id/signed               (PDF binário) contrato assinado → "Assinado"
 *   GET      /contracts/:id/signed               PDF assinado
 *   POST     /contracts/:id/share | /share/revoke  link temporário (7 dias) para o patrocinador baixar
 *   POST     /contracts/:id/new-version | /renew
 *   POST     /contracts/:id/schedule {mode, installments?, firstDueDate?, custom?}
 *   GET      /finance?year=      GET /alerts      GET /documents
 *   POST     /receivables/:id/payments {date, amountCents, method, note}
 *   POST     /receivables/:id/payments/:pid/void {reason}
 *   POST     /receivables/:id/payments/:pid/proof (imagem/PDF)   GET …/proof   GET …/receipt
 *   POST     /receivables/:id/adjust {discountCents, surchargeCents, note}
 *   POST     /receivables/:id/cancel {reason}
 *   POST     /receivables/renegotiate {receivableIds, plan, note}
 * Público:
 *   GET /api/v1/public/sponsor-contract/:token   PDF do contrato pelo link temporário
 *
 * Contratos formalizados (a partir de "aguardando assinatura") são imutáveis: mudanças geram nova
 * versão ou aditivo. Arquivos ficam em pastas que o servidor NÃO publica (sem rota estática).
 * Nenhum CPF, valor de documento ou corpo de requisição vai para os logs.
 */

import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import path from 'path';
import {
  formatCentsBrl,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
  type SponsorPrivateRecord,
} from '../../shared/sponsorship';
import {
  buildDefaultContractClauses,
  buildInstallmentPlan,
  buildPartiesSnapshot,
  COMMITTED_CONTRACT_STATUSES,
  CONTRACT_KIND_LABELS,
  CONTRACT_STATUS_LABELS,
  CONTRACT_TRANSITIONS,
  contractValues,
  EDITABLE_CONTRACT_STATUSES,
  emptyContractTerms,
  formatCnpj,
  formatCpf,
  formatDateBr,
  isContractFrozen,
  isReceivableOverdue,
  maskCpf,
  missingContractorFields,
  missingInRendered,
  normalizeClauses,
  normalizeContractorSettings,
  normalizeContractTerms,
  RECEIPT_DISCLAIMER,
  receivableNetCents,
  receivableOpenCents,
  receivablePaidCents,
  receivableStatus,
  renderClauses,
  validateClauses,
  validateContractorSettings,
  validateContractTerms,
  type ContractEvent,
  type ContractKind,
  type ContractStatus,
  type ContractTemplate,
  type ContractTerms,
  type InstallmentPlanItem,
  type ReceivablePayment,
  type SponsorContract,
  type SponsorReceivable,
} from '../../shared/sponsorshipContracts';
import { detectImageType, looksLikePdf, resolveUploadsDir } from '../menuUploads';
import { authorizeTenantRole, HttpError, isSafeId, type AuthorizedUser, type TenantAuthDeps } from '../tenantAuth';
import type { ContractsStore } from './contractsStore';
import { renderContractPdf, renderReceiptPdf } from './pdf';
import { createLimiter, historyEntry, sendError } from './routes';
import type { SponsorshipStore } from './store';

const SUPER_ADMIN_ROLES = new Set(['super_admin_modtrax']);
const PDF_MAX_BYTES = 10 * 1024 * 1024;
const PROOF_IMAGE_MAX_BYTES = 5 * 1024 * 1024;
const SHARE_DAYS = 7;
const DAY_MS = 24 * 3600_000;
const SHARE_TOKEN_REGEX = /^[A-Za-z0-9_-]{43}$/;
const DEFAULT_TEMPLATE_ID = 'padrao';
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const CONTENT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  png: 'image/png',
  jpg: 'image/jpeg',
  webp: 'image/webp',
};

export interface SponsorshipContractDeps extends TenantAuthDeps {
  getStore: () => SponsorshipStore | null;
  getContractsStore: () => ContractsStore | null;
  appUrl: string;
  limits?: { sharePerHour?: number };
  now?: () => number;
}

function randomId(prefix: string, bytes = 6): string {
  return `${prefix}-${Date.now().toString(36)}-${crypto.randomBytes(bytes).toString('hex')}`;
}

export function hashShareToken(token: string): string {
  return crypto.createHash('sha256').update(token, 'utf8').digest('hex');
}

export function contractDir(tenantId: string, contractId: string): string {
  return path.join(resolveUploadsDir(), 'sponsor-contracts', tenantId, contractId);
}

export function receivableDir(tenantId: string, receivableId: string): string {
  return path.join(resolveUploadsDir(), 'sponsor-finance', tenantId, receivableId);
}

function writeAtomic(filePath: string, data: Uint8Array) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, data);
  fs.renameSync(tmp, filePath);
}

function sha256(data: Uint8Array): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

/** Data de hoje no fuso de São Paulo (AAAA-MM-DD). */
export function todayInSaoPaulo(ms: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(ms));
}

function addDaysIso(iso: string, days: number): string {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function daysBetween(fromIso: string, toIso: string): number {
  return Math.round((Date.parse(`${toIso}T12:00:00Z`) - Date.parse(`${fromIso}T12:00:00Z`)) / DAY_MS);
}

function shiftYear(iso: string, years: number): string {
  if (!ISO_DATE.test(iso)) return '';
  const [y, m, d] = iso.split('-').map(Number);
  const yy = y + years;
  const last = new Date(Date.UTC(yy, m, 0)).getUTCDate();
  return `${yy}-${String(m).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

function rootNumber(number: string): string {
  return number.replace(/-(v\d+|ADT\d+)$/, '');
}

function sendPdf(res: express.Response, filePath: string, downloadName: string) {
  if (!fs.existsSync(filePath)) {
    res.status(404).json({ ok: false, code: 'not_found', error: 'Arquivo não encontrado.' });
    return;
  }
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${downloadName.replace(/[^A-Za-z0-9._-]/g, '_')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.sendFile(filePath);
}

function sendPdfBytes(res: express.Response, bytes: Uint8Array, downloadName: string) {
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `inline; filename="${downloadName.replace(/[^A-Za-z0-9._-]/g, '_')}"`);
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.end(Buffer.from(bytes));
}

/** Contrato para a tela: CPFs mascarados nas partes; o PDF continua completo. */
function contractView(c: SponsorContract) {
  const { share, ...rest } = c;
  return {
    ...rest,
    parties: c.parties
      ? {
          ...c.parties,
          contractor: { ...c.parties.contractor, cpf: maskCpf(c.parties.contractor.cpf) },
          representative: { ...c.parties.representative, cpf: maskCpf(c.parties.representative.cpf) },
        }
      : null,
    share: share ? { expiresAt: share.expiresAt } : null,
  };
}

function receivableView(r: SponsorReceivable, today: string) {
  return {
    ...r,
    netCents: receivableNetCents(r),
    paidCents: receivablePaidCents(r),
    openCents: receivableOpenCents(r),
    displayStatus: receivableStatus(r, today),
    overdue: isReceivableOverdue(r, today),
  };
}

export function registerSponsorshipContractRoutes(app: express.Express, deps: SponsorshipContractDeps) {
  const now = deps.now ?? (() => Date.now());
  const limitShare = createLimiter(deps.limits?.sharePerHour ?? 60);

  function stores(): { s: SponsorshipStore; cs: ContractsStore } {
    const s = deps.getStore();
    const cs = deps.getContractsStore();
    if (!s || !cs) {
      throw new HttpError(503, 'unavailable', 'A gestão de patrocínios está temporariamente indisponível.');
    }
    return { s, cs };
  }

  type Ctx = { req: express.Request; tenantId: string; user: AuthorizedUser; s: SponsorshipStore; cs: ContractsStore };

  async function requireSuperAdmin(req: express.Request): Promise<Omit<Ctx, 'req'>> {
    const tenantId = String(req.query.tenantId || '');
    const user = await authorizeTenantRole(req, tenantId, SUPER_ADMIN_ROLES, deps);
    if (user.role !== 'super_admin_modtrax') {
      throw new HttpError(403, 'forbidden', 'Somente o administrador responsável acessa contratos e financeiro.');
    }
    return { tenantId, user, ...stores() };
  }

  function admin(method: 'get' | 'post' | 'put', route: string, label: string, handler: (ctx: Ctx) => Promise<unknown>) {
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

  /** Rota que responde arquivo (PDF/imagem) em vez de JSON. */
  function adminFile(route: string, label: string, handler: (ctx: Ctx, res: express.Response) => Promise<void>) {
    app.get(`/api/v1/sponsorship${route}`, async (req, res) => {
      try {
        const ctx = await requireSuperAdmin(req);
        await handler({ req, ...ctx }, res);
      } catch (err) {
        sendError(res, err, label);
      }
    });
  }

  /** Envio binário (PDF ou imagem) com autenticação antes de ler o corpo. */
  function adminUpload(route: string, label: string, handler: (ctx: Ctx, body: Buffer) => Promise<unknown>) {
    app.post(
      `/api/v1/sponsorship${route}`,
      async (req, res, next) => {
        try {
          (req as unknown as { ctx: Omit<Ctx, 'req'> }).ctx = await requireSuperAdmin(req);
          next();
        } catch (err) {
          sendError(res, err, label);
        }
      },
      express.raw({ type: Object.values(CONTENT_TYPES), limit: PDF_MAX_BYTES }),
      async (req, res) => {
        try {
          const body = req.body;
          if (!Buffer.isBuffer(body) || body.length === 0) throw new HttpError(400, 'empty_body', 'Arquivo vazio.');
          const ctx = (req as unknown as { ctx: Omit<Ctx, 'req'> }).ctx;
          const out = await handler({ req, ...ctx }, body);
          res.status(201).json({ ok: true, ...(out as object) });
        } catch (err) {
          sendError(res, err, label);
        }
      },
    );
    app.use(`/api/v1/sponsorship${route}`, ((err, _req, res, next) => {
      if (err && (err as { type?: string }).type === 'entity.too.large') {
        res.status(413).json({ ok: false, code: 'too_large', error: 'Arquivo maior que 10 MB.' });
        return;
      }
      next(err);
    }) as express.ErrorRequestHandler);
  }

  function param(req: express.Request, name: string): string {
    const v = String(req.params[name] || '');
    if (!isSafeId(v, 3)) throw new HttpError(400, 'invalid_id', 'Identificador inválido.');
    return v;
  }

  function event(by: string, action: string, note = ''): ContractEvent {
    return { at: new Date(now()).toISOString(), by, action, note: note.slice(0, 600) };
  }

  async function loadContract(cs: ContractsStore, tenantId: string, id: string) {
    const c = await cs.getContract(tenantId, id);
    if (!c) throw new HttpError(404, 'not_found', 'Contrato não encontrado.');
    return c;
  }

  async function loadSponsorRecord(s: SponsorshipStore, tenantId: string, sponsorId: string): Promise<SponsorPrivateRecord> {
    const { publicDoc, privateDoc } = await s.getSponsor(tenantId, sponsorId);
    if (!publicDoc) throw new HttpError(404, 'not_found', 'Patrocinador não encontrado.');
    if (!privateDoc) {
      throw new HttpError(409, 'incomplete_sponsor', 'Abra o cadastro deste patrocinador em "Patrocinadores" e salve os dados completos antes de gerar o contrato.');
    }
    return privateDoc;
  }

  async function currentTemplate(cs: ContractsStore, tenantId: string, id: string): Promise<ContractTemplate | null> {
    return cs.getTemplate(tenantId, id || DEFAULT_TEMPLATE_ID);
  }

  /** Texto do contrato com os dados de agora (para rascunho e pré-visualização). */
  async function liveRender(ctx: Pick<Ctx, 'tenantId' | 's' | 'cs'>, c: SponsorContract) {
    const [record, contractor, template] = await Promise.all([
      loadSponsorRecord(ctx.s, ctx.tenantId, c.sponsorId),
      ctx.cs.getContractor(ctx.tenantId),
      currentTemplate(ctx.cs, ctx.tenantId, c.templateId),
    ]);
    const clauses = template?.clauses ?? buildDefaultContractClauses();
    const parties = buildPartiesSnapshot(record, contractor);
    return { rendered: renderClauses(clauses, contractValues(c.number, c.terms, parties)), parties, template, contractor };
  }

  function pdfSubtitle(c: SponsorContract): string {
    const kind = c.kind === 'contract' ? '' : ` · ${CONTRACT_KIND_LABELS[c.kind]}`;
    return `Patrocínio da plataforma Chácara Conecta — ${c.terms.categoryName || 'categoria a definir'} ${c.terms.referenceYear}${kind}`;
  }

  // ===========================================================================
  // CONTRATADO (configurações privadas)
  // ===========================================================================

  admin('get', '/contractor', 'Ler contratado', async ({ tenantId, cs }) => {
    const c = await cs.getContractor(tenantId);
    // O CPF nunca volta inteiro para a tela.
    return { contractor: { ...c, cpf: '', cpfMasked: maskCpf(c.cpf), cpfSet: Boolean(c.cpf) } };
  });

  admin('put', '/contractor', 'Salvar contratado', async ({ req, tenantId, cs }) => {
    const prev = await cs.getContractor(tenantId);
    const next = normalizeContractorSettings(req.body);
    // CPF em branco = manter o atual (a tela não recebe o CPF de volta).
    if (!next.cpf) next.cpf = prev.cpf;
    if (req.body?.clearCpf === true) next.cpf = '';
    const check = validateContractorSettings(next);
    if (!check.valid) throw new HttpError(400, 'invalid_input', check.errors.join(' '));
    await cs.saveContractor(tenantId, next);
    return { contractor: { ...next, cpf: '', cpfMasked: maskCpf(next.cpf), cpfSet: Boolean(next.cpf) } };
  });

  // ===========================================================================
  // MODELOS CONTRATUAIS
  // ===========================================================================

  admin('get', '/templates', 'Listar modelos', async ({ tenantId, cs }) => ({ templates: await cs.listTemplates(tenantId) }));

  admin('post', '/templates/seed', 'Criar modelo padrão', async ({ tenantId, user, cs }) => {
    const existing = await cs.getTemplate(tenantId, DEFAULT_TEMPLATE_ID);
    if (existing) throw new HttpError(409, 'exists', 'O modelo padrão já existe.');
    const ts = new Date(now()).toISOString();
    const t: ContractTemplate = {
      templateId: DEFAULT_TEMPLATE_ID,
      tenantId,
      name: 'Contrato de patrocínio — modelo padrão',
      version: 1,
      status: 'draft',
      clauses: buildDefaultContractClauses(),
      updatedAt: ts,
      updatedBy: user.uid,
      approvedAt: '',
      approvedBy: '',
      changeLog: [{ version: 1, at: ts, by: user.uid, summary: 'Minuta inicial criada (requer revisão jurídica).' }],
    };
    await cs.saveTemplate(tenantId, t);
    return { template: t };
  });

  admin('put', '/templates/:id', 'Salvar modelo', async ({ req, tenantId, user, cs }) => {
    const id = param(req, 'id');
    const prev = await cs.getTemplate(tenantId, id);
    if (!prev) throw new HttpError(404, 'not_found', 'Modelo não encontrado.');
    const clauses = normalizeClauses(req.body?.clauses);
    const errors = validateClauses(clauses);
    if (errors.length) throw new HttpError(400, 'invalid_input', errors.join(' '));
    const name = String(req.body?.name || prev.name).trim().slice(0, 120) || prev.name;
    const summary = String(req.body?.summary || '').trim().slice(0, 300) || 'Texto alterado.';
    const ts = new Date(now()).toISOString();
    const version = prev.version + 1;
    // Toda alteração volta para rascunho: precisa ser aprovada de novo antes de ser usada.
    const t: ContractTemplate = {
      ...prev,
      name,
      clauses,
      version,
      status: 'draft',
      updatedAt: ts,
      updatedBy: user.uid,
      approvedAt: '',
      approvedBy: '',
      changeLog: [...prev.changeLog, { version, at: ts, by: user.uid, summary }].slice(-100),
    };
    await cs.saveTemplate(tenantId, t);
    return { template: t };
  });

  admin('post', '/templates/:id/approve', 'Aprovar modelo', async ({ req, tenantId, user, cs }) => {
    const id = param(req, 'id');
    const prev = await cs.getTemplate(tenantId, id);
    if (!prev) throw new HttpError(404, 'not_found', 'Modelo não encontrado.');
    if (req.body?.legalReviewConfirmed !== true) {
      throw new HttpError(400, 'invalid_input', 'Confirme que o texto foi revisado juridicamente antes de aprovar.');
    }
    const ts = new Date(now()).toISOString();
    const t: ContractTemplate = {
      ...prev,
      status: 'approved',
      approvedAt: ts,
      approvedBy: user.uid,
      changeLog: [...prev.changeLog, { version: prev.version, at: ts, by: user.uid, summary: 'Modelo aprovado (revisão jurídica confirmada).' }].slice(-100),
    };
    await cs.saveTemplate(tenantId, t);
    return { template: t };
  });

  // ===========================================================================
  // CONTRATOS
  // ===========================================================================

  admin('get', '/contracts', 'Listar contratos', async ({ req, tenantId, cs }) => {
    const sponsorId = String(req.query.sponsorId || '');
    const list = (await cs.listContracts(tenantId))
      .filter((c) => !sponsorId || c.sponsorId === sponsorId)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { contracts: list.map(contractView) };
  });

  async function newNumber(cs: ContractsStore, tenantId: string, year: number): Promise<string> {
    const contractor = await cs.getContractor(tenantId);
    const seq = await cs.nextContractSequence(tenantId, year);
    return `${contractor.numberPrefix || 'CC'}-${year}-${String(seq).padStart(3, '0')}`;
  }

  function baseContract(partial: Pick<SponsorContract, 'contractId' | 'tenantId' | 'number' | 'sponsorId' | 'sponsorName' | 'kind' | 'version' | 'parentContractId' | 'terms' | 'templateId' | 'templateVersion' | 'createdBy'>, firstEvent: ContractEvent): SponsorContract {
    const ts = new Date(now()).toISOString();
    return {
      ...partial,
      status: 'draft',
      parties: null,
      renderedClauses: [],
      frozenAt: '',
      pdfFile: '',
      pdfSha256: '',
      signedFile: '',
      signedSha256: '',
      signedAt: '',
      signature: { provider: '', externalId: '' },
      share: null,
      events: [firstEvent],
      createdAt: ts,
      updatedAt: ts,
    };
  }

  admin('post', '/contracts', 'Criar contrato', async ({ req, tenantId, user, s, cs }) => {
    const sponsorId = String(req.body?.sponsorId || '');
    if (!isSafeId(sponsorId, 3)) throw new HttpError(400, 'invalid_input', 'Escolha o patrocinador.');
    const record = await loadSponsorRecord(s, tenantId, sponsorId);
    const k = record.contracting;
    const category = k.categoryId ? await s.getCategory(tenantId, k.categoryId) : null;
    const notes = k.counterpartsNotes.split('\n').map((x) => x.trim()).filter(Boolean);
    const terms: ContractTerms = {
      ...emptyContractTerms(k.referenceYear),
      categoryId: k.categoryId,
      categoryName: category?.name || '',
      startDate: k.startDate || category?.validFrom || '',
      endDate: k.endDate || category?.validUntil || '',
      totalValueCents: k.totalValueCents || category?.referencePriceCents || 0,
      paymentMethod: k.paymentMethod,
      installments: k.installments,
      dueDay: k.dueDay,
      segmentExclusivity: k.segmentExclusivity,
      counterparts: [...(category?.counterparts.map((x) => x.label) ?? []), ...notes].slice(0, 40),
      additionalConditions: k.specialConditions,
    };
    const template = await currentTemplate(cs, tenantId, DEFAULT_TEMPLATE_ID);
    const number = await newNumber(cs, tenantId, terms.referenceYear);
    const contract = baseContract(
      {
        contractId: randomId('ct'),
        tenantId,
        number,
        sponsorId,
        sponsorName: record.company.tradeName,
        kind: 'contract',
        version: 1,
        parentContractId: '',
        terms,
        templateId: DEFAULT_TEMPLATE_ID,
        templateVersion: template?.version ?? 0,
        createdBy: user.uid,
      },
      event(user.uid, 'Contrato criado (rascunho)'),
    );
    await cs.createContract(tenantId, contract);
    await s.addHistory(tenantId, historyEntry(sponsorId, 'contract', `Contrato ${number} criado (rascunho).`, user.uid));
    return { contract: contractView(contract) };
  });

  admin('get', '/contracts/:id', 'Detalhe do contrato', async ({ req, tenantId, s, cs }) => {
    const c = await loadContract(cs, tenantId, param(req, 'id'));
    const receivables = (await cs.listReceivables(tenantId)).filter((r) => r.contractId === c.contractId);
    const today = todayInSaoPaulo(now());
    let preview = c.renderedClauses;
    let missing: string[] = [];
    let templateStatus = '';
    if (!isContractFrozen(c.status) && c.status !== 'cancelled') {
      try {
        const live = await liveRender({ tenantId, s, cs }, c);
        preview = live.rendered;
        templateStatus = live.template ? live.template.status : 'missing';
        missing = [
          ...missingContractorFields(live.contractor),
          ...validateContractTerms(c.terms, 'formalize'),
          ...(missingInRendered(live.rendered) ? ['há campos "[A PREENCHER]" no texto (confira o cadastro do patrocinador e do representante)'] : []),
        ];
      } catch (err) {
        if (!(err instanceof HttpError)) throw err;
        missing = [err.message];
      }
    }
    return {
      contract: contractView(c),
      preview,
      missing,
      templateStatus,
      receivables: receivables.map((r) => receivableView(r, today)).sort((a, b) => a.dueDate.localeCompare(b.dueDate)),
    };
  });

  admin('put', '/contracts/:id', 'Salvar contrato', async ({ req, tenantId, user, cs }) => {
    const id = param(req, 'id');
    const terms = normalizeContractTerms(req.body?.terms);
    const errors = validateContractTerms(terms, 'draft');
    if (errors.length) throw new HttpError(400, 'invalid_input', errors.join(' '));
    const cur = await loadContract(cs, tenantId, id);
    if (!EDITABLE_CONTRACT_STATUSES.includes(cur.status)) {
      throw new HttpError(409, 'immutable', 'Contrato formalizado não pode ser alterado. Gere uma nova versão ou um aditivo.');
    }
    const next = await cs.updateContract(
      tenantId, id,
      { terms, events: [...cur.events, event(user.uid, 'Dados do contrato alterados')].slice(-200) },
      EDITABLE_CONTRACT_STATUSES,
    );
    return { contract: contractView(next) };
  });

  async function freeze(ctx: Pick<Ctx, 'tenantId' | 's' | 'cs'>, c: SponsorContract) {
    const live = await liveRender(ctx, c);
    if (!live.template) throw new HttpError(409, 'no_template', 'Crie e aprove o modelo de contrato em Contratos › Modelo.');
    if (live.template.status !== 'approved') {
      throw new HttpError(409, 'template_not_approved', 'O modelo de contrato ainda não foi aprovado. Revise e aprove em Contratos › Modelo.');
    }
    const problems = [
      ...missingContractorFields(live.contractor).map((f) => `Falta ${f} (Configurações).`),
      ...validateContractTerms(c.terms, 'formalize'),
    ];
    if (missingInRendered(live.rendered)) problems.push('O texto ainda tem campos "[A PREENCHER]". Complete o cadastro do patrocinador e do representante legal.');
    if (problems.length) throw new HttpError(400, 'incomplete', problems.join(' '));

    const generatedAt = new Date(now()).toISOString();
    const bytes = await renderContractPdf({
      number: c.number,
      title: 'Contrato de patrocínio',
      subtitle: pdfSubtitle(c),
      clauses: live.rendered,
      generatedAtIso: generatedAt,
    });
    const file = `contract-${c.contractId}.pdf`;
    const filePath = path.join(contractDir(ctx.tenantId, c.contractId), file);
    if (fs.existsSync(filePath)) throw new HttpError(409, 'immutable', 'Este contrato já foi formalizado.');
    writeAtomic(filePath, bytes);
    return {
      parties: live.parties,
      renderedClauses: live.rendered,
      templateVersion: live.template.version,
      frozenAt: generatedAt,
      pdfFile: file,
      pdfSha256: sha256(bytes),
    };
  }

  admin('post', '/contracts/:id/status', 'Mudar situação do contrato', async ({ req, tenantId, user, s, cs }) => {
    const id = param(req, 'id');
    const to = String(req.body?.to || '') as ContractStatus;
    const note = String(req.body?.note || '').trim();
    const cur = await loadContract(cs, tenantId, id);
    if (!(to in CONTRACT_STATUS_LABELS) || !CONTRACT_TRANSITIONS[cur.status].includes(to)) {
      throw new HttpError(409, 'invalid_transition', `Não é possível passar de "${CONTRACT_STATUS_LABELS[cur.status]}" para "${CONTRACT_STATUS_LABELS[to] || to}".`);
    }
    if ((to === 'cancelled' || to === 'terminated') && note.length < 3) {
      throw new HttpError(400, 'invalid_input', 'Informe o motivo.');
    }
    let patch: Partial<SponsorContract> = { status: to };
    if (to === 'awaiting_signature') patch = { ...patch, ...(await freeze({ tenantId, s, cs }, cur)) };
    patch.events = [...cur.events, event(user.uid, `Situação: ${CONTRACT_STATUS_LABELS[to]}`, note)].slice(-200);
    if (to === 'cancelled' || to === 'terminated') patch.share = null;
    const next = await cs.updateContract(tenantId, id, patch, [cur.status]);

    if (to === 'cancelled') {
      // Parcelas sem nenhum pagamento deixam de ser cobradas.
      const recs = (await cs.listReceivables(tenantId)).filter(
        (r) => r.contractId === id && r.status === 'open' && receivablePaidCents(r) === 0,
      );
      if (recs.length) {
        const ts = new Date(now()).toISOString();
        await cs.saveReceivables(tenantId, recs.map((r) => ({ ...r, status: 'cancelled' as const, note: 'Contrato cancelado.', updatedAt: ts })));
      }
    }
    await s.addHistory(tenantId, historyEntry(cur.sponsorId, 'contract', `Contrato ${cur.number}: ${CONTRACT_STATUS_LABELS[to]}.`, user.uid));
    return { contract: contractView(next) };
  });

  adminFile('/contracts/:id/pdf', 'PDF do contrato', async ({ req, tenantId, s, cs }, res) => {
    const c = await loadContract(cs, tenantId, param(req, 'id'));
    if (c.pdfFile) {
      sendPdf(res, path.join(contractDir(tenantId, c.contractId), c.pdfFile), `${c.number}.pdf`);
      return;
    }
    const live = await liveRender({ tenantId, s, cs }, c);
    const bytes = await renderContractPdf({
      number: c.number,
      title: 'Contrato de patrocínio',
      subtitle: pdfSubtitle(c),
      clauses: live.rendered,
      watermark: 'MINUTA',
      generatedAtIso: new Date(now()).toISOString(),
    });
    sendPdfBytes(res, bytes, `${c.number}-minuta.pdf`);
  });

  adminUpload('/contracts/:id/signed', 'Contrato assinado', async ({ req, tenantId, user, s, cs }, body) => {
    const id = param(req, 'id');
    if (!looksLikePdf(body)) throw new HttpError(415, 'invalid_type', 'Envie o contrato assinado em PDF.');
    const cur = await loadContract(cs, tenantId, id);
    if (cur.status !== 'awaiting_signature') {
      throw new HttpError(409, 'invalid_status', 'Só contratos aguardando assinatura recebem o PDF assinado.');
    }
    const file = `signed-${crypto.randomBytes(8).toString('hex')}.pdf`;
    writeAtomic(path.join(contractDir(tenantId, id), file), body);
    const ts = new Date(now()).toISOString();
    const next = await cs.updateContract(
      tenantId, id,
      {
        status: 'signed',
        signedFile: file,
        signedSha256: sha256(body),
        signedAt: ts,
        signature: { provider: 'manual_upload', externalId: '' },
        events: [...cur.events, event(user.uid, 'Contrato assinado enviado (PDF)')].slice(-200),
      },
      ['awaiting_signature'],
    );
    await s.addHistory(tenantId, historyEntry(cur.sponsorId, 'contract', `Contrato ${cur.number} assinado (arquivo enviado).`, user.uid));
    return { contract: contractView(next) };
  });

  adminFile('/contracts/:id/signed', 'PDF assinado', async ({ req, tenantId, cs }, res) => {
    const c = await loadContract(cs, tenantId, param(req, 'id'));
    if (!c.signedFile) throw new HttpError(404, 'not_found', 'Contrato assinado ainda não enviado.');
    sendPdf(res, path.join(contractDir(tenantId, c.contractId), c.signedFile), `${c.number}-assinado.pdf`);
  });

  admin('post', '/contracts/:id/share', 'Link do contrato', async ({ req, tenantId, user, cs }) => {
    const id = param(req, 'id');
    const cur = await loadContract(cs, tenantId, id);
    if (!cur.pdfFile) throw new HttpError(409, 'not_frozen', 'Formalize o contrato (aguardando assinatura) antes de compartilhar.');
    if (cur.status === 'cancelled' || cur.status === 'terminated') throw new HttpError(409, 'invalid_status', 'Contrato cancelado ou rescindido.');
    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(now() + SHARE_DAYS * DAY_MS).toISOString();
    await cs.updateContract(
      tenantId, id,
      { share: { tokenHash: hashShareToken(token), expiresAt }, events: [...cur.events, event(user.uid, `Link de download gerado (válido por ${SHARE_DAYS} dias)`)].slice(-200) },
      [cur.status],
    );
    return { link: `${deps.appUrl.replace(/\/$/, '')}/api/v1/public/sponsor-contract/${token}`, expiresAt };
  });

  admin('post', '/contracts/:id/share/revoke', 'Revogar link', async ({ req, tenantId, user, cs }) => {
    const id = param(req, 'id');
    const cur = await loadContract(cs, tenantId, id);
    await cs.updateContract(tenantId, id, { share: null, events: [...cur.events, event(user.uid, 'Link de download revogado')].slice(-200) }, [cur.status]);
    return { revoked: true };
  });

  app.get('/api/v1/public/sponsor-contract/:token', async (req, res) => {
    try {
      limitShare(`ip:${req.ip}`);
      const token = String(req.params.token || '');
      const cs = deps.getContractsStore();
      const tenantId = String(req.query.t || '') || null;
      if (!SHARE_TOKEN_REGEX.test(token) || !cs) throw new HttpError(404, 'not_found', 'Link inválido ou expirado.');
      const hash = hashShareToken(token);
      // Link sem tenant explícito: procura na comunidade padrão do servidor.
      const tenants = tenantId ? [tenantId] : [String(process.env.PUBLIC_SIGNUP_TENANT_ID || '').trim() || 'chacara-das-nascentes'];
      for (const t of tenants) {
        if (!isSafeId(t, 3)) continue;
        const c = (await cs.listContracts(t)).find((x) => x.share?.tokenHash === hash);
        if (!c || !c.share || Date.parse(c.share.expiresAt) < now()) continue;
        const file = c.signedFile || c.pdfFile;
        if (!file) continue;
        sendPdf(res, path.join(contractDir(t, c.contractId), file), `${c.number}.pdf`);
        return;
      }
      throw new HttpError(404, 'not_found', 'Link inválido ou expirado.');
    } catch (err) {
      sendError(res, err, 'Download público do contrato');
    }
  });

  admin('post', '/contracts/:id/new-version', 'Nova versão', async ({ req, tenantId, user, s, cs }) => {
    const id = param(req, 'id');
    const cur = await loadContract(cs, tenantId, id);
    let kind: ContractKind;
    if (cur.status === 'awaiting_signature' || cur.status === 'cancelled') kind = 'version';
    else if (cur.status === 'signed' || cur.status === 'active') kind = 'amendment';
    else throw new HttpError(409, 'invalid_status', 'Rascunhos são editados direto. Contratos encerrados usam "Renovar".');

    const all = await cs.listContracts(tenantId);
    const root = rootNumber(cur.number);
    const family = all.filter((c) => rootNumber(c.number) === root);
    const number = kind === 'version'
      ? `${root}-v${Math.max(...family.map((c) => c.version)) + 1}`
      : `${root}-ADT${family.filter((c) => c.kind === 'amendment').length + 1}`;
    if (cur.status === 'awaiting_signature') {
      await cs.updateContract(
        tenantId, id,
        { status: 'cancelled', share: null, events: [...cur.events, event(user.uid, 'Cancelado: substituído por nova versão', number)].slice(-200) },
        ['awaiting_signature'],
      );
    }
    const contract = baseContract(
      {
        contractId: randomId('ct'),
        tenantId,
        number,
        sponsorId: cur.sponsorId,
        sponsorName: cur.sponsorName,
        kind,
        version: kind === 'version' ? Math.max(...family.map((c) => c.version)) + 1 : cur.version,
        parentContractId: cur.contractId,
        terms: { ...cur.terms, signatureDate: '' },
        templateId: cur.templateId,
        templateVersion: cur.templateVersion,
        createdBy: user.uid,
      },
      event(user.uid, `${CONTRACT_KIND_LABELS[kind]} criado a partir de ${cur.number}`),
    );
    await cs.createContract(tenantId, contract);
    await s.addHistory(tenantId, historyEntry(cur.sponsorId, 'contract', `${CONTRACT_KIND_LABELS[kind]} ${number} criado a partir de ${cur.number}.`, user.uid));
    return { contract: contractView(contract) };
  });

  admin('post', '/contracts/:id/renew', 'Renovar contrato', async ({ req, tenantId, user, s, cs }) => {
    const id = param(req, 'id');
    const cur = await loadContract(cs, tenantId, id);
    if (!['signed', 'active', 'ended'].includes(cur.status)) {
      throw new HttpError(409, 'invalid_status', 'Só contratos assinados, vigentes ou encerrados podem ser renovados.');
    }
    const year = cur.terms.referenceYear + 1;
    const all = await cs.listContracts(tenantId);
    if (all.some((c) => c.parentContractId === cur.contractId && c.kind === 'renewal' && c.status !== 'cancelled')) {
      throw new HttpError(409, 'exists', 'Este contrato já tem uma renovação.');
    }
    const number = await newNumber(cs, tenantId, year);
    const contract = baseContract(
      {
        contractId: randomId('ct'),
        tenantId,
        number,
        sponsorId: cur.sponsorId,
        sponsorName: cur.sponsorName,
        kind: 'renewal',
        version: 1,
        parentContractId: cur.contractId,
        terms: {
          ...cur.terms,
          referenceYear: year,
          startDate: shiftYear(cur.terms.startDate, 1),
          endDate: shiftYear(cur.terms.endDate, 1),
          signatureDate: '',
        },
        templateId: cur.templateId,
        templateVersion: cur.templateVersion,
        createdBy: user.uid,
      },
      event(user.uid, `Renovação de ${cur.number} para ${year}`),
    );
    await cs.createContract(tenantId, contract);
    await s.addHistory(tenantId, historyEntry(cur.sponsorId, 'contract', `Renovação ${number} (${year}) criada a partir de ${cur.number}.`, user.uid));
    return { contract: contractView(contract) };
  });

  // ===========================================================================
  // FINANCEIRO
  // ===========================================================================

  admin('post', '/contracts/:id/schedule', 'Gerar cronograma', async ({ req, tenantId, user, s, cs }) => {
    const id = param(req, 'id');
    const c = await loadContract(cs, tenantId, id);
    if (!['awaiting_signature', 'signed', 'active'].includes(c.status)) {
      throw new HttpError(409, 'invalid_status', 'Gere o cronograma depois de aprovar o contrato (aguardando assinatura, assinado ou vigente).');
    }
    const mode = String(req.body?.mode || '');
    if (mode !== 'single' && mode !== 'monthly' && mode !== 'custom') throw new HttpError(400, 'invalid_input', 'Escolha a forma do cronograma.');
    const terms: ContractTerms = mode === 'monthly' && Number(req.body?.installments) >= 1
      ? { ...c.terms, installments: Math.min(60, Math.trunc(Number(req.body.installments))) }
      : c.terms;
    const custom = Array.isArray(req.body?.custom) ? (req.body.custom as InstallmentPlanItem[]) : [];
    const { plan, errors } = buildInstallmentPlan(terms, mode, custom, String(req.body?.firstDueDate || ''));
    if (errors.length) throw new HttpError(400, 'invalid_input', errors.join(' '));
    const ts = new Date(now()).toISOString();
    const items: SponsorReceivable[] = plan.map((p, i) => ({
      receivableId: `rc-${c.contractId.slice(3, 20)}-${String(i + 1).padStart(2, '0')}-${crypto.randomBytes(3).toString('hex')}`,
      tenantId,
      contractId: c.contractId,
      contractNumber: c.number,
      sponsorId: c.sponsorId,
      sponsorName: c.sponsorName,
      referenceYear: c.terms.referenceYear,
      sequence: i + 1,
      total: plan.length,
      dueDate: p.dueDate,
      amountCents: p.amountCents,
      discountCents: 0,
      surchargeCents: 0,
      status: 'open',
      payments: [],
      renegotiatedFrom: [],
      renegotiatedInto: [],
      note: '',
      createdAt: ts,
      updatedAt: ts,
    }));
    await cs.createSchedule(tenantId, c.contractId, items);
    await s.addHistory(tenantId, historyEntry(c.sponsorId, 'finance', `Cronograma do contrato ${c.number}: ${items.length} parcela(s), total ${formatCentsBrl(c.terms.totalValueCents)}.`, user.uid));
    const today = todayInSaoPaulo(now());
    return { receivables: items.map((r) => receivableView(r, today)) };
  });

  admin('get', '/finance', 'Financeiro', async ({ req, tenantId, cs }) => {
    const year = Math.trunc(Number(req.query.year)) || Number(todayInSaoPaulo(now()).slice(0, 4));
    const today = todayInSaoPaulo(now());
    const contractor = await cs.getContractor(tenantId);
    const [contracts, all] = await Promise.all([cs.listContracts(tenantId), cs.listReceivables(tenantId)]);
    const receivables = all.filter((r) => r.referenceYear === year);
    const views = receivables.map((r) => receivableView(r, today)).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const committed = contracts.filter((c) => c.terms.referenceYear === year && COMMITTED_CONTRACT_STATUSES.includes(c.status));
    const active = receivables.filter((r) => r.status === 'open');
    const payments = receivables.flatMap((r) => r.payments.filter((p) => !p.voided));
    const soonLimit = addDaysIso(today, contractor.dueAlertDays);

    const monthly = Array.from({ length: 12 }, (_, i) => {
      const prefix = `${year}-${String(i + 1).padStart(2, '0')}`;
      return {
        month: prefix,
        expectedCents: active.filter((r) => r.dueDate.startsWith(prefix)).reduce((n, r) => n + receivableNetCents(r), 0)
          + receivables.filter((r) => r.status === 'renegotiated' && r.dueDate.startsWith(prefix)).reduce((n, r) => n + receivablePaidCents(r), 0),
        receivedCents: payments.filter((p) => p.date.startsWith(prefix)).reduce((n, p) => n + p.amountCents, 0),
      };
    });

    const bySponsor = new Map<string, { sponsorId: string; sponsorName: string; contractedCents: number; receivedCents: number; openCents: number; overdueCents: number }>();
    for (const c of committed) {
      const e = bySponsor.get(c.sponsorId) ?? { sponsorId: c.sponsorId, sponsorName: c.sponsorName, contractedCents: 0, receivedCents: 0, openCents: 0, overdueCents: 0 };
      e.contractedCents += c.terms.totalValueCents;
      bySponsor.set(c.sponsorId, e);
    }
    for (const r of receivables) {
      const e = bySponsor.get(r.sponsorId) ?? { sponsorId: r.sponsorId, sponsorName: r.sponsorName, contractedCents: 0, receivedCents: 0, openCents: 0, overdueCents: 0 };
      e.receivedCents += receivablePaidCents(r);
      e.openCents += receivableOpenCents(r);
      if (isReceivableOverdue(r, today)) e.overdueCents += receivableOpenCents(r);
      bySponsor.set(r.sponsorId, e);
    }

    return {
      year,
      today,
      kpis: {
        contractedCents: committed.reduce((n, c) => n + c.terms.totalValueCents, 0),
        receivedCents: payments.reduce((n, p) => n + p.amountCents, 0),
        openCents: active.reduce((n, r) => n + receivableOpenCents(r), 0),
        overdueCents: active.filter((r) => isReceivableOverdue(r, today)).reduce((n, r) => n + receivableOpenCents(r), 0),
        overdueCount: active.filter((r) => isReceivableOverdue(r, today)).length,
        dueSoonCount: active.filter((r) => receivableOpenCents(r) > 0 && r.dueDate >= today && r.dueDate <= soonLimit).length,
      },
      monthly,
      sponsors: [...bySponsor.values()].sort((a, b) => a.sponsorName.localeCompare(b.sponsorName, 'pt-BR')),
      receivables: views,
    };
  });

  admin('get', '/alerts', 'Alertas', async ({ tenantId, cs }) => {
    const today = todayInSaoPaulo(now());
    const contractor = await cs.getContractor(tenantId);
    const [contracts, receivables] = await Promise.all([cs.listContracts(tenantId), cs.listReceivables(tenantId)]);
    const open = receivables.filter((r) => receivableOpenCents(r) > 0);
    const soonLimit = addDaysIso(today, contractor.dueAlertDays);
    const maxDays = Math.max(...contractor.renewalAlertDays);
    const renewed = new Set(contracts.filter((c) => c.kind === 'renewal' && c.status !== 'cancelled').map((c) => c.parentContractId));
    const expiring = contracts
      .filter((c) => (c.status === 'signed' || c.status === 'active') && c.terms.endDate && !renewed.has(c.contractId))
      .map((c) => ({ contractId: c.contractId, number: c.number, sponsorName: c.sponsorName, endDate: c.terms.endDate, daysLeft: daysBetween(today, c.terms.endDate) }))
      .filter((c) => c.daysLeft >= 0 && c.daysLeft <= maxDays)
      .sort((a, b) => a.daysLeft - b.daysLeft);
    const overdue = open.filter((r) => isReceivableOverdue(r, today));
    return {
      alerts: {
        contractsAwaitingApproval: contracts.filter((c) => c.status === 'awaiting_approval').length,
        contractsAwaitingSignature: contracts.filter((c) => c.status === 'awaiting_signature').length,
        contractsActive: contracts.filter((c) => c.status === 'active' || c.status === 'signed').length,
        overdueCount: overdue.length,
        overdueCents: overdue.reduce((n, r) => n + receivableOpenCents(r), 0),
        dueSoon: open
          .filter((r) => r.dueDate >= today && r.dueDate <= soonLimit)
          .sort((a, b) => a.dueDate.localeCompare(b.dueDate))
          .slice(0, 20)
          .map((r) => ({ receivableId: r.receivableId, sponsorName: r.sponsorName, contractNumber: r.contractNumber, dueDate: r.dueDate, openCents: receivableOpenCents(r), sequence: r.sequence, total: r.total })),
        expiringContracts: expiring,
        renewalAlertDays: contractor.renewalAlertDays,
      },
    };
  });

  admin('get', '/documents', 'Documentos', async ({ tenantId, cs }) => {
    const [contracts, receivables] = await Promise.all([cs.listContracts(tenantId), cs.listReceivables(tenantId)]);
    const docs: Array<{ kind: string; label: string; sponsorName: string; reference: string; date: string; path: string }> = [];
    for (const c of contracts) {
      if (c.pdfFile) docs.push({ kind: 'contract', label: `Contrato ${c.number}`, sponsorName: c.sponsorName, reference: c.number, date: c.frozenAt, path: `/contracts/${c.contractId}/pdf` });
      if (c.signedFile) docs.push({ kind: 'signed', label: `Contrato assinado ${c.number}`, sponsorName: c.sponsorName, reference: c.number, date: c.signedAt, path: `/contracts/${c.contractId}/signed` });
    }
    for (const r of receivables) {
      for (const p of r.payments) {
        if (p.voided) continue;
        docs.push({ kind: 'receipt', label: `Recibo ${p.receiptNumber}`, sponsorName: r.sponsorName, reference: r.contractNumber, date: p.createdAt, path: `/receivables/${r.receivableId}/payments/${p.paymentId}/receipt` });
        if (p.proofFile) docs.push({ kind: 'proof', label: `Comprovante · parcela ${r.sequence}/${r.total}`, sponsorName: r.sponsorName, reference: r.contractNumber, date: p.createdAt, path: `/receivables/${r.receivableId}/payments/${p.paymentId}/proof` });
      }
    }
    docs.sort((a, b) => b.date.localeCompare(a.date));
    return { documents: docs };
  });

  async function loadReceivable(cs: ContractsStore, tenantId: string, id: string) {
    const r = await cs.getReceivable(tenantId, id);
    if (!r) throw new HttpError(404, 'not_found', 'Parcela não encontrada.');
    return r;
  }

  function cents(v: unknown, label: string, allowZero = false): number {
    const n = Math.trunc(Number(v));
    if (!Number.isFinite(n) || n < 0 || (!allowZero && n === 0) || n > 100_000_000_00) {
      throw new HttpError(400, 'invalid_input', `${label} inválido.`);
    }
    return n;
  }

  admin('post', '/receivables/:id/payments', 'Registrar pagamento', async ({ req, tenantId, user, s, cs }) => {
    const r = await loadReceivable(cs, tenantId, param(req, 'id'));
    if (r.status !== 'open') throw new HttpError(409, 'invalid_status', 'Esta parcela está cancelada ou renegociada.');
    const amount = cents(req.body?.amountCents, 'Valor');
    const open = receivableOpenCents(r);
    if (amount > open) throw new HttpError(400, 'invalid_input', `O valor passa do saldo da parcela (${formatCentsBrl(open)}).`);
    const date = String(req.body?.date || '');
    if (!ISO_DATE.test(date)) throw new HttpError(400, 'invalid_input', 'Informe a data do pagamento.');
    const method = String(req.body?.method || '') as PaymentMethod;
    if (!(method in PAYMENT_METHOD_LABELS)) throw new HttpError(400, 'invalid_input', 'Informe a forma de pagamento.');
    const index = r.payments.length + 1;
    const p: ReceivablePayment = {
      paymentId: randomId('pg', 4),
      date,
      amountCents: amount,
      method,
      note: String(req.body?.note || '').trim().slice(0, 300),
      proofFile: '',
      receiptNumber: `${r.contractNumber}-P${String(r.sequence).padStart(2, '0')}-${index}`,
      voided: false,
      voidReason: '',
      createdAt: new Date(now()).toISOString(),
      createdBy: user.uid,
    };
    const next = { ...r, payments: [...r.payments, p], updatedAt: p.createdAt };
    await cs.saveReceivable(tenantId, next);
    await s.addHistory(tenantId, historyEntry(r.sponsorId, 'finance', `Pagamento de ${formatCentsBrl(amount)} registrado na parcela ${r.sequence}/${r.total} (${r.contractNumber}).`, user.uid));
    return { receivable: receivableView(next, todayInSaoPaulo(now())), payment: p };
  });

  admin('post', '/receivables/:id/payments/:pid/void', 'Estornar pagamento', async ({ req, tenantId, user, s, cs }) => {
    const r = await loadReceivable(cs, tenantId, param(req, 'id'));
    const pid = param(req, 'pid');
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 3) throw new HttpError(400, 'invalid_input', 'Informe o motivo do estorno.');
    const p = r.payments.find((x) => x.paymentId === pid);
    if (!p || p.voided) throw new HttpError(404, 'not_found', 'Pagamento não encontrado.');
    const next = { ...r, payments: r.payments.map((x) => (x.paymentId === pid ? { ...x, voided: true, voidReason: reason.slice(0, 300) } : x)), updatedAt: new Date(now()).toISOString() };
    await cs.saveReceivable(tenantId, next);
    await s.addHistory(tenantId, historyEntry(r.sponsorId, 'finance', `Pagamento de ${formatCentsBrl(p.amountCents)} estornado na parcela ${r.sequence}/${r.total}.`, user.uid));
    return { receivable: receivableView(next, todayInSaoPaulo(now())) };
  });

  adminUpload('/receivables/:id/payments/:pid/proof', 'Comprovante', async ({ req, tenantId, cs }, body) => {
    const r = await loadReceivable(cs, tenantId, param(req, 'id'));
    const pid = param(req, 'pid');
    const p = r.payments.find((x) => x.paymentId === pid);
    if (!p || p.voided) throw new HttpError(404, 'not_found', 'Pagamento não encontrado.');
    const ext = detectImageType(body) ?? (looksLikePdf(body) ? 'pdf' : null);
    if (!ext) throw new HttpError(415, 'invalid_type', 'Envie o comprovante em PDF ou imagem (JPG, PNG, WebP).');
    if (ext !== 'pdf' && body.length > PROOF_IMAGE_MAX_BYTES) throw new HttpError(413, 'too_large', 'Imagem maior que 5 MB.');
    const file = `proof-${crypto.randomBytes(8).toString('hex')}.${ext}`;
    writeAtomic(path.join(receivableDir(tenantId, r.receivableId), file), body);
    const next = { ...r, payments: r.payments.map((x) => (x.paymentId === pid ? { ...x, proofFile: file } : x)), updatedAt: new Date(now()).toISOString() };
    await cs.saveReceivable(tenantId, next);
    return { receivable: receivableView(next, todayInSaoPaulo(now())) };
  });

  adminFile('/receivables/:id/payments/:pid/proof', 'Ver comprovante', async ({ req, tenantId, cs }, res) => {
    const r = await loadReceivable(cs, tenantId, param(req, 'id'));
    const p = r.payments.find((x) => x.paymentId === param(req, 'pid'));
    if (!p?.proofFile || !/^proof-[a-f0-9]{16}\.(pdf|png|jpg|webp)$/.test(p.proofFile)) {
      throw new HttpError(404, 'not_found', 'Comprovante não encontrado.');
    }
    const filePath = path.join(receivableDir(tenantId, r.receivableId), p.proofFile);
    if (!fs.existsSync(filePath)) throw new HttpError(404, 'not_found', 'Comprovante não encontrado.');
    res.setHeader('Content-Type', CONTENT_TYPES[p.proofFile.slice(p.proofFile.lastIndexOf('.') + 1)]);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
    res.sendFile(filePath);
  });

  adminFile('/receivables/:id/payments/:pid/receipt', 'Recibo', async ({ req, tenantId, s, cs }, res) => {
    const r = await loadReceivable(cs, tenantId, param(req, 'id'));
    const p = r.payments.find((x) => x.paymentId === param(req, 'pid'));
    if (!p || p.voided) throw new HttpError(404, 'not_found', 'Pagamento não encontrado.');
    const [contractor, contract, sponsor] = await Promise.all([
      cs.getContractor(tenantId),
      cs.getContract(tenantId, r.contractId),
      s.getSponsor(tenantId, r.sponsorId),
    ]);
    const parties = contract?.parties;
    const company = sponsor.privateDoc?.company;
    const payerName = parties?.sponsor.legalName || company?.legalName || r.sponsorName;
    const docType = parties?.sponsor.documentType || company?.documentType || 'cnpj';
    const docValue = parties?.sponsor.document || company?.document || '';
    const payerDocument = docValue ? `${docType === 'cpf' ? 'CPF' : 'CNPJ'} ${docType === 'cpf' ? formatCpf(docValue) : formatCnpj(docValue)}` : '';
    const bytes = await renderReceiptPdf({
      receiptNumber: p.receiptNumber,
      payerName,
      payerDocument,
      receiverName: contractor.name || 'Chácara Conecta',
      receiverDocument: contractor.cpf ? `CPF ${formatCpf(contractor.cpf)}` : '',
      amountLabel: formatCentsBrl(p.amountCents),
      dateLabel: formatDateBr(p.date),
      methodLabel: PAYMENT_METHOD_LABELS[p.method as Exclude<PaymentMethod, ''>] || 'outro meio',
      reference: `parcela ${r.sequence}/${r.total} do contrato de patrocínio ${r.contractNumber}`,
      city: contractor.signatureCity,
      disclaimer: RECEIPT_DISCLAIMER,
      generatedAtIso: new Date(now()).toISOString(),
    });
    sendPdfBytes(res, bytes, `recibo-${p.receiptNumber}.pdf`);
  });

  admin('post', '/receivables/:id/adjust', 'Desconto/acréscimo', async ({ req, tenantId, user, s, cs }) => {
    const r = await loadReceivable(cs, tenantId, param(req, 'id'));
    if (r.status !== 'open') throw new HttpError(409, 'invalid_status', 'Esta parcela está cancelada ou renegociada.');
    const discount = cents(req.body?.discountCents ?? 0, 'Desconto', true);
    const surcharge = cents(req.body?.surchargeCents ?? 0, 'Acréscimo', true);
    if (discount > r.amountCents) throw new HttpError(400, 'invalid_input', 'O desconto passa do valor da parcela.');
    const candidate = { ...r, discountCents: discount, surchargeCents: surcharge };
    if (receivableNetCents(candidate) < receivablePaidCents(r)) {
      throw new HttpError(400, 'invalid_input', 'O novo valor fica menor que o que já foi recebido.');
    }
    const note = String(req.body?.note || '').trim().slice(0, 300);
    const next = { ...candidate, note: note || r.note, updatedAt: new Date(now()).toISOString() };
    await cs.saveReceivable(tenantId, next);
    await s.addHistory(tenantId, historyEntry(r.sponsorId, 'finance', `Parcela ${r.sequence}/${r.total}: desconto ${formatCentsBrl(discount)}, acréscimo ${formatCentsBrl(surcharge)}.`, user.uid));
    return { receivable: receivableView(next, todayInSaoPaulo(now())) };
  });

  admin('post', '/receivables/:id/cancel', 'Cancelar parcela', async ({ req, tenantId, user, s, cs }) => {
    const r = await loadReceivable(cs, tenantId, param(req, 'id'));
    if (r.status !== 'open') throw new HttpError(409, 'invalid_status', 'Esta parcela já está cancelada ou renegociada.');
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 3) throw new HttpError(400, 'invalid_input', 'Informe o motivo do cancelamento.');
    if (receivablePaidCents(r) > 0) throw new HttpError(409, 'has_payments', 'A parcela tem pagamentos. Estorne-os ou use desconto/renegociação.');
    const next: SponsorReceivable = { ...r, status: 'cancelled', note: reason.slice(0, 300), updatedAt: new Date(now()).toISOString() };
    await cs.saveReceivable(tenantId, next);
    await s.addHistory(tenantId, historyEntry(r.sponsorId, 'finance', `Parcela ${r.sequence}/${r.total} (${r.contractNumber}) cancelada.`, user.uid));
    return { receivable: receivableView(next, todayInSaoPaulo(now())) };
  });

  admin('post', '/receivables/renegotiate', 'Renegociar', async ({ req, tenantId, user, s, cs }) => {
    const ids = Array.isArray(req.body?.receivableIds) ? (req.body.receivableIds as unknown[]).map(String) : [];
    if (!ids.length || ids.length > 60 || ids.some((x) => !isSafeId(x, 3))) throw new HttpError(400, 'invalid_input', 'Escolha as parcelas.');
    const originals = await Promise.all([...new Set(ids)].map((id) => loadReceivable(cs, tenantId, id)));
    if (originals.some((r) => r.status !== 'open' || receivableOpenCents(r) === 0)) {
      throw new HttpError(409, 'invalid_status', 'Só parcelas em aberto podem ser renegociadas.');
    }
    if (new Set(originals.map((r) => r.contractId)).size !== 1) {
      throw new HttpError(400, 'invalid_input', 'Renegocie parcelas de um contrato por vez.');
    }
    const planRaw = Array.isArray(req.body?.plan) ? (req.body.plan as InstallmentPlanItem[]) : [];
    const plan = planRaw.slice(0, 60).map((p) => ({ dueDate: String(p?.dueDate || ''), amountCents: Math.trunc(Number(p?.amountCents)) }));
    if (!plan.length || plan.some((p) => !ISO_DATE.test(p.dueDate) || !(p.amountCents > 0))) {
      throw new HttpError(400, 'invalid_input', 'Informe as novas parcelas (data e valor).');
    }
    plan.sort((a, b) => a.dueDate.localeCompare(b.dueDate));
    const note = String(req.body?.note || '').trim().slice(0, 300) || 'Renegociação';
    const ts = new Date(now()).toISOString();
    const base = originals[0];
    const created: SponsorReceivable[] = plan.map((p, i) => ({
      ...base,
      receivableId: `rc-${base.contractId.slice(3, 20)}-rn${i + 1}-${crypto.randomBytes(3).toString('hex')}`,
      sequence: i + 1,
      total: plan.length,
      dueDate: p.dueDate,
      amountCents: p.amountCents,
      discountCents: 0,
      surchargeCents: 0,
      status: 'open',
      payments: [],
      renegotiatedFrom: originals.map((r) => r.receivableId),
      renegotiatedInto: [],
      note,
      createdAt: ts,
      updatedAt: ts,
    }));
    const closed = originals.map((r) => ({ ...r, status: 'renegotiated' as const, renegotiatedInto: created.map((x) => x.receivableId), note, updatedAt: ts }));
    await cs.saveReceivables(tenantId, [...closed, ...created]);
    const before = originals.reduce((n, r) => n + receivableOpenCents(r), 0);
    const after = created.reduce((n, r) => n + r.amountCents, 0);
    await s.addHistory(tenantId, historyEntry(base.sponsorId, 'finance', `Renegociação no contrato ${base.contractNumber}: ${originals.length} parcela(s) (${formatCentsBrl(before)}) viraram ${created.length} (${formatCentsBrl(after)}).`, user.uid));
    const today = todayInSaoPaulo(now());
    return { receivables: created.map((r) => receivableView(r, today)) };
  });
}
