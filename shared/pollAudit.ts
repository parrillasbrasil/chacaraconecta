/**
 * CHÁCARA CONECTA — AUDITORIA DOS VOTOS (ENQUETES E CONCURSOS)
 *
 * Lógica pura usada pela gestão para conferir a votação:
 * - quem votou, quando e o que escolheu (só a gestão vê; para os moradores segue secreto);
 * - alertas de padrão suspeito (mesmo lote, conta nova, voto "1 pra todos menos um",
 *   cédulas idênticas, votos em sequência, conta fora da comunidade);
 * - conferência da contagem (cédulas × totais gravados);
 * - simulação do resultado desconsiderando votos escolhidos (nada é apagado).
 */

import {
  applyContestRatings,
  applyContestVote,
  CONTEST_MAX_STARS,
  CONTEST_MIN_STARS,
  type ContestRatings,
  type PollContestOption,
  type PollCriterion,
} from './pollContest';

export type AuditMode = 'simple' | 'contest_pick' | 'contest_stars';

export interface AuditPoll {
  kind?: 'simple' | 'contest';
  totalVotes: number;
  criteria?: PollCriterion[];
  options: PollContestOption[];
}

export interface AuditVote {
  userId: string;
  createdAtMs: number | null;
  optionId?: string;
  choices?: Record<string, unknown>;
}

export interface AuditVoter {
  userId: string;
  name: string;
  lot: string;
  approved: boolean;
  joinedAtMs: number | null;
}

export type AuditFlag = 'not_member' | 'new_account' | 'same_lot' | 'only_one' | 'identical' | 'burst';

export const AUDIT_FLAG_LABELS: Record<AuditFlag, string> = {
  not_member: 'Conta não aprovada na comunidade',
  new_account: 'Conta criada pouco antes de votar',
  same_lot: 'Mais de um voto do mesmo lote',
  only_one: 'Nota 1 para todos, menos um',
  identical: 'Cédula idêntica a outras',
  burst: 'Votos em sequência no mesmo participante',
};

export const NEW_ACCOUNT_DAYS = 7;
export const BURST_WINDOW_MIN = 10;
export const BURST_MIN_VOTES = 4;

export interface AuditRow {
  vote: AuditVote;
  voter?: AuditVoter;
  /** Participante/opção preferido nesta cédula. */
  topOptionId: string | null;
  /** Estrelas: média dada a cada participante (todos os quesitos). */
  averages?: Record<string, number>;
  flags: AuditFlag[];
  identicalGroup?: number;
}

export interface AuditIntegrity {
  ok: boolean;
  ballots: number;
  totalVotes: number;
  problems: string[];
}

export interface AuditReport {
  mode: AuditMode;
  rows: AuditRow[];
  flaggedCount: number;
  lotGroups: Array<{ lot: string; userIds: string[] }>;
  integrity: AuditIntegrity;
}

export function auditMode(poll: AuditPoll, votes: AuditVote[]): AuditMode {
  if (poll.kind !== 'contest') return 'simple';
  if (poll.options.some((o) => o.stars && typeof o.stars === 'object')) return 'contest_stars';
  const anyNumeric = votes.some((v) =>
    Object.values(v.choices || {}).some((row) => row && typeof row === 'object'),
  );
  return anyNumeric ? 'contest_stars' : 'contest_pick';
}

function isStar(v: unknown): v is number {
  return typeof v === 'number' && Number.isInteger(v) && v >= CONTEST_MIN_STARS && v <= CONTEST_MAX_STARS;
}

export function asRatings(vote: AuditVote): ContestRatings {
  const out: ContestRatings = {};
  for (const [cid, row] of Object.entries(vote.choices || {})) {
    if (!row || typeof row !== 'object') continue;
    out[cid] = {};
    for (const [oid, v] of Object.entries(row as Record<string, unknown>)) {
      if (isStar(v)) out[cid][oid] = v;
    }
  }
  return out;
}

export function asPicks(vote: AuditVote): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [cid, v] of Object.entries(vote.choices || {})) {
    if (typeof v === 'string') out[cid] = v;
  }
  return out;
}

/** Normaliza o lote para agrupar ("Lote 12", "lote 012", "12" → "12"). */
export function normalizeLot(lot: string): string {
  const s = String(lot || '')
    .toLowerCase()
    .replace(/lote/g, '')
    .replace(/[^a-z0-9]/g, '');
  return s.replace(/^0+(?=\d)/, '');
}

