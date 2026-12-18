/**
 * CHÁCARA CONECTA — CENTRAL DE AVISOS (definições compartilhadas app ⇄ servidor)
 *
 * Coleções sob /tenants/{tenantId}/:
 *   notices/{noticeId}                     avisos do Master (escrita só pelo backend)
 *   notices/{noticeId}/deliveries/{userId} resultado por destinatário (idempotência)
 *   inboxNotifications/{noticeId_userId}   notificação interna do morador
 *   noticeCategories/{categoryId}          categorias gerenciadas pelo Master
 *   noticePreferences/{userId}             preferências do morador
 */

export const NOTICE_SENDER_LABEL = 'Chácara Conecta';
export const NOTICE_INSTITUTIONAL_DISCLAIMER =
  'Comunicação do Chácara Conecta, iniciativa particular e independente criada por um morador para os moradores. Não substitui os canais oficiais da Administração da Chácara das Nascentes.';
export const NOTICE_TIME_ZONE = 'America/Sao_Paulo';

export type NoticeStatus = 'draft' | 'scheduled' | 'processing' | 'sent' | 'cancelled' | 'failed';
export const NOTICE_STATUS_LABELS: Record<NoticeStatus, string> = {
  draft: 'Rascunho',
  scheduled: 'Programado',
  processing: 'Enviando',
  sent: 'Processado',
  cancelled: 'Cancelado',
  failed: 'Falhou',
};

export type NoticeAudienceType = 'all' | 'event' | 'selected';
export interface NoticeAudience {
  type: NoticeAudienceType;
  eventId?: string;
  userIds?: string[];
}

/** Canais implementados agora; whatsapp/email ficam preparados, mas desativados. */
export type NoticeChannelId = 'inapp' | 'push' | 'whatsapp' | 'email';
export const ACTIVE_NOTICE_CHANNELS: NoticeChannelId[] = ['inapp', 'push'];

export interface NoticeCategory {
  categoryId: string;
  label: string;
  active: boolean;
  displayOrder: number;
  /** Categorias essenciais não podem ser silenciadas pelo morador. */
  essential?: boolean;
}

export const DEFAULT_NOTICE_CATEGORIES: NoticeCategory[] = [
  { categoryId: 'eventos', label: 'Eventos', active: true, displayOrder: 1 },
  { categoryId: 'gastronomia', label: 'Gastronomia', active: true, displayOrder: 2 },
  { categoryId: 'food-trucks', label: 'Food Trucks', active: true, displayOrder: 3 },
  { categoryId: 'beneficios', label: 'Benefícios', active: true, displayOrder: 4 },
  { categoryId: 'sorteios', label: 'Sorteios', active: true, displayOrder: 5 },
  { categoryId: 'pets', label: 'Pets', active: true, displayOrder: 6 },
  { categoryId: 'patrocinadores', label: 'Patrocinadores', active: true, displayOrder: 7 },
  { categoryId: 'chacara-pass', label: 'Chácara Pass', active: true, displayOrder: 8 },
  { categoryId: 'avisos-gerais', label: 'Avisos gerais', active: true, displayOrder: 9, essential: true },
];

/** Páginas internas que um aviso pode abrir (somente caminhos do próprio app). */
export const NOTICE_LINK_TARGETS: Array<{ path: string; label: string }> = [
  { path: '/', label: 'O próprio aviso (abre a mensagem)' },
  { path: '/?tab=polls', label: 'Enquetes & Concursos' },
  { path: '/?tab=general', label: 'Comunicados & Sorteios' },
  { path: '/?tab=events', label: 'Eventos & Calendário' },
  { path: '/?tab=pass', label: 'Chácara Pass' },
  { path: '/?tab=gastronomy', label: 'Gastronomia & Food Trucks' },
  { path: '/?tab=benefits', label: 'Clube de Benefícios' },
  { path: '/?tab=guide', label: 'Guia Comercial' },
  { path: '/?tab=sponsors', label: 'Patrocinadores' },
  { path: '/?tab=memories', label: 'Mural de Memórias' },
  { path: '/?tab=pets', label: 'Pet do Chácara' },
  { path: '/?tab=gym', label: 'Academia Conecta' },
];

/** Página sugerida para cada categoria (quando o gestor não escolheu uma). */
export const NOTICE_CATEGORY_DEFAULT_LINK: Record<string, string> = {
  eventos: '/?tab=events',
  gastronomia: '/?tab=gastronomy',
  'food-trucks': '/?tab=gastronomy',
  beneficios: '/?tab=benefits',
  sorteios: '/?tab=general',
  pets: '/?tab=pets',
  patrocinadores: '/?tab=sponsors',
  'chacara-pass': '/?tab=pass',
};

/**
 * Endereço aberto ao tocar no Push: a página escolhida + `aviso=<id>`, para o app
 * marcar o aviso como lido e, quando não há página específica, abrir a própria mensagem.
 */
export function noticeOpenUrl(linkPath: string, noticeId: string): string {
  const base = isSafeNoticeLink(linkPath) ? linkPath : '/';
  if (!SAFE_ID.test(noticeId)) return base;
  const [path, hash] = base.split('#');
  const sep = path.includes('?') ? '&' : '?';
  return `${path}${sep}aviso=${encodeURIComponent(noticeId)}${hash ? `#${hash}` : ''}`;
}

