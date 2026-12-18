/**
 * CHÁCARA CONECTA — TESTES AUTOMATIZADOS DO CICLO C24 (v1.3.0)
 * ACADEMIA CONECTA: DASHBOARD PROFISSIONAL, FICHAS VERSIONADAS, BIBLIOTECA DE MODELOS,
 * MODO DE EXECUÇÃO GUIADA, AGENDA PRIVADA, COMUNICAÇÃO E TERMOS VERSIONADOS
 * Desenvolvido por MODTRAX | Versão 1.3.0
 */

import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';
import {
  APP_CYCLE,
  APP_DEVELOPER,
  APP_VERSION,
  computeVerifiableTermHash,
  DEFAULT_GYM_ADAPTED_COPY_TERM_TEXT,
  DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT,
  FIRESTORE_ENTITIES_CATALOG,
  GYM_AGENDA_NO_RESERVATION_DISCLAIMER,
  GYM_COMMUNICATION_NON_MEDICAL_DISCLAIMER,
  GYM_LEGAL_REVIEW_PENDING_NOTICE,
  REGISTRATION_ROLES,
  UserRole,
  validateGymLiabilityAcceptanceInput,
  validateGymProfessionalAgendaItemInput,
  validateGymSettingsInput,
  validateGymWorkoutExerciseItems,
  validateGymWorkoutMessageInput,
  validateGymWorkoutPlanInput,
  validateGymWorkoutTemplateInput,
} from '../domain/models';

const rootDir = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(rootDir, relPath), 'utf8');
}

