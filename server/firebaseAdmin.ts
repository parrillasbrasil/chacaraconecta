/**
 * CHÁCARA CONECTA — FIREBASE ADMIN (SERVICE ACCOUNT, SOMENTE RUNTIME)
 *
 * Usado pela Central de Avisos para processar envios programados sem depender
 * de uma página aberta pelo Master. A credencial vem exclusivamente da variável
 * de runtime FIREBASE_SERVICE_ACCOUNT_JSON (JSON puro ou Base64) configurada no Coolify.
 * Política fail-closed: sem credencial válida, a Central de Avisos fica indisponível.
 */

import { cert, getApps, initializeApp, type App } from 'firebase-admin/app';
import { getAuth, type Auth } from 'firebase-admin/auth';
import { getFirestore, type Firestore } from 'firebase-admin/firestore';

const LEGACY_PROJECT = 'gen-lang-client-0444441608';
const APP_NAME = 'chacara-conecta-admin';

export interface AdminStatus {
  configured: boolean;
  projectId: string | null;
  error: string | null;
}

let cached: { app: App; db: Firestore; status: AdminStatus } | null = null;
let lastStatus: AdminStatus = { configured: false, projectId: null, error: 'Não inicializado.' };

function parseServiceAccount(raw: string): Record<string, string> {
  const text = raw.trim().startsWith('{') ? raw : Buffer.from(raw, 'base64').toString('utf-8');
  const parsed = JSON.parse(text) as Record<string, string>;
  if (!parsed.project_id || !parsed.client_email || !parsed.private_key) {
    throw new Error('JSON da Service Account incompleto (project_id, client_email, private_key).');
  }
  return parsed;
}

export function getAdminFirestore(expectedProjectId: string, databaseId: string): Firestore | null {
  if (cached) return cached.db;
  const raw = (process.env.FIREBASE_SERVICE_ACCOUNT_JSON || '').trim();
  if (!raw) {
    lastStatus = {
      configured: false,
      projectId: null,
      error: 'FIREBASE_SERVICE_ACCOUNT_JSON não configurada (Central de Avisos indisponível).',
    };
    return null;
  }
  try {
    const sa = parseServiceAccount(raw);
    if (sa.project_id === LEGACY_PROJECT) throw new Error('Service Account do projeto legado bloqueada.');
    if (expectedProjectId && sa.project_id !== expectedProjectId) {
      throw new Error(`Service Account pertence a "${sa.project_id}", esperado "${expectedProjectId}".`);
    }
    const app: App =
      getApps().find((a) => a.name === APP_NAME) ||
      initializeApp(
        {
          credential: cert({
            projectId: sa.project_id,
            clientEmail: sa.client_email,
            privateKey: sa.private_key,
          }),
          projectId: sa.project_id,
        },
        APP_NAME,
      );
    const db = databaseId && databaseId !== '(default)' ? getFirestore(app, databaseId) : getFirestore(app);
    lastStatus = { configured: true, projectId: sa.project_id, error: null };
    cached = { app, db, status: lastStatus };
    return db;
  } catch (err) {
    lastStatus = {
      configured: false,
      projectId: null,
      error: `Service Account inválida: ${err instanceof Error ? err.message : String(err)}`,
    };
    return null;
  }
}

/** Auth do Admin SDK (mesmo app). Só disponível depois de getAdminFirestore ter inicializado. */
export function getAdminAuth(): Auth | null {
  return cached ? getAuth(cached.app) : null;
}

export function getAdminStatus(): AdminStatus {
  return lastStatus;
}
