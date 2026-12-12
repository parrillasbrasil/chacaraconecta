/**
 * CHÁCARA CONECTA — PATROCÍNIOS (FASE 2): contratos e financeiro (navegador, só super admin)
 */

import type {
  ContractClause,
  ContractorSettings,
  ContractStatus,
  ContractTemplate,
  ContractTerms,
  InstallmentPlanItem,
  ReceivableDisplayStatus,
  SponsorContract,
  SponsorReceivable,
} from '../../shared/sponsorshipContracts';
import type { PaymentMethod } from '../../shared/sponsorship';
import { adminCall, adminUrl, authHeaders } from './sponsorshipService';

export type ContractorView = ContractorSettings & { cpfMasked: string; cpfSet: boolean };

export type ContractView = Omit<SponsorContract, 'share'> & { share: { expiresAt: string } | null };

export type ReceivableView = SponsorReceivable & {
  netCents: number;
  paidCents: number;
  openCents: number;
  displayStatus: ReceivableDisplayStatus;
  overdue: boolean;
};

export interface ContractDetail {
  contract: ContractView;
  preview: ContractClause[];
  missing: string[];
  templateStatus: string;
  receivables: ReceivableView[];
}

export interface FinanceOverview {
  year: number;
  today: string;
  kpis: {
    contractedCents: number;
    receivedCents: number;
    openCents: number;
    overdueCents: number;
    overdueCount: number;
    dueSoonCount: number;
  };
  monthly: Array<{ month: string; expectedCents: number; receivedCents: number }>;
  sponsors: Array<{ sponsorId: string; sponsorName: string; contractedCents: number; receivedCents: number; openCents: number; overdueCents: number }>;
  receivables: ReceivableView[];
}

export interface SponsorshipAlerts {
  contractsAwaitingApproval: number;
  contractsAwaitingSignature: number;
  contractsActive: number;
  overdueCount: number;
  overdueCents: number;
  dueSoon: Array<{ receivableId: string; sponsorName: string; contractNumber: string; dueDate: string; openCents: number; sequence: number; total: number }>;
  expiringContracts: Array<{ contractId: string; number: string; sponsorName: string; endDate: string; daysLeft: number }>;
  renewalAlertDays: number[];
}

export interface SponsorDocument {
  kind: 'contract' | 'signed' | 'receipt' | 'proof';
  label: string;
  sponsorName: string;
  reference: string;
  date: string;
  path: string;
}

const enc = encodeURIComponent;

/** Baixa um arquivo privado com o token do admin e devolve um blob URL temporário. */
async function fileUrl(t: string, route: string): Promise<string> {
  let resp: Response;
  try {
    resp = await fetch(adminUrl(t, route), { headers: await authHeaders(false) });
  } catch {
    throw new Error('Sem conexão. Verifique a internet e tente novamente.');
  }
  if (!resp.ok) {
    let msg = 'Arquivo indisponível.';
    try {
      msg = ((await resp.json()) as { error?: string }).error || msg;
    } catch {
      /* corpo não é JSON */
    }
    throw new Error(msg);
  }
  return URL.createObjectURL(await resp.blob());
}

async function upload<T>(t: string, route: string, file: File): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(adminUrl(t, route), {
      method: 'POST',
      headers: { ...(await authHeaders(false)), 'Content-Type': file.type || 'application/octet-stream' },
      body: file,
    });
  } catch {
    throw new Error('Sem conexão. Verifique a internet e tente novamente.');
  }
  const data = (await resp.json().catch(() => ({}))) as T & { error?: string };
  if (!resp.ok) throw new Error(data.error || 'Não foi possível enviar o arquivo.');
  return data;
}

