/**
 * CHÁCARA CONECTA — MENSAGENS DE ERRO AMIGÁVEIS (PT-BR) E LOG TÉCNICO SEM PII
 * Desenvolvido por MODTRAX
 *
 * Os moradores nunca devem ver mensagens técnicas do Firebase (em inglês).
 * Este módulo converte qualquer erro em uma mensagem clara em português e registra
 * a causa técnica no console (código + mensagem original + contexto), sem e-mail,
 * telefone, nome, lote ou tokens.
 *
 * Módulo puro (sem inicializar o Firebase), para poder ser testado isoladamente.
 */

/** Erro já tratado: `message` é segura para exibir; `code` e `technicalMessage` vão para o log. */
export class FriendlyError extends Error {
  readonly code: string;
  readonly technicalMessage: string;

  constructor(message: string, code: string, technicalMessage: string) {
    super(message);
    this.name = 'FriendlyError';
    this.code = code;
    this.technicalMessage = technicalMessage;
  }
}

const FRIENDLY_BY_CODE: Record<string, string> = {
  // Firestore
  'permission-denied':
    'Não foi possível concluir esta ação porque sua sessão ainda não tem a permissão necessária. Saia e entre novamente na sua conta. Se o problema continuar, fale com a administração da comunidade.',
  unauthenticated: 'Sua sessão expirou. Entre novamente na sua conta para continuar.',
  unavailable:
    'Não foi possível conectar ao servidor agora. Verifique sua internet e tente novamente em instantes.',
  'deadline-exceeded':
    'O servidor demorou para responder. Verifique sua internet e tente novamente.',
  'resource-exhausted': 'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.',
  'not-found': 'As informações solicitadas não foram encontradas.',
  'already-exists': 'Este registro já existe.',
  'failed-precondition':
    'Não foi possível concluir a operação neste momento. Atualize a página e tente novamente.',
  aborted: 'A operação foi interrompida. Tente novamente.',
  cancelled: 'A operação foi cancelada. Tente novamente.',
  internal: 'Ocorreu um erro inesperado no servidor. Tente novamente em instantes.',
  unknown: 'Ocorreu um erro inesperado. Tente novamente em instantes.',
  // Authentication
  'auth/invalid-credential': 'E-mail ou senha incorretos. Confira seus dados e tente novamente.',
  'auth/wrong-password': 'E-mail ou senha incorretos. Confira seus dados e tente novamente.',
  'auth/user-not-found': 'E-mail ou senha incorretos. Confira seus dados e tente novamente.',
  'auth/invalid-email': 'O e-mail informado não é válido.',
  'auth/email-already-in-use':
    'Este e-mail já possui uma conta. Use a opção "Entrar" ou "Esqueci minha senha".',
  'auth/weak-password': 'A senha precisa ter pelo menos 6 caracteres.',
  'auth/missing-password': 'Informe a sua senha.',
  'auth/too-many-requests':
    'Muitas tentativas em pouco tempo. Aguarde alguns minutos e tente novamente.',
  'auth/network-request-failed':
    'Não foi possível conectar. Verifique sua internet e tente novamente.',
  'auth/user-disabled': 'Esta conta está desativada. Fale com a administração da comunidade.',
  'auth/requires-recent-login': 'Por segurança, entre novamente na sua conta e repita a operação.',
  'auth/user-token-expired': 'Sua sessão expirou. Entre novamente na sua conta para continuar.',
  'auth/popup-closed-by-user': 'A janela de login do Google foi fechada antes da conclusão.',
  'auth/popup-blocked':
    'O navegador bloqueou a janela de login. Permita pop-ups para este site e tente novamente.',
  'auth/cancelled-popup-request': 'A janela de login foi substituída por outra. Tente novamente.',
  'auth/operation-not-allowed':
    'Este método de acesso ainda não está disponível. Fale com a administração da comunidade.',
  'auth/unauthorized-domain':
    'Este endereço ainda não está autorizado para login. Fale com a administração da comunidade.',
};

export const GENERIC_FRIENDLY_MESSAGE =
  'Não foi possível concluir a operação. Tente novamente em instantes. Se o problema continuar, fale com a administração da comunidade.';

/** Extrai o código técnico de um erro do Firebase (`FirebaseError.code`) ou de mensagens conhecidas. */
export function extractErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err) {
    const raw = String((err as { code?: unknown }).code || '');
    if (raw) return raw.replace(/^firestore\//, '');
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (/missing or insufficient permissions/i.test(msg)) return 'permission-denied';
  if (/client is offline|failed to get document because the client is offline/i.test(msg)) {
    return 'unavailable';
  }
  return '';
}

/** Heurística: mensagem já está em português e é destinada ao usuário (ex.: validações do domínio). */
function looksLikeFriendlyPortuguese(msg: string): boolean {
  if (!msg || msg.length > 400) return false;
  if (/^\s*[{[]/.test(msg)) return false; // JSON técnico
  if (/firebase|firestore|insufficient|permission|exception|undefined|null|stack/i.test(msg)) {
    return false;
  }
  return /[áàâãéêíóôõúç]|\b(informe|não|nao|você|seu|sua|cadastro|lote|morador|comunidade)\b/i.test(
    msg,
  );
}

/** Converte qualquer erro em uma mensagem clara, em português, segura para exibir ao morador. */
export function toFriendlyErrorMessage(err: unknown, fallback = GENERIC_FRIENDLY_MESSAGE): string {
  if (err instanceof FriendlyError) return err.message;
  const code = extractErrorCode(err);
  if (code && FRIENDLY_BY_CODE[code]) return FRIENDLY_BY_CODE[code];
  const msg = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  if (looksLikeFriendlyPortuguese(msg)) return msg;
  return fallback;
}

/** Remove e-mails, telefones e tokens de textos técnicos antes de registrar em log. */
export function redactSensitive(text: string): string {
  return text
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]+/g, '[token]')
    .replace(/\+?\(?\d{2,3}\)?[\s-]?\d{4,5}[\s-]?\d{4}/g, '[telefone]');
}

/**
 * Registra a causa técnica para diagnóstico (console do navegador / logs do servidor),
 * sem dados pessoais nem credenciais.
 */
export function logTechnicalError(
  context: string,
  err: unknown,
  extra?: Record<string, string | number | boolean | null | undefined>,
): void {
  const code =
    err instanceof FriendlyError ? err.code : extractErrorCode(err) || 'sem-codigo';
  const technical =
    err instanceof FriendlyError
      ? err.technicalMessage
      : err instanceof Error
        ? err.message
        : String(err ?? '');
  console.error(
    `[ChacaraConecta] ${context}`,
    JSON.stringify({ code, message: redactSensitive(technical).slice(0, 500), ...(extra || {}) }),
  );
}
