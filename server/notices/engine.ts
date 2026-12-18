/**
 * CHÁCARA CONECTA — MOTOR DA CENTRAL DE AVISOS
 *
 * Processa avisos programados de forma confiável:
 * - Reivindicação com lease (controle de concorrência entre processos/reinícios)
 * - Idempotência por destinatário (deliveries/{userId} + inbox com ID determinístico)
 * - Push "no máximo uma vez": o registro de entrega é gravado ANTES do envio
 * - Reenvio controlado: falhas transitórias de push (429/5xx) e falhas gerais do aviso
 * - Recuperação após reinício: avisos em "processing" com lease vencido são retomados
 *
 * O armazenamento é abstraído em `NoticeStore` (Firestore Admin em produção, memória nos testes).
 */

import type { NoticeAudience, NoticeStats } from '../../shared/notices';
import { EMPTY_NOTICE_STATS, noticeOpenUrl } from '../../shared/notices';

export const LEASE_MS = 5 * 60_000;
export const MAX_NOTICE_ATTEMPTS = 3;
export const RETRY_BACKOFF_MS = [60_000, 5 * 60_000, 15 * 60_000];
const PUSH_TRANSIENT_RETRIES = 2;
const CONCURRENCY = 8;

export interface NoticeRecord {
  noticeId: string;
  tenantId: string;
  title: string;
  body: string;
  imageUrl?: string;
  categoryId: string;
  categoryLabel: string;
  categoryEssential: boolean;
  linkPath: string;
  audience: NoticeAudience;
  attempts: number;
}

export interface PushSubscriptionInfo {
  endpoint: string;
  p256dh: string;
  auth: string;
  enabled: boolean;
  permissionStatus: string;
  tokenStatus?: string;
}

export type PushOutcome = 'accepted' | 'failed' | 'expired' | 'no_subscription' | 'unknown';

export interface DeliveryRecord {
  userId: string;
  state: 'sending' | 'done';
  skippedByPreference?: boolean;
  inapp?: 'created' | 'exists';
  push?: PushOutcome;
  pushError?: string;
}

export interface NoticeStore {
  listDueNotices(nowMs: number, limit: number): Promise<Array<{ tenantId: string; noticeId: string }>>;
  /** Transação: reivindica se programado e vencido, ou se em processamento com lease vencido. */
  claimNotice(tenantId: string, noticeId: string, owner: string, nowMs: number): Promise<NoticeRecord | null>;
  renewLease(tenantId: string, noticeId: string, owner: string, nowMs: number): Promise<boolean>;
  listApprovedMemberIds(tenantId: string): Promise<Set<string>>;
  listEventAttendeeIds(tenantId: string, eventId: string): Promise<string[]>;
  getMutedCategories(tenantId: string, userIds: string[]): Promise<Map<string, string[]>>;
  getPushSubscriptions(tenantId: string, userIds: string[]): Promise<Map<string, PushSubscriptionInfo>>;
  listDeliveries(tenantId: string, noticeId: string): Promise<DeliveryRecord[]>;
  writeDelivery(tenantId: string, noticeId: string, record: DeliveryRecord): Promise<void>;
  createInboxNotification(tenantId: string, notice: NoticeRecord, userId: string): Promise<'created' | 'exists'>;
  markSubscriptionExpired(tenantId: string, userId: string, reason: string): Promise<void>;
  finishNotice(
    tenantId: string,
    noticeId: string,
    owner: string,
    outcome:
      | { status: 'sent'; stats: NoticeStats; nowMs: number }
      | { status: 'scheduled'; retryAtMs: number; error: string; nowMs: number }
      | { status: 'failed'; error: string; nowMs: number },
  ): Promise<void>;
}

/**
 * Regra única de reivindicação (usada pelo adaptador Firestore e pelos testes):
 * - programado e com horário vencido, ou
 * - em processamento com lease vencido (processo anterior caiu/reiniciou).
 */
export function canClaimNotice(
  doc: { status: string; scheduledAtMs?: number | null; leaseExpiresAtMs?: number | null },
  nowMs: number,
): boolean {
  if (doc.status === 'scheduled') return typeof doc.scheduledAtMs === 'number' && doc.scheduledAtMs <= nowMs;
  if (doc.status === 'processing') return !doc.leaseExpiresAtMs || doc.leaseExpiresAtMs <= nowMs;
  return false;
}

export interface PushSender {
  readonly configured: boolean;
  send(sub: PushSubscriptionInfo, payloadJson: string): Promise<{ ok: true } | { ok: false; statusCode: number; error: string }>;
}

/**
 * Canais de distribuição modulares. WhatsApp e e-mail estão declarados mas desativados:
 * nenhuma integração externa é contratada ou chamada nesta versão.
 */
