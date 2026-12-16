/**
 * CHÁCARA CONECTA — ENQUETE EM FORMATO DE CONCURSO (FOTOS, VÍDEOS E QUESITOS)
 * Regras puras usadas pelo navegador, pelo servidor e pelos testes.
 *
 * - Cada participante (ex.: uma casa) tem fotos e vídeos.
 * - O morador escolhe UM participante por quesito e envia tudo de uma vez.
 * - `criteriaVotes` guarda a contagem por quesito; `votes` é a soma (classificação geral).
 */

export type PollKind = 'simple' | 'contest';

export type PollMediaType = 'image' | 'video' | 'video_link';

export interface PollMediaItem {
  type: PollMediaType;
  /** /uploads/polls/... (foto), /uploads/poll-videos/... (vídeo) ou link https YouTube/Vimeo */
  url: string;
}

export interface PollCriterion {
  criterionId: string;
  label: string;
}

export interface PollContestOption {
  optionId: string;
  label: string;
  votes: number;
  description?: string;
  media?: PollMediaItem[];
  criteriaVotes?: Record<string, number>;
}

export const CONTEST_MAX_OPTIONS = 30;
export const CONTEST_MAX_CRITERIA = 6;
export const CONTEST_MAX_IMAGES = 10;
export const CONTEST_MAX_VIDEOS = 3;
export const CONTEST_OPTION_DESCRIPTION_MAX = 400;
export const SIMPLE_MAX_OPTIONS = 8;

export const POLL_VIDEO_CHUNK_BYTES = 8 * 1024 * 1024;
export const POLL_VIDEO_MAX_BYTES = 500 * 1024 * 1024;
export const POLL_VIDEO_ACCEPTED_TYPES = ['video/mp4', 'video/quicktime', 'video/webm'] as const;

export const POLL_IMAGE_URL_REGEX = /^\/uploads\/polls\/[a-zA-Z0-9_-]{3,128}\/pollimg-[a-f0-9]{20}\.(png|jpg|webp)$/;
export const POLL_VIDEO_URL_REGEX = /^\/uploads\/poll-videos\/[a-zA-Z0-9_-]{3,128}\/pollvid-[a-f0-9]{20}\.(mp4|mov|webm)$/;
export const POLL_VIDEO_FILE_REGEX = /^pollvid-[a-f0-9]{20}\.(mp4|mov|webm)$/;
export const POLL_UPLOAD_ID_REGEX = /^[a-zA-Z0-9]{16,40}$/;

/** Identifica um link de vídeo do YouTube ou Vimeo (somente https). */
export function parsePollVideoLink(url: string): { provider: 'youtube' | 'vimeo'; id: string } | null {
  let u: URL;
  try {
    u = new URL(url.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:') return null;
  const host = u.hostname.toLowerCase().replace(/^www\.|^m\./, '');
  if (host === 'youtu.be') {
    const id = u.pathname.slice(1).split('/')[0];
    return /^[\w-]{11}$/.test(id) ? { provider: 'youtube', id } : null;
  }
  if (host === 'youtube.com') {
    const v = u.searchParams.get('v');
    if (u.pathname === '/watch' && v && /^[\w-]{11}$/.test(v)) return { provider: 'youtube', id: v };
    const m = u.pathname.match(/^\/(shorts|embed|live)\/([\w-]{11})/);
    return m ? { provider: 'youtube', id: m[2] } : null;
  }
  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    const m = u.pathname.match(/^\/(?:video\/)?(\d{6,12})(?:\/|$)/);
    return m ? { provider: 'vimeo', id: m[1] } : null;
  }
  return null;
}

export function pollVideoEmbedUrl(url: string): string | null {
  const p = parsePollVideoLink(url);
  if (!p) return null;
  return p.provider === 'youtube'
    ? `https://www.youtube-nocookie.com/embed/${p.id}?rel=0&modestbranding=1`
    : `https://player.vimeo.com/video/${p.id}?dnt=1`;
}

export function isValidPollMediaItem(item: PollMediaItem): boolean {
  if (!item || typeof item.url !== 'string') return false;
  if (item.type === 'image') return POLL_IMAGE_URL_REGEX.test(item.url);
  if (item.type === 'video') return POLL_VIDEO_URL_REGEX.test(item.url);
  if (item.type === 'video_link') return parsePollVideoLink(item.url) !== null;
  return false;
}

export function countMedia(media: PollMediaItem[] | undefined): { images: number; videos: number } {
  const list = media || [];
  return {
    images: list.filter((m) => m.type === 'image').length,
    videos: list.filter((m) => m.type !== 'image').length,
  };
}

/** Normaliza e valida os campos próprios do concurso. Retorna a primeira mensagem de erro, ou null. */
export function validateContestFields(
  options: PollContestOption[],
  criteria: PollCriterion[],
): string | null {
  if (!Array.isArray(options) || options.length < 2 || options.length > CONTEST_MAX_OPTIONS) {
    return `Cadastre entre 2 e ${CONTEST_MAX_OPTIONS} participantes.`;
  }
  if (!Array.isArray(criteria) || criteria.length < 1 || criteria.length > CONTEST_MAX_CRITERIA) {
    return `Cadastre entre 1 e ${CONTEST_MAX_CRITERIA} quesitos.`;
  }
  const criterionIds = new Set<string>();
  for (const c of criteria) {
    const label = (c.label || '').trim();
    if (label.length < 2 || label.length > 60) return 'Cada quesito precisa de um nome (2 a 60 caracteres).';
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(c.criterionId) || criterionIds.has(c.criterionId)) {
      return 'Quesito com identificador inválido.';
    }
    criterionIds.add(c.criterionId);
  }
  const optionIds = new Set<string>();
  for (const o of options) {
    const label = (o.label || '').trim();
    if (!label || label.length > 160) return 'Todo participante precisa de um nome (até 160 caracteres).';
    if (!/^[a-zA-Z0-9_-]{1,64}$/.test(o.optionId) || optionIds.has(o.optionId)) {
      return 'Participante com identificador inválido.';
    }
    optionIds.add(o.optionId);
    if ((o.description || '').trim().length > CONTEST_OPTION_DESCRIPTION_MAX) {
      return `A descrição de "${label}" passa de ${CONTEST_OPTION_DESCRIPTION_MAX} caracteres.`;
    }
    const media = o.media || [];
    if (media.some((m) => !isValidPollMediaItem(m))) return `Há um arquivo inválido em "${label}".`;
    const { images, videos } = countMedia(media);
    if (images > CONTEST_MAX_IMAGES) return `"${label}" tem mais de ${CONTEST_MAX_IMAGES} fotos.`;
    if (videos > CONTEST_MAX_VIDEOS) return `"${label}" tem mais de ${CONTEST_MAX_VIDEOS} vídeos.`;
  }
  return null;
}

