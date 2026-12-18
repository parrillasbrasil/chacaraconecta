/**
 * CHÁCARA CONECTA — BACKEND NODE.JS, HEALTH CHECK, GUARDA CHÁCARA PASS & WEB PUSH (CICLO C14)
 * Desenvolvido por MODTRAX | Versão 0.2.0
 */

import crypto from 'crypto';
import express from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import * as webpush from 'web-push';
import os from 'os';
import { getAdminAuth, getAdminFirestore, getAdminStatus } from './server/firebaseAdmin';
import {
  FirestoreCommManagerStore,
  registerCommunicationManagerRoutes,
} from './server/communicationManagers/routes';
import { registerMenuUploadRoutes, registerNoticeImageRoutes } from './server/menuUploads';
import { registerPollMediaRoutes } from './server/pollMedia';
import {
  registerEventCoverRoutes,
  registerFoodLogoRoutes,
  registerSponsorImageRoutes,
} from './server/imageUploads';
import { startNoticeScheduler } from './server/notices/engine';
import { FirestoreNoticeStore } from './server/notices/firestoreStore';
import { registerNoticeRoutes } from './server/notices/routes';
import { FirestoreSignupStore } from './server/foodTruckSignup/store';
import { registerFoodTruckSignupRoutes } from './server/foodTruckSignup/routes';
import { FirestoreSponsorshipStore } from './server/sponsorship/store';
import { registerSponsorshipRoutes } from './server/sponsorship/routes';
import { FirestoreContractsStore } from './server/sponsorship/contractsStore';
import { registerSponsorshipContractRoutes } from './server/sponsorship/contractRoutes';
import {
  createResendSender,
  FirestoreApprovalNoticeStore,
  registerApprovalNoticeRoutes,
} from './server/approvalNotice/routes';
import { createWebPushSender } from './server/notices/webPushSender';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SERVER_VERSION = '1.21.1';
const SERVER_CYCLE = 'C25';

// ============================================================================
// FIREBASE ID TOKEN VERIFIER (FAIL-CLOSED — COMPATÍVEL COM STARTER TIER E GCP)
// ============================================================================
interface CachedCerts {
  certs: Record<string, string>;
  expiresAtMs: number;
}

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
let cachedGoogleCerts: CachedCerts | null = null;

const LEGACY_SHARED_FIREBASE_PROJECT_ID = 'gen-lang-client-0444441608';
const BOOTSTRAPPED_SUPER_ADMIN_EMAIL = 'parrillasbrasil@gmail.com';
const PUSH_DISPATCH_ALLOWED_ROLES = new Set([
  'super_admin_modtrax',
  'community_admin',
  'communication_manager',
]);

export interface ServerFirebaseConfig {
  projectId: string;
  firestoreDatabaseId: string;
  configSource: 'env' | 'dev_file_fallback' | 'missing';
  configError: string | null;
}

export function resolveServerFirebaseConfig(
  env: NodeJS.ProcessEnv = process.env,
  configFilePath: string = path.join(__dirname, 'firebase-applet-config.json'),
): ServerFirebaseConfig {
  const isProd = env.NODE_ENV === 'production';
  const envProjectId = (env.FIREBASE_PROJECT_ID || '').trim();
  const envDatabaseId = (env.FIREBASE_DATABASE_ID || '').trim();

  if (envProjectId) {
    if (isProd && envProjectId === LEGACY_SHARED_FIREBASE_PROJECT_ID) {
      return {
        projectId: '',
        firestoreDatabaseId: envDatabaseId || '(default)',
        configSource: 'missing',
        configError: `FIREBASE_PROJECT_ID aponta para o projeto compartilhado legado (${LEGACY_SHARED_FIREBASE_PROJECT_ID}), bloqueado em produção. Configure FIREBASE_PROJECT_ID=chacaraconecta.`,
      };
    }
    return {
      projectId: envProjectId,
      firestoreDatabaseId: envDatabaseId || '(default)',
      configSource: 'env',
      configError: null,
    };
  }

  // Em produção (Coolify/Docker), NUNCA recorrer silenciosamente ao arquivo local do AI Studio.
  if (isProd) {
    return {
      projectId: '',
      firestoreDatabaseId: envDatabaseId || '(default)',
      configSource: 'missing',
      configError:
        'Variável obrigatória FIREBASE_PROJECT_ID ausente em produção. Configure FIREBASE_PROJECT_ID=chacaraconecta e FIREBASE_DATABASE_ID=(default) no runtime do Coolify.',
    };
  }

  // Fallback somente para ambiente de desenvolvimento local / preview AI Studio
  try {
    if (fs.existsSync(configFilePath)) {
      const parsed = JSON.parse(fs.readFileSync(configFilePath, 'utf-8')) as {
        projectId?: string;
        firestoreDatabaseId?: string;
      };
      const fileProjectId = (parsed.projectId || '').trim();
      if (fileProjectId) {
        return {
          projectId: fileProjectId,
          firestoreDatabaseId: (parsed.firestoreDatabaseId || '').trim() || '(default)',
          configSource: 'dev_file_fallback',
          configError: null,
        };
      }
    }
  } catch {
    // Fallback abaixo
  }

  return {
    projectId: '',
    firestoreDatabaseId: envDatabaseId || '(default)',
    configSource: 'missing',
    configError: 'FIREBASE_PROJECT_ID não configurado no servidor.',
  };
}