export const NOTICE_CHANNEL_REGISTRY = {
  inapp: { enabled: true, description: 'Notificação interna (inboxNotifications)' },
  push: { enabled: true, description: 'Web Push (VAPID)' },
  whatsapp: { enabled: false, description: 'WhatsApp Business API — preparado, não ativado' },
  email: { enabled: false, description: 'E-mail transacional — preparado, não ativado' },
} as const;

export async function resolveRecipients(store: NoticeStore, notice: NoticeRecord): Promise<string[]> {
  const approved = await store.listApprovedMemberIds(notice.tenantId);
  const a = notice.audience;
  let candidates: string[];
  if (a.type === 'all') candidates = [...approved];
  else if (a.type === 'event' && a.eventId) candidates = await store.listEventAttendeeIds(notice.tenantId, a.eventId);
  else candidates = a.userIds || [];
  // Somente moradores aprovados e ativos, sem duplicatas
  return [...new Set(candidates)].filter((id) => approved.has(id)).sort();
}

/** Imagens internas (/uploads/...) viram URL absoluta HTTPS para o Push (APP_URL). */
export function absoluteImageForPush(imageUrl: string | undefined, appUrl = process.env.APP_URL || ''): string | undefined {
  if (!imageUrl) return undefined;
  if (imageUrl.startsWith('https://')) return imageUrl;
  if (imageUrl.startsWith('/') && appUrl.startsWith('https://')) return `${appUrl.replace(/\/+$/, '')}${imageUrl}`;
  return undefined;
}

export function buildPushPayload(notice: NoticeRecord): string {
  return JSON.stringify({
    title: notice.title,
    body: notice.body,
    url: noticeOpenUrl(notice.linkPath, notice.noticeId),
    tag: `notice-${notice.noticeId}`,
    image: absoluteImageForPush(notice.imageUrl),
    category: notice.categoryLabel,
  });
}

export function summarizeDeliveries(records: DeliveryRecord[]): NoticeStats {
  const stats: NoticeStats = { ...EMPTY_NOTICE_STATS, recipients: records.length };
  for (const r of records) {
    if (r.skippedByPreference) {
      stats.skippedByPreference += 1;
      continue;
    }
    if (r.inapp) stats.inappCreated += 1;
    if (r.push === 'accepted') stats.pushAccepted += 1;
    else if (r.push === 'expired') stats.pushExpired += 1;
    else if (r.push === 'no_subscription') stats.pushNoSubscription += 1;
    else if (r.push === 'failed' || r.push === 'unknown' || r.state === 'sending') stats.pushFailed += 1;
  }
  return stats;
}

async function sendPushWithRetry(
  sender: PushSender,
  sub: PushSubscriptionInfo,
  payload: string,
  sleep: (ms: number) => Promise<void>,
): Promise<{ outcome: PushOutcome; error?: string }> {
  for (let attempt = 0; attempt <= PUSH_TRANSIENT_RETRIES; attempt++) {
    const res = await sender.send(sub, payload);
    if (res.ok) return { outcome: 'accepted' };
    if (res.statusCode === 404 || res.statusCode === 410) return { outcome: 'expired', error: res.error };
    const transient = res.statusCode === 429 || res.statusCode >= 500 || res.statusCode === 0;
    if (!transient || attempt === PUSH_TRANSIENT_RETRIES) return { outcome: 'failed', error: res.error };
    await sleep(500 * 2 ** attempt);
  }
  return { outcome: 'failed' };
}

function isPushable(sub: PushSubscriptionInfo | undefined): sub is PushSubscriptionInfo {
  return Boolean(
    sub &&
      sub.enabled &&
      sub.permissionStatus === 'granted' &&
      sub.tokenStatus !== 'invalid' &&
      sub.endpoint.startsWith('https://') &&
      sub.p256dh &&
      sub.auth,
  );
}

export interface EngineDeps {
  store: NoticeStore;
  push: PushSender;
  owner: string;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
  log?: (msg: string) => void;
}

