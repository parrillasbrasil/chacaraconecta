/**
 * v1 — Colar agenda de food trucks (texto livre → agendamentos), com prévia.
 */
import { describe, expect, it } from 'vitest';
import { buildScheduleImportPreview, inferYear, parseScheduleLines } from '../domain/foodScheduleImport';

const TEXT = `01/12 Mario Pastel
02/12 - johnny burguer
03/12 - Sapore Di Napoli
05/ Natal  do Chácara
08/12 - Marios Pastel
09/12- Tribbu do Açaí
15/12- Tribbu do Açaí
16/12- johnny burguer
17/12 Sapore Di Napoli
18/12 Ka churrasco e Espetinho  Tonho e lucia
22/12 Marios Pastel`;

const PARTNERS = [
  { partnerId: 'fp-marios', name: 'Marios Pastel' },
  { partnerId: 'fp-johnny', name: 'Johnny Burger' },
  { partnerId: 'fp-sapore', name: 'Sapore di Napoli' },
  { partnerId: 'fp-tribbu', name: 'Tribbu do Açaí' },
  { partnerId: 'fp-ka', name: 'Ka Churrasco e Espetinho' },
  { partnerId: 'fp-tonho', name: 'Tonho e Lúcia' },
  { partnerId: 'fp-pastelvila', name: 'Pastel da Vila' },
];

const TODAY = new Date(2026, 11, 10); // 10/12/2026

describe('v1 — Colar agenda de food trucks', () => {
  it('lê datas com e sem mês e herda o mês da linha anterior', () => {
    const lines = parseScheduleLines(TEXT, TODAY);
    expect(lines).toHaveLength(11);
    expect(lines[0]).toMatchObject({ date: '2026-12-01', text: 'Mario Pastel' });
    expect(lines[1]).toMatchObject({ date: '2026-12-02', text: 'johnny burguer' });
    expect(lines[3]).toMatchObject({ date: '2026-12-05', text: 'Natal do Chácara' });
    expect(lines[5]).toMatchObject({ date: '2026-12-09', text: 'Tribbu do Açaí' });
  });

  it('infere o ano: meses já passados há muito vão para o ano seguinte', () => {
    expect(inferYear(12, TODAY)).toBe(2026);
    expect(inferYear(1, TODAY)).toBe(2027);
    expect(inferYear(11, TODAY)).toBe(2026);
  });

  it('encontra os food trucks cadastrados mesmo com nome escrito diferente', () => {
    const rows = buildScheduleImportPreview(TEXT, PARTNERS, [], TODAY);
    const byDate = (d: string) => rows.filter((r) => r.date === d);
    expect(byDate('2026-12-01')[0].partnerIds).toEqual(['fp-marios']);
    expect(byDate('2026-12-02')[0].partnerIds).toEqual(['fp-johnny']);
    expect(byDate('2026-12-03')[0].partnerIds).toEqual(['fp-sapore']);
    expect(byDate('2026-12-09')[0].partnerIds).toEqual(['fp-tribbu']);
    expect(byDate('2026-12-22')[0].partnerIds).toEqual(['fp-marios']);
  });

  it('linha com dois food trucks agenda os dois', () => {
    const rows = buildScheduleImportPreview(TEXT, PARTNERS, [], TODAY);
    expect(rows.find((r) => r.date === '2026-12-18')!.partnerIds.sort()).toEqual(['fp-ka', 'fp-tonho']);
  });

  it('linha sem food truck cadastrado fica como não encontrada', () => {
    const rows = buildScheduleImportPreview(TEXT, PARTNERS, [], TODAY);
    const natal = rows.find((r) => r.date === '2026-12-05')!;
    expect(natal.partnerIds).toEqual([]);
    expect(natal.status).toBe('not_found');
  });

  it('não duplica truck já agendado no mesmo dia', () => {
    const rows = buildScheduleImportPreview(TEXT, PARTNERS, [{ partnerId: 'fp-marios', date: '2026-12-01', status: 'confirmed' }], TODAY);
    const first = rows.find((r) => r.date === '2026-12-01')!;
    expect(first.status).toBe('duplicate');
  });

  it('ignora linhas vazias e linhas sem data', () => {
    const rows = buildScheduleImportPreview('\n  \nAgenda de dezembro\n01/12 Marios Pastel\n', PARTNERS, [], TODAY);
    expect(rows.filter((r) => r.status !== 'no_date')).toHaveLength(1);
    expect(rows.find((r) => r.text === 'Agenda de dezembro')!.status).toBe('no_date');
  });
});
