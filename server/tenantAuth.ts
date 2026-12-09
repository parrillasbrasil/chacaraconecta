/**
 * CHÁCARA CONECTA — AUTORIZAÇÃO POR PAPEL NO TENANT (BACKEND)
 * Verifica o Firebase ID Token e consulta o vínculo do usuário no Firestore
 * usando o próprio token do usuário (respeita as Security Rules; não exige Service Account).
 */

import type { Request } from 'express';

export const BOOTSTRAPPED_SUPER_ADMIN_EMAIL = 'parrillasbrasil@gmail.com';
export const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

export type VerifyIdTokenFn = (
  idToken: string,
  projectId: string,
) => Promise<{ uid: string; emailVerified: boolean; email?: string }>;

export interface TenantAuthDeps {
  projectId: string;
  databaseId: string;
  verifyIdToken: VerifyIdTokenFn;
}

export interface AuthorizedUser {
  uid: string;
  email?: string;
  role: string;
  isMaster: boolean;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

export function isSafeId(value: unknown, min = 1, max = 128): value is string {
  return typeof value === 'string' && value.length >= min && value.length <= max && SAFE_ID_REGEX.test(value);
}

/**
 * Exige token válido, e-mail verificado e papel permitido no tenant.
 * O Master (e-mail bootstrap ou documento /admins/{uid}) é sempre autorizado.
 */
export async function authorizeTenantRole(
  req: Request,
  tenantId: string,
  allowedRoles: ReadonlySet<string>,
  deps: TenantAuthDeps,
): Promise<AuthorizedUser> {
  if (!deps.projectId) {
    throw new HttpError(503, 'server_misconfigured', 'Projeto Firebase não configurado no servidor.');
  }
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    throw new HttpError(401, 'unauthenticated', 'Autenticação obrigatória.');
  }
  const idToken = header.slice(7).trim();
  let user: { uid: string; emailVerified: boolean; email?: string };
  try {
    user = await deps.verifyIdToken(idToken, deps.projectId);
  } catch (err) {
    throw new HttpError(401, 'invalid_token', err instanceof Error ? err.message : 'Token inválido.');
  }
  if (!user.emailVerified) {
    throw new HttpError(403, 'email_unverified', 'Conta com e-mail verificado obrigatória.');
  }
  if (!isSafeId(tenantId, 3)) {
    throw new HttpError(400, 'invalid_tenant', 'Identificador da comunidade inválido.');
  }
  if (user.email?.toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL) {
    return { uid: user.uid, email: user.email, role: 'super_admin_modtrax', isMaster: true };
  }

  const base = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    deps.projectId,
  )}/databases/${encodeURIComponent(deps.databaseId)}/documents`;
  const headers = { Authorization: `Bearer ${idToken}` };
  let adminResp: Response;
  let memberResp: Response;
  try {
    [adminResp, memberResp] = await Promise.all([
      fetch(`${base}/admins/${encodeURIComponent(user.uid)}`, { headers }),
      fetch(
        `${base}/tenants/${encodeURIComponent(tenantId)}/memberships/${encodeURIComponent(user.uid)}`,
        { headers },
      ),
    ]);
  } catch {
    throw new HttpError(502, 'rbac_check_failed', 'Não foi possível validar permissões no Firestore.');
  }
  if (adminResp.ok) {
    return { uid: user.uid, email: user.email, role: 'super_admin_modtrax', isMaster: true };
  }
  if (memberResp.ok) {
    const doc = (await memberResp.json()) as {
      fields?: Record<string, { stringValue?: string }>;
    };
    const status = doc.fields?.status?.stringValue || '';
    const role = doc.fields?.role?.stringValue || '';
    if (status === 'approved' && allowedRoles.has(role)) {
      return {
        uid: user.uid,
        email: user.email,
        role,
        isMaster: role === 'super_admin_modtrax' || role === 'community_admin',
      };
    }
  }
  throw new HttpError(403, 'forbidden', 'Permissão insuficiente para esta ação.');
}