export interface NoticeStats {
  recipients: number;
  inappCreated: number;
  pushAccepted: number;
  pushFailed: number;
  pushExpired: number;
  pushNoSubscription: number;
  skippedByPreference: number;
}

export const EMPTY_NOTICE_STATS: NoticeStats = {
  recipients: 0,
  inappCreated: 0,
  pushAccepted: 0,
  pushFailed: 0,
  pushExpired: 0,
  pushNoSubscription: 0,
  skippedByPreference: 0,
};

export interface NoticeDraftInput {
  title: string;
  body: string;
  imageUrl?: string;
  categoryId: string;
  linkPath: string;
  audience: NoticeAudience;
}

const SAFE_ID = /^[a-zA-Z0-9_-]{1,128}$/;

export function isSafeNoticeLink(path: string): boolean {
  if (typeof path !== 'string' || !path.startsWith('/') || path.startsWith('//')) return false;
  if (path.length > 200 || /[\s<>"'\\]/.test(path)) return false;
  return true;
}

/** Imagem do aviso: enviada ao servidor (/uploads/notices/...) ou link HTTPS externo. */
export function isSafeHttpsImageUrl(url?: string): boolean {
  if (!url) return true;
  if (url.length > 500) return false;
  if (/^\/uploads\/notices\/[a-zA-Z0-9_-]{1,128}\/[a-zA-Z0-9_-]{1,160}\.(png|jpg|webp)$/.test(url)) return true;
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function validateNoticeDraft(input: NoticeDraftInput): string[] {
  const errors: string[] = [];
  const title = (input.title || '').trim();
  const body = (input.body || '').trim();
  if (title.length < 3 || title.length > 80) errors.push('O título deve ter entre 3 e 80 caracteres.');
  if (body.length < 5 || body.length > 500) errors.push('A mensagem deve ter entre 5 e 500 caracteres.');
  if (!SAFE_ID.test(input.categoryId || '')) errors.push('Selecione uma categoria.');
  if (!isSafeNoticeLink(input.linkPath)) errors.push('A página vinculada deve ser um caminho interno do app.');
  if (!isSafeHttpsImageUrl(input.imageUrl)) errors.push('Imagem inválida: envie um arquivo ou use um link HTTPS.');
  const a = input.audience;
  if (!a || !['all', 'event', 'selected'].includes(a.type)) {
    errors.push('Selecione os destinatários.');
  } else if (a.type === 'event' && !SAFE_ID.test(a.eventId || '')) {
    errors.push('Selecione o evento.');
  } else if (a.type === 'selected') {
    const ids = a.userIds || [];
    if (ids.length === 0) errors.push('Selecione ao menos um morador.');
    if (ids.length > 500) errors.push('Selecione no máximo 500 moradores individualmente.');
    if (ids.some((id) => !SAFE_ID.test(id))) errors.push('Lista de moradores inválida.');
  }
  return errors;
}

/** Hash estável do conteúdo para detectar disparos duplicados. */
export function noticeContentFingerprint(input: Pick<NoticeDraftInput, 'title' | 'body' | 'audience'>): string {
  const norm = (s: string) => s.trim().toLowerCase().replace(/\s+/g, ' ');
  const aud = input.audience;
  const audKey =
    aud.type === 'selected'
      ? `selected:${[...(aud.userIds || [])].sort().join(',')}`
      : aud.type === 'event'
        ? `event:${aud.eventId}`
        : 'all';
  const raw = `${norm(input.title)}|${norm(input.body)}|${audKey}`;
  // FNV-1a 32 bits (suficiente para deduplicação, sem dependências)
  let h = 0x811c9dc5;
  for (let i = 0; i < raw.length; i++) {
    h ^= raw.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

// ----------------------------------------------------------------------------
// Fuso horário America/Sao_Paulo (sem dependências; funciona com ou sem horário de verão)
// ----------------------------------------------------------------------------

function offsetMinutesAt(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hourCycle: 'h23',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  }).formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return Math.round((asUtc - utcMs) / 60000);
}

/** Converte "AAAA-MM-DDTHH:mm" (hora de São Paulo) para ISO UTC. */
export function saoPauloLocalToUtcIso(local: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local || '');
  if (!m) throw new Error('Data e horário inválidos.');
  const naiveUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let guess = naiveUtc - offsetMinutesAt(naiveUtc, NOTICE_TIME_ZONE) * 60000;
  guess = naiveUtc - offsetMinutesAt(guess, NOTICE_TIME_ZONE) * 60000;
  return new Date(guess).toISOString();
}

/** Formata um instante UTC como "AAAA-MM-DDTHH:mm" no horário de São Paulo (para inputs). */
export function utcIsoToSaoPauloLocal(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const shifted = new Date(ms + offsetMinutesAt(ms, NOTICE_TIME_ZONE) * 60000);
  return shifted.toISOString().slice(0, 16);
}

export function formatSaoPaulo(iso?: string | null): string {
  if (!iso) return '—';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '—';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: NOTICE_TIME_ZONE,
    dateStyle: 'short',
    timeStyle: 'short',
  }).format(new Date(ms));
}