function starAverages(ratings: ContestRatings, options: PollContestOption[], criteria: PollCriterion[]) {
  const averages: Record<string, number> = {};
  for (const o of options) {
    let sum = 0;
    let n = 0;
    for (const c of criteria) {
      const v = ratings[c.criterionId]?.[o.optionId];
      if (isStar(v)) {
        sum += v;
        n += 1;
      }
    }
    averages[o.optionId] = n > 0 ? Math.round((sum / n) * 10) / 10 : 0;
  }
  return averages;
}

function topOf(averages: Record<string, number>): string | null {
  let best: string | null = null;
  let bestV = -1;
  let tie = false;
  for (const [id, v] of Object.entries(averages)) {
    if (v > bestV) {
      best = id;
      bestV = v;
      tie = false;
    } else if (v === bestV) {
      tie = true;
    }
  }
  return tie ? null : best;
}

function ballotKey(mode: AuditMode, vote: AuditVote, poll: AuditPoll): string {
  if (mode === 'contest_stars') {
    const r = asRatings(vote);
    return (poll.criteria || [])
      .map((c) => poll.options.map((o) => r[c.criterionId]?.[o.optionId] ?? '-').join(','))
      .join('|');
  }
  if (mode === 'contest_pick') {
    const p = asPicks(vote);
    return (poll.criteria || []).map((c) => p[c.criterionId] || '-').join('|');
  }
  return String(vote.optionId || '');
}

/** Monta o relatório completo da auditoria. */
export function auditPollVotes(poll: AuditPoll, votes: AuditVote[], voters: AuditVoter[]): AuditReport {
  const mode = auditMode(poll, votes);
  const criteria = poll.criteria || [];
  const byUser = new Map(voters.map((v) => [v.userId, v]));

  const rows: AuditRow[] = [...votes]
    .sort((a, b) => (a.createdAtMs ?? 0) - (b.createdAtMs ?? 0))
    .map((vote) => {
      const voter = byUser.get(vote.userId);
      let averages: Record<string, number> | undefined;
      let topOptionId: string | null = vote.optionId || null;
      if (mode === 'contest_stars') {
        averages = starAverages(asRatings(vote), poll.options, criteria);
        topOptionId = topOf(averages);
      } else if (mode === 'contest_pick') {
        const picks = Object.values(asPicks(vote));
        const count: Record<string, number> = {};
        for (const p of picks) count[p] = (count[p] || 0) + 1;
        topOptionId = topOf(count) ?? vote.optionId ?? null;
      }
      return { vote, voter, topOptionId, averages, flags: [] as AuditFlag[] };
    });

  const flag = (row: AuditRow, f: AuditFlag) => {
    if (!row.flags.includes(f)) row.flags.push(f);
  };

  // Conta fora da comunidade / conta nova
  for (const row of rows) {
    if (!row.voter || !row.voter.approved) flag(row, 'not_member');
    const joined = row.voter?.joinedAtMs;
    const at = row.vote.createdAtMs;
    if (joined != null && at != null && at - joined < NEW_ACCOUNT_DAYS * 24 * 3600 * 1000) {
      flag(row, 'new_account');
    }
  }

  // Mesmo lote
  const lots = new Map<string, { lot: string; userIds: string[] }>();
  for (const row of rows) {
    const key = normalizeLot(row.voter?.lot || '');
    if (!key) continue;
    const g = lots.get(key) || { lot: row.voter!.lot, userIds: [] };
    g.userIds.push(row.vote.userId);
    lots.set(key, g);
  }
  const lotGroups = [...lots.values()].filter((g) => g.userIds.length > 1).sort((a, b) => b.userIds.length - a.userIds.length);
  const multiLot = new Set(lotGroups.flatMap((g) => g.userIds));
  for (const row of rows) if (multiLot.has(row.vote.userId)) flag(row, 'same_lot');

  // "Nota 1 para todos, menos um" (só estrelas, com 3+ participantes)
  if (mode === 'contest_stars' && poll.options.length >= 3) {
    for (const row of rows) {
      const avgs = Object.entries(row.averages || {});
      const above = avgs.filter(([, v]) => v > CONTEST_MIN_STARS);
      if (above.length === 1 && avgs.length === poll.options.length) flag(row, 'only_one');
    }
  }

  // Cédulas idênticas (concurso)
  if (mode !== 'simple' && poll.options.length >= 2) {
    const groups = new Map<string, AuditRow[]>();
    for (const row of rows) {
      const key = ballotKey(mode, row.vote, poll);
      groups.set(key, [...(groups.get(key) || []), row]);
    }
    let n = 0;
    for (const g of groups.values()) {
      if (g.length < 2) continue;
      // Estrelas: cédula toda igual (ex.: tudo 5) só conta se não for "nota igual pra todos"
      if (mode === 'contest_stars' && g[0].topOptionId === null) continue;
      n += 1;
      for (const row of g) {
        row.identicalGroup = n;
        flag(row, 'identical');
      }
    }
  }

  // Votos em sequência no mesmo preferido
  const windowMs = BURST_WINDOW_MIN * 60 * 1000;
  const timed = rows.filter((r) => r.vote.createdAtMs != null && r.topOptionId);
  for (let i = 0; i < timed.length; i += 1) {
    const cluster = timed.filter(
      (r) =>
        r.topOptionId === timed[i].topOptionId &&
        r.vote.createdAtMs! >= timed[i].vote.createdAtMs! &&
        r.vote.createdAtMs! - timed[i].vote.createdAtMs! <= windowMs,
    );
    if (cluster.length >= BURST_MIN_VOTES) for (const r of cluster) flag(r, 'burst');
  }

  return {
    mode,
    rows,
    flaggedCount: rows.filter((r) => r.flags.length > 0).length,
    lotGroups,
    integrity: checkIntegrity(poll, votes, mode),
  };
}

