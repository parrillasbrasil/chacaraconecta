/**
 * Gestor de comunicados: convite, listagem e remoção de acesso (somente Master, via servidor).
 */

import { auth } from './firebase';

export interface CommunicationManagerItem {
  uid: string;
  name: string;
  email: string;
  invitedAt: string;
}

export interface CommManagerActionResult {
  ok: boolean;
  /** Texto para mostrar ao Master. */
  message: string;
}

async function call(path: string, tenantId: string, init: RequestInit = {}) {
  const user = auth.currentUser;
  if (!user) throw new Error('Faça login novamente.');
  const token = await user.getIdToken();
  const params = new URLSearchParams({ tenantId });
  const resp = await fetch(`/api/v1/communication-managers${path}?${params}`, {
    ...init,
    headers: { ...(init.headers || {}), Authorization: `Bearer ${token}` },
  });
  const data = (await resp.json().catch(() => ({}))) as Record<string, unknown>;
  return { resp, data };
}

export async function inviteCommunicationManager(
  tenantId: string,
  name: string,
  email: string,
): Promise<CommManagerActionResult> {
  try {
    const { resp, data } = await call('/invite', tenantId, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email }),
    });
    if (resp.ok) return { ok: true, message: `Convite enviado para ${email.trim().toLowerCase()}.` };
    return { ok: false, message: String(data.error || 'Não foi possível enviar o convite.') };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Sem conexão com o servidor.' };
  }
}

export async function listCommunicationManagers(tenantId: string): Promise<CommunicationManagerItem[]> {
  try {
    const { resp, data } = await call('', tenantId);
    return resp.ok && Array.isArray(data.managers) ? (data.managers as CommunicationManagerItem[]) : [];
  } catch {
    return [];
  }
}

export async function revokeCommunicationManager(tenantId: string, uid: string): Promise<CommManagerActionResult> {
  try {
    const { resp, data } = await call(`/${encodeURIComponent(uid)}/revoke`, tenantId, { method: 'POST' });
    if (resp.ok) return { ok: true, message: 'Acesso removido.' };
    return { ok: false, message: String(data.error || 'Não foi possível remover o acesso.') };
  } catch (err) {
    return { ok: false, message: err instanceof Error ? err.message : 'Sem conexão com o servidor.' };
  }
}
