/**
 * v1 — Central de Avisos: motor de processamento (concorrência, idempotência, reenvio,
 * preferências, inscrições expiradas e recuperação após reinício).
 */
import { describe, expect, it } from 'vitest';
import {
  canClaimNotice,
  DeliveryRecord,
  LEASE_MS,
  NoticeRecord,
  NoticeStore,
  PushSender,
  PushSubscriptionInfo,
  runNotice,
} from '../../server/notices/engine';
import {
  noticeContentFingerprint,
  NoticeStats,
  saoPauloLocalToUtcIso,
  utcIsoToSaoPauloLocal,
  validateNoticeDraft,
} from '../../shared/notices';

const T = 'chacara-das-nascentes';

interface MemNotice extends NoticeRecord {
  status: string;
  scheduledAtMs: number | null;
  leaseOwner?: string;
  leaseExpiresAtMs?: number | null;
  stats?: NoticeStats;
  lastError?: string;
}

class MemoryStore implements NoticeStore {
  notices = new Map<string, MemNotice>();
  approved = new Set<string>();
  attendees = new Map<string, string[]>();
  muted = new Map<string, string[]>();
  subs = new Map<string, PushSubscriptionInfo>();
  deliveries = new Map<string, Map<string, DeliveryRecord>>();
  inbox = new Set<string>();
  expired: string[] = [];
  failNextApprovedRead = 0;

  addNotice(partial: Partial<MemNotice> & { noticeId: string }) {
    this.notices.set(partial.noticeId, {
      tenantId: T,
      title: 'Festa Junina',
      body: 'Sábado às 18h na praça.',
      categoryId: 'eventos',
      categoryLabel: 'Eventos',
      categoryEssential: false,
      linkPath: '/?tab=events',
      audience: { type: 'all' },
      attempts: 0,
      status: 'scheduled',
      scheduledAtMs: 0,
      ...partial,
    });
  }
  async listDueNotices(nowMs: number) {
    return [...this.notices.values()]
      .filter((n) => canClaimNotice(n, nowMs))
      .map((n) => ({ tenantId: n.tenantId, noticeId: n.noticeId }));
  }
  async claimNotice(_t: string, id: string, owner: string, nowMs: number) {
    const n = this.notices.get(id);
    if (!n || !canClaimNotice(n, nowMs)) return null;
    n.status = 'processing';
    n.leaseOwner = owner;
    n.leaseExpiresAtMs = nowMs + LEASE_MS;
    n.attempts += 1;
    return { ...n };
  }
  async renewLease(_t: string, id: string, owner: string, nowMs: number) {
    const n = this.notices.get(id)!;
    if (n.status !== 'processing' || n.leaseOwner !== owner) return false;
    n.leaseExpiresAtMs = nowMs + LEASE_MS;
    return true;
  }
  async listApprovedMemberIds() {
    if (this.failNextApprovedRead > 0) {
      this.failNextApprovedRead -= 1;
      throw new Error('Firestore indisponível');
    }
    return new Set(this.approved);
  }
  async listEventAttendeeIds(_t: string, eventId: string) {
    return this.attendees.get(eventId) || [];
  }
  async getMutedCategories(_t: string, ids: string[]) {
    return new Map(ids.filter((i) => this.muted.has(i)).map((i) => [i, this.muted.get(i)!]));
  }
  async getPushSubscriptions(_t: string, ids: string[]) {
    return new Map(ids.filter((i) => this.subs.has(i)).map((i) => [i, this.subs.get(i)!]));
  }
  async listDeliveries(_t: string, id: string) {
    return [...(this.deliveries.get(id)?.values() || [])];
  }
  async writeDelivery(_t: string, id: string, r: DeliveryRecord) {
    if (!this.deliveries.has(id)) this.deliveries.set(id, new Map());
    this.deliveries.get(id)!.set(r.userId, r);
  }
  async createInboxNotification(_t: string, n: NoticeRecord, userId: string) {
    const key = `${n.noticeId}_${userId}`;
    if (this.inbox.has(key)) return 'exists' as const;
    this.inbox.add(key);
    return 'created' as const;
  }
  async markSubscriptionExpired(_t: string, userId: string) {
    this.expired.push(userId);
  }
  async finishNotice(_t: string, id: string, owner: string, outcome: Parameters<NoticeStore['finishNotice']>[3]) {
    const n = this.notices.get(id)!;
    if (n.leaseOwner !== owner) return;
    n.status = outcome.status;
    n.leaseExpiresAtMs = null;
    if (outcome.status === 'sent') n.stats = outcome.stats;
    if (outcome.status === 'scheduled') n.scheduledAtMs = outcome.retryAtMs;
    if (outcome.status !== 'sent') n.lastError = outcome.error;
  }
}

