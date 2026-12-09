/**
 * CHÁCARA CONECTA — RESOLUTOR DE CONFIGURAÇÃO FIREBASE E MODO PRODUÇÃO
 * Desenvolvido por MODTRAX
 *
 * Responsável por:
 * 1. Ler exclusivamente variáveis de ambiente VITE_FIREBASE_* em produção.
 * 2. Nunca recorrer silenciosamente ao projeto Firebase antigo em produção.
 * 3. Bloquear dados demonstrativos em produção ou quando VITE_ENABLE_DEMO_DATA="false".
 */

export const LEGACY_SHARED_FIREBASE_PROJECT_ID = 'gen-lang-client-0444441608';
export const DEFAULT_FIRESTORE_DATABASE_ID = '(default)';
export const DEFAULT_TENANT_ID_FALLBACK = 'chacara-das-nascentes';

export interface FirebaseEnvSource {
  PROD?: boolean;
  DEV?: boolean;
  MODE?: string;
  VITE_APP_ENV?: string;
  VITE_DEFAULT_TENANT_ID?: string;
  VITE_ENABLE_DEMO_DATA?: string;
  VITE_FIREBASE_API_KEY?: string;
  VITE_FIREBASE_AUTH_DOMAIN?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_STORAGE_BUCKET?: string;
  VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  VITE_FIREBASE_APP_ID?: string;
  VITE_FIREBASE_MEASUREMENT_ID?: string;
  VITE_FIREBASE_DATABASE_ID?: string;
}

export interface DevFallbackFirebaseShape {
  apiKey?: string;
  authDomain?: string;
  projectId?: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId?: string;
  measurementId?: string;
  firestoreDatabaseId?: string;
}

export interface ResolvedFirebaseClientConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId: string;
  appId: string;
  measurementId?: string;
  firestoreDatabaseId: string;
  configSource: 'env' | 'dev_fallback';
}

export class FirebaseConfigurationError extends Error {
  readonly missingKeys: string[];

  constructor(message: string, missingKeys: string[] = []) {
    super(message);
    this.name = 'FirebaseConfigurationError';
    this.missingKeys = missingKeys;
  }
}

function cleanString(value?: string | null): string {
  return typeof value === 'string' ? value.trim() : '';
}

function readCurrentViteEnv(): FirebaseEnvSource {
  if (typeof import.meta !== 'undefined' && import.meta.env) {
    return import.meta.env as unknown as FirebaseEnvSource;
  }
  return {};
}

/**
 * Determina se o frontend está rodando em modo de produção (Coolify / build estático).
 */
export function isProductionEnvironment(env: FirebaseEnvSource = readCurrentViteEnv()): boolean {
  const appEnv = cleanString(env.VITE_APP_ENV).toLowerCase();
  const mode = cleanString(env.MODE).toLowerCase();
  return Boolean(env.PROD) || appEnv === 'production' || mode === 'production';
}

/**
 * Dados demonstrativos são ESTRITAMENTE DESABILITADOS em produção
 * ou quando VITE_ENABLE_DEMO_DATA="false".
 */
export function isDemoDataEnabled(env: FirebaseEnvSource = readCurrentViteEnv()): boolean {
  if (isProductionEnvironment(env)) {
    return false;
  }
  const flag = cleanString(env.VITE_ENABLE_DEMO_DATA).toLowerCase();
  if (flag === 'false' || flag === '0' || flag === 'no') {
    return false;
  }
  return true;
}

export function getDefaultTenantId(env: FirebaseEnvSource = readCurrentViteEnv()): string {
  return cleanString(env.VITE_DEFAULT_TENANT_ID) || DEFAULT_TENANT_ID_FALLBACK;
}

/**
 * Resolve a configuração do Firebase Web SDK com política fail-closed em produção:
 * - Em produção: exige variáveis VITE_FIREBASE_* completas, rejeita o projeto legado
 *   compartilhado e lança erro explícito caso qualquer chave obrigatória esteja ausente.
 * - Em desenvolvimento local: usa VITE_FIREBASE_* se definidas; caso contrário usa
 *   apenas o fallback injetado em memória pelo servidor Vite de desenvolvimento.
 */
