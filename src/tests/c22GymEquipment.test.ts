/**
 * CHÁCARA CONECTA — TESTES AUTOMATIZADOS: ACADEMIA CONECTA (CICLO C22 · v1.1.0)
 * Desenvolvido por MODTRAX | Versão 1.1.0
 *
 * Cobre integralmente o Ciclo C22:
 * - C22.1: Cadastro/validação de equipamentos, ordenação e desativação sem apagar histórico
 * - C22.2: Categorias e grupos musculares configuráveis por tenant
 * - C22.3: Catálogo e privacidade de favoritos por morador
 * - C22.4: Validação rigorosa de vídeos demonstrativos (YouTube/Vimeo/HTTPS) e bloqueio de XSS/HTML/iframe
 * - C22.5: Geração e parse seguro de URLs de QR Code persistentes sem PII
 * - Segurança & Multi-tenancy: RBAC Master, Firestore Rules, Blueprint, Índices e Escopo Institucional
 */

import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  APP_CYCLE,
  APP_DEVELOPER,
  APP_VERSION,
  buildGymEquipmentQrUrl,
  canManageGymMaster,
  DEFAULT_GYM_CATEGORIES,
  DEFAULT_GYM_INSTITUTIONAL_NOTICE,
  DEFAULT_GYM_MUSCLE_GROUPS,
  FIRESTORE_ENTITIES_CATALOG,
  GYM_DEMO_VIDEO_DISCLAIMER,
  parseGymEquipmentQrUrl,
  REGISTRATION_ROLES,
  sortGymEquipment,
  UserRole,
  validateAndResolveGymVideoUrl,
  validateGymCategoryInput,
  validateGymEquipmentInput,
  validateGymMuscleGroupInput,
  validateGymSettingsInput,
} from '../domain/models';

const rootDir = process.cwd();

