/**
 * CHÁCARA CONECTA — E-MAIL DE CONVITE DO GESTOR DE COMUNICADOS (compartilhado)
 * Não importar nada de src/ aqui (a imagem Docker não leva src/).
 */

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function buildCommunicationManagerInviteEmail(p: {
  name: string;
  tenantName: string;
  passwordLink: string;
  appUrl: string;
}): { subject: string; html: string; text: string } {
  const name = p.name.trim() || 'olá';
  const subject = 'Seu acesso aos Comunicados do Chácara Conecta';
  const text = [
    `Olá, ${name}!`,
    '',
    `Você recebeu acesso para publicar comunicados da ${p.tenantName} no Chácara Conecta.`,
    '',
    'Primeiro, crie a sua senha neste link:',
    p.passwordLink,
    '',
    `Depois, entre no app com este e-mail e a senha criada: ${p.appUrl}`,
    'Você verá o Mural de Comunicados, onde pode publicar, editar e tirar avisos do ar.',
    '',
    'Se você não esperava este convite, ignore este e-mail.',
    '',
    'Equipe Chácara Conecta',
  ].join('\n');
  const html = `<div style="font-family:Arial,Helvetica,sans-serif;color:#16232D;max-width:520px;margin:0 auto">
  <h2 style="color:#0B3B5A">Seu acesso aos Comunicados</h2>
  <p>Olá, ${escapeHtml(name)}!</p>
  <p>Você recebeu acesso para publicar comunicados da <strong>${escapeHtml(p.tenantName)}</strong> no
  <strong>Chácara Conecta</strong>.</p>
  <p>Primeiro, crie a sua senha:</p>
  <p style="margin:24px 0">
    <a href="${escapeHtml(p.passwordLink)}" style="display:inline-block;padding:12px 24px;background:#2F7D24;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:bold">Criar minha senha</a>
  </p>
  <p>Depois, entre no app com este e-mail e a senha criada:
  <a href="${escapeHtml(p.appUrl)}">${escapeHtml(p.appUrl)}</a>. Você verá o Mural de Comunicados, onde pode publicar,
  editar e tirar avisos do ar.</p>
  <p style="font-size:13px;color:#555">Se você não esperava este convite, ignore este e-mail.</p>
  <p>Um abraço,<br>Equipe Chácara Conecta</p>
</div>`;
  return { subject, html, text };
}
