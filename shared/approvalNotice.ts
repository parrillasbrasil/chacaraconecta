/**
 * CHÁCARA CONECTA — MENSAGEM "CADASTRO APROVADO!" (compartilhado: servidor e app)
 * Não importar nada de src/ aqui (a imagem Docker não leva src/).
 */

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function buildApprovalEmail(p: { name: string; tenantName: string; appUrl: string }): {
  subject: string;
  html: string;
  text: string;
} {
  const name = p.name.trim() || 'morador(a)';
  const subject = 'Cadastro aprovado! Bem-vindo(a) ao Chácara Conecta';
  const text = [
    `Olá, ${name}!`,
    '',
    `Seu cadastro na ${p.tenantName} foi aprovado. Agora você já pode usar o Chácara Conecta:`,
    'eventos, food trucks, Feira Orgânica, guia de serviços, avisos da comunidade e muito mais.',
    '',
    `Acesse: ${p.appUrl}`,
    '',
    'Dica: no celular, toque em "Instalar app" para ter o Chácara Conecta na tela inicial.',
    '',
    'Equipe Chácara Conecta',
  ].join('\n');
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#16232D;max-width:520px;margin:0 auto">
  <h2 style="color:#0B3B5A">Cadastro aprovado! 🎉</h2>
  <p>Olá, ${escapeHtml(name)}!</p>
  <p>Seu cadastro na <strong>${escapeHtml(p.tenantName)}</strong> foi aprovado. Agora você já pode usar o
  <strong>Chácara Conecta</strong>: eventos, food trucks, Feira Orgânica, guia de serviços, avisos da comunidade e muito mais.</p>
  <p style="margin:28px 0">
    <a href="${escapeHtml(p.appUrl)}" style="display:inline-block;padding:12px 24px;background:#2F7D24;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold">Abrir o Chácara Conecta</a>
  </p>
  <p style="font-size:13px;color:#555">Dica: no celular, toque em "Instalar app" para ter o Chácara Conecta na tela inicial.</p>
  <p>Um abraço,<br>Equipe Chácara Conecta</p>
</div>`;
  return { subject, html, text };
}

/** Link wa.me com a mensagem pronta (vazio se não houver telefone válido). */
export function buildApprovalWhatsappLink(phone: string, name: string, appUrl: string): string {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  if (digits.length <= 11) digits = `55${digits}`;
  const first = name.trim().split(/\s+/)[0] || '';
  const msg = `Olá${first ? `, ${first}` : ''}! Seu cadastro no Chácara Conecta foi aprovado. 🎉 Acesse: ${appUrl}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
}

/** WhatsApp para o food truck aprovado pelo link público. */
export function buildFoodTruckApprovedWhatsappLink(phone: string, truckName: string, appUrl: string): string {
  let digits = String(phone || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  if (digits.length <= 11) digits = `55${digits}`;
  const msg = `Olá! O cadastro do ${truckName.trim()} no Chácara Conecta foi aprovado. 🎉 Ele já aparece para os moradores no app: ${appUrl}`;
  return `https://wa.me/${digits}?text=${encodeURIComponent(msg)}`;
}
