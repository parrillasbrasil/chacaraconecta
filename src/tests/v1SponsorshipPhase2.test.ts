/**
 * Gestão de Patrocínios — Fase 2: contratos (modelo, numeração, PDF, imutabilidade, versões,
 * renovação, link temporário) e financeiro (cronograma, pagamentos parciais, atraso, renegociação,
 * recibo) + controle de acesso.
 */
import express from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { HttpError } from '../../server/tenantAuth';
import { registerSponsorshipContractRoutes } from '../../server/sponsorship/contractRoutes';
import type { ContractsStore } from '../../server/sponsorship/contractsStore';
import type { SponsorPublicDoc, SponsorshipStore } from '../../server/sponsorship/store';
import { DEFAULT_SETTINGS } from '../../server/sponsorship/store';
import {
  buildDefaultSponsorCategories,
  emptyContracting,
  emptySignupData,
  type SponsorCategory,
  type SponsorHistoryEntry,
  type SponsorPrivateRecord,
} from '../../shared/sponsorship';
import {
  buildInstallmentPlan,
  emptyContractorSettings,
  emptyContractTerms,
  receivableStatus,
  splitEvenly,
  type ContractorSettings,
  type ContractStatus,
  type ContractTemplate,
  type SponsorContract,
  type SponsorReceivable,
} from '../../shared/sponsorshipContracts';

const TENANT = 'chacara-das-nascentes';
const CONTRACTOR_CPF = '11144477735';
const REP_CPF = '52998224725';
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'chacara-contracts-'));

const fakeVerify = async (token: string) => {
  if (token === 'master') return { uid: 'masterUid', emailVerified: true, email: 'parrillasbrasil@gmail.com' };
  if (token === 'gestor') return { uid: 'gestorUid', emailVerified: true, email: 'gestor@x.com' };
  throw new Error('Token inválido');
};

class MemorySponsorship implements Partial<SponsorshipStore> {
  categories = new Map<string, SponsorCategory>();
  publicDocs = new Map<string, SponsorPublicDoc>();
  privateDocs = new Map<string, SponsorPrivateRecord>();
  history: SponsorHistoryEntry[] = [];
  async getSettings() { return { ...DEFAULT_SETTINGS }; }
  async getCategory(_t: string, id: string) { return this.categories.get(id) ?? null; }
  async getSponsor(_t: string, id: string) {
    return { publicDoc: this.publicDocs.get(id) ?? null, privateDoc: this.privateDocs.get(id) ?? null };
  }
  async addHistory(_t: string, e: SponsorHistoryEntry) { this.history.push(e); }
}

class MemoryContracts implements ContractsStore {
  contractor: ContractorSettings = emptyContractorSettings();
  counters = new Map<number, number>();
  templates = new Map<string, ContractTemplate>();
  contracts = new Map<string, SponsorContract>();
  receivables = new Map<string, SponsorReceivable>();
  async getContractor() { return { ...this.contractor }; }
  async saveContractor(_t: string, c: ContractorSettings) { this.contractor = c; }
  async nextContractSequence(_t: string, year: number) {
    const n = (this.counters.get(year) || 0) + 1;
    this.counters.set(year, n);
    return n;
  }
  async listTemplates() { return [...this.templates.values()]; }
  async getTemplate(_t: string, id: string) { return this.templates.get(id) ?? null; }
  async saveTemplate(_t: string, t: ContractTemplate) { this.templates.set(t.templateId, structuredClone(t)); }
  async listContracts() { return [...this.contracts.values()].map((c) => structuredClone(c)); }
  async getContract(_t: string, id: string) { const c = this.contracts.get(id); return c ? structuredClone(c) : null; }
  async createContract(_t: string, c: SponsorContract) {
    if (this.contracts.has(c.contractId)) throw new Error('exists');
    this.contracts.set(c.contractId, structuredClone(c));
  }
  async updateContract(_t: string, id: string, patch: Partial<SponsorContract>, allowed: ContractStatus[]) {
    const cur = this.contracts.get(id);
    if (!cur) throw new HttpError(404, 'not_found', 'Contrato não encontrado.');
    if (!allowed.includes(cur.status)) throw new HttpError(409, 'invalid_status', 'Situação mudou.');
    const next = { ...cur, ...structuredClone(patch) };
    this.contracts.set(id, next);
    return structuredClone(next);
  }
  async listReceivables() { return [...this.receivables.values()].map((r) => structuredClone(r)); }
  async getReceivable(_t: string, id: string) { const r = this.receivables.get(id); return r ? structuredClone(r) : null; }
  async createSchedule(_t: string, contractId: string, items: SponsorReceivable[]) {
    if ([...this.receivables.values()].some((r) => r.contractId === contractId && r.status !== 'cancelled')) {
      throw new HttpError(409, 'schedule_exists', 'Já tem cronograma.');
    }
    for (const r of items) this.receivables.set(r.receivableId, structuredClone(r));
  }
  async saveReceivable(_t: string, r: SponsorReceivable) { this.receivables.set(r.receivableId, structuredClone(r)); }
  async saveReceivables(_t: string, items: SponsorReceivable[]) { for (const r of items) await this.saveReceivable(_t, r); }
}

