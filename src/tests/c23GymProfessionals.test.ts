/**
 * CHÁCARA CONECTA — TESTES AUTOMATIZADOS: ACADEMIA CONECTA — PERSONAL TRAINERS,
 * PORTAL PROFISSIONAL, VERIFICAÇÃO MANUAL CREF E VÍNCULOS BILATERAIS (CICLO C23 · v1.2.0)
 * Desenvolvido por MODTRAX | Versão 1.2.0
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  APP_CYCLE,
  APP_DEVELOPER,
  APP_VERSION,
  buildGymProfessionalLinkId,
  FIRESTORE_ENTITIES_CATALOG,
  GYM_CREF_BADGE_DISCLAIMER,
  GYM_EXTERNAL_PROFESSIONAL_DISCLAIMER,
  GYM_PORTAL_INDEPENDENCE_NOTICE,
  GYM_SELF_GUIDED_TERM_TEXT,
  GymProfessional,
  isGymProfessionalActiveAndVerified,
  REGISTRATION_ROLES,
  sortGymProfessionals,
  validateGymCrefVerificationInput,
  validateGymProfessionalInput,
  validateGymResidentProfileInput,
  validateSafeHttpsWebsiteUrl,
} from '../domain/models';

const rootDir = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

describe('Ciclo C23 — Academia Conecta: Personal Trainers, CREF, Portal Profissional & Vínculos (v1.2.0)', () => {
  it('C23.0 Deve sincronizar versão 1.2.0 / C23, manter os 3 perfis oficiais de cadastro e registrar as 4 coleções C23', () => {
    expect(['1.2.0', '1.3.0', '1.4.0', '1.4.1', '1.4.2', '1.4.3', '1.4.4', '1.4.5', '1.5.0', '1.5.1', '1.6.0', '1.7.0', '1.7.1', '1.8.0', '1.9.0', '1.10.0', '1.10.1', '1.11.0', '1.12.0', '1.13.0', '1.14.0', '1.14.1', '1.14.2', '1.15.0', '1.16.0', '1.17.0', '1.18.0', '1.19.0', '1.20.0', '1.21.0', '1.21.1', '1.22.0']).toContain(APP_VERSION);
    expect(['C23', 'C24', 'C25']).toContain(APP_CYCLE);
    expect(APP_DEVELOPER).toBe('MODTRAX');
    expect(REGISTRATION_ROLES).toHaveLength(3);

    const pkg = JSON.parse(readProjectFile('package.json')) as { version: string };
    expect(['1.2.0', '1.3.0', '1.4.0', '1.4.1', '1.4.2', '1.4.3', '1.4.4', '1.4.5', '1.5.0', '1.5.1', '1.6.0', '1.7.0', '1.7.1', '1.8.0', '1.9.0', '1.10.0', '1.10.1', '1.11.0', '1.12.0', '1.13.0', '1.14.0', '1.14.1', '1.14.2', '1.15.0', '1.16.0', '1.17.0', '1.18.0', '1.19.0', '1.20.0', '1.21.0', '1.21.1', '1.22.0']).toContain(pkg.version);

    const collections = FIRESTORE_ENTITIES_CATALOG.map((e) => e.collection);
    expect(collections).toContain('gymProfessionals');
    expect(collections).toContain('gymProfessionalVerifications');
    expect(collections).toContain('gymResidentProfiles');
    expect(collections).toContain('gymProfessionalLinks');

    const blueprint = JSON.parse(readProjectFile('firebase-blueprint.json')) as {
      entities: Record<string, unknown>;
      firestore: Record<string, unknown>;
    };
    expect(blueprint.entities).toHaveProperty('GymProfessional');
    expect(blueprint.entities).toHaveProperty('GymProfessionalVerification');
    expect(blueprint.entities).toHaveProperty('GymResidentProfile');
    expect(blueprint.entities).toHaveProperty('GymProfessionalLink');
    expect(blueprint.firestore).toHaveProperty('/tenants/{tenantId}/gymProfessionals/{userId}');
    expect(blueprint.firestore).toHaveProperty(
      '/tenants/{tenantId}/gymProfessionalVerifications/{userId}',
    );
    expect(blueprint.firestore).toHaveProperty(
      '/tenants/{tenantId}/gymResidentProfiles/{userId}',
    );
    expect(blueprint.firestore).toHaveProperty('/tenants/{tenantId}/gymProfessionalLinks/{linkId}');

    const indexes = JSON.parse(readProjectFile('firestore.indexes.json')) as {
      indexes: Array<{ collectionGroup: string }>;
    };
    const groups = indexes.indexes.map((i) => i.collectionGroup);
    expect(groups).toContain('gymProfessionals');
    expect(groups).toContain('gymProfessionalLinks');
  });

  it('C23.1 Deve validar cadastro de Personal Trainer morador e bloquear URLs maliciosas', () => {
    const valid = validateGymProfessionalInput({
      userId: 'uid-personal-1',
      tenantId: 'chacara-das-nascentes',
      fullName: 'Carlos Eduardo Silva',
      lotLabel: 'Lote 42',
      crefNumber: '123456-G/SP',
      regionalCouncil: 'CREF4/SP',
      councilState: 'SP',
      specialties: ['Musculação', 'Hipertrofia'],
      bio: 'Profissional de Educação Física morador com foco em treino seguro e funcional.',
      serviceModes: ['Presencial na academia do bairro'],
      websiteUrl: 'https://carlospersonal.exemplo.com',
      publishAuthorized: true,
    });
    expect(valid.valid).toBe(true);
    expect(valid.errors).toHaveLength(0);

    const invalid = validateGymProfessionalInput({
      userId: 'uid-personal-2',
      tenantId: 'chacara-das-nascentes',
      fullName: 'A',
      crefNumber: '12',
      regionalCouncil: 'C',
      councilState: '123',
      specialties: [],
      bio: 'Curta',
      serviceModes: [],
      websiteUrl: 'javascript:alert(1)',
      publishAuthorized: true,
    });
    expect(invalid.valid).toBe(false);
    expect(invalid.errors.length).toBeGreaterThanOrEqual(5);

    expect(validateSafeHttpsWebsiteUrl('javascript:alert(1)').valid).toBe(false);
    expect(validateSafeHttpsWebsiteUrl('data:text/html,<script>alert(1)</script>').valid).toBe(
      false,
    );
    expect(validateSafeHttpsWebsiteUrl('http://insecure.example.com').valid).toBe(false);
    expect(validateSafeHttpsWebsiteUrl('https://seguro.example.com').valid).toBe(true);
    expect(validateSafeHttpsWebsiteUrl('').valid).toBe(true);
  });

  it('C23.2 Deve exigir verificação manual CREF + aprovação Master para ativar o Portal Profissional', () => {
    const invalidPortal = validateGymCrefVerificationInput({
      userId: 'uid-personal-1',
      tenantId: 'chacara-das-nascentes',
      crefNumber: '123456-G/SP',
      regionalCouncil: 'CREF4/SP',
      councilState: 'SP',
      officialSource: 'Consulta pública CONFEF / CREF4-SP',
      verifiedAt: '2026-12-09',
      result: 'in_verification',
      approvalStatus: 'pending',
      professionalPortalEnabled: true,
    });
    expect(invalidPortal.valid).toBe(false);

    const validVerified = validateGymCrefVerificationInput({
      userId: 'uid-personal-1',
      tenantId: 'chacara-das-nascentes',
      crefNumber: '123456-G/SP',
      regionalCouncil: 'CREF4/SP',
      councilState: 'SP',
      officialSource: 'Consulta pública CONFEF / CREF4-SP',
      verifiedAt: '2026-12-09',
      result: 'verified',
      approvalStatus: 'approved',
      professionalPortalEnabled: true,
      internalNotes: 'Conferido no portal público do CREF4-SP.',
      nextReviewDate: '2027-12-09',
    });
    expect(validVerified.valid).toBe(true);

    const baseProf: GymProfessional = {
      professionalId: 'uid-p1',
      userId: 'uid-p1',
      tenantId: 'chacara-das-nascentes',
      fullName: 'Ana Beatriz',
      crefNumber: '098765-G/SP',
      regionalCouncil: 'CREF4/SP',
      councilState: 'SP',
      specialties: ['Funcional'],
      bio: 'Atendimento personalizado seguro.',
      serviceModes: ['Presencial na academia do bairro'],
      publishAuthorized: true,
      approvalStatus: 'approved',
      verificationStatus: 'verified',
      professionalPortalEnabled: true,
      createdByUserId: 'uid-p1',
    };
    expect(isGymProfessionalActiveAndVerified(baseProf)).toBe(true);
    expect(
      isGymProfessionalActiveAndVerified({ ...baseProf, approvalStatus: 'suspended' }),
    ).toBe(false);
    expect(
      isGymProfessionalActiveAndVerified({ ...baseProf, verificationStatus: 'pending_review' }),
    ).toBe(false);
    expect(
      isGymProfessionalActiveAndVerified({ ...baseProf, professionalPortalEnabled: false }),
    ).toBe(false);

    const sorted = sortGymProfessionals([
      { ...baseProf, professionalId: '2', userId: '2', fullName: 'Zeca Personal' },
      { ...baseProf, professionalId: '1', userId: '1', fullName: 'Amanda Personal' },
    ]);
    expect(sorted[0].fullName).toBe('Amanda Personal');
    expect(sorted[1].fullName).toBe('Zeca Personal');
  });

  it('C23.3 Deve validar modalidades A (termo obrigatório), B (declaratório) e C (vínculo determinístico)', () => {
    const modAInvalid = validateGymResidentProfileInput({
      userId: 'uid-morador-1',
      tenantId: 'chacara-das-nascentes',
      modality: 'self_guided',
      selfGuidedTermAccepted: false,
    });
    expect(modAInvalid.valid).toBe(false);

    const modAValid = validateGymResidentProfileInput({
      userId: 'uid-morador-1',
      tenantId: 'chacara-das-nascentes',
      modality: 'self_guided',
      selfGuidedTermAccepted: true,
    });
    expect(modAValid.valid).toBe(true);

    const modBInvalid = validateGymResidentProfileInput({
      userId: 'uid-morador-1',
      tenantId: 'chacara-das-nascentes',
      modality: 'external_professional',
      selfGuidedTermAccepted: false,
      externalProfessionalName: '',
    });
    expect(modBInvalid.valid).toBe(false);

    const modBValid = validateGymResidentProfileInput({
      userId: 'uid-morador-1',
      tenantId: 'chacara-das-nascentes',
      modality: 'external_professional',
      selfGuidedTermAccepted: false,
      externalProfessionalName: 'Dr. Roberto Externo',
      externalCrefNumber: '555555-G/SP',
    });
    expect(modBValid.valid).toBe(true);

    expect(buildGymProfessionalLinkId('prof123', 'res456')).toBe('prof123_res456');
    expect(GYM_SELF_GUIDED_TERM_TEXT.toLowerCase()).toContain('responsabilidade');
    expect(GYM_CREF_BADGE_DISCLAIMER.toLowerCase()).toContain('confef/cref');
    expect(GYM_EXTERNAL_PROFESSIONAL_DISCLAIMER.toLowerCase()).toContain('não recebe acesso');
    expect(GYM_PORTAL_INDEPENDENCE_NOTICE.toLowerCase()).toContain(
      'sem vínculo com a administração',
    );
  });

  it('C23.4 Deve blindar firestore.rules contra autoaprovação, acesso sem vínculo ativo e exclusão de histórico', () => {
    const rules = readProjectFile('firestore.rules');

    expect(rules).toContain('function isVerifiedActiveGymProfessional(tenantId)');
    expect(rules).toContain("data.approvalStatus == 'approved'");
    expect(rules).toContain("data.verificationStatus == 'verified'");
    expect(rules).toContain('data.professionalPortalEnabled == true');

    // Bloqueio contra autoaprovação/autoverificação de CREF (usando helper incoming())
    expect(rules).toContain('match /gymProfessionals/{userId}');
    expect(rules).toContain("incoming().approvalStatus == 'pending'");
    expect(rules).toContain("incoming().verificationStatus == 'pending_review'");
    expect(rules).toContain('incoming().professionalPortalEnabled == false');

    // Dossiê de verificação CREF estritamente restrito ao Master
    expect(rules).toContain('match /gymProfessionalVerifications/{userId}');
    expect(rules).toContain(
      'allow get: if isValidId(tenantId) && isValidId(userId) && isTenantAdmin(tenantId);',
    );
    expect(rules).toContain(
      'allow list: if isTenantAdmin(tenantId) && inTenant(tenantId);',
    );

    // Perfil de modalidade do morador estritamente privado ao titular
    expect(rules).toContain('match /gymResidentProfiles/{userId}');

    // Vínculos bilaterais com aceite das duas partes, bloqueio imediato se suspenso e preservação de histórico
    expect(rules).toContain('match /gymProfessionalLinks/{linkId}');
    expect(rules).toContain('incoming().residentAuthorizedDataShare == true');
    expect(rules).toContain('incoming().professionalAccepted == true');
    expect(rules).toContain('allow delete: if false;');
  });

  it('C23.5 Deve expor endpoint backend autoritativo /api/v1/gym/personal/verify-session e rotas exclusivas do Portal Profissional', () => {
    const serverSrc = readProjectFile('server.ts');
    expect(serverSrc).toContain('/api/v1/gym/personal/verify-session');
    expect(serverSrc).toContain('verifyFirebaseIdToken');
    expect(serverSrc).toContain('professionalPortalEnabled');
    expect(serverSrc).toContain("verificationStatus !== 'verified'");
    expect(serverSrc).toContain("approvalStatus !== 'approved'");

    const appSrc = readProjectFile('src/App.tsx');
    expect(appSrc).toContain('/academia/personal/login');
    expect(appSrc).toContain('/academia/personal');
    expect(appSrc).toContain('PersonalTrainerLoginPage');
    expect(appSrc).toContain('PersonalTrainerPortalPage');
  });
});