function readFirestoreStringField(
  fields: Record<string, { stringValue?: string; booleanValue?: boolean }> | undefined,
  key: string,
): string {
  const val = fields?.[key]?.stringValue;
  return typeof val === 'string' ? val : '';
}

function readFirestoreBoolField(
  fields: Record<string, { stringValue?: string; booleanValue?: boolean }> | undefined,
  key: string,
): boolean {
  return fields?.[key]?.booleanValue === true;
}

async function getGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedGoogleCerts && cachedGoogleCerts.expiresAtMs > now + 30_000) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(GOOGLE_CERTS_URL);
  if (!resp.ok) {
    throw new Error('Não foi possível consultar certificados públicos do Firebase Auth.');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  const certs = (await resp.json()) as Record<string, string>;
  cachedGoogleCerts = {
    certs,
    expiresAtMs: now + Math.max(60, maxAgeSec) * 1000,
  };
  return certs;
}

function decodeBase64UrlJson<T>(segment: string): T {
  const normalized = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
  return JSON.parse(Buffer.from(padded, 'base64').toString('utf-8')) as T;
}

export async function verifyFirebaseIdToken(
  idToken: string,
  expectedProjectId: string,
): Promise<{ uid: string; emailVerified: boolean; email?: string }> {
  if (!expectedProjectId) {
    throw new Error('Configuração do projeto Firebase ausente no servidor (fail-closed).');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Token de autenticação malformado.');
  }
  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{ alg?: string; kid?: string }>(headerB64);
  const payload = decodeBase64UrlJson<{
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  }>(payloadB64);

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Algoritmo de assinatura do token inválido.');
  }
  const nowSec = Math.floor(Date.now() / 1000);
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Sessão expirada. Faça login novamente.');
  }
  if (!payload.iat || payload.iat > nowSec + 300) {
    throw new Error('Horário de emissão do token inválido.');
  }
  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Identificador de usuário ausente no token.');
  }
  if (payload.aud !== expectedProjectId) {
    throw new Error('Token emitido para projeto divergente.');
  }
  if (payload.iss !== `https://securetoken.google.com/${expectedProjectId}`) {
    throw new Error('Emissor do token inválido.');
  }

  const certs = await getGooglePublicCerts();
  const certPem = certs[header.kid];
  if (!certPem) {
    throw new Error('Chave pública do token não reconhecida.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();
  const sigNormalized = signatureB64.replace(/-/g, '+').replace(/_/g, '/');
  const sigPadded = sigNormalized.padEnd(
    sigNormalized.length + ((4 - (sigNormalized.length % 4)) % 4),
    '=',
  );
  const isValid = verifier.verify(certPem, Buffer.from(sigPadded, 'base64'));
  if (!isValid) {
    throw new Error('Assinatura criptográfica do token inválida.');
  }

  return {
    uid: payload.sub,
    emailVerified: payload.email_verified === true,
    email: typeof payload.email === 'string' ? payload.email : undefined,
  };
}

// ============================================================================
// SLIDING-WINDOW RATE LIMITER & BURST DEDUP ANTI-ABUSO (CHÁCARA PASS C14.1)
// ============================================================================
const RATE_WINDOW_MS = 5 * 60 * 1000; // 5 minutos
const MAX_ATTEMPTS_PER_USER = 12;
const MAX_ATTEMPTS_PER_IP = 25;
const MAX_PUSH_DISPATCH_PER_USER = 20;
const MAX_PERSONAL_VERIFY_PER_IP = 40;
const CONCURRENT_BURST_LOCK_MS = 2_500; // Bloqueia cliques/requisições simultâneas duplicadas
const userAttemptBuckets = new Map<string, number[]>();
const ipAttemptBuckets = new Map<string, number[]>();
const pushDispatchBuckets = new Map<string, number[]>();
const personalVerifyBuckets = new Map<string, number[]>();
const checkinBurstLocks = new Map<string, number>();
const SAFE_ID_REGEX = /^[a-zA-Z0-9_-]+$/;

function checkAndRecordSlidingWindow(
  map: Map<string, number[]>,
  key: string,
  maxAllowed: number,
  nowMs: number,
): { allowed: boolean; retryAfterSec: number; remaining: number } {
  const cutoff = nowMs - RATE_WINDOW_MS;
  const recent = (map.get(key) || []).filter((ts) => ts > cutoff);
  if (recent.length >= maxAllowed) {
    const oldest = recent[0] || nowMs;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + RATE_WINDOW_MS - nowMs) / 1000));
    map.set(key, recent);
    return { allowed: false, retryAfterSec, remaining: 0 };
  }
  recent.push(nowMs);
  map.set(key, recent);
  if (map.size > 5000) {
    for (const [k, list] of map.entries()) {
      const pruned = list.filter((ts) => ts > cutoff);
      if (pruned.length === 0) map.delete(k);
      else map.set(k, pruned);
    }
  }
  return {
    allowed: true,
    retryAfterSec: 0,
    remaining: Math.max(0, maxAllowed - recent.length),
  };
}

function acquireCheckinBurstLock(uid: string, eventId: string, nowMs: number): boolean {
  const key = `${uid}::${eventId}`;
  const lockedUntil = checkinBurstLocks.get(key) || 0;
  if (lockedUntil > nowMs) {
    return false;
  }
  checkinBurstLocks.set(key, nowMs + CONCURRENT_BURST_LOCK_MS);
  if (checkinBurstLocks.size > 5000) {
    for (const [k, until] of checkinBurstLocks.entries()) {
      if (until <= nowMs) checkinBurstLocks.delete(k);
    }
  }
  return true;
}