const sub = (endpoint: string): PushSubscriptionInfo => ({
  endpoint,
  p256dh: 'k',
  auth: 'a',
  enabled: true,
  permissionStatus: 'granted',
});

function fakePush(plan: Record<string, number[]> = {}): PushSender & { sent: string[] } {
  const sent: string[] = [];
  return {
    configured: true,
    sent,
    async send(s) {
      sent.push(s.endpoint);
      const next = plan[s.endpoint]?.shift();
      if (next === undefined || next === 201) return { ok: true };
      return { ok: false, statusCode: next, error: `HTTP ${next}` };
    },
  };
}

function deps(store: MemoryStore, push: PushSender, nowMs = 1_000) {
  return { store, push, owner: 'proc-A', now: () => nowMs, sleep: async () => {} };
}

describe('v1 — Central de Avisos: motor', () => {
  it('envia só para moradores aprovados, cria notificação interna e registra push aceito', async () => {
    const s = new MemoryStore();
    s.approved = new Set(['u1', 'u2']);
    s.subs.set('u1', sub('https://push/u1'));
    s.subs.set('intruso', sub('https://push/intruso'));
    s.addNotice({ noticeId: 'n1', audience: { type: 'selected', userIds: ['u1', 'u2', 'intruso'] } });
    const push = fakePush();

    expect(await runNotice(deps(s, push), T, 'n1')).toBe('processed');
    const n = s.notices.get('n1')!;
    expect(n.status).toBe('sent');
    expect(push.sent).toEqual(['https://push/u1']);
    expect(s.inbox.has('n1_intruso')).toBe(false);
    expect(n.stats).toMatchObject({ recipients: 2, inappCreated: 2, pushAccepted: 1, pushNoSubscription: 1 });
  });

  it('respeita categorias silenciadas, exceto categorias essenciais', async () => {
    const s = new MemoryStore();
    s.approved = new Set(['u1']);
    s.muted.set('u1', ['eventos', 'avisos-gerais']);
    s.addNotice({ noticeId: 'n1' });
    s.addNotice({ noticeId: 'n2', categoryId: 'avisos-gerais', categoryEssential: true });
    await runNotice(deps(s, fakePush()), T, 'n1');
    await runNotice(deps(s, fakePush()), T, 'n2');
    expect(s.notices.get('n1')!.stats).toMatchObject({ skippedByPreference: 1, inappCreated: 0 });
    expect(s.notices.get('n2')!.stats).toMatchObject({ skippedByPreference: 0, inappCreated: 1 });
  });

  it('marca inscrição expirada (410) e faz reenvio controlado em falha transitória (503)', async () => {
    const s = new MemoryStore();
    s.approved = new Set(['u1', 'u2']);
    s.subs.set('u1', sub('https://push/u1'));
    s.subs.set('u2', sub('https://push/u2'));
    s.addNotice({ noticeId: 'n1' });
    const push = fakePush({ 'https://push/u1': [410], 'https://push/u2': [503, 201] });
    await runNotice(deps(s, push), T, 'n1');
    expect(s.expired).toEqual(['u1']);
    expect(s.notices.get('n1')!.stats).toMatchObject({ pushExpired: 1, pushAccepted: 1, pushFailed: 0 });
    expect(push.sent.filter((e) => e === 'https://push/u2')).toHaveLength(2);
  });

  it('não envia duas vezes: aviso processado não é reivindicado de novo', async () => {
    const s = new MemoryStore();
    s.approved = new Set(['u1']);
    s.subs.set('u1', sub('https://push/u1'));
    s.addNotice({ noticeId: 'n1' });
    const push = fakePush();
    await runNotice(deps(s, push), T, 'n1');
    expect(await runNotice(deps(s, push), T, 'n1')).toBe('skipped');
    expect(push.sent).toHaveLength(1);
  });

  it('recupera após reinício: retoma lease vencido sem repetir push já iniciado', async () => {
    const s = new MemoryStore();
    s.approved = new Set(['u1', 'u2']);
    s.subs.set('u1', sub('https://push/u1'));
    s.subs.set('u2', sub('https://push/u2'));
    // Processo anterior caiu depois de marcar u1 como "sending"
    s.addNotice({ noticeId: 'n1', status: 'processing', leaseOwner: 'proc-old', leaseExpiresAtMs: 500, attempts: 1 });
    await s.writeDelivery(T, 'n1', { userId: 'u1', state: 'sending', inapp: 'created' });
    s.inbox.add('n1_u1');

    // Lease ainda válido para outro processo: não reivindica
    expect(await runNotice(deps(s, fakePush(), 100), T, 'n1')).toBe('skipped');

    const push = fakePush();
    expect(await runNotice(deps(s, push, 1_000), T, 'n1')).toBe('processed');
    expect(push.sent).toEqual(['https://push/u2']);
    expect(s.notices.get('n1')!.stats).toMatchObject({ recipients: 2, pushAccepted: 1, pushFailed: 1 });
  });

  it('reprograma em falha geral e desiste após o limite de tentativas', async () => {
    const s = new MemoryStore();
    s.approved = new Set(['u1']);
    s.failNextApprovedRead = 5;
    s.addNotice({ noticeId: 'n1' });
    expect(await runNotice(deps(s, fakePush(), 1_000), T, 'n1')).toBe('retry');
    expect(s.notices.get('n1')!.scheduledAtMs).toBe(61_000);
    expect(await runNotice(deps(s, fakePush(), 100_000), T, 'n1')).toBe('retry');
    expect(await runNotice(deps(s, fakePush(), 10_000_000), T, 'n1')).toBe('failed');
    expect(s.notices.get('n1')!.status).toBe('failed');
  });

  it('não processa aviso cancelado nem programado para o futuro', async () => {
    const s = new MemoryStore();
    s.approved = new Set(['u1']);
    s.addNotice({ noticeId: 'c', status: 'cancelled' });
    s.addNotice({ noticeId: 'f', scheduledAtMs: 5_000 });
    expect(await runNotice(deps(s, fakePush(), 1_000), T, 'c')).toBe('skipped');
    expect(await runNotice(deps(s, fakePush(), 1_000), T, 'f')).toBe('skipped');
    expect(s.inbox.size).toBe(0);
  });

  it('público de evento considera só inscritos aprovados', async () => {
    const s = new MemoryStore();
    s.approved = new Set(['u1', 'u2']);
    s.attendees.set('evt1', ['u1', 'suspenso']);
    s.addNotice({ noticeId: 'n1', audience: { type: 'event', eventId: 'evt1' } });
    await runNotice(deps(s, fakePush()), T, 'n1');
    expect([...s.inbox]).toEqual(['n1_u1']);
  });
});