function zeroed(options: PollContestOption[]): PollContestOption[] {
  return options.map((o) => ({ ...o, votes: 0, stars: {}, starVoters: 0, criteriaVotes: {} }));
}

/** Recalcula os totais a partir das cédulas (opcionalmente sem alguns votos). */
export function tallyFromVotes(
  poll: AuditPoll,
  votes: AuditVote[],
  mode: AuditMode,
  exclude: ReadonlySet<string> = new Set(),
): PollContestOption[] {
  let options = zeroed(poll.options);
  for (const v of votes) {
    if (exclude.has(v.userId)) continue;
    if (mode === 'contest_stars') options = applyContestRatings(options, asRatings(v));
    else if (mode === 'contest_pick') options = applyContestVote(options, asPicks(v));
    else options = options.map((o) => (o.optionId === v.optionId ? { ...o, votes: o.votes + 1 } : o));
  }
  return options;
}

function checkIntegrity(poll: AuditPoll, votes: AuditVote[], mode: AuditMode): AuditIntegrity {
  const problems: string[] = [];
  if (votes.length !== poll.totalVotes) {
    problems.push(`O total gravado é ${poll.totalVotes} votos, mas existem ${votes.length} cédulas.`);
  }
  const recount = tallyFromVotes(poll, votes, mode);
  for (const o of poll.options) {
    const r = recount.find((x) => x.optionId === o.optionId);
    if (!r) continue;
    if (Math.floor(o.votes || 0) !== r.votes) {
      problems.push(
        mode === 'contest_stars'
          ? `"${o.label}": gravado ${o.votes} estrelas, cédulas somam ${r.votes}.`
          : `"${o.label}": gravado ${o.votes}, cédulas somam ${r.votes}.`,
      );
    }
  }
  return { ok: problems.length === 0, ballots: votes.length, totalVotes: poll.totalVotes, problems };
}

function csvCell(v: string): string {
  return /[";\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

/** Planilha (CSV com ";" para abrir direto no Excel em português). */
export function auditToCsv(poll: AuditPoll, report: AuditReport, formatDate: (ms: number) => string): string {
  const criteria = poll.criteria || [];
  const head = ['Morador', 'Lote', 'Data/hora do voto', 'Alertas'];
  if (report.mode === 'contest_stars') {
    for (const o of poll.options) for (const c of criteria) head.push(`${o.label} · ${c.label}`);
  } else if (report.mode === 'contest_pick') {
    for (const c of criteria) head.push(c.label);
  } else {
    head.push('Opção');
  }
  const label = (id?: string) => poll.options.find((o) => o.optionId === id)?.label || id || '';
  const lines = [head.map(csvCell).join(';')];
  for (const row of report.rows) {
    const cells = [
      row.voter?.name || '(conta não encontrada)',
      row.voter?.lot || '',
      row.vote.createdAtMs != null ? formatDate(row.vote.createdAtMs) : '',
      row.flags.map((f) => AUDIT_FLAG_LABELS[f]).join(' / '),
    ];
    if (report.mode === 'contest_stars') {
      const r = asRatings(row.vote);
      for (const o of poll.options) for (const c of criteria) cells.push(String(r[c.criterionId]?.[o.optionId] ?? ''));
    } else if (report.mode === 'contest_pick') {
      const p = asPicks(row.vote);
      for (const c of criteria) cells.push(label(p[c.criterionId]));
    } else {
      cells.push(label(row.vote.optionId));
    }
    lines.push(cells.map(csvCell).join(';'));
  }
  return '﻿' + lines.join('\n');
}