/** Processa um aviso já reivindicado. Retorna as estatísticas finais. */
export async function processClaimedNotice(deps: EngineDeps, notice: NoticeRecord): Promise<NoticeStats> {
  const { store, push, owner } = deps;
  const now = deps.now ?? Date.now;
  const sleep = deps.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms)));

  const recipients = await resolveRecipients(store, notice);
  const previous = await store.listDeliveries(notice.tenantId, notice.noticeId);
  const handled = new Set(previous.map((d) => d.userId));

  // Envios interrompidos no meio (crash após marcar "sending"): não reenvia push (no máximo uma vez)
  for (const d of previous.filter((p) => p.state === 'sending')) {
    await store.writeDelivery(notice.tenantId, notice.noticeId, { ...d, state: 'done', push: d.push ?? 'unknown' });
  }

  const pending = recipients.filter((id) => !handled.has(id));
  const muted = await store.getMutedCategories(notice.tenantId, pending);
  const subs = push.configured ? await store.getPushSubscriptions(notice.tenantId, pending) : new Map();
  const payload = buildPushPayload(notice);

  let lastLeaseRenew = now();
  let cursor = 0;
  const worker = async () => {
    while (cursor < pending.length) {
      const userId = pending[cursor++];
      if (now() - lastLeaseRenew > LEASE_MS / 3) {
        lastLeaseRenew = now();
        const still = await store.renewLease(notice.tenantId, notice.noticeId, owner, lastLeaseRenew);
        if (!still) throw new Error('Lease perdido durante o processamento (cancelado ou outro processo).');
      }

      if (!notice.categoryEssential && (muted.get(userId) || []).includes(notice.categoryId)) {
        await store.writeDelivery(notice.tenantId, notice.noticeId, { userId, state: 'done', skippedByPreference: true });
        continue;
      }

      const inapp = await store.createInboxNotification(notice.tenantId, notice, userId);
      const sub = subs.get(userId);
      if (!push.configured || !isPushable(sub)) {
        await store.writeDelivery(notice.tenantId, notice.noticeId, { userId, state: 'done', inapp, push: 'no_subscription' });
        continue;
      }
      await store.writeDelivery(notice.tenantId, notice.noticeId, { userId, state: 'sending', inapp });
      const result = await sendPushWithRetry(push, sub, payload, sleep);
      if (result.outcome === 'expired') {
        await store.markSubscriptionExpired(notice.tenantId, userId, result.error || 'expired');
      }
      await store.writeDelivery(notice.tenantId, notice.noticeId, {
        userId,
        state: 'done',
        inapp,
        push: result.outcome,
        ...(result.error ? { pushError: result.error.slice(0, 200) } : {}),
      });
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, Math.max(1, pending.length)) }, worker));

  // Estatísticas sobre todas as entregas registradas (inclui as de tentativas anteriores)
  return summarizeDeliveries(await store.listDeliveries(notice.tenantId, notice.noticeId));
}

/** Reivindica e processa um aviso, tratando falhas com reenvio controlado. */
export async function runNotice(deps: EngineDeps, tenantId: string, noticeId: string): Promise<'processed' | 'skipped' | 'retry' | 'failed'> {
  const now = deps.now ?? Date.now;
  const notice = await deps.store.claimNotice(tenantId, noticeId, deps.owner, now());
  if (!notice) return 'skipped';
  try {
    const stats = await processClaimedNotice(deps, notice);
    await deps.store.finishNotice(tenantId, noticeId, deps.owner, { status: 'sent', stats, nowMs: now() });
    deps.log?.(`[AVISOS] ${tenantId}/${noticeId} processado: ${stats.recipients} destinatários, ${stats.pushAccepted} push aceitos.`);
    return 'processed';
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    if (notice.attempts < MAX_NOTICE_ATTEMPTS) {
      const retryAtMs = now() + RETRY_BACKOFF_MS[Math.min(notice.attempts - 1, RETRY_BACKOFF_MS.length - 1)];
      await deps.store.finishNotice(tenantId, noticeId, deps.owner, { status: 'scheduled', retryAtMs, error, nowMs: now() });
      deps.log?.(`[AVISOS] ${tenantId}/${noticeId} falhou (tentativa ${notice.attempts}); novo envio programado: ${error}`);
      return 'retry';
    }
    await deps.store.finishNotice(tenantId, noticeId, deps.owner, { status: 'failed', error, nowMs: now() });
    deps.log?.(`[AVISOS] ${tenantId}/${noticeId} falhou definitivamente: ${error}`);
    return 'failed';
  }
}

/** Agendador em processo: verifica avisos vencidos periodicamente e sob demanda (kick). */
export function startNoticeScheduler(deps: EngineDeps, intervalMs = 30_000) {
  let running = false;
  let again = false;
  const tick = async () => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      do {
        again = false;
        const due = await deps.store.listDueNotices((deps.now ?? Date.now)(), 10);
        for (const item of due) {
          await runNotice(deps, item.tenantId, item.noticeId);
        }
      } while (again);
    } catch (err) {
      deps.log?.(`[AVISOS] Erro no agendador: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), intervalMs);
  timer.unref?.();
  void tick(); // recuperação imediata após reinício do container
  return {
    kick: () => void tick(),
    stop: () => clearInterval(timer),
  };
}
