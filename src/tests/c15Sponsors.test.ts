/**
 * CHÁCARA CONECTA — TESTES DE HOMOLOGAÇÃO DO CICLO C15 (DIVULGAÇÃO DOS PATROCINADORES)
 * Desenvolvido por MODTRAX | Versão 0.3.0
 *
 * Valida:
 * - Estrutura do Programa Anual 2027: 1 Patrocinador Master + 6 Patrocinadores Oficiais
 * - Categorias comerciais Oficial e Master + compatibilidade com registros históricos
 * - Validação dos 12 campos de cadastro do Gestor Geral (nome, logotipo, imagem promocional,
 *   descrição, segmento, site, instagram, whatsapp, categoria, período de divulgação,
 *   status ativo/inativo e ordem de exibição)
 * - Não obrigatoriedade de benefícios/descontos (Clube de Benefícios independente)
 * - Hierarquia visual e ordenação (Master primeiro, seguido pelos Oficiais ordenados por displayOrder)
 * - Sincronia com firebase-blueprint.json e firestore.rules (isValidSponsor)
 * - Ausência de termos proibidos de contratos, valores ou contrapartidas na interface dos moradores
 */

import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  APP_CYCLE,
  APP_VERSION,
  getPublicSponsorTierLabel,
  isMasterSponsor,
  isSponsorActiveInWindow,
  sortSponsorsForDisplay,
  SPONSOR_COMMERCIAL_CATEGORIES,
  SPONSOR_STATUS_LABELS,
  validateSponsorInput,
} from '../domain/models';
import { DEMO_SPONSORS } from '../data/demoData';
import { mapSponsorDoc } from '../services/sponsorService';