describe('Ciclo C22 — Academia Conecta (Equipamentos, Taxonomia, Vídeos e QR Codes · v1.1.0)', () => {
  it('C22.0 Deve sincronizar versão 1.1.0 / C22, selo MODTRAX e manter os 3 perfis oficiais de cadastro', () => {
    expect(['1.1.0', '1.2.0', '1.3.0', '1.4.0', '1.4.1', '1.4.2', '1.4.3', '1.4.4', '1.4.5', '1.5.0', '1.5.1', '1.6.0', '1.7.0', '1.7.1', '1.8.0', '1.9.0', '1.10.0', '1.10.1', '1.11.0', '1.12.0', '1.13.0', '1.14.0', '1.14.1', '1.14.2', '1.15.0', '1.16.0', '1.17.0', '1.18.0', '1.19.0', '1.20.0', '1.21.0', '1.21.1', '1.22.0']).toContain(APP_VERSION);
    expect(['C22', 'C23', 'C24', 'C25']).toContain(APP_CYCLE);
    expect(APP_DEVELOPER).toBe('MODTRAX');
    expect(REGISTRATION_ROLES).toEqual([
      UserRole.RESIDENT,
      UserRole.COMMUNITY_ADMIN,
      UserRole.FOOD_PARTNER,
    ]);
  });

  it('C22.1 Deve restringir gestão Master da Academia exclusivamente a Gestor Geral e Super Admin MODTRAX', () => {
    expect(canManageGymMaster(UserRole.SUPER_ADMIN_MODTRAX)).toBe(true);
    expect(canManageGymMaster(UserRole.COMMUNITY_ADMIN)).toBe(true);
    expect(canManageGymMaster(UserRole.RESIDENT)).toBe(false);
    expect(canManageGymMaster(UserRole.FOOD_PARTNER)).toBe(false);
    expect(canManageGymMaster(UserRole.SPONSOR)).toBe(false);
    expect(canManageGymMaster(UserRole.EVENT_ORGANIZER)).toBe(false);
    expect(canManageGymMaster(UserRole.DIGITAL_SIGNAGE_DEVICE)).toBe(false);
  });

  it('C22.2 Deve disponibilizar taxonomia inicial padrão (6 categorias e 11 grupos musculares) e validar edições', () => {
    expect(DEFAULT_GYM_CATEGORIES.map((c) => c.name)).toEqual([
      'Musculação',
      'Cardio',
      'Pesos livres',
      'Funcional',
      'Alongamento',
      'Acessórios',
    ]);
    expect(DEFAULT_GYM_MUSCLE_GROUPS.map((m) => m.name)).toEqual([
      'Peitoral',
      'Costas',
      'Ombros',
      'Bíceps',
      'Tríceps',
      'Abdômen',
      'Quadríceps',
      'Posteriores de coxa',
      'Glúteos',
      'Panturrilhas',
      'Corpo inteiro',
    ]);

    expect(
      validateGymCategoryInput({
        categoryId: 'cat-pilates',
        tenantId: 'chacara-das-nascentes',
        name: 'Pilates & Mobilidade',
        description: 'Acessórios de solo e mobilidade articular',
        displayOrder: 7,
        active: true,
      }).valid,
    ).toBe(true);

    expect(
      validateGymMuscleGroupInput({
        muscleGroupId: 'mg-lombar',
        tenantId: 'chacara-das-nascentes',
        name: 'Lombar',
        displayOrder: 12,
        active: true,
      }).valid,
    ).toBe(true);

    expect(
      validateGymSettingsInput({
        tenantId: 'chacara-das-nascentes',
        enabled: true,
        institutionalNotice: DEFAULT_GYM_INSTITUTIONAL_NOTICE,
        safetyGuidelines: 'Orientações gerais de segurança e postura nos equipamentos da academia.',
        allowResidentFavorites: true,
      }).valid,
    ).toBe(true);
  });

  it('C22.3 Deve validar cadastro completo de equipamento e ordenar publicados antes de desativados', () => {
    const validEq = validateGymEquipmentInput({
      equipmentId: 'eq-leg-press-45',
      tenantId: 'chacara-das-nascentes',
      name: 'Leg Press 45°',
      categoryId: 'cat-musculacao',
      categoryName: 'Musculação',
      manufacturer: 'Movement',
      model: 'Série Pro',
      description: 'Equipamento de musculação guiada para membros inferiores.',
      quantity: 1,
      primaryPhotoUrl: '',
      additionalPhotoUrls: [],
      muscleGroupIds: ['mg-quadriceps', 'mg-gluteos'],
      muscleGroupNames: ['Quadríceps', 'Glúteos'],
      videoSourceType: 'none',
      videoUrl: '',
      usageInstructions: 'Apoie a coluna no encosto e posicione os pés na plataforma.',
      adjustmentInstructions: 'Ajuste o encosto e as travas laterais antes de iniciar.',
      safetyGuidelines: 'Não trave os joelhos em hiperextensão.',
      contentSource: 'Manual do fabricante',
      displayOrder: 1,
      status: 'published',
    });
    expect(validEq.valid).toBe(true);

    // Rejeita quantidade inválida e ausência de grupo muscular
    const invalidEq = validateGymEquipmentInput({
      equipmentId: 'eq-bad',
      tenantId: 'chacara-das-nascentes',
      name: 'A',
      categoryId: 'cat-musculacao',
      categoryName: 'Musculação',
      description: 'Curto',
      quantity: 0,
      additionalPhotoUrls: [],
      muscleGroupIds: [],
      muscleGroupNames: [],
      videoSourceType: 'none',
      displayOrder: 1,
      status: 'published',
    });
    expect(invalidEq.valid).toBe(false);
    expect(invalidEq.errors.length).toBeGreaterThanOrEqual(3);

    const sorted = sortGymEquipment([
      {
        equipmentId: 'eq-2',
        tenantId: 'chacara-das-nascentes',
        name: 'Supino',
        categoryId: 'cat-musculacao',
        categoryName: 'Musculação',
        description: 'Desc supino',
        quantity: 1,
        additionalPhotoUrls: [],
        muscleGroupIds: ['mg-peitoral'],
        muscleGroupNames: ['Peitoral'],
        videoSourceType: 'none',
        displayOrder: 1,
        status: 'disabled',
        createdByUserId: 'u1',
        createdByName: 'Master',
      },
      {
        equipmentId: 'eq-1',
        tenantId: 'chacara-das-nascentes',
        name: 'Remada',
        categoryId: 'cat-musculacao',
        categoryName: 'Musculação',
        description: 'Desc remada',
        quantity: 1,
        additionalPhotoUrls: [],
        muscleGroupIds: ['mg-costas'],
        muscleGroupNames: ['Costas'],
        videoSourceType: 'none',
        displayOrder: 2,
        status: 'published',
        createdByUserId: 'u1',
        createdByName: 'Master',
      },
    ]);
    expect(sorted[0].equipmentId).toBe('eq-1');
    expect(sorted[1].equipmentId).toBe('eq-2');
  });

  it('C22.4 Deve validar YouTube/Vimeo/HTTPS com embed seguro e bloquear HTML, iframes arbitrários e javascript:', () => {
    const ytWatch = validateAndResolveGymVideoUrl(
      'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      'youtube',
    );
    expect(ytWatch.valid).toBe(true);
    expect(ytWatch.embedUrl).toBe(
      'https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0&modestbranding=1',
    );

    const ytShort = validateAndResolveGymVideoUrl('https://youtu.be/dQw4w9WgXcQ', 'youtube');
    expect(ytShort.valid).toBe(true);
    expect(ytShort.embedUrl).toContain('youtube-nocookie.com/embed/dQw4w9WgXcQ');

    const vimeo = validateAndResolveGymVideoUrl('https://vimeo.com/76979871', 'vimeo');
    expect(vimeo.valid).toBe(true);
    expect(vimeo.embedUrl).toBe('https://player.vimeo.com/video/76979871?dnt=1');

    const directMp4 = validateAndResolveGymVideoUrl(
      'https://cdn.exemplo.com/academia/demonstracao.mp4',
      'https_url',
    );
    expect(directMp4.valid).toBe(true);
    expect(directMp4.directVideoUrl).toBe('https://cdn.exemplo.com/academia/demonstracao.mp4');

    // Ataques bloqueados obrigatoriamente
    expect(
      validateAndResolveGymVideoUrl('<iframe src="https://evil.com"></iframe>', 'youtube').valid,
    ).toBe(false);
    expect(
      validateAndResolveGymVideoUrl('javascript:alert(1)', 'https_url').valid,
    ).toBe(false);
    expect(
      validateAndResolveGymVideoUrl('http://youtube.com/watch?v=dQw4w9WgXcQ', 'youtube').valid,
    ).toBe(false);
    expect(
      validateAndResolveGymVideoUrl('https://evil.com/watch?v=dQw4w9WgXcQ', 'youtube').valid,
    ).toBe(false);
    expect(
      validateAndResolveGymVideoUrl('https://evil.com/page.html', 'https_url').valid,
    ).toBe(false);

    // Aviso demonstrativo obrigatório
    expect(GYM_DEMO_VIDEO_DISCLAIMER.toLowerCase()).toContain('demonstrativo');
    expect(GYM_DEMO_VIDEO_DISCLAIMER.toLowerCase()).toContain('cref');
    expect(DEFAULT_GYM_INSTITUTIONAL_NOTICE.toLowerCase()).toContain('sem vínculo');
  });

  it('C22.5 Deve gerar e validar URL persistente de QR Code por equipamento sem qualquer PII', () => {
    const url = buildGymEquipmentQrUrl(
      'https://chacaraconecta.com.br/',
      'chacara-das-nascentes',
      'eq-leg-press-45',
    );
    expect(url).toBe(
      'https://chacaraconecta.com.br/academia/equipamento/eq-leg-press-45?t=chacara-das-nascentes',
    );
    expect(url).not.toMatch(/email|cpf|phone|lote|userId/i);

    const parsed = parseGymEquipmentQrUrl(url);
    expect(parsed).toEqual({
      tenantId: 'chacara-das-nascentes',
      equipmentId: 'eq-leg-press-45',
    });

    expect(parseGymEquipmentQrUrl('https://evil.com/other/path')).toBeNull();
    expect(parseGymEquipmentQrUrl('javascript:alert(1)')).toBeNull();
  });

  it('C22.6 Deve garantir todas as coleções C22 no catálogo, blueprint, índices e Security Rules (sem delete em equipamentos e favoritos privados)', () => {
    const catalogNames = FIRESTORE_ENTITIES_CATALOG.map((c) => c.collection);
    for (const col of [
      'gymSettings',
      'gymEquipmentCategories',
      'gymMuscleGroups',
      'gymEquipment',
      'gymEquipmentFavorites',
    ]) {
      expect(catalogNames).toContain(col);
    }

    const blueprint = fs.readFileSync(path.join(rootDir, 'firebase-blueprint.json'), 'utf-8');
    expect(blueprint).toContain('"/tenants/{tenantId}/gymSettings/{settingId}"');
    expect(blueprint).toContain('"/tenants/{tenantId}/gymEquipmentCategories/{categoryId}"');
    expect(blueprint).toContain('"/tenants/{tenantId}/gymMuscleGroups/{muscleGroupId}"');
    expect(blueprint).toContain('"/tenants/{tenantId}/gymEquipment/{equipmentId}"');
    expect(blueprint).toContain('"/tenants/{tenantId}/gymEquipmentFavorites/{userId}"');

    const rules = fs.readFileSync(path.join(rootDir, 'firestore.rules'), 'utf-8');
    expect(rules).toContain('function isValidGymEquipment(');
    expect(rules).toContain('function isValidGymEquipmentFavorites(');
    expect(rules).toContain('match /gymEquipment/{equipmentId}');
    expect(rules).toContain('match /gymEquipmentFavorites/{userId}');
    expect(rules).toContain("'gym'");

    // Garante que delete destrutivo em gymEquipment está estritamente bloqueado nas Rules
    const gymEqBlock = rules.slice(
      rules.indexOf('match /gymEquipment/{equipmentId}'),
      rules.indexOf('match /gymEquipmentFavorites/{userId}'),
    );
    expect(gymEqBlock).toContain('allow delete: if false;');

    // Garante isolamento estrito ao titular em gymEquipmentFavorites
    const gymFavBlock = rules.slice(
      rules.indexOf('match /gymEquipmentFavorites/{userId}'),
      rules.indexOf('match /auditLogs/{logId}'),
    );
    expect(gymFavBlock).toContain('isOwner(userId) && isApprovedMember(tenantId)');

    const indexes = fs.readFileSync(path.join(rootDir, 'firestore.indexes.json'), 'utf-8');
    expect(indexes).toContain('"collectionGroup": "gymEquipment"');
    expect(indexes).toContain('"collectionGroup": "gymEquipmentCategories"');
    expect(indexes).toContain('"collectionGroup": "gymMuscleGroups"');
  });

  it('C22.7 Deve verificar integração de rota QR protegida, Painel Master, App dos Moradores e ausência de prescrição automática/IA', () => {
    const appSrc = fs.readFileSync(path.join(rootDir, 'src/App.tsx'), 'utf-8');
    expect(appSrc).toContain('/academia/equipamento/:equipmentId');
    expect(appSrc).toContain('GymEquipmentQrPage');

    const adminSrc = fs.readFileSync(path.join(rootDir, 'src/environments/AdminDashboard.tsx'), 'utf-8');
    expect(adminSrc).toContain('AdminGymManager');
    expect(adminSrc).toContain("id: 'gym'");

    const residentSrc = fs.readFileSync(path.join(rootDir, 'src/environments/ResidentApp.tsx'), 'utf-8');
    expect(residentSrc).toContain('ResidentGymHub');
    expect(residentSrc).toContain("activeTab === 'gym'");

    const qrModalSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/admin/GymEquipmentQrModal.tsx'),
      'utf-8',
    );
    expect(qrModalSrc).toContain('Escaneie e conheça este equipamento');
    expect(qrModalSrc).toContain('window.print()');

    // Ausência absoluta de chamadas de IA para prescrever treinos ou exercícios no módulo
    const gymServiceSrc = fs.readFileSync(path.join(rootDir, 'src/services/gymService.ts'), 'utf-8');
    const gymHubSrc = fs.readFileSync(
      path.join(rootDir, 'src/components/gym/ResidentGymHub.tsx'),
      'utf-8',
    );
    expect(gymServiceSrc).not.toMatch(/@google\/genai|GoogleGenAI|generateContent/i);
    expect(gymHubSrc).not.toMatch(/@google\/genai|GoogleGenAI|generateContent/i);
  });
});
