/**
 * v1 — Avaliação por estrelas (1 a 5) nos itens "De Fora" do Guia Comercial.
 */
import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  canRateGuideItem,
  formatGuideRatingAverage,
  isValidGuideRatingStars,
  type CommercialGuideItem,
} from '../domain/models';

const base: CommercialGuideItem = {
  businessId: 'biz-1',
  tenantId: 'chacara-das-nascentes',
  section: 'externo',
  listingType: 'prestador',
  name: 'Eletricista',
  category: 'Serviços',
  description: 'Instalações elétricas',
  deliveryAvailable: false,
  featured: false,
  displayOrder: 10,
  status: 'active',
  authorId: 'u1',
};

describe('v1 — Avaliação do Guia', () => {
  it('aceita só notas inteiras de 1 a 5', () => {
    for (const n of [1, 2, 3, 4, 5]) expect(isValidGuideRatingStars(n)).toBe(true);
    for (const n of [0, 6, 3.5, '4', null, undefined, NaN]) expect(isValidGuideRatingStars(n)).toBe(false);
  });

  it('só itens "De Fora" ativos e reais podem ser avaliados', () => {
    expect(canRateGuideItem(base)).toBe(true);
    expect(canRateGuideItem({ ...base, section: 'chacara' })).toBe(false);
    expect(canRateGuideItem({ ...base, status: 'inactive' })).toBe(false);
    expect(canRateGuideItem({ ...base, isDemoData: true })).toBe(false);
  });

  it('formata média e contagem em português', () => {
    expect(formatGuideRatingAverage(4.333, 12)).toBe('4,3 (12)');
    expect(formatGuideRatingAverage(5, 1)).toBe('5,0 (1)');
    expect(formatGuideRatingAverage(null, 0)).toBe('Sem avaliações');
    expect(formatGuideRatingAverage(Number.NaN, 0)).toBe('Sem avaliações');
  });

  it('regras: avaliação só em item De Fora, pelo próprio morador, nota inteira 1–5', () => {
    const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf-8');
    const start = rules.indexOf('match /ratings/{userId}');
    expect(start).toBeGreaterThan(rules.indexOf('match /commercialGuide/{businessId}'));
    const block = rules.slice(start, start + 2000);
    expect(block).toContain("data.stars is int && data.stars >= 1 && data.stars <= 5");
    expect(block).toContain('request.auth.uid == userId');
    expect(block).toContain("!('section' in parent) || parent.section == 'externo'");
    expect(block).toContain('allow delete: if isTenantAdmin(tenantId);');
  });
});