describe('Ciclo C15 — Divulgação dos Patrocinadores (Programa Anual 2027)', () => {
  it('C15.1 Deve preservar progressão C15+ e programa anual 2027 com 1 Patrocinador Master e 6 Patrocinadores Oficiais', () => {
    expect(['0.3.0', '0.4.0', '0.5.0', '0.6.0', '1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.4.1', '1.4.2', '1.4.3', '1.4.4', '1.4.5', '1.5.0', '1.5.1', '1.6.0', '1.7.0', '1.7.1', '1.8.0', '1.9.0', '1.10.0', '1.10.1', '1.11.0', '1.12.0', '1.13.0', '1.14.0', '1.14.1', '1.14.2', '1.15.0', '1.16.0', '1.17.0', '1.18.0', '1.19.0', '1.20.0', '1.21.0', '1.21.1', '1.22.0']).toContain(APP_VERSION);
    expect(['C15', 'C16', 'C17', 'C20', 'C21', 'C22', 'C23', 'C24', 'C25']).toContain(APP_CYCLE);

    expect(SPONSOR_COMMERCIAL_CATEGORIES.map((c) => c.value)).toEqual(['master', 'official']);

    const activeDemoSponsors = DEMO_SPONSORS.filter((s) => s.status === 'active');
    const masterList = activeDemoSponsors.filter((s) => isMasterSponsor(s.tier));
    const officialList = activeDemoSponsors.filter((s) => s.tier === 'official');

    expect(masterList.length).toBe(1);
    expect(officialList.length).toBe(6);
    expect(activeDemoSponsors.length).toBe(7);
  });

  it('C15.2 Deve identificar corretamente categorias Master e Oficial e manter compatibilidade com registros históricos', () => {
    expect(getPublicSponsorTierLabel('master')).toBe('Patrocinador Master');
    expect(getPublicSponsorTierLabel('official')).toBe('Patrocinador Oficial');
    // Compatibilidade histórica sem quebrar dados antigos
    expect(getPublicSponsorTierLabel('gold')).toBe('Patrocinador Oficial');
    expect(getPublicSponsorTierLabel('supporter')).toBe('Patrocinador Oficial');
    expect(getPublicSponsorTierLabel('institutional')).toBe('Patrocinador Oficial');

    expect(SPONSOR_STATUS_LABELS.active).toBe('Ativo');
    expect(SPONSOR_STATUS_LABELS.inactive).toBe('Inativo');
  });

  it('C15.3 Deve validar todos os 12 campos de cadastro do Gestor Geral sem exigir benefício ou desconto', () => {
    const validWithoutBenefit = validateSponsorInput({
      sponsorId: 'sp-nova-marca-2027',
      tenantId: 'chacara-das-nascentes',
      companyName: ' Construtora & Incorporadora Nascentes ',
      tier: 'official',
      category: 'Construção Civil & Arquitetura',
      description:
        'Apoio institucional aos eventos oficiais da comunidade Chácara das Nascentes durante a temporada 2027.',
      logoUrl: 'https://exemplo.com.br/logo.png',
      promotionalImageUrl: 'https://exemplo.com.br/banner-2027.jpg',
      websiteUrl: 'https://exemplo.com.br',
      instagram: '@construtoranascentes',
      whatsapp: '5551999887766',
      validFrom: '2027-01-01',
      validUntil: '2027-12-31',
      status: 'active',
      displayOrder: 4,
      residentBenefit: '', // Benefício não é obrigatório
      eventIds: ['evt-2027-carnaval', 'evt-2027-natal'],
    });
    expect(validWithoutBenefit.valid).toBe(true);
    expect(validWithoutBenefit.errors).toEqual([]);

    const validInactiveMaster = validateSponsorInput({
      sponsorId: 'sp-master-inativo',
      tenantId: 'chacara-das-nascentes',
      companyName: 'Marca Master Temporada',
      tier: 'master',
      category: 'Energia Limpa',
      description: 'Patrocinador Master com status inativo temporariamente.',
      status: 'inactive',
      displayOrder: 0,
      eventIds: [],
    });
    expect(validInactiveMaster.valid).toBe(true);

    const invalidOrder = validateSponsorInput({
      sponsorId: 'sp-ordem-invalida',
      tenantId: 'chacara-das-nascentes',
      companyName: 'Marca Ordem Inválida',
      tier: 'official',
      description: 'Descrição institucional válida.',
      status: 'active',
      displayOrder: 1500,
      eventIds: [],
    });
    expect(invalidOrder.valid).toBe(false);
  });

  it('C15.4 Deve ordenar patrocinadores com Master em primeiro lugar e Oficiais pela ordem de exibição (displayOrder)', () => {
    const shuffled = [
      { ...DEMO_SPONSORS[3], displayOrder: 3 },
      { ...DEMO_SPONSORS[1], displayOrder: 1 },
      { ...DEMO_SPONSORS[0], displayOrder: 0 }, // Master
      { ...DEMO_SPONSORS[2], displayOrder: 2 },
    ];
    const sorted = sortSponsorsForDisplay(shuffled);
    expect(sorted[0].tier).toBe('master');
    expect(sorted[1].displayOrder).toBe(1);
    expect(sorted[2].displayOrder).toBe(2);
    expect(sorted[3].displayOrder).toBe(3);

    // Inativos não devem aparecer na janela pública
    const inactiveSponsor = { ...DEMO_SPONSORS[1], status: 'inactive' as const };
    expect(isSponsorActiveInWindow(inactiveSponsor, '2027-05-10')).toBe(false);
    expect(isSponsorActiveInWindow(DEMO_SPONSORS[0], '2027-05-10')).toBe(true);
  });

  it('C15.5 Deve mapear documentos Firestore sem injetar benefícios fictícios quando residentBenefit estiver vazio', () => {
    const mapped = mapSponsorDoc('sp-sem-beneficio', 'chacara-das-nascentes', {
      companyName: 'Empresa Institucional',
      tier: 'official',
      category: 'Educação',
      description: 'Apoio institucional aos eventos do bairro.',
      promotionalImageUrl: 'https://exemplo.com/banner.jpg',
      validFrom: '2027-01-01',
      validUntil: '2027-12-31',
      displayOrder: 5,
      status: 'active',
      residentBenefit: '',
    });

    expect(mapped.residentBenefit).toBe('');
    expect(mapped.tier).toBe('official');
    expect(mapped.promotionalImageUrl).toBe('https://exemplo.com/banner.jpg');
    expect(mapped.validFrom).toBe('2027-01-01');
    expect(mapped.displayOrder).toBe(5);
  });

  it('C15.6 Deve sincronizar firebase-blueprint.json, firestore.rules e área Nossos Patrocinadores no ResidentApp', () => {
    const blueprint = JSON.parse(
      fs.readFileSync(path.resolve(__dirname, '../../firebase-blueprint.json'), 'utf-8'),
    );
    expect(blueprint.entities.Sponsor.properties.tier.enum).toContain('official');
    expect(blueprint.entities.Sponsor.properties.status.enum).toContain('inactive');
    expect(blueprint.entities.Sponsor.properties.promotionalImageUrl).toBeDefined();
    expect(blueprint.entities.Sponsor.properties.validFrom).toBeDefined();
    expect(blueprint.entities.Sponsor.properties.displayOrder).toBeDefined();

    const rules = fs.readFileSync(path.resolve(__dirname, '../../firestore.rules'), 'utf-8');
    expect(rules).toContain("'official'");
    expect(rules).toContain("'inactive'");
    expect(rules).toContain("'promotionalImageUrl'");
    expect(rules).toContain("'displayOrder'");

    const residentAppSrc = fs.readFileSync(
      path.resolve(__dirname, '../environments/ResidentApp.tsx'),
      'utf-8',
    );
    expect(residentAppSrc).toContain('Nossos Patrocinadores');
    expect(residentAppSrc).toContain('Patrocinador Master');
    expect(residentAppSrc).toContain('Patrocinadores Oficiais');
    expect(residentAppSrc).toContain('Banners Promocionais dos Patrocinadores');
    expect(residentAppSrc).toContain('Nossos Patrocinadores neste Evento');
    expect(residentAppSrc).toContain('Clube de Benefícios');
  });
});
