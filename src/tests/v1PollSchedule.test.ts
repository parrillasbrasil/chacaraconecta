/**
 * v1.20.0 — Início e fim automáticos das votações (enquetes e concursos).
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  formatPollDateTime,
  isoToLocalInput,
  localInputToIso,
  pollPhase,
  validatePollSchedule,
} from '../../shared/pollContest';
import { validatePollInput } from '../domain/models';

const root = path.resolve(__dirname, '..', '..');
const read = (rel: string) => fs.readFileSync(path.join(root, rel), 'utf8');

const start = '2026-12-20T11:00:00.000Z';
const end = '2026-12-24T23:59:00.000Z';

describe('Fase da votação', () => {
  it('agendada antes do início, aberta no período, encerrada depois do fim', () => {
    const poll = { status: 'open' as const, votingStartsAtIso: start, votingEndsAtIso: end };
    expect(pollPhase(poll, Date.parse('2026-12-19T12:00:00Z'))).toBe('scheduled');
    expect(pollPhase(poll, Date.parse(start))).toBe('open');
    expect(pollPhase(poll, Date.parse('2026-12-22T12:00:00Z'))).toBe('open');
    expect(pollPhase(poll, Date.parse(end))).toBe('closed');
  });

  it('encerramento manual sempre vence; sem datas vale só o status (enquetes antigas)', () => {
    expect(pollPhase({ status: 'closed', votingStartsAtIso: start, votingEndsAtIso: end }, Date.parse('2026-12-22T12:00:00Z'))).toBe('closed');
    expect(pollPhase({ status: 'open' }, Date.parse('2030-01-01T00:00:00Z'))).toBe('open');
    expect(pollPhase({ status: 'open', votingEndsAtIso: end }, Date.parse('2026-12-01T00:00:00Z'))).toBe('open');
  });

  it('valida o par de datas', () => {
    expect(validatePollSchedule(start, end)).toBeNull();
    expect(validatePollSchedule(end, start)).toMatch(/depois do início/);
    expect(validatePollSchedule(null, end)).toBeNull();
    expect(validatePollSchedule('xx', end)).toMatch(/início inválida/);
    expect(
      validatePollInput({
        pollId: 'poll-natal',
        tenantId: 'chacara-das-nascentes',
        question: 'Casa mais decorada',
        category: 'Concurso',
        closesAt: '2026-12-24',
        status: 'open',
        votingStartsAtIso: end,
        votingEndsAtIso: start,
        options: [
          { optionId: 'a', label: 'A', votes: 0 },
          { optionId: 'b', label: 'B', votes: 0 },
        ],
      }).errors,
    ).toContain('O fim da votação precisa ser depois do início.');
  });

  it('converte entre o campo de data/hora do formulário e ISO sem perder a hora', () => {
    const iso = localInputToIso('2026-12-20T08:00');
    expect(iso).not.toBeNull();
    expect(isoToLocalInput(iso!)).toBe('2026-12-20T08:00');
    expect(formatPollDateTime(iso!)).toBe('20/12 às 08:00');
    expect(localInputToIso('')).toBeNull();
  });
});

describe('Descrição da enquete', () => {
  const base = {
    pollId: 'poll-natal',
    tenantId: 'chacara-das-nascentes',
    question: 'Casa mais decorada',
    category: 'Concurso',
    closesAt: '2026-12-24',
    status: 'open' as const,
    options: [
      { optionId: 'a', label: 'A', votes: 0 },
      { optionId: 'b', label: 'B', votes: 0 },
    ],
  };
  it('aceita descrição longa com várias linhas (até 2000) e recusa acima', () => {
    expect(validatePollInput({ ...base, description: ['Regras:', 'linha 2'].join(String.fromCharCode(10)).repeat(100) }).valid).toBe(true);
    expect(validatePollInput({ ...base, description: 'x'.repeat(2001) }).errors[0]).toMatch(/2000/);
    expect(read('firestore.rules')).toContain('data.description.size() <= 2000');
  });
});

describe('Regras do Firestore — período de votação', () => {
  const rules = read('firestore.rules');
  it('voto só dentro do período', () => {
    expect(rules).toContain('function isPollOpenForVoting(poll)');
    expect(rules).toContain('request.time >= poll.votingStartsAt');
    expect(rules).toContain('request.time < poll.votingEndsAt');
    // o voto confere o período; o contador exige o voto criado no mesmo lote (existsAfter)
    expect(rules).toMatch(/isPollOpenForVoting\(get\(\/databases\/\$\(database\)\/documents\/tenants\/\$\(tenantId\)\/polls\/\$\(pollId\)\)\.data\)/);
    expect(rules).toMatch(/'votingStartsAt',\s*'votingEndsAt',\s*'authorId'/);
  });
  it('encerrada some; agendada só aparece como "vem aí" no topo do Início', () => {
    const src = read('src/components/community/ResidentRafflesPolls.tsx');
    expect(src).toContain("return phase === 'open' || (isHighlight && phase === 'scheduled');");
    const app = read('src/environments/ResidentApp.tsx');
    const polls = app.indexOf('<ResidentRafflesPolls variant="highlight" />');
    expect(polls).toBeGreaterThan(0);
    expect(polls).toBeLessThan(app.indexOf('EVENTO EM DESTAQUE (Hero Card Impactante)'));
  });
});
