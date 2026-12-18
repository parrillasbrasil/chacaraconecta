/**
 * v1.22.0 — Auditoria dos votos no painel admin.
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { applyContestRatings, type PollContestOption } from '../../shared/pollContest';
import {
  auditPollVotes,
  auditToCsv,
  normalizeLot,
  tallyFromVotes,
  type AuditVote,
  type AuditVoter,
} from '../../shared/pollAudit';

const criteria = [
  { criterionId: 'luz', label: 'Iluminação' },
  { criterionId: 'cria', label: 'Criatividade' },
];
const blank: PollContestOption[] = ['a', 'b', 'c'].map((id) => ({
  optionId: id,
  label: `Casa ${id.toUpperCase()}`,
  votes: 0,
  stars: {},
  starVoters: 0,
}));

const DAY = 24 * 3600 * 1000;
const T0 = Date.parse('2026-12-15T20:00:00Z');

function ballot(a: number, b: number, c: number) {
  return { luz: { a, b, c }, cria: { a, b, c } };
}

function pollFrom(votes: AuditVote[]) {
  let options = blank;
  for (const v of votes) options = applyContestRatings(options, v.choices as never);
  return { kind: 'contest' as const, totalVotes: votes.length, criteria, options };
}

const voters: AuditVoter[] = [
  { userId: 'u1', name: 'Ana', lot: 'Lote 12', approved: true, joinedAtMs: T0 - 300 * DAY },
  { userId: 'u2', name: 'Bruno', lot: 'lote 012', approved: true, joinedAtMs: T0 - 200 * DAY },
  { userId: 'u3', name: 'Carla', lot: 'Lote 7', approved: true, joinedAtMs: T0 - 1 * DAY },
  { userId: 'u4', name: 'Davi', lot: 'Lote 9', approved: false, joinedAtMs: T0 - 100 * DAY },
];

describe('auditoria de concurso com estrelas', () => {
  const votes: AuditVote[] = [
    { userId: 'u1', createdAtMs: T0, choices: ballot(4, 3, 5) },
    { userId: 'u2', createdAtMs: T0 + 3 * 3600_000, choices: ballot(5, 1, 1) },
    { userId: 'u3', createdAtMs: T0 + 5 * 3600_000, choices: ballot(5, 1, 1) },
    { userId: 'u4', createdAtMs: T0 + 9 * 3600_000, choices: ballot(3, 3, 3) },
    { userId: 'ghost', createdAtMs: T0 + 10 * 3600_000, choices: ballot(2, 4, 3) },
  ];
  const poll = pollFrom(votes);
  const report = auditPollVotes(poll, votes, voters);
  const flagsOf = (uid: string) => report.rows.find((r) => r.vote.userId === uid)!.flags;

  it('detecta o modo e confere a contagem', () => {
    expect(report.mode).toBe('contest_stars');
    expect(report.integrity.ok).toBe(true);
  });

  it('aponta mesmo lote, conta nova, conta fora da comunidade, "1 pra todos menos um" e cédulas idênticas', () => {
    expect(flagsOf('u1')).toEqual(['same_lot']);
    expect(flagsOf('u2')).toEqual(expect.arrayContaining(['same_lot', 'only_one', 'identical']));
    expect(flagsOf('u3')).toEqual(expect.arrayContaining(['new_account', 'only_one', 'identical']));
    expect(flagsOf('u4')).toEqual(['not_member']);
    expect(flagsOf('ghost')).toEqual(['not_member']);
    expect(report.lotGroups).toHaveLength(1);
    expect(report.lotGroups[0].userIds).toEqual(['u1', 'u2']);
  });

  it('nota igual para todos não conta como cédula idêntica suspeita', () => {
    const same = [
      { userId: 'u1', createdAtMs: T0, choices: ballot(5, 5, 5) },
      { userId: 'u2', createdAtMs: T0 + DAY, choices: ballot(5, 5, 5) },
    ];
    const r = auditPollVotes(pollFrom(same), same, voters);
    expect(r.rows.every((row) => !row.flags.includes('identical'))).toBe(true);
  });

  it('acusa contagem que não bate com as cédulas', () => {
    const tampered = { ...poll, totalVotes: 7, options: poll.options.map((o) => (o.optionId === 'a' ? { ...o, votes: o.votes + 10 } : o)) };
    const r = auditPollVotes(tampered, votes, voters);
    expect(r.integrity.ok).toBe(false);
    expect(r.integrity.problems.length).toBe(2);
  });

  it('simula o resultado sem os votos escolhidos', () => {
    const sim = tallyFromVotes(poll, votes, 'contest_stars', new Set(['u2', 'u3']));
    const a = sim.find((o) => o.optionId === 'a')!;
    expect(a.starVoters).toBe(3);
    expect(a.votes).toBe(4 + 4 + 3 + 3 + 2 + 2);
  });

  it('gera planilha com uma coluna por participante e quesito', () => {
    const csv = auditToCsv(poll, report, () => 'x');
    const [head, first] = csv.replace('﻿', '').split('\n');
    expect(head.split(';')).toHaveLength(4 + 3 * 2);
    expect(first.startsWith('Ana;Lote 12;x;')).toBe(true);
  });
});

describe('auditoria de enquete simples', () => {
  it('marca votos em sequência no mesmo participante', () => {
    const options = [
      { optionId: 'x', label: 'X', votes: 4 },
      { optionId: 'y', label: 'Y', votes: 1 },
    ];
    const votes: AuditVote[] = [
      ...['u1', 'u2', 'u3', 'u4'].map((u, i) => ({ userId: u, createdAtMs: T0 + i * 60_000, optionId: 'x' })),
      { userId: 'u5', createdAtMs: T0 + 2 * DAY, optionId: 'y' },
    ];
    const r = auditPollVotes({ kind: 'simple', totalVotes: 5, options }, votes, voters);
    expect(r.mode).toBe('simple');
    expect(r.integrity.ok).toBe(true);
    expect(r.rows.filter((row) => row.flags.includes('burst'))).toHaveLength(4);
  });

  it('normaliza o lote', () => {
    expect(normalizeLot('Lote 012')).toBe('12');
    expect(normalizeLot('12')).toBe('12');
    expect(normalizeLot('Lote A-3')).toBe('a3');
  });
});

describe('painel admin', () => {
  it('mostra a auditoria nos cartões de votação', () => {
    const src = readFileSync('src/components/admin/AdminGiveawaysPollsManager.tsx', 'utf8');
    expect(src).toContain('<AdminPollVoteAudit poll={poll} />');
    const svc = readFileSync('src/services/communityEngageService.ts', 'utf8');
    expect(svc).toMatch(/listPollVotesForAdmin[\s\S]*where\('tenantId', '==', tenantId\)/);
  });
});
