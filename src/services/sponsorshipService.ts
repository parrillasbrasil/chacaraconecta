/**
 * CHÁCARA CONECTA — GESTÃO DE PATROCÍNIOS (navegador)
 * Painel do super admin (com Firebase ID Token) e página pública do convite (token no cabeçalho).
 */

import type {
  SponsorCategory,
  SponsorCategoryWithUsage,
  SponsorContracting,
  SponsorHistoryEntry,
  SponsorInviteStatus,
  SponsorInviteSummary,
  SponsorPrivateRecord,
  SponsorSignupData,
} from '../../shared/sponsorship';
import { auth } from './firebase';

async function readError(resp: Response, fallback: string): Promise<Error> {
  try {
    const data = (await resp.json()) as { error?: string };
    return new Error(data.error || fallback);
  } catch {
    return new Error(fallback);
  }
}

export async function request<T>(url: string, init: RequestInit, fallback: string): Promise<T> {
  let resp: Response;
  try {
    resp = await fetch(url, init);
  } catch {
    throw new Error('Sem conexão. Verifique a internet e tente novamente.');
  }
  if (!resp.ok) throw await readError(resp, fallback);
  return (await resp.json()) as T;
}

// ----------------------------------------------------------------------------
// Painel do super admin
// ----------------------------------------------------------------------------

export async function authHeaders(json = true): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) throw new Error('Faça login novamente.');
  const token = await user.getIdToken();
  return { Authorization: `Bearer ${token}`, ...(json ? { 'Content-Type': 'application/json' } : {}) };
}

export function adminUrl(tenantId: string, route: string): string {
  return `/api/v1/sponsorship${route}${route.includes('?') ? '&' : '?'}${new URLSearchParams({ tenantId })}`;
}

export async function adminCall<T>(tenantId: string, method: string, route: string, body?: unknown): Promise<T> {
  return request<T>(
    adminUrl(tenantId, route),
    { method, headers: await authHeaders(), body: body === undefined ? undefined : JSON.stringify(body) },
    'Não foi possível concluir. Tente novamente.',
  );
}

export interface SponsorshipOverview {
  activeSponsors: number;
  totalSponsors: number;
  unpublishedSponsors: number;
  slotsTotal: number;
  slotsUsed: number;
  slotsAvailable: number;
  pendingReview: number;
  correctionRequested: number;
  openInvites: number;
  categories: Array<{
    categoryId: string; name: string; color: string; slots: number; usedSlots: number; availableSlots: number; referenceYear: number;
  }>;
}

export interface SponsorListItem {
  sponsorId: string;
  companyName: string;
  legalName: string;
  tier: string;
  category: string;
  categoryId: string;
  status: string;
  validFrom: string;
  validUntil: string;
  logoUrl: string;
  hasPrivateRecord: boolean;
}

export interface SponsorDetail {
  sponsor: SponsorListItem;
  record: SponsorPrivateRecord;
  displayOrder: number;
  history: SponsorHistoryEntry[];
}

export interface SponsorshipSettings {
  inviteValidityDays: number;
  notifyEmail: string;
}