export const contractsApi = {
  getContractor: (t: string) => adminCall<{ contractor: ContractorView }>(t, 'GET', '/contractor').then((r) => r.contractor),
  saveContractor: (t: string, c: Partial<ContractorSettings> & { clearCpf?: boolean }) =>
    adminCall<{ contractor: ContractorView }>(t, 'PUT', '/contractor', c).then((r) => r.contractor),

  listTemplates: (t: string) => adminCall<{ templates: ContractTemplate[] }>(t, 'GET', '/templates').then((r) => r.templates),
  seedTemplate: (t: string) => adminCall<{ template: ContractTemplate }>(t, 'POST', '/templates/seed').then((r) => r.template),
  saveTemplate: (t: string, id: string, body: { name: string; clauses: ContractClause[]; summary: string }) =>
    adminCall<{ template: ContractTemplate }>(t, 'PUT', `/templates/${enc(id)}`, body).then((r) => r.template),
  approveTemplate: (t: string, id: string) =>
    adminCall<{ template: ContractTemplate }>(t, 'POST', `/templates/${enc(id)}/approve`, { legalReviewConfirmed: true }).then((r) => r.template),

  listContracts: (t: string) => adminCall<{ contracts: ContractView[] }>(t, 'GET', '/contracts').then((r) => r.contracts),
  createContract: (t: string, sponsorId: string) =>
    adminCall<{ contract: ContractView }>(t, 'POST', '/contracts', { sponsorId }).then((r) => r.contract),
  contractDetail: (t: string, id: string) => adminCall<ContractDetail>(t, 'GET', `/contracts/${enc(id)}`),
  saveContract: (t: string, id: string, terms: ContractTerms) =>
    adminCall<{ contract: ContractView }>(t, 'PUT', `/contracts/${enc(id)}`, { terms }).then((r) => r.contract),
  setStatus: (t: string, id: string, to: ContractStatus, note = '') =>
    adminCall<{ contract: ContractView }>(t, 'POST', `/contracts/${enc(id)}/status`, { to, note }).then((r) => r.contract),
  contractPdfUrl: (t: string, id: string) => fileUrl(t, `/contracts/${enc(id)}/pdf`),
  signedPdfUrl: (t: string, id: string) => fileUrl(t, `/contracts/${enc(id)}/signed`),
  uploadSigned: (t: string, id: string, file: File) => upload<{ contract: ContractView }>(t, `/contracts/${enc(id)}/signed`, file),
  share: (t: string, id: string) => adminCall<{ link: string; expiresAt: string }>(t, 'POST', `/contracts/${enc(id)}/share`),
  revokeShare: (t: string, id: string) => adminCall<{ revoked: boolean }>(t, 'POST', `/contracts/${enc(id)}/share/revoke`),
  newVersion: (t: string, id: string) =>
    adminCall<{ contract: ContractView }>(t, 'POST', `/contracts/${enc(id)}/new-version`).then((r) => r.contract),
  renew: (t: string, id: string) => adminCall<{ contract: ContractView }>(t, 'POST', `/contracts/${enc(id)}/renew`).then((r) => r.contract),
  schedule: (
    t: string,
    id: string,
    body: { mode: 'single' | 'monthly' | 'custom'; installments?: number; firstDueDate?: string; custom?: InstallmentPlanItem[] },
  ) => adminCall<{ receivables: ReceivableView[] }>(t, 'POST', `/contracts/${enc(id)}/schedule`, body),

  finance: (t: string, year: number) => adminCall<FinanceOverview>(t, 'GET', `/finance?year=${year}`),
  alerts: (t: string) => adminCall<{ alerts: SponsorshipAlerts }>(t, 'GET', '/alerts').then((r) => r.alerts),
  documents: (t: string) => adminCall<{ documents: SponsorDocument[] }>(t, 'GET', '/documents').then((r) => r.documents),
  documentUrl: (t: string, docPath: string) => fileUrl(t, docPath),

  pay: (t: string, id: string, body: { date: string; amountCents: number; method: PaymentMethod; note: string }) =>
    adminCall<{ receivable: ReceivableView }>(t, 'POST', `/receivables/${enc(id)}/payments`, body),
  voidPayment: (t: string, id: string, pid: string, reason: string) =>
    adminCall<{ receivable: ReceivableView }>(t, 'POST', `/receivables/${enc(id)}/payments/${enc(pid)}/void`, { reason }),
  uploadProof: (t: string, id: string, pid: string, file: File) =>
    upload<{ receivable: ReceivableView }>(t, `/receivables/${enc(id)}/payments/${enc(pid)}/proof`, file),
  proofUrl: (t: string, id: string, pid: string) => fileUrl(t, `/receivables/${enc(id)}/payments/${enc(pid)}/proof`),
  receiptUrl: (t: string, id: string, pid: string) => fileUrl(t, `/receivables/${enc(id)}/payments/${enc(pid)}/receipt`),
  adjust: (t: string, id: string, body: { discountCents: number; surchargeCents: number; note: string }) =>
    adminCall<{ receivable: ReceivableView }>(t, 'POST', `/receivables/${enc(id)}/adjust`, body),
  cancelReceivable: (t: string, id: string, reason: string) =>
    adminCall<{ receivable: ReceivableView }>(t, 'POST', `/receivables/${enc(id)}/cancel`, { reason }),
  renegotiate: (t: string, body: { receivableIds: string[]; plan: InstallmentPlanItem[]; note: string }) =>
    adminCall<{ receivables: ReceivableView[] }>(t, 'POST', '/receivables/renegotiate', body),
};

/** Abre um blob URL numa aba nova (ou baixa, se o navegador bloquear). */
export function openBlobUrl(url: string, fileName: string) {
  const win = window.open(url, '_blank', 'noopener');
  if (!win) {
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