// ============================================================================
// CONFIGURAÇÃO WEB PUSH (VAPID — CICLO C14.4)
// ============================================================================
function getVapidConfig(): {
  configured: boolean;
  publicKey: string | null;
  privateKey: string | null;
  subject: string;
} {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || '').trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim();
  const subject = (process.env.VAPID_SUBJECT || 'mailto:contato@modtrax.com.br').trim();
  const configured = Boolean(publicKey.length >= 20 && privateKey.length >= 20);
  if (configured) {
    try {
      webpush.setVapidDetails(subject, publicKey, privateKey);
    } catch {
      return { configured: false, publicKey: null, privateKey: null, subject };
    }
  }
  return {
    configured,
    publicKey: configured ? publicKey : null,
    privateKey: configured ? privateKey : null,
    subject,
  };
}

async function startServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT) || 3000;
  const firebaseCfg = resolveServerFirebaseConfig();
  const firebaseProjectId = firebaseCfg.projectId;
  const firestoreDatabaseId = firebaseCfg.firestoreDatabaseId;
  if (firebaseCfg.configError) {
    console.error(`[MODTRAX][CONFIGURAÇÃO FIREBASE] ${firebaseCfg.configError}`);
  }

  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '256kb' }));

  // Cabeçalhos de segurança HTTP (compatíveis com iframe de homologação e câmera local)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=()');
    if (process.env.NODE_ENV === 'production') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // ===========================================================================
  // 1. HEALTH CHECK & READINESS PROBES (Coolify / VPS MODTRAX — Ciclo C14)
  // ===========================================================================
  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'Chácara Conecta — Central Digital Comunitária',
      developer: 'MODTRAX',
      version: SERVER_VERSION,
      cycle: SERVER_CYCLE,
      multiTenantMode: 'isolated_by_verified_membership',
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/ready', (_req, res) => {
    const firebaseConfigured = Boolean(firebaseProjectId) && !firebaseCfg.configError;
    const distReady =
      process.env.NODE_ENV !== 'production' ||
      fs.existsSync(path.join(__dirname, 'dist', 'index.html'));
    const vapid = getVapidConfig();
    const assetBaseDir =
      process.env.NODE_ENV === 'production' && fs.existsSync(path.join(__dirname, 'dist'))
        ? path.join(__dirname, 'dist')
        : path.join(__dirname, 'public');
    const pwaReady =
      fs.existsSync(path.join(assetBaseDir, 'pwa-192x192.png')) &&
      fs.existsSync(path.join(assetBaseDir, 'pwa-512x512.png')) &&
      fs.existsSync(path.join(assetBaseDir, 'apple-touch-icon.png')) &&
      fs.existsSync(path.join(assetBaseDir, 'sw-push.js'));
    const configErrors: string[] = [];
    if (firebaseCfg.configError) configErrors.push(firebaseCfg.configError);
    if (!distReady) configErrors.push('Build estático dist/index.html ausente em produção.');
    const ready = firebaseConfigured && distReady;
    res.status(ready ? 200 : 503).json({
      ready,
      version: SERVER_VERSION,
      cycle: SERVER_CYCLE,
      nodeEnv: process.env.NODE_ENV || 'development',
      firebaseConfigured,
      firebaseProjectId: firebaseProjectId || null,
      firestoreDatabaseId,
      firebaseConfigSource: firebaseCfg.configSource,
      vapidPushConfigured: vapid.configured,
      // Central de Avisos (informativo; não bloqueia a prontidão do app)
      noticeCenterConfigured: getAdminStatus().configured,
      distReady,
      pwaReady,
      ...(configErrors.length > 0 ? { configErrors } : {}),
      mobileDistribution: {
        pwaManifest: true,
        capacitorAppId: 'br.com.modtrax.chacaraconecta',
      },
      uptimeSec: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  });

  // ===========================================================================
  // 2. MULTI-TENANT METADATA ENDPOINT (Zero-PII Public Metadata)
  // ===========================================================================
  app.get('/api/v1/system/meta', (_req, res) => {
    const vapid = getVapidConfig();
    res.status(200).json({
      product: 'Chácara Conecta',
      developer: 'MODTRAX',
      version: SERVER_VERSION,
      cycle: SERVER_CYCLE,
      androidAppId: 'br.com.modtrax.chacaraconecta',
      repository: 'https://github.com/parrillasbrasil/Chacaraconecta',
      lgpdCompliant: true,
      chacaraPassEnabled: true,
      chacaraPassRewardMode: 'full_official_collection_only',
      pollsAndRafflesEnabled: true,
      operationalAuditEnabled: true,
      pwaReady: true,
      webPushVapidConfigured: vapid.configured,
      financialScopeExcluded: true,
    });
  });

  // ===========================================================================
  // 3. CHÁCARA PASS — RELÓGIO OFICIAL DO SERVIDOR & GUARDA ANTI-ABUSO (C14.1)
  // ===========================================================================
  app.post('/api/v1/chacara-pass/guard', async (req, res) => {
    const nowMs = Date.now();
    if (!firebaseProjectId) {
      res.status(503).json({
        allowed: false,
        code: 'server_misconfigured',
        error: 'Validador de autenticação indisponível no servidor.',
      });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const ipLimit = checkAndRecordSlidingWindow(ipAttemptBuckets, clientIp, MAX_ATTEMPTS_PER_IP, nowMs);
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
      res.status(429).json({
        allowed: false,
        code: 'rate_limited_ip',
        error: `Muitas tentativas de leitura em sequência. Aguarde ${ipLimit.retryAfterSec}s e tente novamente.`,
      });
      return;
    }

    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        allowed: false,
        code: 'unauthenticated',
        error: 'Autenticação obrigatória para validar o check-in no Chácara Pass.',
      });
      return;
    }

    let verifiedUser: { uid: string; emailVerified: boolean };
    try {
      verifiedUser = await verifyFirebaseIdToken(authHeader.slice(7).trim(), firebaseProjectId);
    } catch (err) {
      res.status(401).json({
        allowed: false,
        code: 'invalid_token',
        error: err instanceof Error ? err.message : 'Token de sessão inválido.',
      });
      return;
    }

    if (!verifiedUser.emailVerified) {
      res.status(403).json({
        allowed: false,
        code: 'email_unverified',
        error: 'Seu e-mail precisa estar verificado para validar carimbos no Chácara Pass.',
      });
      return;
    }

    const userLimit = checkAndRecordSlidingWindow(
      userAttemptBuckets,
      verifiedUser.uid,
      MAX_ATTEMPTS_PER_USER,
      nowMs,
    );
    if (!userLimit.allowed) {
      res.setHeader('Retry-After', String(userLimit.retryAfterSec));
      res.status(429).json({
        allowed: false,
        code: 'rate_limited_user',
        error: `Limite temporário de tentativas atingido para sua conta. Aguarde ${userLimit.retryAfterSec}s.`,
      });
      return;
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      res.status(400).json({
        allowed: false,
        code: 'invalid_qr_payload',
        error: 'Corpo da requisição de check-in inválido.',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const tenantId = typeof body.tenantId === 'string' ? body.tenantId.trim() : '';
    const eventId = typeof body.eventId === 'string' ? body.eventId.trim() : '';
    const token = typeof body.token === 'string' ? body.token.trim() : '';
    const tokenVersion = Number(body.tokenVersion);

    if (
      !tenantId ||
      tenantId.length < 3 ||
      tenantId.length > 128 ||
      !SAFE_ID_REGEX.test(tenantId) ||
      !eventId ||
      eventId.length < 3 ||
      eventId.length > 128 ||
      !SAFE_ID_REGEX.test(eventId) ||
      !token ||
      token.length < 24 ||
      token.length > 128 ||
      !SAFE_ID_REGEX.test(token) ||
      !Number.isInteger(tokenVersion) ||
      tokenVersion < 1 ||
      tokenVersion > 10000
    ) {
      res.status(400).json({
        allowed: false,
        code: 'invalid_qr_payload',
        error: 'Código QR inválido ou corrompido para o Chácara Pass.',
      });
      return;
    }

    if (!acquireCheckinBurstLock(verifiedUser.uid, eventId, nowMs)) {
      res.status(409).json({
        allowed: false,
        code: 'concurrent_request',
        error: 'Um check-in para este evento já está em processamento. Aguarde um instante.',
      });
      return;
    }

    res.status(200).json({
      allowed: true,
      uid: verifiedUser.uid,
      serverTimeMs: nowMs,
      serverTimeIso: new Date(nowMs).toISOString(),
      remainingAttempts: userLimit.remaining,
      guardVersion: 'c14',
    });
  });

  // ===========================================================================
  // 4. NOTIFICAÇÕES WEB PUSH — STATUS, CHAVE PÚBLICA VAPID E DISPARO REAL (C14.4)
  // ===========================================================================
  app.get('/api/v1/notifications/status', (_req, res) => {
    const vapid = getVapidConfig();
    res.status(200).json({
      vapidConfigured: vapid.configured,
      publicKey: vapid.publicKey,
      serviceWorkerPushScript: '/sw-push.js',
      supportedPlatforms: {
        webDesktop: true,
        androidPwa: true,
        iosPwa: 'Requer iOS 16.4+ instalado na Tela de Início (Safari -> Adicionar à Tela de Início)',
      },
      checkedAtIso: new Date().toISOString(),
    });
  });

  app.post('/api/v1/notifications/dispatch', async (req, res) => {
    const nowMs = Date.now();
    if (!firebaseProjectId) {
      res.status(503).json({
        ok: false,
        code: 'server_misconfigured',
        error: 'Projeto Firebase não configurado no servidor.',
      });
      return;
    }

    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        ok: false,
        code: 'unauthenticated',
        error: 'Autenticação obrigatória para disparar notificações Push.',
      });
      return;
    }

    const idToken = authHeader.slice(7).trim();
    let verifiedUser: { uid: string; emailVerified: boolean; email?: string };
    try {
      verifiedUser = await verifyFirebaseIdToken(idToken, firebaseProjectId);
    } catch (err) {
      res.status(401).json({
        ok: false,
        code: 'invalid_token',
        error: err instanceof Error ? err.message : 'Token de sessão inválido.',
      });
      return;
    }

    if (!verifiedUser.emailVerified) {
      res.status(403).json({
        ok: false,
        code: 'email_unverified',
        error: 'Conta com e-mail verificado obrigatória.',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? req.body
      : {}) as Record<string, unknown>;
    const tenantId = typeof body.tenantId === 'string' ? body.tenantId.trim() : '';
    if (!tenantId || tenantId.length < 3 || tenantId.length > 128 || !SAFE_ID_REGEX.test(tenantId)) {
      res.status(400).json({
        ok: false,
        code: 'invalid_tenant',
        error: 'Identificador da comunidade (tenantId) obrigatório e válido.',
      });
      return;
    }

    // Validação autoritativa de papel (RBAC) no backend antes de disparar Web Push
    const isMasterEmail =
      Boolean(verifiedUser.email) &&
      verifiedUser.email?.toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL;
    let isAuthorizedDispatcher = isMasterEmail;
    if (!isAuthorizedDispatcher) {
      const firestoreBase = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
        firebaseProjectId,
      )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents`;
      try {
        const [adminResp, memberResp] = await Promise.all([
          fetch(`${firestoreBase}/admins/${encodeURIComponent(verifiedUser.uid)}`, {
            headers: { Authorization: `Bearer ${idToken}` },
          }),
          fetch(
            `${firestoreBase}/tenants/${encodeURIComponent(
              tenantId,
            )}/memberships/${encodeURIComponent(verifiedUser.uid)}`,
            { headers: { Authorization: `Bearer ${idToken}` } },
          ),
        ]);
        if (adminResp.ok) {
          isAuthorizedDispatcher = true;
        } else if (memberResp.ok) {
          const memberDoc = (await memberResp.json()) as {
            fields?: Record<string, { stringValue?: string; booleanValue?: boolean }>;
          };
          const memberStatus = readFirestoreStringField(memberDoc.fields, 'status');
          const memberRole = readFirestoreStringField(memberDoc.fields, 'role');
          if (memberStatus === 'approved' && PUSH_DISPATCH_ALLOWED_ROLES.has(memberRole)) {
            isAuthorizedDispatcher = true;
          }
        }
      } catch {
        res.status(502).json({
          ok: false,
          code: 'rbac_check_failed',
          error: 'Não foi possível validar permissões administrativas no Firestore.',
        });
        return;
      }
    }

    if (!isAuthorizedDispatcher) {
      res.status(403).json({
        ok: false,
        code: 'forbidden',
        error: 'Permissão administrativa necessária para disparar notificações Push.',
      });
      return;
    }

    const dispatchLimit = checkAndRecordSlidingWindow(
      pushDispatchBuckets,
      verifiedUser.uid,
      MAX_PUSH_DISPATCH_PER_USER,
      nowMs,
    );
    if (!dispatchLimit.allowed) {
      res.setHeader('Retry-After', String(dispatchLimit.retryAfterSec));
      res.status(429).json({
        ok: false,
        code: 'rate_limited',
        error: `Limite de envios atingido. Aguarde ${dispatchLimit.retryAfterSec}s.`,
      });
      return;
    }

    const vapid = getVapidConfig();
    if (!vapid.configured) {
      res.status(503).json({
        ok: false,
        code: 'vapid_not_configured',
        error:
          'Envio de Web Push em segundo plano aguardando configuração das variáveis VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY no servidor.',
      });
      return;
    }

    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 140) : '';
    const messageBody = typeof body.body === 'string' ? body.body.trim().slice(0, 500) : '';
    const targetUrl =
      typeof body.url === 'string' && body.url.startsWith('/') ? body.url.slice(0, 200) : '/';
    const tag =
      typeof body.tag === 'string' && SAFE_ID_REGEX.test(body.tag.trim())
        ? body.tag.trim().slice(0, 64)
        : 'chacara-conecta-announcement';
    const rawSubs = Array.isArray(body.subscriptions) ? body.subscriptions.slice(0, 100) : [];

    if (title.length < 3 || messageBody.length < 5) {
      res.status(400).json({
        ok: false,
        code: 'invalid_payload',
        error: 'Informe título (mín. 3 chars) e mensagem (mín. 5 chars) válidos para envio.',
      });
      return;
    }

    const payloadJson = JSON.stringify({
      title,
      body: messageBody,
      url: targetUrl,
      tag,
    });

    let sentCount = 0;
    let failedCount = 0;
    const invalidUserIds: string[] = [];

    for (const item of rawSubs) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const userId = typeof rec.userId === 'string' ? rec.userId.trim() : '';
      const endpoint = typeof rec.endpoint === 'string' ? rec.endpoint.trim() : '';
      const p256dh = typeof rec.p256dh === 'string' ? rec.p256dh.trim() : '';
      const authKey = typeof rec.auth === 'string' ? rec.auth.trim() : '';

      if (!endpoint.startsWith('https://') || !p256dh || !authKey) {
        failedCount += 1;
        if (userId) invalidUserIds.push(userId);
        continue;
      }

      try {
        await webpush.sendNotification(
          {
            endpoint,
            keys: { p256dh, auth: authKey },
          },
          payloadJson,
          { TTL: 3600 },
        );
        sentCount += 1;
      } catch (err: unknown) {
        failedCount += 1;
        const statusCode =
          typeof err === 'object' && err !== null && 'statusCode' in err
            ? Number((err as { statusCode?: number }).statusCode)
            : 0;
        if ((statusCode === 404 || statusCode === 410) && userId) {
          invalidUserIds.push(userId);
        }
      }
    }

    res.status(200).json({
      ok: true,
      sentCount,
      failedCount,
      invalidUserIds,
      dispatchedAtIso: new Date(nowMs).toISOString(),
    });
  });

  // ===========================================================================
  // 4B. PORTAL DO PERSONAL TRAINER — VALIDAÇÃO AUTORITATIVA NO BACKEND (C23)
  // Verifica Firebase ID Token (RS256) + email_verified + membership aprovado +
  // documento gymProfessionals (approvalStatus, verificationStatus, portalEnabled)
  // diretamente no Cloud Firestore com o próprio token autenticado do usuário.
  // ===========================================================================
  app.post('/api/v1/gym/personal/verify-session', async (req, res) => {
    const nowMs = Date.now();
    if (!firebaseProjectId) {
      res.status(503).json({
        authorized: false,
        code: 'server_error',
        message: 'Configuração do Firebase ausente no servidor.',
      });
      return;
    }

    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const ipLimit = checkAndRecordSlidingWindow(
      personalVerifyBuckets,
      clientIp,
      MAX_PERSONAL_VERIFY_PER_IP,
      nowMs,
    );
    if (!ipLimit.allowed) {
      res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
      res.status(429).json({
        authorized: false,
        code: 'server_error',
        message: `Muitas tentativas de verificação profissional. Aguarde ${ipLimit.retryAfterSec}s.`,
      });
      return;
    }

    const authHeader = req.headers.authorization || '';
    if (!authHeader.startsWith('Bearer ')) {
      res.status(401).json({
        authorized: false,
        code: 'unauthenticated',
        message: 'Autenticação obrigatória para acessar o Portal do Personal Trainer.',
      });
      return;
    }

    const idToken = authHeader.slice(7).trim();
    let verifiedUser: { uid: string; emailVerified: boolean; email?: string };
    try {
      verifiedUser = await verifyFirebaseIdToken(idToken, firebaseProjectId);
    } catch (err) {
      res.status(401).json({
        authorized: false,
        code: 'invalid_token',
        message: err instanceof Error ? err.message : 'Token de sessão inválido.',
      });
      return;
    }

    if (!verifiedUser.emailVerified) {
      res.status(403).json({
        authorized: false,
        code: 'email_unverified',
        uid: verifiedUser.uid,
        email: verifiedUser.email,
        message:
          'Seu e-mail precisa estar verificado para acessar o Portal do Personal Trainer. Reenvie o link de verificação.',
      });
      return;
    }

    const body = (req.body && typeof req.body === 'object' && !Array.isArray(req.body)
      ? req.body
      : {}) as Record<string, unknown>;
    const tenantId = typeof body.tenantId === 'string' ? body.tenantId.trim() : '';
    if (!tenantId || tenantId.length < 3 || tenantId.length > 128 || !SAFE_ID_REGEX.test(tenantId)) {
      res.status(400).json({
        authorized: false,
        code: 'server_error',
        message: 'Identificador da comunidade (tenantId) inválido.',
      });
      return;
    }

    const baseDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseProjectId,
    )}/databases/${encodeURIComponent(firestoreDatabaseId)}/documents/tenants/${encodeURIComponent(
      tenantId,
    )}`;

    try {
      const [memberResp, profResp] = await Promise.all([
        fetch(`${baseDocUrl}/memberships/${encodeURIComponent(verifiedUser.uid)}`, {
          headers: { Authorization: `Bearer ${idToken}` },
        }),
        fetch(`${baseDocUrl}/gymProfessionals/${encodeURIComponent(verifiedUser.uid)}`, {
          headers: { Authorization: `Bearer ${idToken}` },
        }),
      ]);

      if (!memberResp.ok) {
        res.status(403).json({
          authorized: false,
          code: 'membership_not_approved',
          uid: verifiedUser.uid,
          email: verifiedUser.email,
          tenantId,
          message: 'Cadastro de morador não encontrado ou ainda não aprovado nesta comunidade.',
        });
        return;
      }

      const memberDoc = (await memberResp.json()) as {
        fields?: Record<string, { stringValue?: string; booleanValue?: boolean }>;
      };
      const memberStatus = readFirestoreStringField(memberDoc.fields, 'status');
      if (memberStatus !== 'approved') {
        res.status(403).json({
          authorized: false,
          code: 'membership_not_approved',
          uid: verifiedUser.uid,
          email: verifiedUser.email,
          tenantId,
          message:
            'Somente moradores aprovados no Chácara Conecta podem acessar o Portal do Personal Trainer.',
        });
        return;
      }

      if (profResp.status === 404 || !profResp.ok) {
        res.status(403).json({
          authorized: false,
          code: 'not_registered',
          uid: verifiedUser.uid,
          email: verifiedUser.email,
          tenantId,
          message:
            'Sua conta ainda não possui cadastro profissional de Personal Trainer nesta comunidade. Envie sua solicitação na aba Academia Conecta.',
        });
        return;
      }

      const profDoc = (await profResp.json()) as {
        fields?: Record<string, { stringValue?: string; booleanValue?: boolean }>;
      };
      const approvalStatus = readFirestoreStringField(profDoc.fields, 'approvalStatus');
      const verificationStatus = readFirestoreStringField(profDoc.fields, 'verificationStatus');
      const portalEnabled = readFirestoreBoolField(profDoc.fields, 'professionalPortalEnabled');
      const crefNumber = readFirestoreStringField(profDoc.fields, 'crefNumber');
      const regionalCouncil = readFirestoreStringField(profDoc.fields, 'regionalCouncil');
      const councilState = readFirestoreStringField(profDoc.fields, 'councilState');

      const baseInfo = {
        uid: verifiedUser.uid,
        email: verifiedUser.email,
        tenantId,
        crefNumber,
        regionalCouncil,
        councilState,
        approvalStatus,
        verificationStatus,
      };

      if (approvalStatus === 'suspended' || verificationStatus === 'suspended') {
        res.status(403).json({
          authorized: false,
          code: 'suspended',
          ...baseInfo,
          message:
            'Suas permissões profissionais estão suspensas pelo Gestor Master. O acesso aos dados de alunos está bloqueado, preservando registros históricos.',
        });
        return;
      }

      if (approvalStatus === 'revoked' || approvalStatus === 'rejected') {
        res.status(403).json({
          authorized: false,
          code: 'revoked',
          ...baseInfo,
          message: 'Seu acesso profissional foi revogado ou reprovado pelo Gestor Master.',
        });
        return;
      }

      if (approvalStatus === 'update_requested') {
        res.status(403).json({
          authorized: false,
          code: 'update_requested',
          ...baseInfo,
          message:
            'O Gestor Master solicitou atualização do seu cadastro profissional antes de liberar o portal.',
        });
        return;
      }

      if (approvalStatus !== 'approved') {
        res.status(403).json({
          authorized: false,
          code: 'pending_approval',
          ...baseInfo,
          message:
            'Seu cadastro profissional está aguardando aprovação do Gestor Master. Não é possível ativar permissões por conta própria.',
        });
        return;
      }

      if (verificationStatus !== 'verified' || !portalEnabled) {
        res.status(403).json({
          authorized: false,
          code: 'cref_not_verified',
          ...baseInfo,
          message:
            'Seu registro CREF ainda aguarda verificação cadastral oficial pelo Gestor Master e liberação do Portal Profissional.',
        });
        return;
      }

      res.status(200).json({
        authorized: true,
        code: 'ok',
        ...baseInfo,
        verifiedAtIso: new Date(nowMs).toISOString(),
        message: 'Sessão profissional verificada com sucesso no servidor.',
      });
    } catch {
      res.status(502).json({
        authorized: false,
        code: 'server_error',
        message: 'Falha ao consultar validação profissional no Cloud Firestore.',
      });
    }
  });

  // ===========================================================================
  // 4C. CARDÁPIOS EM PDF DOS FOOD TRUCKS (v1 — volume persistente no VPS)
  // ===========================================================================
  registerMenuUploadRoutes(app, {
    projectId: firebaseProjectId,
    databaseId: firestoreDatabaseId,
    verifyIdToken: verifyFirebaseIdToken,
  });
  registerNoticeImageRoutes(app, {
    projectId: firebaseProjectId,
    databaseId: firestoreDatabaseId,
    verifyIdToken: verifyFirebaseIdToken,
  });
  // Imagem do card (capa) dos eventos e imagens dos patrocinadores — mesmo volume persistente
  registerEventCoverRoutes(app, {
    projectId: firebaseProjectId,
    databaseId: firestoreDatabaseId,
    verifyIdToken: verifyFirebaseIdToken,
  });
  registerSponsorImageRoutes(app, {
    projectId: firebaseProjectId,
    databaseId: firestoreDatabaseId,
    verifyIdToken: verifyFirebaseIdToken,
  });
  registerFoodLogoRoutes(app, {
    projectId: firebaseProjectId,
    databaseId: firestoreDatabaseId,
    verifyIdToken: verifyFirebaseIdToken,
  });
  // Fotos dos participantes das enquetes-concurso (vídeos só por link do YouTube)
  registerPollMediaRoutes(app, {
    projectId: firebaseProjectId,
    databaseId: firestoreDatabaseId,
    verifyIdToken: verifyFirebaseIdToken,
  });

  // ===========================================================================
  // 4D. CENTRAL DE AVISOS (v1) — API do Master + agendador persistente no backend
  // ===========================================================================
  const noticePush = createWebPushSender();
  const noticeDb = getAdminFirestore(firebaseProjectId, firestoreDatabaseId);
  let noticeScheduler: { kick: () => void; stop: () => void } | null = null;
  if (noticeDb) {
    noticeScheduler = startNoticeScheduler({
      store: new FirestoreNoticeStore(noticeDb),
      push: noticePush,
      owner: `${os.hostname()}-${process.pid}-${crypto.randomBytes(3).toString('hex')}`,
      log: (msg) => console.log(msg),
    });
    console.log('[AVISOS] Agendador da Central de Avisos ativo.');
  } else {
    console.warn(`[AVISOS] Central de Avisos indisponível: ${getAdminStatus().error}`);
  }
  registerNoticeRoutes(app, {
    projectId: firebaseProjectId,
    databaseId: firestoreDatabaseId,
    verifyIdToken: verifyFirebaseIdToken,
    getDb: () => noticeDb,
    push: noticePush,
    kickScheduler: () => noticeScheduler?.kick(),
  });

  // ===========================================================================
  // 4E. CADASTRO PÚBLICO DE FOOD TRUCKS (link sem login → aprovação do Master)
  // ===========================================================================
  const signupStore = noticeDb ? new FirestoreSignupStore(noticeDb) : null;
  registerFoodTruckSignupRoutes(app, {
    projectId: firebaseProjectId,
    databaseId: firestoreDatabaseId,
    verifyIdToken: verifyFirebaseIdToken,
    getStore: () => signupStore,
    tenantId: (process.env.PUBLIC_SIGNUP_TENANT_ID || '').trim() || 'chacara-das-nascentes',
  });

  // ===========================================================================
  // 4F. AVISO "CADASTRO APROVADO!" POR E-MAIL (Resend — RESEND_API_KEY)
  // ===========================================================================
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  const approvalSender = resendKey
    ? createResendSender(resendKey, (process.env.EMAIL_FROM || '').trim() || 'Chácara Conecta <noreply@chacaraconecta.com.br>')
    : null;
  const approvalStore = noticeDb ? new FirestoreApprovalNoticeStore(noticeDb) : null;
  if (!approvalSender) console.warn('[APROVAÇÃO] RESEND_API_KEY não configurada: e-mail de aprovação desativado.');
  registerApprovalNoticeRoutes(app, {
    projectId: firebaseProjectId,
    databaseId: firestoreDatabaseId,
    verifyIdToken: verifyFirebaseIdToken,
    getStore: () => approvalStore,
    getSender: () => approvalSender,
    appUrl: (process.env.PUBLIC_APP_URL || '').trim() || 'https://chacaraconecta.com.br',
    tenantName: 'Chácara das Nascentes',
  });

  // ===========================================================================
  // 4G. GESTOR DE COMUNICADOS (convite por e-mail — só Master)
  // ===========================================================================
  const adminAuth = getAdminAuth();
  const commManagerStore = noticeDb && adminAuth ? new FirestoreCommManagerStore(noticeDb, adminAuth) : null;
  registerCommunicationManagerRoutes(app, {
    projectId: firebaseProjectId,
    databaseId: firestoreDatabaseId,
    verifyIdToken: verifyFirebaseIdToken,
    getStore: () => commManagerStore,
    getSender: () => approvalSender,
    appUrl: (process.env.PUBLIC_APP_URL || '').trim() || 'https://chacaraconecta.com.br',
    tenantName: 'Chácara das Nascentes',
  });

  // ===========================================================================
  // 4H. GESTÃO DE PATROCÍNIOS (Fase 1 — convites, cadastro, análise · Fase 2 — contratos e financeiro; só super admin)
  // ===========================================================================
  const sponsorshipStore = noticeDb ? new FirestoreSponsorshipStore(noticeDb) : null;
  registerSponsorshipRoutes(app, {
    projectId: firebaseProjectId,
    databaseId: firestoreDatabaseId,
    verifyIdToken: verifyFirebaseIdToken,
    getStore: () => sponsorshipStore,
    getSender: () => approvalSender,
    tenantId: (process.env.PUBLIC_SIGNUP_TENANT_ID || '').trim() || 'chacara-das-nascentes',
    appUrl: (process.env.PUBLIC_APP_URL || '').trim() || 'https://chacaraconecta.com.br',
    defaultNotifyEmail: BOOTSTRAPPED_SUPER_ADMIN_EMAIL,
  });
  // Fase 2 — contratos e financeiro (só super admin; arquivos em pastas privadas).
  const contractsStore = noticeDb ? new FirestoreContractsStore(noticeDb) : null;
  registerSponsorshipContractRoutes(app, {
    projectId: firebaseProjectId,
    databaseId: firestoreDatabaseId,
    verifyIdToken: verifyFirebaseIdToken,
    getStore: () => sponsorshipStore,
    getContractsStore: () => contractsStore,
    appUrl: (process.env.PUBLIC_APP_URL || '').trim() || 'https://chacaraconecta.com.br',
  });

  // ===========================================================================
  // 5. VITE DEV MIDDLEWARE / PRODUCTION STATIC ASSETS
  // ===========================================================================
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        allowedHosts: true,
        ws: { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(
      express.static(distPath, {
        setHeaders(res, filePath) {
          const normalized = filePath.replace(/\\/g, '/');
          if (
            normalized.endsWith('/index.html') ||
            normalized.endsWith('/sw.js') ||
            normalized.endsWith('/sw-push.js') ||
            normalized.endsWith('/registerSW.js') ||
            normalized.endsWith('/manifest.webmanifest')
          ) {
            res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
          } else if (normalized.includes('/assets/')) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else {
            res.setHeader('Cache-Control', 'public, max-age=86400');
          }
        },
      }),
    );
    // Arquivo de versão antiga que não existe mais: 404 de verdade (não a página HTML),
    // para o app perceber e recarregar na versão nova em vez de quebrar a tela.
    app.get(/^\/assets\//, (_req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      res.status(404).type('text/plain').send('Arquivo não encontrado.');
    });
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build de produção não encontrado. Execute npm run build.');
      }
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    const envLabel = process.env.NODE_ENV === 'production' ? 'Produção' : 'Desenvolvimento';
    console.log(
      `[MODTRAX] Chácara Conecta v${SERVER_VERSION} (Ciclo ${SERVER_CYCLE} — ${envLabel}) ativo em http://0.0.0.0:${PORT} | Firebase: ${firebaseProjectId || 'NÃO CONFIGURADO'} (${firestoreDatabaseId})`,
    );
  });
}

if (process.env.VITEST !== 'true') {
  void startServer();
}