describe('v1 — Central de Avisos: validação e fuso horário', () => {
  it('converte horário de São Paulo para UTC e de volta', () => {
    expect(saoPauloLocalToUtcIso('2027-06-20T18:00')).toBe('2027-06-20T21:00:00.000Z');
    expect(utcIsoToSaoPauloLocal('2027-06-20T21:00:00.000Z')).toBe('2027-06-20T18:00');
  });

  it('valida rascunho: link interno, imagem HTTPS e destinatários', () => {
    const base = {
      title: 'Aviso',
      body: 'Mensagem válida',
      categoryId: 'eventos',
      linkPath: '/?tab=events',
      audience: { type: 'all' as const },
    };
    expect(validateNoticeDraft(base)).toEqual([]);
    expect(validateNoticeDraft({ ...base, linkPath: 'https://evil.com' }).length).toBe(1);
    expect(validateNoticeDraft({ ...base, linkPath: '//evil.com' }).length).toBe(1);
    expect(validateNoticeDraft({ ...base, imageUrl: 'http://x.com/a.png' }).length).toBe(1);
    expect(validateNoticeDraft({ ...base, audience: { type: 'selected', userIds: [] } }).length).toBe(1);
  });

  it('gera a mesma impressão digital para conteúdo equivalente', () => {
    const a = noticeContentFingerprint({ title: 'Oi  ', body: 'Mensagem', audience: { type: 'all' } });
    const b = noticeContentFingerprint({ title: 'oi', body: 'mensagem', audience: { type: 'all' } });
    expect(a).toBe(b);
  });
});

describe('Push abre a tela do conteúdo', () => {
  it('link do Push leva a página escolhida + o aviso', async () => {
    const { noticeOpenUrl } = await import('../../shared/notices');
    expect(noticeOpenUrl('/', 'n1')).toBe('/?aviso=n1');
    expect(noticeOpenUrl('/?tab=events&event=e1', 'n1')).toBe('/?tab=events&event=e1&aviso=n1');
    expect(noticeOpenUrl('https://evil.com', 'n1')).toBe('/?aviso=n1');
  });
  it('service worker pede ao app aberto para navegar e tem plano B', async () => {
    const fs = await import('fs');
    const sw = fs.readFileSync('public/sw-push.js', 'utf8');
    expect(sw).toContain("type: 'chacara-open-url'");
    expect(sw).toContain('client.navigate(absoluteUrl)');
    expect(sw).toContain('openWindow(absoluteUrl)');
  });
});