export function resolveFirebaseClientConfig(
  env: FirebaseEnvSource = readCurrentViteEnv(),
  devFallback: DevFallbackFirebaseShape | null = null,
): ResolvedFirebaseClientConfig {
  const isProd = isProductionEnvironment(env);

  const envApiKey = cleanString(env.VITE_FIREBASE_API_KEY);
  const envAuthDomain = cleanString(env.VITE_FIREBASE_AUTH_DOMAIN);
  const envProjectId = cleanString(env.VITE_FIREBASE_PROJECT_ID);
  const envStorageBucket = cleanString(env.VITE_FIREBASE_STORAGE_BUCKET);
  const envMessagingSenderId = cleanString(env.VITE_FIREBASE_MESSAGING_SENDER_ID);
  const envAppId = cleanString(env.VITE_FIREBASE_APP_ID);
  const envMeasurementId = cleanString(env.VITE_FIREBASE_MEASUREMENT_ID);
  const envDatabaseId = cleanString(env.VITE_FIREBASE_DATABASE_ID);

  const hasAnyEnvFirebaseVar = Boolean(
    envApiKey ||
      envAuthDomain ||
      envProjectId ||
      envStorageBucket ||
      envMessagingSenderId ||
      envAppId ||
      envDatabaseId,
  );

  if (isProd || hasAnyEnvFirebaseVar) {
    const missingKeys: string[] = [];
    if (!envApiKey) missingKeys.push('VITE_FIREBASE_API_KEY');
    if (!envAuthDomain) missingKeys.push('VITE_FIREBASE_AUTH_DOMAIN');
    if (!envProjectId) missingKeys.push('VITE_FIREBASE_PROJECT_ID');
    if (!envMessagingSenderId) missingKeys.push('VITE_FIREBASE_MESSAGING_SENDER_ID');
    if (!envAppId) missingKeys.push('VITE_FIREBASE_APP_ID');

    if (missingKeys.length > 0) {
      throw new FirebaseConfigurationError(
        `Configuração obrigatória do Firebase ausente${isProd ? ' em produção' : ''}: ${missingKeys.join(', ')}. Defina todas as variáveis VITE_FIREBASE_* no build (Coolify/Docker) sem recorrer ao projeto anterior.`,
        missingKeys,
      );
    }

    if (isProd && envProjectId === LEGACY_SHARED_FIREBASE_PROJECT_ID) {
      throw new FirebaseConfigurationError(
        `Projeto Firebase legado compartilhado (${LEGACY_SHARED_FIREBASE_PROJECT_ID}) bloqueado em produção. Configure VITE_FIREBASE_PROJECT_ID com o projeto exclusivo do Chácara Conecta (chacaraconecta).`,
        ['VITE_FIREBASE_PROJECT_ID'],
      );
    }

    return {
      apiKey: envApiKey,
      authDomain: envAuthDomain,
      projectId: envProjectId,
      ...(envStorageBucket ? { storageBucket: envStorageBucket } : {}),
      messagingSenderId: envMessagingSenderId,
      appId: envAppId,
      ...(envMeasurementId ? { measurementId: envMeasurementId } : {}),
      firestoreDatabaseId: envDatabaseId || DEFAULT_FIRESTORE_DATABASE_ID,
      configSource: 'env',
    };
  }

  if (devFallback && cleanString(devFallback.apiKey) && cleanString(devFallback.projectId)) {
    const fallbackProjectId = cleanString(devFallback.projectId);
    const fallbackAuthDomain =
      cleanString(devFallback.authDomain) || `${fallbackProjectId}.firebaseapp.com`;
    const fallbackSenderId = cleanString(devFallback.messagingSenderId);
    const fallbackAppId = cleanString(devFallback.appId);
    const fallbackStorageBucket = cleanString(devFallback.storageBucket);
    const fallbackMeasurementId = cleanString(devFallback.measurementId);
    const fallbackDatabaseId =
      cleanString(devFallback.firestoreDatabaseId) || DEFAULT_FIRESTORE_DATABASE_ID;

    return {
      apiKey: cleanString(devFallback.apiKey),
      authDomain: fallbackAuthDomain,
      projectId: fallbackProjectId,
      ...(fallbackStorageBucket ? { storageBucket: fallbackStorageBucket } : {}),
      messagingSenderId: fallbackSenderId,
      appId: fallbackAppId,
      ...(fallbackMeasurementId ? { measurementId: fallbackMeasurementId } : {}),
      firestoreDatabaseId: fallbackDatabaseId,
      configSource: 'dev_fallback',
    };
  }

  throw new FirebaseConfigurationError(
    'Configuração do Firebase ausente. Informe as variáveis VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID, VITE_FIREBASE_MESSAGING_SENDER_ID e VITE_FIREBASE_APP_ID.',
    [
      'VITE_FIREBASE_API_KEY',
      'VITE_FIREBASE_AUTH_DOMAIN',
      'VITE_FIREBASE_PROJECT_ID',
      'VITE_FIREBASE_MESSAGING_SENDER_ID',
      'VITE_FIREBASE_APP_ID',
    ],
  );
}