let sp = new MemorySponsorship();
let cs = new MemoryContracts();
let clock = Date.parse('2026-12-12T15:00:00Z');
let baseUrl = '';
let server: ReturnType<express.Express['listen']>;
const errorLogs: string[] = [];
const originalError = console.error;

beforeAll(async () => {
  process.env.UPLOADS_DIR = tmpDir;
  console.error = (...args: unknown[]) => { errorLogs.push(args.map(String).join(' ')); };
  const app = express();
  app.use(express.json({ limit: '256kb' }));
  registerSponsorshipContractRoutes(app, {
    projectId: 'test-project',
    databaseId: '(default)',
    verifyIdToken: fakeVerify,
    getStore: () => sp as unknown as SponsorshipStore,
    getContractsStore: () => cs,
    appUrl: 'https://chacaraconecta.com.br',
    limits: { sharePerHour: 10_000 },
    now: () => clock,
  });
  server = await new Promise((resolve) => { const s = app.listen(0, '127.0.0.1', () => resolve(s)); });
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => {
  console.error = originalError;
  server?.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

function seedSponsor(id = 'sp-padaria-abc') {
  const cat = buildDefaultSponsorCategories(TENANT, 2027)[1];
  sp.categories.set(cat.categoryId, cat);
  const data = emptySignupData();
  data.company = {
    ...data.company, legalName: 'Padaria Boa Ltda', tradeName: 'Padaria Boa', documentType: 'cnpj', document: '11222333000181',
    street: 'Rua A', number: '10', district: 'Centro', city: 'Porto Alegre', state: 'RS', zip: '90000-000',
  };
  data.contacts = { ...data.contacts, email: 'contato@padaria.com' };
  data.representative = { fullName: 'Maria Souza', cpf: REP_CPF, role: 'Sócia', phone: '', email: '' };
  sp.publicDocs.set(id, { sponsorId: id, companyName: 'Padaria Boa', status: 'inactive' });
  sp.privateDocs.set(id, {
    ...data, sponsorId: id, tenantId: TENANT, inviteId: '', privacyAcceptedAt: '', createdAt: '', updatedAt: '',
    contracting: {
      ...emptyContracting(2027), categoryId: cat.categoryId, startDate: '2027-01-01', endDate: '2027-12-31',
      totalValueCents: 1_200_000, paymentMethod: 'pix', installments: 10, dueDay: 10, counterpartsNotes: 'Post extra no Natal',
    },
  });
  return { id, cat };
}

beforeEach(() => {
  sp = new MemorySponsorship();
  cs = new MemoryContracts();
  clock = Date.parse('2026-12-12T15:00:00Z');
  errorLogs.length = 0;
});

function call(method: string, route: string, body?: unknown, token = 'master') {
  return fetch(`${baseUrl}/api/v1/sponsorship${route}${route.includes('?') ? '&' : '?'}tenantId=${TENANT}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

function upload(route: string, bytes: Uint8Array, type = 'application/pdf') {
  return fetch(`${baseUrl}/api/v1/sponsorship${route}?tenantId=${TENANT}`, {
    method: 'POST',
    headers: { Authorization: 'Bearer master', 'Content-Type': type },
    body: bytes as unknown as BodyInit,
  });
}

async function json(res: Response) { return (await res.json()) as Record<string, any>; }

async function readyToFormalize() {
  const { id } = seedSponsor();
  await call('PUT', '/contractor', {
    name: 'Contratado Teste', cpf: CONTRACTOR_CPF, address: 'Rua Teste, 1 — Porto Alegre/RS', forum: 'Porto Alegre/RS', signatureCity: 'Porto Alegre',
  });
  await call('POST', '/templates/seed');
  await call('POST', '/templates/padrao/approve', { legalReviewConfirmed: true });
  const created = await json(await call('POST', '/contracts', { sponsorId: id }));
  const contract = created.contract;
  await call('PUT', `/contracts/${contract.contractId}`, { terms: { ...contract.terms, signatureDate: '2026-12-20' } });
  return { sponsorId: id, contractId: contract.contractId as string, number: contract.number as string };
}

async function formalize(contractId: string) {
  expect((await call('POST', `/contracts/${contractId}/status`, { to: 'awaiting_approval' })).status).toBe(200);
  return call('POST', `/contracts/${contractId}/status`, { to: 'awaiting_signature' });
}

const fakePdf = new TextEncoder().encode('%PDF-1.4\n% assinado\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF');

describe('Fase 2 — regras puras', () => {
  it('divide valores sem perder centavos e monta parcelas mensais no dia certo', () => {
    expect(splitEvenly(1000, 3)).toEqual([334, 333, 333]);
    const t = { ...emptyContractTerms(2027), startDate: '2027-01-15', totalValueCents: 100_000, installments: 3, dueDay: 31 };
    const { plan } = buildInstallmentPlan(t, 'monthly');
    // começa no mês de início (dia 15 < 31) e ajusta fevereiro para o último dia
    expect(plan.map((p) => p.dueDate)).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
    expect(plan.reduce((n, p) => n + p.amountCents, 0)).toBe(100_000);
    expect(buildInstallmentPlan(t, 'custom', [{ dueDate: '2027-02-01', amountCents: 10 }]).errors.join(' ')).toContain('precisa ser igual');
  });

  it('calcula a situação da parcela', () => {
    const r = {
      dueDate: '2027-01-10', amountCents: 1000, discountCents: 0, surchargeCents: 0, status: 'open', payments: [],
    } as unknown as SponsorReceivable;
    expect(receivableStatus(r, '2027-01-09')).toBe('upcoming');
    expect(receivableStatus(r, '2027-01-10')).toBe('due_today');
    expect(receivableStatus(r, '2027-01-11')).toBe('overdue');
    const partial = { ...r, payments: [{ amountCents: 400, voided: false }] } as unknown as SponsorReceivable;
    expect(receivableStatus(partial, '2027-01-11')).toBe('partial');
    const paid = { ...r, payments: [{ amountCents: 1000, voided: false }] } as unknown as SponsorReceivable;
    expect(receivableStatus(paid, '2027-01-11')).toBe('received');
  });
});

describe('Fase 2 — acesso', () => {
  it('sem login 401; gestor geral 403', async () => {
    const res = await fetch(`${baseUrl}/api/v1/sponsorship/contracts?tenantId=${TENANT}`);
    expect(res.status).toBe(401);
    const realFetch = globalThis.fetch;
    // Firestore REST do papel: devolve community_admin para o gestor
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.includes('firestore.googleapis.com')) {
        if (url.includes('/admins/')) return new Response('{}', { status: 404 });
        return new Response(JSON.stringify({ fields: { role: { stringValue: 'community_admin' }, status: { stringValue: 'approved' } } }), { status: 200 });
      }
      return realFetch(input, init);
    }) as typeof fetch;
    try {
      const r2 = await call('GET', '/contracts', undefined, 'gestor');
      expect(r2.status).toBe(403);
      const r3 = await call('GET', '/finance', undefined, 'gestor');
      expect(r3.status).toBe(403);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});

describe('Fase 2 — contratado e modelo', () => {
  it('valida CPF, nunca devolve o CPF inteiro e mantém o CPF quando vem em branco', async () => {
    expect((await call('PUT', '/contractor', { name: 'X', cpf: '12345678900' })).status).toBe(400);
    const ok = await json(await call('PUT', '/contractor', { name: 'Contratado', cpf: CONTRACTOR_CPF }));
    expect(ok.contractor.cpf).toBe('');
    expect(ok.contractor.cpfMasked).toBe('***.444.***-35');
    await call('PUT', '/contractor', { name: 'Contratado 2', cpf: '' });
    expect(cs.contractor.cpf).toBe(CONTRACTOR_CPF);
    const got = await json(await call('GET', '/contractor'));
    expect(JSON.stringify(got)).not.toContain(CONTRACTOR_CPF);
  });

  it('modelo: cria minuta, editar volta para rascunho com nova versão, aprovar exige revisão jurídica', async () => {
    const seeded = await json(await call('POST', '/templates/seed'));
    expect(seeded.template.clauses).toHaveLength(17);
    expect(seeded.template.status).toBe('draft');
    expect((await call('POST', '/templates/seed')).status).toBe(409);
    expect((await call('POST', '/templates/padrao/approve', {})).status).toBe(400);
    expect((await json(await call('POST', '/templates/padrao/approve', { legalReviewConfirmed: true }))).template.status).toBe('approved');
    const edited = await json(await call('PUT', '/templates/padrao', { clauses: [{ title: 'Objeto', body: 'Patrocínio {{ano}}' }] }));
    expect(edited.template.version).toBe(2);
    expect(edited.template.status).toBe('draft');
    const bad = await call('PUT', '/templates/padrao', { clauses: [{ title: 'Objeto', body: '{{campo_inexistente}}' }] });
    expect(bad.status).toBe(400);
  });
});

describe('Fase 2 — contratos', () => {
  it('numera em sequência por ano e traz categoria e contrapartidas do cadastro', async () => {
    const { id } = seedSponsor();
    const a = await json(await call('POST', '/contracts', { sponsorId: id }));
    const b = await json(await call('POST', '/contracts', { sponsorId: id }));
    expect(a.contract.number).toBe('CC-2027-001');
    expect(b.contract.number).toBe('CC-2027-002');
    expect(a.contract.terms.categoryName).toBe('Patrocinador Oficial');
    expect(a.contract.terms.counterparts).toContain('Post extra no Natal');
    expect(a.contract.terms.totalValueCents).toBe(1_200_000);
  });

  it('não formaliza sem modelo aprovado nem sem dados do contratado', async () => {
    const { id } = seedSponsor();
    const { contract } = await json(await call('POST', '/contracts', { sponsorId: id }));
    await call('POST', '/templates/seed');
    await call('POST', `/contracts/${contract.contractId}/status`, { to: 'awaiting_approval' });
    const noApproval = await call('POST', `/contracts/${contract.contractId}/status`, { to: 'awaiting_signature' });
    expect(noApproval.status).toBe(409);
    await call('POST', '/templates/padrao/approve', { legalReviewConfirmed: true });
    const noContractor = await json(await call('POST', `/contracts/${contract.contractId}/status`, { to: 'awaiting_signature' }));
    expect(noContractor.error).toContain('CPF do contratado');
  });

  it('formaliza, gera PDF e fica imutável; mudanças viram nova versão', async () => {
    const { contractId, number } = await readyToFormalize();
    const draftPdf = await call('GET', `/contracts/${contractId}/pdf`);
    expect(draftPdf.headers.get('content-type')).toContain('application/pdf');
    const res = await formalize(contractId);
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.contract.status).toBe('awaiting_signature');
    expect(body.contract.pdfSha256).toMatch(/^[a-f0-9]{64}$/);
    // CPFs mascarados na resposta
    expect(JSON.stringify(body)).not.toContain(CONTRACTOR_CPF);
    const file = path.join(tmpDir, 'sponsor-contracts', TENANT, contractId, `contract-${contractId}.pdf`);
    expect(fs.readFileSync(file).subarray(0, 5).toString()).toBe('%PDF-');

    const edit = await call('PUT', `/contracts/${contractId}`, { terms: { totalValueCents: 1 } });
    expect(edit.status).toBe(409);
    expect((await call('POST', `/contracts/${contractId}/status`, { to: 'draft' })).status).toBe(409);

    const v2 = await json(await call('POST', `/contracts/${contractId}/new-version`));
    expect(v2.contract.number).toBe(`${number}-v2`);
    expect(v2.contract.kind).toBe('version');
    expect(cs.contracts.get(contractId)!.status).toBe('cancelled');
    // o texto congelado do original não mudou
    expect(cs.contracts.get(contractId)!.pdfSha256).toBe(body.contract.pdfSha256);
  });

  it('recebe só PDF assinado; assinado gera aditivo e renovação com nova numeração', async () => {
    const { contractId, number } = await readyToFormalize();
    await formalize(contractId);
    expect((await upload(`/contracts/${contractId}/signed`, new TextEncoder().encode('não é pdf'))).status).toBe(415);
    const signed = await json(await upload(`/contracts/${contractId}/signed`, fakePdf));
    expect(signed.contract.status).toBe('signed');
    expect(signed.contract.signature.provider).toBe('manual_upload');
    expect((await call('POST', `/contracts/${contractId}/status`, { to: 'active' })).status).toBe(200);

    const adt = await json(await call('POST', `/contracts/${contractId}/new-version`));
    expect(adt.contract.number).toBe(`${number}-ADT1`);
    expect(cs.contracts.get(contractId)!.status).toBe('active');

    const renewal = await json(await call('POST', `/contracts/${contractId}/renew`));
    expect(renewal.contract.number).toBe('CC-2028-001');
    expect(renewal.contract.terms.startDate).toBe('2028-01-01');
    expect(renewal.contract.terms.referenceYear).toBe(2028);
    expect((await call('POST', `/contracts/${contractId}/renew`)).status).toBe(409);
  });

  it('link temporário baixa o contrato e expira em 7 dias; revogado para de funcionar', async () => {
    const { contractId } = await readyToFormalize();
    expect((await call('POST', `/contracts/${contractId}/share`)).status).toBe(409);
    await formalize(contractId);
    const { link } = await json(await call('POST', `/contracts/${contractId}/share`));
    const token = String(link).split('/').pop();
    const publicUrl = `${baseUrl}/api/v1/public/sponsor-contract/${token}`;
    expect((await fetch(publicUrl)).status).toBe(200);
    expect((await fetch(`${baseUrl}/api/v1/public/sponsor-contract/${'x'.repeat(43)}`)).status).toBe(404);
    clock += 8 * 24 * 3600_000;
    expect((await fetch(publicUrl)).status).toBe(404);
    clock -= 8 * 24 * 3600_000;
    await call('POST', `/contracts/${contractId}/share/revoke`);
    expect((await fetch(publicUrl)).status).toBe(404);
  });
});

describe('Fase 2 — financeiro', () => {
  it('gera cronograma sem duplicar, registra pagamento parcial, atraso, recibo e estorno', async () => {
    const { contractId } = await readyToFormalize();
    expect((await call('POST', `/contracts/${contractId}/schedule`, { mode: 'monthly' })).status).toBe(409); // ainda rascunho
    await formalize(contractId);
    const sched = await json(await call('POST', `/contracts/${contractId}/schedule`, { mode: 'monthly' }));
    expect(sched.receivables).toHaveLength(10);
    expect(sched.receivables.reduce((n: number, r: { amountCents: number }) => n + r.amountCents, 0)).toBe(1_200_000);
    expect((await call('POST', `/contracts/${contractId}/schedule`, { mode: 'single' })).status).toBe(409);

    const first = sched.receivables[0];
    expect(first.dueDate).toBe('2027-01-10');
    const over = await call('POST', `/receivables/${first.receivableId}/payments`, { date: '2027-01-05', amountCents: 999_999, method: 'pix' });
    expect(over.status).toBe(400);
    const part = await json(await call('POST', `/receivables/${first.receivableId}/payments`, { date: '2027-01-05', amountCents: 50_000, method: 'pix' }));
    expect(part.receivable.displayStatus).toBe('partial');
    expect(part.receivable.openCents).toBe(70_000);

    const receipt = await call('GET', `/receivables/${first.receivableId}/payments/${part.payment.paymentId}/receipt`);
    expect(receipt.headers.get('content-type')).toContain('application/pdf');
    expect(Buffer.from(await receipt.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-');

    clock = Date.parse('2027-02-15T15:00:00Z');
    const fin = await json(await call('GET', '/finance?year=2027'));
    expect(fin.kpis.receivedCents).toBe(50_000);
    expect(fin.kpis.overdueCount).toBe(2); // parcela 1 (parcial, vencida) e parcela 2 (vencida)
    expect(fin.sponsors[0].contractedCents).toBe(1_200_000);
    expect(fin.monthly[0].receivedCents).toBe(50_000);
    const alerts = await json(await call('GET', '/alerts'));
    expect(alerts.alerts.overdueCount).toBe(2);

    const voided = await json(await call('POST', `/receivables/${first.receivableId}/payments/${part.payment.paymentId}/void`, { reason: 'lançado errado' }));
    expect(voided.receivable.paidCents).toBe(0);
    expect(voided.receivable.displayStatus).toBe('overdue');
  });

  it('renegocia parcelas em aberto, aplica desconto e cancela parcela sem pagamento', async () => {
    const { contractId } = await readyToFormalize();
    await formalize(contractId);
    const { receivables } = await json(await call('POST', `/contracts/${contractId}/schedule`, { mode: 'monthly' }));
    const [r1, r2, r3] = receivables;
    const adj = await json(await call('POST', `/receivables/${r3.receivableId}/adjust`, { discountCents: 20_000, surchargeCents: 0 }));
    expect(adj.receivable.netCents).toBe(100_000);
    const reneg = await json(await call('POST', '/receivables/renegotiate', {
      receivableIds: [r1.receivableId, r2.receivableId],
      plan: [{ dueDate: '2027-03-10', amountCents: 240_000 }],
      note: 'Pedido do patrocinador',
    }));
    expect(reneg.receivables).toHaveLength(1);
    expect(cs.receivables.get(r1.receivableId)!.status).toBe('renegotiated');
    expect((await call('POST', `/receivables/${r1.receivableId}/payments`, { date: '2027-01-05', amountCents: 10, method: 'pix' })).status).toBe(409);
    expect((await call('POST', `/receivables/${r3.receivableId}/cancel`, {})).status).toBe(400);
    const cancelled = await json(await call('POST', `/receivables/${r3.receivableId}/cancel`, { reason: 'acordo' }));
    expect(cancelled.receivable.displayStatus).toBe('cancelled');
  });

  it('cancelar contrato com cronograma cancela as parcelas sem pagamento', async () => {
    const { contractId } = await readyToFormalize();
    await formalize(contractId);
    await call('POST', `/contracts/${contractId}/schedule`, { mode: 'single' });
    expect((await call('POST', `/contracts/${contractId}/status`, { to: 'cancelled' })).status).toBe(400); // sem motivo
    expect((await call('POST', `/contracts/${contractId}/status`, { to: 'cancelled', note: 'desistiu' })).status).toBe(200);
    expect([...cs.receivables.values()].every((r) => r.status === 'cancelled')).toBe(true);
  });

  it('não registra CPF nos logs de erro', async () => {
    await readyToFormalize();
    expect(errorLogs.join('\n')).not.toContain(CONTRACTOR_CPF);
    expect(errorLogs.join('\n')).not.toContain(REP_CPF);
  });
});

describe('Fase 2 — regras do Firestore', () => {
  it('coleções de contratos e financeiro fechadas ao app', () => {
    const rules = fs.readFileSync(path.join(process.cwd(), 'firestore.rules'), 'utf8');
    for (const col of ['sponsorContractTemplates', 'sponsorContracts', 'sponsorReceivables', 'sponsorshipSettings']) {
      const i = rules.indexOf(`match /${col}/`);
      expect(i).toBeGreaterThan(-1);
      expect(rules.slice(i, i + 140)).toContain('allow read, write: if false;');
    }
  });
});
