/**
 * CHÁCARA CONECTA — TESTES DE HOMOLOGAÇÃO DO CICLO C16 (GUIA COMERCIAL EXTERNO)
 * Desenvolvido por MODTRAX | Versão 0.4.0
 *
 * Valida:
 * - Versão 0.4.0 / Ciclo C16 e registro no catálogo multi-tenant
 * - Categorias padronizadas e validadores de entrada do Guia Comercial Externo
 * - Ordenação editorial (Destaque > displayOrder > alfabética)
 * - RBAC (Gestor Geral gerencia; Morador apenas consulta)
 * - Mapeamento de documentos Firestore (sem classificados e sem dados fictícios)
 * - Sincronia com `firebase-blueprint.json`, `firestore.rules`, `AdminDashboard.tsx` e `ResidentApp.tsx`
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  APP_CYCLE,
  APP_VERSION,
  canManageCommercialGuide,
  COMMERCIAL_GUIDE_CATEGORIES,
  FIRESTORE_ENTITIES_CATALOG,
  sortCommercialGuideItems,
  UserRole,
  validateCommercialGuideInput,
} from '../domain/models';
import { DEMO_COMMERCIAL_GUIDE } from '../data/demoData';
import { mapCommercialGuideDoc } from '../services/commercialGuideService';

describe('Ciclo C16 — Guia Comercial Externo (v0.4.0)', () => {
  it('C16.1 Deve preservar progressão C16+, registrar a coleção commercialGuide e disponibilizar catálogo demonstrativo válido', () => {
    expect(['0.4.0', '0.5.0', '0.6.0', '1.0.0', '1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.4.1', '1.4.2', '1.4.3', '1.4.4', '1.4.5', '1.5.0', '1.5.1', '1.6.0', '1.7.0', '1.7.1', '1.8.0', '1.9.0', '1.10.0', '1.10.1', '1.11.0', '1.12.0', '1.13.0', '1.14.0', '1.14.1', '1.14.2', '1.15.0', '1.16.0', '1.17.0', '1.18.0', '1.19.0', '1.20.0', '1.21.0', '1.21.1', '1.22.0']).toContain(APP_VERSION);
    expect(['C16', 'C17', 'C20', 'C21', 'C22', 'C23', 'C24', 'C25']).toContain(APP_CYCLE);

    const catalogEntry = FIRESTORE_ENTITIES_CATALOG.find((e) => e.collection === 'commercialGuide');
    expect(catalogEntry).toBeDefined();
    expect(catalogEntry?.path).toBe('/tenants/{tenantId}/commercialGuide/{businessId}');
    expect(catalogEntry?.cycle).toBe('C16');

    expect(COMMERCIAL_GUIDE_CATEGORIES.length).toBeGreaterThanOrEqual(6);
    expect(DEMO_COMMERCIAL_GUIDE.length).toBeGreaterThanOrEqual(6);

    for (const item of DEMO_COMMERCIAL_GUIDE) {
      expect(item.tenantId).toBe('chacara-das-nascentes');
      expect(item.isDemoData).toBe(true);
      const validation = validateCommercialGuideInput({
        businessId: item.businessId,
        tenantId: item.tenantId,
        section: 'externo',
        listingType: 'empresa',
        name: item.name,
        category: item.category,
        description: item.description,
        address: item.address,
        openingHours: item.openingHours,
        phone: item.phone,
        whatsapp: item.whatsapp,
        instagram: item.instagram,
        websiteUrl: item.websiteUrl,
        logoUrl: item.logoUrl,
        deliveryAvailable: item.deliveryAvailable,
        featured: item.featured,
        displayOrder: item.displayOrder,
        status: item.status,
      });
      expect(validation.valid).toBe(true);
    }
  });

  it('C16.2 Deve validar regras de entrada do Guia Comercial e rejeitar payloads fora de especificação', () => {
    const validPayload = validateCommercialGuideInput({
      businessId: 'guide-padaria-central-01',
      tenantId: 'chacara-das-nascentes',
      section: 'externo',
      listingType: 'empresa',
      name: 'Padaria Central do Vale',
      category: 'Alimentação & Mercados',
      description: 'Pães artesanais, bolos caseiros e café fresco diariamente próximo ao bairro.',
      address: 'Av. Principal, 100',
      openingHours: 'Seg a Dom · 07h às 20h',
      phone: '(51) 3344-9900',
      whatsapp: '(51) 99999-9900',
      instagram: '@padariacentraldovale',
      websiteUrl: 'https://padariacentral.exemplo.com.br',
      logoUrl: '',
      deliveryAvailable: true,
      featured: false,
      displayOrder: 5,
      status: 'active',
    });
    expect(validPayload.valid).toBe(true);
    expect(validPayload.errors).toHaveLength(0);

    const invalidPayload = validateCommercialGuideInput({
      businessId: 'id inválido com acento!',
      tenantId: 'chacara-das-nascentes',
      section: 'externo',
      listingType: 'empresa',
      name: 'A',
      category: 'X',
      description: 'abc',
      deliveryAvailable: true,
      featured: false,
      displayOrder: 1200,
      status: 'active',
    });
    expect(invalidPayload.valid).toBe(false);
    expect(invalidPayload.errors.length).toBeGreaterThanOrEqual(4);
  });

  it('C16.3 Deve ordenar itens priorizando Destaque Editorial, depois displayOrder e ordem alfabética', () => {
    const sorted = sortCommercialGuideItems([
      {
        businessId: 'guide-z',
        tenantId: 'chacara-das-nascentes',
        section: 'externo',
        listingType: 'empresa',
        name: 'Zeta Serviços',
        category: 'Serviços Residenciais',
        description: 'Manutenção elétrica residencial.',
        deliveryAvailable: true,
        featured: false,
        displayOrder: 2,
        status: 'active',
        authorId: 'admin',
      },
      {
        businessId: 'guide-a',
        tenantId: 'chacara-das-nascentes',
        section: 'externo',
        listingType: 'empresa',
        name: 'Alfa Farmácia',
        category: 'Saúde & Farmácias',
        description: 'Medicamentos e atendimento farmacêutico.',
        deliveryAvailable: true,
        featured: false,
        displayOrder: 2,
        status: 'active',
        authorId: 'admin',
      },
      {
        businessId: 'guide-featured',
        tenantId: 'chacara-das-nascentes',
        section: 'externo',
        listingType: 'empresa',
        name: 'Empório Destaque',
        category: 'Alimentação & Mercados',
        description: 'Hortifrúti e padaria artesanal.',
        deliveryAvailable: true,
        featured: true,
        displayOrder: 10,
        status: 'active',
        authorId: 'admin',
      },
    ]);

    expect(sorted.map((i) => i.businessId)).toEqual(['guide-featured', 'guide-a', 'guide-z']);
  });

  it('C16.4 Deve restringir gestão do Guia Comercial ao Gestor Geral / Super Admin e negar edição para Morador ou Food Partner', () => {
    expect(canManageCommercialGuide(UserRole.SUPER_ADMIN_MODTRAX)).toBe(true);
    expect(canManageCommercialGuide(UserRole.COMMUNITY_ADMIN)).toBe(true);
    expect(canManageCommercialGuide(UserRole.EVENT_COMMITTEE_MANAGER)).toBe(true);
    expect(canManageCommercialGuide(UserRole.RESIDENT)).toBe(false);
    expect(canManageCommercialGuide(UserRole.FOOD_PARTNER)).toBe(false);
    expect(canManageCommercialGuide(UserRole.SPONSOR)).toBe(false);
  });

  it('C16.5 Deve mapear documentos Firestore preservando isolamento de tenantId e valores seguros', () => {
    const mapped = mapCommercialGuideDoc('guide-clinica-vida', 'chacara-das-nascentes', {
      businessId: 'guide-clinica-vida',
      tenantId: 'chacara-das-nascentes',
      section: 'externo',
      listingType: 'empresa',
      name: 'Clínica Vida & Saúde',
      category: 'Saúde & Farmácias',
      description: 'Consultas médicas e exames laboratoriais próximos ao bairro.',
      deliveryAvailable: false,
      featured: true,
      displayOrder: 3,
      status: 'active',
      authorId: 'uid-gestor-01',
    });

    expect(mapped.businessId).toBe('guide-clinica-vida');
    expect(mapped.tenantId).toBe('chacara-das-nascentes');
    expect(mapped.featured).toBe(true);
    expect(mapped.deliveryAvailable).toBe(false);
    expect(mapped.status).toBe('active');
    expect(mapped.isDemoData).toBe(false);
  });

  it('C16.6 Deve manter sincronizados firebase-blueprint.json, firestore.rules, AdminDashboard e ResidentApp', () => {
    const root = process.cwd();
    const blueprint = JSON.parse(
      fs.readFileSync(path.join(root, 'firebase-blueprint.json'), 'utf8'),
    );
    const rules = fs.readFileSync(path.join(root, 'firestore.rules'), 'utf8');
    const adminDashboard = fs.readFileSync(
      path.join(root, 'src/environments/AdminDashboard.tsx'),
      'utf8',
    );
    const residentApp = fs.readFileSync(
      path.join(root, 'src/environments/ResidentApp.tsx'),
      'utf8',
    );

    expect(blueprint.entities.CommercialGuideItem).toBeDefined();
    expect(blueprint.firestore['/tenants/{tenantId}/commercialGuide/{businessId}']).toBeDefined();

    expect(rules).toContain('function isValidCommercialGuideItem(data, tenantId, businessId)');
    expect(rules).toContain('match /commercialGuide/{businessId}');
    expect(rules).toContain("allow list: if isApprovedMember(tenantId) && inTenant(tenantId);");

    expect(adminDashboard).toContain('AdminCommercialGuideManager');
    expect(adminDashboard).toContain("id: 'commercial_guide'");

    expect(residentApp).toContain('ResidentCommercialGuide');
    expect(residentApp).toContain("tabParam === 'guide'");
    expect(residentApp).toContain('Guia Comercial Externo');
  });
});
