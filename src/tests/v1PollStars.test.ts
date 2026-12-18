/**
 * v1.21.0 — Concurso com 1 a 5 estrelas por quesito.
 */
import { describe, expect, it } from 'vitest';
import {
  applyContestRatings,
  contestUsesStars,
  missingContestRatings,
  rankContestStars,
  validateContestRatings,
} from '../../shared/pollContest';

const criteria = [
  { criterionId: 'luz', label: 'Iluminação' },
  { criterionId: 'cria', label: 'Criatividade' },
];
const base = [
  { optionId: 'a', label: 'Casa A', votes: 0, stars: {}, starVoters: 0 },
  { optionId: 'b', label: 'Casa B', votes: 0, stars: {}, starVoters: 0 },
];

describe('Concurso em estrelas', () => {
  it('formato: novo/sem votos usa estrelas; antigo com votos continua no antigo', () => {
    expect(contestUsesStars({ totalVotes: 0, options: [{}, {}] })).toBe(true);
    expect(contestUsesStars({ totalVotes: 3, options: base })).toBe(true);
    expect(contestUsesStars({ totalVotes: 2, options: [{ criteriaVotes: { luz: 2 } }, {}] })).toBe(false);
  });

  it('cédula precisa de 1 a 5 estrelas para todos os participantes em todos os quesitos', () => {
    expect(missingContestRatings({}, base, criteria)).toBe(4);
    expect(validateContestRatings({ luz: { a: 5, b: 3 } }, base, criteria)).toContain('Criatividade');
    expect(validateContestRatings({ luz: { a: 6, b: 3 }, cria: { a: 1, b: 1 } }, base, criteria)).toContain('1 a 5');
    expect(validateContestRatings({ luz: { a: 2.5, b: 3 }, cria: { a: 1, b: 1 } }, base, criteria)).not.toBeNull();
    expect(validateContestRatings({ luz: { a: 5, z: 3 }, cria: { a: 1, b: 1 } }, base, criteria)).toBe('Participante inválido.');
    expect(validateContestRatings({ luz: { a: 5, b: 3 }, cria: { a: 4, b: 1 } }, base, criteria)).toBeNull();
  });

  it('soma estrelas, conta cédulas e classifica pela média', () => {
    let opts = applyContestRatings(base, { luz: { a: 5, b: 3 }, cria: { a: 4, b: 2 } });
    opts = applyContestRatings(opts, { luz: { a: 3, b: 5 }, cria: { a: 4, b: 4 } });
    expect(opts[0]).toMatchObject({ votes: 16, starVoters: 2, stars: { luz: 8, cria: 8 } });
    expect(opts[1]).toMatchObject({ votes: 14, starVoters: 2, stars: { luz: 8, cria: 6 } });
    const geral = rankContestStars(opts, criteria);
    expect(geral.map((r) => [r.label, r.average, r.position])).toEqual([
      ['Casa A', 4, 1],
      ['Casa B', 3.5, 2],
    ]);
    // Empate no quesito Iluminação: mesma posição
    const luz = rankContestStars(opts, criteria, 'luz');
    expect(luz.map((r) => r.position)).toEqual([1, 1]);
    expect(luz[0].average).toBe(4);
  });

  it('participante incluído depois é medido só pelas cédulas que o avaliaram', () => {
    const opts = [
      { optionId: 'a', label: 'A', votes: 20, stars: { luz: 10, cria: 10 }, starVoters: 4 },
      { optionId: 'n', label: 'Nova', votes: 10, stars: { luz: 5, cria: 5 }, starVoters: 1 },
    ];
    expect(rankContestStars(opts, criteria)[0]).toMatchObject({ label: 'Nova', average: 5 });
  });
});

describe('Banner do concurso no Início', () => {
  it('Início mostra só o banner com "Votar agora" que leva à votação na Comunidade', async () => {
    const fs = await import('fs');
    const src = fs.readFileSync('src/components/community/ResidentRafflesPolls.tsx', 'utf8');
    expect(src).toContain('Início: só um banner por enquete/concurso');
    expect(src).toContain('/?tab=general&poll=');
    expect(src).toContain("'Votar agora'");
  });
});
