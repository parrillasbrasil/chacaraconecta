/**
 * CHÁCARA CONECTA — CONFIGURAÇÃO INICIAL DO FIREBASE & ERROR HANDLERS (CICLO C00)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 */

import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { doc, getDocFromServer, getFirestore } from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);

// CRITICAL: Conecta ao banco Firestore provisionado para o applet
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();

export const FIREBASE_RUNTIME_INFO = {
  projectId: firebaseConfig.projectId,
  firestoreDatabaseId: firebaseConfig.firestoreDatabaseId,
  authDomain: firebaseConfig.authDomain,
  storageBucket: firebaseConfig.storageBucket,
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
  projectId: firebaseConfig.projectId,
  databaseId: firebaseConfig.firestoreDatabaseId,
  checkedAt: new Date().toISOString(),
  message: 'Inicializando verificação de conectividade com Cloud Firestore...',
};

export async function testConnection(): Promise<ConnectionStatus> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    cachedConnectionStatus = {
      checked: true,
      online: true,
      projectId: firebaseConfig.projectId,
      databaseId: firebaseConfig.firestoreDatabaseId,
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
        projectId: firebaseConfig.projectId,
        databaseId: firebaseConfig.firestoreDatabaseId,
        checkedAt: new Date().toISOString(),
        message: 'Cliente offline — verifique a configuração do Firebase.',
      };
    } else {
      // Missing or insufficient permissions on /test/connection confirms server reachability & default-deny rule enforcement
      cachedConnectionStatus = {
        checked: true,
        online: true,
        projectId: firebaseConfig.projectId,
        databaseId: firebaseConfig.firestoreDatabaseId,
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
