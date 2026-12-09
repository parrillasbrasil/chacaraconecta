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

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SERVER_VERSION = '1.0.0';
const SERVER_CYCLE = 'C21';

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

function readFirebaseProjectId(): string {
  try {
    const cfgPath = path.join(__dirname, 'firebase-applet-config.json');
    if (fs.existsSync(cfgPath)) {
      const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf-8')) as { projectId?: string };
      if (parsed.projectId) return parsed.projectId;
    }
  } catch {
    // Fallback abaixo
  }
  return process.env.FIREBASE_PROJECT_ID || '';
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
const CONCURRENT_BURST_LOCK_MS = 2_500; // Bloqueia cliques/requisições simultâneas duplicadas
const userAttemptBuckets = new Map<string, number[]>();
const ipAttemptBuckets = new Map<string, number[]>();
const pushDispatchBuckets = new Map<string, number[]>();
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
  const firebaseProjectId = readFirebaseProjectId();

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
    const firebaseConfigured = Boolean(firebaseProjectId);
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
    const ready = firebaseConfigured && distReady;
    res.status(ready ? 200 : 503).json({
      ready,
      version: SERVER_VERSION,
      cycle: SERVER_CYCLE,
      firebaseConfigured,
      vapidPushConfigured: vapid.configured,
      distReady,
      pwaReady,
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

    let verifiedUser: { uid: string; emailVerified: boolean };
    try {
      verifiedUser = await verifyFirebaseIdToken(authHeader.slice(7).trim(), firebaseProjectId);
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

    const body = (req.body || {}) as Record<string, unknown>;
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
    console.log(
      `[MODTRAX] Chácara Conecta v${SERVER_VERSION} (Ciclo ${SERVER_CYCLE} — Homologação) ativo em http://0.0.0.0:${PORT}`,
    );
  });
}

if (process.env.VITEST !== 'true') {
  void startServer();
}
