/**
 * CHÁCARA CONECTA — COLAR AGENDA DE FOOD TRUCKS
 * Transforma um texto como "01/12 - Marios Pastel" em agendamentos, encontrando os food trucks
 * cadastrados mesmo com o nome escrito de outro jeito. O resultado é uma prévia: nada é salvo aqui.
 */

export interface ScheduleImportPartner {
  partnerId: string;
  name: string;
}

export interface ScheduleImportExisting {
  partnerId: string;
  date: string;
  status: 'confirmed' | 'cancelled';
}

export interface ParsedScheduleLine {
  lineNo: number;
  raw: string;
  text: string;
  /** YYYY-MM-DD, ou null quando a linha não começa com data. */
  date: string | null;
}

export type ScheduleImportStatus = 'ok' | 'not_found' | 'no_date' | 'duplicate';

export interface ScheduleImportRow extends ParsedScheduleLine {
  partnerIds: string[];
  status: ScheduleImportStatus;
}

const DATE_PREFIX = /^\s*(\d{1,2})\s*[/.]\s*(\d{1,2})?(?:\s*[/.]\s*\d{2,4})?\s*[-–—:]?\s*(.*)$/;
const STOP_WORDS = new Set(['e', 'de', 'do', 'da', 'dos', 'das', 'di', 'del', 'o', 'a', 'the']);

const pad = (n: number) => String(n).padStart(2, '0');

/** Meses que já ficaram mais de 2 meses para trás são do ano seguinte. */
export function inferYear(month: number, today: Date): number {
  const current = today.getMonth() + 1;
  return month < current - 2 ? today.getFullYear() + 1 : today.getFullYear();
}

function cleanText(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

export function parseScheduleLines(text: string, today: Date): ParsedScheduleLine[] {
  const rawLines = text.split(/\r?\n/);
  const parsed = rawLines.map((raw, i) => {
    const m = raw.match(DATE_PREFIX);
    if (!m) return { lineNo: i + 1, raw, day: null as number | null, month: null as number | null, text: cleanText(raw) };
    const day = Number(m[1]);
    const month = m[2] ? Number(m[2]) : null;
    return {
      lineNo: i + 1,
      raw,
      day: day >= 1 && day <= 31 ? day : null,
      month: month && month >= 1 && month <= 12 ? month : null,
      text: cleanText(m[3] || ''),
    };
  });

  const result: ParsedScheduleLine[] = [];
  let lastMonth: number | null = null;
  parsed.forEach((p, idx) => {
    if (!p.raw.trim()) return;
    if (p.day === null) {
      result.push({ lineNo: p.lineNo, raw: p.raw, text: p.text, date: null });
      return;
    }
    let month = p.month ?? lastMonth;
    if (month === null) {
      month = parsed.slice(idx + 1).find((n) => n.month !== null)?.month ?? today.getMonth() + 1;
    }
    lastMonth = month;
    const year = inferYear(month, today);
    result.push({ lineNo: p.lineNo, raw: p.raw, text: p.text, date: `${year}-${pad(month)}-${pad(p.day)}` });
  });
  return result;
}

function tokenize(s: string): string[] {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((t) => t && !STOP_WORDS.has(t))
    .map((t) => (t.length > 3 && t.endsWith('s') ? t.slice(0, -1) : t));
}

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = dp[j];
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return dp[b.length];
}

function similarTokens(a: string, b: string): boolean {
  if (a === b) return true;
  const min = Math.min(a.length, b.length);
  if (min < 4) return false;
  const d = levenshtein(a, b);
  return d <= 1 || (min >= 7 && d <= 2);
}

interface Candidate {
  partnerId: string;
  score: number;
  used: number[];
}

/** Food trucks citados na linha (pode haver mais de um). */
export function matchPartners(text: string, partners: ScheduleImportPartner[]): string[] {
  const lineTokens = tokenize(text);
  if (lineTokens.length === 0) return [];
  const candidates: Candidate[] = [];
  for (const p of partners) {
    const pTokens = tokenize(p.name);
    if (pTokens.length === 0) continue;
    const used: number[] = [];
    for (const pt of pTokens) {
      const idx = lineTokens.findIndex((lt, i) => !used.includes(i) && similarTokens(lt, pt));
      if (idx >= 0) used.push(idx);
    }
    const score = used.length / pTokens.length;
    if (score >= 0.6) candidates.push({ partnerId: p.partnerId, score, used });
  }
  candidates.sort((a, b) => b.score - a.score || b.used.length - a.used.length);
  const chosen: Candidate[] = [];
  for (const c of candidates) {
    if (chosen.length === 0) {
      chosen.push(c);
      continue;
    }
    const overlaps = chosen.some((ch) => ch.used.some((i) => c.used.includes(i)));
    if (c.score >= 0.8 && !overlaps) chosen.push(c);
  }
  return chosen.map((c) => c.partnerId);
}

export function buildScheduleImportPreview(
  text: string,
  partners: ScheduleImportPartner[],
  existing: ScheduleImportExisting[],
  today: Date,
): ScheduleImportRow[] {
  return parseScheduleLines(text, today).map((line) => {
    if (!line.date) return { ...line, partnerIds: [], status: 'no_date' as const };
    const matched = matchPartners(line.text, partners);
    if (matched.length === 0) return { ...line, partnerIds: [], status: 'not_found' as const };
    const fresh = matched.filter(
      (id) => !existing.some((e) => e.partnerId === id && e.date === line.date && e.status === 'confirmed'),
    );
    if (fresh.length === 0) return { ...line, partnerIds: matched, status: 'duplicate' as const };
    return { ...line, partnerIds: fresh, status: 'ok' as const };
  });
}
