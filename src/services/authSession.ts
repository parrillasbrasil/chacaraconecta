/**
 * CHÁCARA CONECTA — SINCRONIZAÇÃO DO ID TOKEN APÓS CONFIRMAÇÃO DE E-MAIL
 * Desenvolvido por MODTRAX
 *
 * CAUSA RAIZ do "Missing or insufficient permissions" no cadastro de moradores:
 * `user.reload()` (e a reidratação da sessão ao abrir o app) atualiza
 * `user.emailVerified` a partir do servidor, mas NÃO renova o ID Token em cache.
 * O Firestore continua enviando o token antigo — com `email_verified: false` —
 * por até 1 hora, e as regras (`isSignedIn()`) negam todas as leituras/escritas.
 *
 * Solução: sempre que o usuário estiver verificado mas o token ainda não refletir
 * isso, forçar a renovação do token antes de acessar o Firestore.
 *
 * Módulo puro (recebe o usuário), para poder ser testado sem inicializar o Firebase.
 */

export interface TokenRefreshableUser {
  emailVerified: boolean;
  getIdTokenResult: (forceRefresh?: boolean) => Promise<{ claims: Record<string, unknown> }>;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
}

export type TokenSyncResult = 'not-verified' | 'already-fresh' | 'refreshed' | 'failed';

/**
 * Garante que o ID Token usado pelo Firestore contenha `email_verified: true`
 * quando o e-mail da conta já foi confirmado. Nunca lança exceção.
 */
export async function ensureVerifiedIdToken(
  user: TokenRefreshableUser | null | undefined,
  onError?: (err: unknown) => void,
): Promise<TokenSyncResult> {
  if (!user || !user.emailVerified) return 'not-verified';
  try {
    const current = await user.getIdTokenResult();
    if (current.claims.email_verified === true) return 'already-fresh';
    await user.getIdToken(true);
    return 'refreshed';
  } catch (err) {
    onError?.(err);
    return 'failed';
  }
}
