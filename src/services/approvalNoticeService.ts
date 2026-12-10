/**
 * Pede ao servidor o e-mail "Cadastro aprovado!" para um morador (somente Master).
 */

import { auth } from './firebase';

export interface ApprovalNoticeResult {
  sent: boolean;
  /** Texto para mostrar ao gestor. */
  message: string;
}

export async function notifyResidentApproved(tenantId: string, userId: string): Promise<ApprovalNoticeResult> {
  const user = auth.currentUser;
  if (!user) return { sent: false, message: 'E-mail de aprovação não enviado: faça login novamente.' };
  try {
    const token = await user.getIdToken();
    const params = new URLSearchParams({ tenantId });
    const resp = await fetch(`/api/v1/residents/${encodeURIComponent(userId)}/notify-approved?${params}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
    });
    const data = (await resp.json().catch(() => ({}))) as { sent?: boolean; reason?: string; to?: string; error?: string };
    if (resp.ok && data.sent) return { sent: true, message: `E-mail "Cadastro aprovado!" enviado para ${data.to}.` };
    if (resp.ok && data.reason === 'already_sent') return { sent: false, message: 'O e-mail de aprovação já tinha sido enviado antes.' };
    return { sent: false, message: `E-mail de aprovação não enviado: ${data.error || 'erro no servidor'}.` };
  } catch {
    return { sent: false, message: 'E-mail de aprovação não enviado: sem conexão com o servidor.' };
  }
}