/**
 * Confere se as escolhas do morador cobrem todos os quesitos com participantes existentes.
 */
export function validateContestChoices(
  choices: Record<string, string>,
  options: Array<{ optionId: string }>,
  criteria: PollCriterion[],
): string | null {
  const optionIds = new Set(options.map((o) => o.optionId));
  const keys = Object.keys(choices || {});
  if (keys.length !== criteria.length) return 'Escolha um participante em cada quesito.';
  for (const c of criteria) {
    const chosen = choices[c.criterionId];
    if (!chosen) return `Escolha um participante no quesito "${c.label}".`;
    if (!optionIds.has(chosen)) return 'Participante inválido.';
  }
  return null;
}

/** Aplica um voto de concurso às opções (retorna cópia; não altera a original). */
export function applyContestVote<T extends { optionId: string; votes: number; criteriaVotes?: Record<string, number> }>(
  options: T[],
  choices: Record<string, string>,
): T[] {
  return options.map((o) => {
    const criteriaVotes: Record<string, number> = { ...(o.criteriaVotes || {}) };
    let gained = 0;
    for (const [criterionId, optionId] of Object.entries(choices)) {
      if (optionId === o.optionId) {
        criteriaVotes[criterionId] = Math.max(0, Math.floor(criteriaVotes[criterionId] || 0)) + 1;
        gained += 1;
      }
    }
    if (gained === 0) return o;
    return { ...o, criteriaVotes, votes: Math.max(0, Math.floor(o.votes || 0)) + gained };
  });
}

export interface ContestRankingRow {
  optionId: string;
  label: string;
  votes: number;
  position: number;
}

/** Classificação (empates dividem a posição). */
export function rankContest(
  options: Array<{ optionId: string; label: string; votes: number; criteriaVotes?: Record<string, number> }>,
  criterionId?: string,
): ContestRankingRow[] {
  const rows = options
    .map((o) => ({
      optionId: o.optionId,
      label: o.label,
      votes: criterionId ? Math.max(0, Math.floor(o.criteriaVotes?.[criterionId] || 0)) : Math.max(0, Math.floor(o.votes || 0)),
    }))
    .sort((a, b) => b.votes - a.votes || a.label.localeCompare(b.label, 'pt-BR'));
  let lastVotes = -1;
  let lastPos = 0;
  return rows.map((r, idx) => {
    const position = r.votes === lastVotes ? lastPos : idx + 1;
    lastVotes = r.votes;
    lastPos = position;
    return { ...r, position };
  });
}

/** Identificador curto e seguro (participantes, quesitos, envios). */
export function makeShortId(prefix: string, length = 8): string {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  const bytes = new Uint8Array(length);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  let out = '';
  for (let i = 0; i < length; i += 1) out += chars[bytes[i] % chars.length];
  return prefix ? `${prefix}-${out}` : out;
}

/** Assinatura binária real do vídeo (não confia no Content-Type). */
export function detectVideoType(head: Uint8Array): 'mp4' | 'mov' | 'webm' | null {
  if (head.length < 12) return null;
  if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) return 'webm';
  const box = String.fromCharCode(head[4], head[5], head[6], head[7]);
  if (box === 'ftyp') {
    const brand = String.fromCharCode(head[8], head[9], head[10], head[11]);
    return brand === 'qt  ' ? 'mov' : 'mp4';
  }
  // QuickTime antigo começa com outros átomos
  if (['moov', 'mdat', 'wide', 'free', 'skip'].includes(box)) return 'mov';
  return null;
}