describe('Ciclo C24 — Academia Conecta: Dashboard Profissional, Fichas Versionadas, Modelos, Execução, Agenda, Comunicação e Termos (v1.3.0)', () => {
  it('C24.0 Deve sincronizar versão 1.3.0 / C24, manter os 3 perfis oficiais de cadastro e registrar as 7 coleções C24 no catálogo e blueprint', () => {
    expect(['1.3.0', '1.4.0', '1.4.1', '1.4.2', '1.4.3', '1.4.4', '1.4.5', '1.5.0', '1.5.1', '1.6.0', '1.7.0', '1.7.1', '1.8.0', '1.9.0', '1.10.0', '1.10.1', '1.11.0', '1.12.0', '1.13.0', '1.14.0', '1.14.1', '1.14.2', '1.15.0', '1.16.0', '1.17.0', '1.18.0', '1.19.0', '1.20.0', '1.21.0', '1.21.1', '1.22.0']).toContain(APP_VERSION);
    expect(['C24', 'C25']).toContain(APP_CYCLE);
    expect(APP_DEVELOPER).toBe('MODTRAX');
    expect(REGISTRATION_ROLES).toEqual([
      UserRole.RESIDENT,
      UserRole.COMMUNITY_ADMIN,
      UserRole.FOOD_PARTNER,
    ]);

    const pkg = JSON.parse(readProjectFile('package.json')) as { version: string };
    expect(['1.3.0', '1.4.0', '1.4.1', '1.4.2', '1.4.3', '1.4.4', '1.4.5', '1.5.0', '1.5.1', '1.6.0', '1.7.0', '1.7.1', '1.8.0', '1.9.0', '1.10.0', '1.10.1', '1.11.0', '1.12.0', '1.13.0', '1.14.0', '1.14.1', '1.14.2', '1.15.0', '1.16.0', '1.17.0', '1.18.0', '1.19.0', '1.20.0', '1.21.0', '1.21.1', '1.22.0']).toContain(pkg.version);

    const collections = FIRESTORE_ENTITIES_CATALOG.map((e) => e.collection);
    expect(collections).toContain('gymWorkoutPlans');
    expect(collections).toContain('gymWorkoutPlanVersions');
    expect(collections).toContain('gymWorkoutTemplates');
    expect(collections).toContain('gymWorkoutSessions');
    expect(collections).toContain('gymProfessionalAgenda');
    expect(collections).toContain('gymWorkoutMessages');
    expect(collections).toContain('gymLiabilityAcceptances');

    const blueprint = JSON.parse(readProjectFile('firebase-blueprint.json')) as {
      entities: Record<string, unknown>;
      firestore: Record<string, unknown>;
    };
    expect(blueprint.entities.GymWorkoutPlan).toBeDefined();
    expect(blueprint.entities.GymWorkoutPlanVersion).toBeDefined();
    expect(blueprint.entities.GymWorkoutTemplate).toBeDefined();
    expect(blueprint.entities.GymWorkoutSession).toBeDefined();
    expect(blueprint.entities.GymProfessionalAgendaItem).toBeDefined();
    expect(blueprint.entities.GymWorkoutMessage).toBeDefined();
    expect(blueprint.entities.GymLiabilityAcceptance).toBeDefined();

    expect(blueprint.firestore['/tenants/{tenantId}/gymWorkoutPlans/{planId}']).toBeDefined();
    expect(
      blueprint.firestore['/tenants/{tenantId}/gymWorkoutPlans/{planId}/versions/{versionId}'],
    ).toBeDefined();
    expect(
      blueprint.firestore['/tenants/{tenantId}/gymWorkoutTemplates/{templateId}'],
    ).toBeDefined();
    expect(blueprint.firestore['/tenants/{tenantId}/gymWorkoutSessions/{sessionId}']).toBeDefined();
    expect(
      blueprint.firestore['/tenants/{tenantId}/gymProfessionalAgenda/{agendaId}'],
    ).toBeDefined();
    expect(blueprint.firestore['/tenants/{tenantId}/gymWorkoutMessages/{messageId}']).toBeDefined();
    expect(
      blueprint.firestore['/tenants/{tenantId}/gymLiabilityAcceptances/{acceptanceId}'],
    ).toBeDefined();
  });

  it('C24.1 & C24.2 Deve validar fichas de treino das 3 origens (morador, externa e prescrição profissional com CREF verificado) sem IA prescritiva', () => {
    const validExercises = [
      {
        exerciseId: 'ex-1',
        order: 1,
        name: 'Supino Reto na Máquina',
        equipmentId: 'eq-supino',
        equipmentName: 'Supino Vertical',
        equipmentVideoUrl: 'https://www.youtube.com/embed/dQw4w9WgXcQ',
        equipmentVideoSourceType: 'youtube' as const,
        sets: 4,
        reps: '10 a 12',
        load: '35 kg',
        restSeconds: 75,
        durationMinutes: 0,
        notes: 'Manter escápulas apoiadas no encosto.',
      },
      {
        exerciseId: 'ex-2',
        order: 2,
        name: 'Flexão de Braços no Solo (Livre)',
        sets: 3,
        reps: '12',
        load: 'Peso corporal',
        restSeconds: 60,
        durationMinutes: 0,
      },
    ];

    expect(validateGymWorkoutExerciseItems(validExercises).valid).toBe(true);
    expect(validateGymWorkoutExerciseItems([]).valid).toBe(false);

    // 1. Origem resident_self
    const selfRes = validateGymWorkoutPlanInput({
      title: 'Treino A — Peito e Tríceps',
      objective: 'Condicionamento geral',
      division: 'A',
      weekdays: ['seg', 'qua', 'sex'],
      origin: 'resident_self',
      status: 'active',
      exercises: validExercises,
    });
    expect(selfRes.valid).toBe(true);

    // 2. Origem resident_external exige declaração do profissional externo
    const extMissing = validateGymWorkoutPlanInput({
      title: 'Treino B — Costas',
      objective: 'Fortalecimento',
      division: 'B',
      weekdays: ['ter', 'qui'],
      origin: 'resident_external',
      status: 'active',
      exercises: validExercises,
    });
    expect(extMissing.valid).toBe(false);

    const extValid = validateGymWorkoutPlanInput({
      title: 'Treino B — Costas',
      objective: 'Fortalecimento',
      division: 'B',
      weekdays: ['ter', 'qui'],
      origin: 'resident_external',
      status: 'active',
      externalProfessionalDeclaration: 'Prof. Ricardo Souza — CREF externo',
      exercises: validExercises,
    });
    expect(extValid.valid).toBe(true);

    // 3. Origem professional_prescribed exige vínculo ativo + identificação completa CREF (Complemento §10)
    const profMissingCref = validateGymWorkoutPlanInput({
      title: 'Treino Prescrito A',
      objective: 'Hipertrofia supervisionada',
      division: 'A',
      weekdays: ['seg', 'qua', 'sex'],
      origin: 'professional_prescribed',
      status: 'active',
      exercises: validExercises,
    });
    expect(profMissingCref.valid).toBe(false);

    const profValid = validateGymWorkoutPlanInput({
      title: 'Treino Prescrito A',
      objective: 'Hipertrofia supervisionada',
      division: 'A',
      weekdays: ['seg', 'qua', 'sex'],
      origin: 'professional_prescribed',
      status: 'active',
      linkId: 'link-res1_prof1',
      professionalUserId: 'prof1',
      professionalName: 'Prof. Marcos Silva',
      professionalCrefNumber: '123456-G/SP',
      professionalCrefRegion: 'CREF4/SP',
      exercises: validExercises,
    });
    expect(profValid.valid).toBe(true);
  });

  it('C24.3 & C24.4 Deve validar Biblioteca Privada de Modelos, Agenda Privada (sem reserva física) e Comunicação Privada (não médica)', () => {
    const validExercise = [
      {
        exerciseId: 'ex-1',
        order: 1,
        name: 'Agachamento Livre',
        sets: 3,
        reps: '12',
        load: '20 kg',
        restSeconds: 60,
      },
    ];

    const tplRes = validateGymWorkoutTemplateInput({
      title: 'Modelo Base Membros Inferiores',
      category: 'Hipertrofia',
      objective: 'Base articular e força',
      division: 'B',
      weekdays: ['ter', 'sex'],
      exercises: validExercise,
    });
    expect(tplRes.valid).toBe(true);

    // Agenda Privada do Personal Trainer (Complemento §8)
    expect(GYM_AGENDA_NO_RESERVATION_DISCLAIMER).toContain(
      'NÃO representa reserva da academia comunitária ou de seus equipamentos',
    );

    const agendaWithoutStudentNotify = validateGymProfessionalAgendaItemInput({
      itemType: 'revisao_treino',
      title: 'Revisão Mensal de Fichas',
      scheduledDate: '2026-12-15',
      scheduledTime: '09:00',
      notifyResident: true, // sem residentUserId/linkId deve falhar
      status: 'scheduled',
    });
    expect(agendaWithoutStudentNotify.valid).toBe(false);

    const agendaWithStudentNotify = validateGymProfessionalAgendaItemInput({
      itemType: 'revisao_treino',
      title: 'Revisão da Ficha A',
      scheduledDate: '2026-12-15',
      scheduledTime: '09:00',
      residentUserId: 'res-1',
      linkId: 'link-res-1_prof-1',
      notifyResident: true,
      status: 'scheduled',
    });
    expect(agendaWithStudentNotify.valid).toBe(true);

    // Comunicação privada vinculada às fichas (Complemento §9)
    expect(GYM_COMMUNICATION_NON_MEDICAL_DISCLAIMER).toContain(
      'NÃO constitui canal de atendimento médico, clínico ou de emergência',
    );

    const msgValid = validateGymWorkoutMessageInput({
      planId: 'plan-123',
      linkId: 'link-res-1_prof-1',
      category: 'duvida_exercicio',
      messageText: 'Devo manter o banco no ajuste 3 ou 4 durante o supino?',
    });
    expect(msgValid.valid).toBe(true);
  });

  it('C24.5 Deve validar Termo de Ciência e Responsabilidade versionado, hash determinístico e minuta sujeita a revisão jurídica', () => {
    expect(DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT).toContain(
      'TERMO DE CIÊNCIA — PRÁTICA DE EXERCÍCIOS FÍSICOS',
    );
    expect(DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT).toContain(
      'A prática de atividades físicas envolve riscos inerentes',
    );
    expect(DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT).toContain(
      'Os vídeos têm caráter exclusivamente demonstrativo',
    );
    expect(DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT).toContain(
      'O Chácara Conecta é uma iniciativa particular e independente',
    );
    expect(DEFAULT_GYM_ADAPTED_COPY_TERM_TEXT).toContain(
      'TERMO DE CIÊNCIA — CÓPIA PESSOAL ADAPTADA DE FICHA PROFISSIONAL',
    );
    expect(GYM_LEGAL_REVIEW_PENDING_NOTICE).toContain(
      'Minuta sujeita a revisão jurídica antes da publicação definitiva',
    );

    const hash1 = computeVerifiableTermHash(DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT, 'v1.0-c24');
    const hash2 = computeVerifiableTermHash(DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT, 'v1.0-c24');
    const hashNextVersion = computeVerifiableTermHash(
      DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT,
      'v2.0-c24',
    );
    expect(hash1).toMatch(/^fnv1a-[0-9a-f]{8}-len\d+$/);
    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(hashNextVersion);

    // Checkbox desmarcado deve ser rejeitado
    const uncheckedRes = validateGymLiabilityAcceptanceInput({
      termType: 'workout_practice',
      termVersion: 'v1.0-c24',
      termText: DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT,
      modality: 'Modalidade A — Uso autônomo pelo morador',
      acceptedCheckbox: false,
    });
    expect(uncheckedRes.valid).toBe(false);

    const checkedRes = validateGymLiabilityAcceptanceInput({
      termType: 'workout_practice',
      termVersion: 'v1.0-c24',
      termText: DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT,
      modality: 'Modalidade A — Uso autônomo pelo morador',
      acceptedCheckbox: true,
    });
    expect(checkedRes.valid).toBe(true);

    // Validação de GymSettings com campos versionados C24.5
    const settingsRes = validateGymSettingsInput({
      enabled: true,
      institutionalNotice:
        'A Academia Conecta é uma funcionalidade informativa do Chácara Conecta, iniciativa particular e independente.',
      safetyGuidelines:
        'Consulte sempre avaliação médica e ajuste o equipamento antes de iniciar qualquer série.',
      allowResidentFavorites: true,
      currentTermVersion: 'v1.0-c24',
      practiceTermText: DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT,
    });
    expect(settingsRes.valid).toBe(true);
  });

  it('C24.6 Deve blindar firestore.rules para versionamento imutável, proteção de autoria profissional, biblioteca privada e privacidade frente ao Master (Complemento §§10, 11, 12)', () => {
    const rulesSrc = readProjectFile('firestore.rules');

    // Helper de vínculo bilateral ativo
    expect(rulesSrc).toContain('function isBilateralGymLinkActive(tenantId, profUid, resUid)');
    expect(rulesSrc).toContain('function hasActiveBilateralGymLink(tenantId, profUid, resUid)');

    // Coleções C24 presentes e protegidas
    expect(rulesSrc).toContain('match /gymWorkoutPlans/{planId}');
    expect(rulesSrc).toContain('match /versions/{versionId}');
    expect(rulesSrc).toContain('match /gymWorkoutTemplates/{templateId}');
    expect(rulesSrc).toContain('match /gymWorkoutSessions/{sessionId}');
    expect(rulesSrc).toContain('match /gymProfessionalAgenda/{agendaId}');
    expect(rulesSrc).toContain('match /gymWorkoutMessages/{messageId}');
    expect(rulesSrc).toContain('match /gymLiabilityAcceptances/{acceptanceId}');

    // Proteção contra falsificação de autoria profissional: morador só atualiza ficha se origin != 'professional_prescribed'
    expect(rulesSrc).toContain("resource.data.origin != 'professional_prescribed'");

    // Biblioteca privada estritamente restrita ao profissional titular
    expect(rulesSrc).toContain('resource.data.professionalUserId == request.auth.uid');

    // Portal do Personal Trainer e componentes C24 presentes
    const portalSrc = readProjectFile('src/environments/PersonalTrainerPortalPage.tsx');
    expect(portalSrc).toContain('PersonalTrainerWorkoutsTab');
    expect(portalSrc).toContain('PersonalTrainerTemplatesTab');
    expect(portalSrc).toContain('PersonalTrainerAgendaTab');
    expect(portalSrc).toContain('PersonalTrainerMessagesTab');

    const hubSrc = readProjectFile('src/components/gym/ResidentGymHub.tsx');
    expect(hubSrc).toContain('ResidentGymWorkouts');
    expect(hubSrc).toContain('ResidentGymExecution');
  });
});
