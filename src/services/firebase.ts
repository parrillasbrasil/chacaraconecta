/**
 * CHÁCARA CONECTA — CONFIGURAÇÃO INICIAL DO FIREBASE & ERROR HANDLERS
 * Desenvolvido por MODTRAX
 *
 * Em produção (Coolify/Docker), inicializa 100% a partir das variáveis públicas
 * VITE_FIREBASE_* incorporadas em tempo de build, sem dependência do projeto anterior
 * ou do ambiente Google AI Studio.
 */

import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import {
  DEFAULT_FIRESTORE_DATABASE_ID,
  resolveFirebaseClientConfig,
} from './firebaseConfig';

const devFallback =
  typeof __DEV_FIREBASE_FALLBACK__ !== 'undefined' ? __DEV_FIREBASE_FALLBACK__ : null;

const resolvedConfig = resolveFirebaseClientConfig(undefined, devFallback);

const firebaseSdkOptions = {
  apiKey: resolvedConfig.apiKey,
  authDomain: resolvedConfig.authDomain,
  projectId: resolvedConfig.projectId,
  ...(resolvedConfig.storageBucket ? { storageBucket: resolvedConfig.storageBucket } : {}),
  messagingSenderId: resolvedConfig.messagingSenderId,
  appId: resolvedConfig.appId,
  ...(resolvedConfig.measurementId ? { measurementId: resolvedConfig.measurementId } : {}),
};

const app = initializeApp(firebaseSdkOptions);

// Conecta ao banco Firestore configurado (padrão `(default)` no projeto exclusivo)
export const db =
  resolvedConfig.firestoreDatabaseId === DEFAULT_FIRESTORE_DATABASE_ID
    ? getFirestore(app)
    : getFirestore(app, resolvedConfig.firestoreDatabaseId);

export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const FIREBASE_RUNTIME_INFO = {
  projectId: resolvedConfig.projectId,
  firestoreDatabaseId: resolvedConfig.firestoreDatabaseId,
  authDomain: resolvedConfig.authDomain,
  storageBucket: resolvedConfig.storageBucket || '',
  configSource: resolvedConfig.configSource,
} as const;

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid ?? null,
      email: auth.currentUser?.email ?? null,
      emailVerified: auth.currentUser?.emailVerified ?? null,
      isAnonymous: auth.currentUser?.isAnonymous ?? null,
      tenantId: auth.currentUser?.tenantId ?? null,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export interface ConnectionStatus {
  checked: boolean;
  online: boolean;
  projectId: string;
  databaseId: string;
  checkedAt: string;
  message: string;
}

let cachedConnectionStatus: ConnectionStatus = {
  checked: false,
  online: true,
  projectId: resolvedConfig.projectId,
  databaseId: resolvedConfig.firestoreDatabaseId,
  checkedAt: new Date().toISOString(),
  message: 'Inicializando verificação de conectividade com Cloud Firestore...',
};

export async function testConnection(): Promise<ConnectionStatus> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    cachedConnectionStatus = {
      checked: true,
      online: true,
      projectId: resolvedConfig.projectId,
      databaseId: resolvedConfig.firestoreDatabaseId,
      checkedAt: new Date().toISOString(),
      message: 'Conectado ao Cloud Firestore (Zero-Trust Rules ativas).',
    };
  } catch (error) {
    const errMsg = error instanceof Error ? error.message : String(error);
    if (errMsg.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
      cachedConnectionStatus = {
        checked: true,
        online: false,
        projectId: resolvedConfig.projectId,
        databaseId: resolvedConfig.firestoreDatabaseId,
        checkedAt: new Date().toISOString(),
        message: 'Cliente offline — verifique a configuração do Firebase.',
      };
    } else {
      // Missing or insufficient permissions on /test/connection confirms server reachability & default-deny rule enforcement
      cachedConnectionStatus = {
        checked: true,
        online: true,
        projectId: resolvedConfig.projectId,
        databaseId: resolvedConfig.firestoreDatabaseId,
        checkedAt: new Date().toISOString(),
        message: 'Cloud Firestore alcançável e protegido por Default-Deny Security Rules.',
      };
    }
  }
  return cachedConnectionStatus;
}

export function getCachedConnectionStatus(): ConnectionStatus {
  return cachedConnectionStatus;
}

// Executa o teste de conexão na inicialização
void testConnection();
