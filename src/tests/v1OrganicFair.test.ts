/**
 * v1 — Feira Orgânica na entrada do Chácara (programada pelo Master; aviso só no dia).
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ORGANIC_FAIR,
  formatFairHours,
  isOrganicFairToday,
  upcomingFairDates,
  validateOrganicFairConfig,
} from '../domain/organicFair';

// 10/12/2026 é quinta-feira
const thu = (h: number, m = 0) => new Date(2026, 11, 10, h, m);

describe('v1 — Feira Orgânica', () => {
  it('vem cadastrada: toda quinta, 16h às 20h, ligada', () => {
    expect(DEFAULT_ORGANIC_FAIR).toEqual({ enabled: true, weekday: 4, startTime: '16:00', endTime: '20:00', skipDates: [] });
  });

  it('aparece só na quinta, e some depois das 20h', () => {
    expect(isOrganicFairToday(DEFAULT_ORGANIC_FAIR, thu(9))).toBe(true);
    expect(isOrganicFairToday(DEFAULT_ORGANIC_FAIR, thu(19, 59))).toBe(true);
    expect(isOrganicFairToday(DEFAULT_ORGANIC_FAIR, thu(20, 0))).toBe(false);
    expect(isOrganicFairToday(DEFAULT_ORGANIC_FAIR, new Date(2026, 11, 11, 10))).toBe(false); // sexta
  });

  it('não aparece quando desligada ou quando a quinta foi cancelada', () => {
    expect(isOrganicFairToday({ ...DEFAULT_ORGANIC_FAIR, enabled: false }, thu(10))).toBe(false);
    expect(isOrganicFairToday({ ...DEFAULT_ORGANIC_FAIR, skipDates: ['2026-12-10'] }, thu(10))).toBe(false);
  });

  it('formata o horário em português', () => {
    expect(formatFairHours('17:00', '20:00')).toBe('17h às 20h');
    expect(formatFairHours('08:30', '12:00')).toBe('8h30 às 12h');
  });

  it('lista as próximas datas da feira (inclui hoje até o fim do horário)', () => {
    expect(upcomingFairDates(DEFAULT_ORGANIC_FAIR, thu(10), 3)).toEqual(['2026-12-10', '2026-12-17', '2026-12-24']);
    expect(upcomingFairDates(DEFAULT_ORGANIC_FAIR, thu(21), 2)).toEqual(['2026-12-17', '2026-12-24']);
  });

  it('valida dia da semana, horários e datas canceladas', () => {
    expect(validateOrganicFairConfig(DEFAULT_ORGANIC_FAIR).valid).toBe(true);
    expect(validateOrganicFairConfig({ ...DEFAULT_ORGANIC_FAIR, weekday: 7 }).valid).toBe(false);
    expect(validateOrganicFairConfig({ ...DEFAULT_ORGANIC_FAIR, startTime: '20:00', endTime: '17:00' }).valid).toBe(false);
    expect(validateOrganicFairConfig({ ...DEFAULT_ORGANIC_FAIR, startTime: '25:00' }).valid).toBe(false);
    expect(validateOrganicFairConfig({ ...DEFAULT_ORGANIC_FAIR, skipDates: ['10/12'] }).valid).toBe(false);
  });

  it('regras: moradores leem, só o gestor grava a configuração da feira', () => {
    const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf-8');
    const start = rules.indexOf('match /settings/{settingId}');
    expect(start).toBeGreaterThan(0);
    const block = rules.slice(start, start + 1500);
    expect(block).toContain('allow get: if isValidId(tenantId) && isApprovedMember(tenantId);');
    expect(block).toContain("settingId == 'organicFair'");
    expect(block).toContain('isTenantAdmin(tenantId)');
    expect(block).toContain('data.weekday is int && data.weekday >= 0 && data.weekday <= 6');
  });
});