export const sponsorshipApi = {
  overview: (t: string) => adminCall<{ overview: SponsorshipOverview }>(t, 'GET', '/overview').then((r) => r.overview),

  listCategories: (t: string) =>
    adminCall<{ categories: SponsorCategoryWithUsage[] }>(t, 'GET', '/categories').then((r) => r.categories),
  createCategory: (t: string, c: Partial<SponsorCategory>) => adminCall<{ category: SponsorCategory }>(t, 'POST', '/categories', c),
  saveCategory: (t: string, c: SponsorCategory) =>
    adminCall<{ category: SponsorCategory }>(t, 'PUT', `/categories/${encodeURIComponent(c.categoryId)}`, c),
  seedCategories: (t: string, year: number) => adminCall<{ categories: SponsorCategory[] }>(t, 'POST', '/categories/seed', { year }),

  listInvites: (t: string) => adminCall<{ invites: SponsorInviteSummary[] }>(t, 'GET', '/invites').then((r) => r.invites),
  createInvite: (t: string, input: { companyName: string; categoryId: string; validityDays: number }) =>
    adminCall<{ invite: SponsorInviteSummary; link: string }>(t, 'POST', '/invites', input),
  inviteDetail: (t: string, id: string) =>
    adminCall<{ invite: SponsorInviteSummary; draft: SponsorSignupData | null; files: string[]; rejectionReason: string }>(
      t, 'GET', `/invites/${encodeURIComponent(id)}`,
    ),
  inviteAction: (t: string, id: string, action: 'revoke' | 'rotate' | 'reject' | 'request-correction' | 'approve', body: unknown = {}) =>
    adminCall<{ invite?: SponsorInviteSummary; link?: string; sponsorId?: string }>(
      t, 'POST', `/invites/${encodeURIComponent(id)}/${action}`, body,
    ),
  /** Arquivo privado do cadastro (para pré-visualizar): devolve um blob URL. */
  async inviteFileUrl(t: string, id: string, name: string): Promise<string> {
    const resp = await fetch(adminUrl(t, `/invites/${encodeURIComponent(id)}/file/${encodeURIComponent(name)}`), {
      headers: await authHeaders(false),
    });
    if (!resp.ok) throw new Error('Arquivo indisponível.');
    return URL.createObjectURL(await resp.blob());
  },

  listSponsors: (t: string) => adminCall<{ sponsors: SponsorListItem[] }>(t, 'GET', '/sponsors').then((r) => r.sponsors),
  sponsorDetail: (t: string, id: string) => adminCall<SponsorDetail>(t, 'GET', `/sponsors/${encodeURIComponent(id)}`),
  createSponsor: (t: string, profile: SponsorSignupData, contracting: SponsorContracting) =>
    adminCall<{ sponsorId: string }>(t, 'POST', '/sponsors', { profile, contracting }),
  saveSponsor: (t: string, id: string, profile: SponsorSignupData, contracting: SponsorContracting, displayOrder: number) =>
    adminCall<{ saved: boolean }>(t, 'PUT', `/sponsors/${encodeURIComponent(id)}`, { profile, contracting, displayOrder }),
  publish: (t: string, id: string, validFrom: string, validUntil: string) =>
    adminCall<{ status: string }>(t, 'POST', `/sponsors/${encodeURIComponent(id)}/publish`, { validFrom, validUntil }),
  unpublish: (t: string, id: string) => adminCall<{ status: string }>(t, 'POST', `/sponsors/${encodeURIComponent(id)}/unpublish`, {}),
  addNote: (t: string, id: string, text: string) =>
    adminCall<{ entry: SponsorHistoryEntry }>(t, 'POST', `/sponsors/${encodeURIComponent(id)}/notes`, { text }),

  getSettings: (t: string) => adminCall<{ settings: SponsorshipSettings }>(t, 'GET', '/settings').then((r) => r.settings),
  saveSettings: (t: string, s: SponsorshipSettings) =>
    adminCall<{ settings: SponsorshipSettings }>(t, 'PUT', '/settings', s).then((r) => r.settings),
};

// ----------------------------------------------------------------------------
// Página pública do convite
// ----------------------------------------------------------------------------

export interface PublicInviteView {
  status: SponsorInviteStatus;
  canEdit: boolean;
  companyName: string;
  categoryName: string;
  expiresAt: string;
  correctionMessage: string;
  draft: SponsorSignupData | null;
  privacyNotice: string;
  privacyVersion: string;
}

function inviteHeaders(token: string, contentType = 'application/json'): Record<string, string> {
  return { 'X-Invite-Token': token, 'Content-Type': contentType };
}

export const publicInviteApi = {
  open: (token: string) =>
    request<PublicInviteView>('/api/v1/public/sponsor-invite/open', { method: 'POST', headers: inviteHeaders(token) }, 'Não foi possível abrir o convite.'),
  saveDraft: (token: string, data: SponsorSignupData) =>
    request<{ savedAt: string; warnings: string[] }>(
      '/api/v1/public/sponsor-invite/draft',
      { method: 'PUT', headers: inviteHeaders(token), body: JSON.stringify({ data }) },
      'Não foi possível salvar o progresso.',
    ),
  uploadFile: (token: string, kind: 'image' | 'document', file: Blob) =>
    request<{ file: string }>(
      `/api/v1/public/sponsor-invite/file?kind=${kind}`,
      { method: 'POST', headers: inviteHeaders(token, file.type || 'application/octet-stream'), body: file },
      'Não foi possível enviar o arquivo.',
    ).then((r) => r.file),
  async fileUrl(token: string, name: string): Promise<string> {
    const resp = await fetch(`/api/v1/public/sponsor-invite/file/${encodeURIComponent(name)}`, {
      headers: { 'X-Invite-Token': token },
    });
    if (!resp.ok) throw new Error('Arquivo indisponível.');
    return URL.createObjectURL(await resp.blob());
  },
  submit: (token: string, data: SponsorSignupData) =>
    request<{ ok: true }>(
      '/api/v1/public/sponsor-invite/submit',
      { method: 'POST', headers: inviteHeaders(token), body: JSON.stringify({ data, privacyAccepted: true }) },
      'Não foi possível enviar o cadastro.',
    ),
};
