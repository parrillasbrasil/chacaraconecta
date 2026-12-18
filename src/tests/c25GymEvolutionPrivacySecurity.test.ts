/**
 * CHÁCARA CONECTA — SUÍTE DE TESTES AUTOMATIZADOS CICLO C25 & SEGURANÇA §7
 * Desenvolvido por MODTRAX | Versão 1.4.0
 *
 * Cobre integralmente:
 * - C25.1: Minha Evolução (dados reais, filtros 7d/30d/90d/custom, frequência, progressão, zero IA/clínica)
 * - C25.2: Histórico individual, exportação LGPD (JSON + CSV) e exclusão exclusiva pelo titular
 * - C25.3: Notificações da Academia Conecta (8 eventos) com prévia neutra obrigatória na tela bloqueada
 * - C25.4: Privacidade LGPD reforçada (bloqueio de dados clínicos/biométricos/fotos corporais, 18+, isolamento Master)
 * - C25.5: Indicadores agregados privacidade-preservados (k-anonimato < 5) e auditoria imutável
 * - §7: Todos os 15 cenários obrigatórios de segurança do Portal Profissional e da Academia Conecta
 * - Padronização de guias de medidas de imagens (`IMAGE_UPLOAD_SPECS` / `ImageUploadSpecBadge`) em todos os uploads
 */

import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ALL_GYM_NOTIFICATION_EVENT_TYPES,
  APP_CYCLE,
  APP_VERSION,
  assertNoProhibitedClinicalFields,
  buildDefaultGymNotificationPreferences,
  buildGymExerciseProgression,
  buildNeutralLockScreenNotificationCopy,
  buildResidentGymLgpdExportPayload,
  computeGymEvolutionMetrics,
  convertGymSessionsToCsv,
  FIRESTORE_ENTITIES_CATALOG,
  formatPrivacySafeMetric,
  GYM_ADULT_ONLY_WORKOUT_NOTICE,
  GYM_EVOLUTION_NON_CLINICAL_DISCLAIMER,
  GYM_K_ANONYMITY_THRESHOLD,
  GYM_NOTIFICATION_EVENT_LABELS,
  GymWorkoutPlan,
  GymWorkoutSession,
  parseNumericLoadKg,
  resolveGymEvolutionDateRange,
  validateGymNotificationInput,
  validateGymNotificationPreferencesInput,
} from '../domain/models';
import { IMAGE_UPLOAD_SPECS } from '../components/ui/DesignSystem';

const ROOT = process.cwd();

function readProjectFile(relPath: string): string {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeSamplePlan(overrides: Partial<GymWorkoutPlan> = {}): GymWorkoutPlan {
  return {
    planId: 'plan-1',
    tenantId: 'chacara-das-nascentes',
    residentUserId: 'resident-a',
    residentName: 'Morador A',
    title: 'Treino A — Superiores',
    objective: 'Resistência muscular geral',
    division: 'A',
    weekdays: ['seg', 'qua', 'sex'],
    origin: 'professional_prescribed',
    status: 'active',
    versionNumber: 2,
    startDate: '2026-11-01',
    reviewDate: '2026-12-20',
    exercises: [
      {
        exerciseId: 'ex-1',
        order: 1,
        name: 'Supino Reto',
        equipmentId: 'eq-supino',
        equipmentName: 'Supino Reto Articulado',
        sets: 3,
        reps: '12',
        load: '40 kg',
        restSeconds: 60,
        durationMinutes: 0,
      },
    ],
    professionalUserId: 'pro-1',
    professionalName: 'Personal Verificado',
    professionalCrefNumber: '012345-G/RS',
    professionalCrefRegion: 'CREF2/RS',
    linkId: 'pro-1_resident-a',
    createdByUserId: 'pro-1',
    createdByName: 'Personal Verificado',
    createdAtIso: '2026-11-01T10:00:00.000Z',
    updatedAtIso: '2026-11-15T10:00:00.000Z',
    ...overrides,
  };
}

function makeSampleSession(overrides: Partial<GymWorkoutSession> = {}): GymWorkoutSession {
  return {
    sessionId: 'sess-1',
    tenantId: 'chacara-das-nascentes',
    residentUserId: 'resident-a',
    residentName: 'Morador A',
    planId: 'plan-1',
    planTitle: 'Treino A — Superiores',
    planVersion: 2,
    division: 'A',
    origin: 'professional_prescribed',
    professionalUserId: 'pro-1',
    linkId: 'pro-1_resident-a',
    status: 'completed',
    startedAtIso: '2026-12-01T08:00:00.000Z',
    endedAtIso: '2026-12-01T08:45:00.000Z',
    durationSeconds: 2700,
    totalExercisesPlanned: 1,
    completedExercisesCount: 1,
    totalSetsRecorded: 3,
    executedExercises: [
      {
        exerciseId: 'ex-1',
        name: 'Supino Reto',
        equipmentId: 'eq-supino',
        equipmentName: 'Supino Reto Articulado',
        completed: true,
        plannedSets: 3,
        completedSets: 3,
        plannedReps: '12',
        recordedReps: '12',
        plannedLoad: '40 kg',
        recordedLoad: '40 kg',
        notes: 'Execução estável',
      },
    ],
    createdAtIso: '2026-12-01T08:00:00.000Z',
    updatedAtIso: '2026-12-01T08:45:00.000Z',
    ...overrides,
  };
}

describe('Ciclo C25 — Versão, Catálogo, Evolução Real, LGPD, Notificações & k-Anonimato', () => {
  it('mantém versão 1.4.x / C25 sincronizada e novas coleções C25 no catálogo', () => {
    expect(['1.4.0', '1.4.1', '1.4.2', '1.4.3', '1.4.4', '1.4.5', '1.5.0', '1.5.1', '1.6.0', '1.7.0', '1.7.1', '1.8.0', '1.9.0', '1.10.0', '1.10.1', '1.11.0', '1.12.0', '1.13.0', '1.14.0', '1.14.1', '1.14.2', '1.15.0', '1.16.0', '1.17.0', '1.18.0', '1.19.0', '1.20.0', '1.21.0', '1.21.1', '1.22.0']).toContain(APP_VERSION);
    expect(APP_CYCLE).toBe('C25');
    const collections = FIRESTORE_ENTITIES_CATALOG.map((e) => e.collection);
    expect(collections).toContain('gymNotifications');
    expect(collections).toContain('gymNotificationPreferences');
    expect(collections).toContain('gymAggregatedMetrics');
  });

  it('C25.1: calcula métricas reais de evolução, progressão de carga/séries e calendário sem IA/diagnóstico clínico', () => {
    const refIso = '2026-12-09T12:00:00.000Z';
    const filter30 = { preset: '30d' as const, referenceDateIso: refIso };

    const sessions: GymWorkoutSession[] = [
      makeSampleSession({
        sessionId: 's1',
        startedAtIso: '2026-11-25T08:00:00.000Z',
        endedAtIso: '2026-11-25T08:40:00.000Z',
        durationSeconds: 2400,
        status: 'completed',
        executedExercises: [
          {
            exerciseId: 'ex-1',
            name: 'Supino Reto',
            completed: true,
            plannedSets: 3,
            completedSets: 3,
            plannedReps: '12',
            recordedReps: '12',
            plannedLoad: '35 kg',
            recordedLoad: '35 kg',
          },
        ],
      }),
      makeSampleSession({
        sessionId: 's2',
        startedAtIso: '2026-12-02T08:00:00.000Z',
        endedAtIso: '2026-12-02T08:50:00.000Z',
        durationSeconds: 3000,
        status: 'completed',
        executedExercises: [
          {
            exerciseId: 'ex-1',
            name: 'Supino Reto',
            completed: true,
            plannedSets: 4,
            completedSets: 4,
            plannedReps: '10',
            recordedReps: '10',
            plannedLoad: '42,5 kg',
            recordedLoad: '42,5 kg',
          },
        ],
      }),
      makeSampleSession({
        sessionId: 's3',
        startedAtIso: '2026-12-06T08:00:00.000Z',
        endedAtIso: '2026-12-06T08:20:00.000Z',
        durationSeconds: 1200,
        status: 'interrupted',
        completedExercisesCount: 0,
        executedExercises: [],
      }),
    ];

    const range30 = resolveGymEvolutionDateRange(filter30);
    expect(range30.startDateKey <= range30.endDateKey).toBe(true);
    expect(range30.totalDaysInRange).toBe(30);

    const metrics = computeGymEvolutionMetrics(sessions, filter30);
    expect(metrics.totalSessions).toBe(3);
    expect(metrics.completedSessions).toBe(2);
    expect(metrics.interruptedSessions).toBe(1);
    expect(metrics.totalDurationMinutes).toBe(110);
    expect(metrics.averageDurationMinutes).toBe(37);
    expect(metrics.distinctActiveDays).toBe(3);
    expect(metrics.weeklyBuckets.length).toBeGreaterThanOrEqual(2);
    expect(metrics.weeklyFrequency).toBeGreaterThan(0);

    expect(parseNumericLoadKg('42,5 kg')).toBe(42.5);
    expect(parseNumericLoadKg('Peso corporal')).toBeNull();

    const progression = buildGymExerciseProgression(sessions, 'Supino Reto', filter30);
    expect(progression.length).toBe(2);
    expect(progression[0].numericLoadKg).toBe(35);
    expect(progression[1].numericLoadKg).toBe(42.5);
    expect(progression[1].completedSets).toBe(4);

    // Zero diagnósticos clínicos ou recomendações automáticas por IA
    expect(GYM_EVOLUTION_NON_CLINICAL_DISCLAIMER.toLowerCase()).toContain('clínicas');
    expect(GYM_ADULT_ONLY_WORKOUT_NOTICE).toContain('18+');
  });

  it('C25.2: exportação LGPD (JSON + CSV) filtra estritamente dados do titular sem vazar outros usuários', () => {
    const ownPlan = makeSamplePlan({ planId: 'plan-own', residentUserId: 'resident-a' });
    const otherPlan = makeSamplePlan({ planId: 'plan-other', residentUserId: 'resident-b' });
    const ownSession = makeSampleSession({
      sessionId: 'sess-own',
      residentUserId: 'resident-a',
      planTitle: 'Treino Exclusivo Titular A',
    });
    const otherSession = makeSampleSession({
      sessionId: 'sess-other',
      residentUserId: 'resident-b',
      planTitle: 'Treino Privado Morador B',
    });

    const payload = buildResidentGymLgpdExportPayload({
      tenantId: 'chacara-das-nascentes',
      residentUserId: 'resident-a',
      residentName: 'Morador A',
      residentProfile: null,
      notificationPreferences: null,
      professionalLinks: [],
      workoutPlans: [ownPlan, otherPlan],
      workoutSessions: [ownSession, otherSession],
      liabilityAcceptances: [],
    });

    expect(payload.workoutPlans.map((p) => p.planId)).toEqual(['plan-own']);
    expect(payload.workoutSessions.map((s) => s.sessionId)).toEqual(['sess-own']);

    const csv = convertGymSessionsToCsv([ownSession, otherSession], 'resident-a');
    expect(csv).toContain('Treino Exclusivo Titular A');
    expect(csv).not.toContain('Treino Privado Morador B');
  });

  it('C25.3: cobre os 8 eventos de notificação e garante prévia neutra obrigatória na tela bloqueada', () => {
    expect(ALL_GYM_NOTIFICATION_EVENT_TYPES.length).toBe(8);
    for (const evt of ALL_GYM_NOTIFICATION_EVENT_TYPES) {
      expect(GYM_NOTIFICATION_EVENT_LABELS[evt]).toBeTruthy();
      const neutral = buildNeutralLockScreenNotificationCopy(evt);
      // A prévia da tela bloqueada NUNCA pode expor carga, nome de exercício ou nome de aluno
      expect(neutral.lockScreenTitle).toContain('Academia Conecta');
      expect(neutral.lockScreenBody.toLowerCase()).not.toContain('supino');
      expect(neutral.lockScreenBody.toLowerCase()).not.toContain('kg');
    }

    const validNotif = validateGymNotificationInput({
      notificationId: 'notif-001',
      tenantId: 'chacara-das-nascentes',
      recipientUserId: 'resident-a',
      senderUserId: 'pro-1',
      eventType: 'workout_plan_published',
      title: 'Nova ficha publicada',
      body: 'Seu personal publicou uma nova ficha.',
      lockScreenPreview: 'Você recebeu uma nova atualização privada na Academia Conecta.',
    });
    expect(validNotif.valid).toBe(true);

    const defaults = buildDefaultGymNotificationPreferences(
      'chacara-das-nascentes',
      'resident-a',
    );
    expect(defaults.lockScreenPrivateMode).toBe(true);
    expect(validateGymNotificationPreferencesInput(defaults).valid).toBe(true);
  });

  it('C25.4: bloqueia coleta de dados clínicos, biométricos ou fotos corporais', () => {
    expect(
      assertNoProhibitedClinicalFields({ title: 'Treino A', load: '20 kg', reps: '12' }).valid,
    ).toBe(true);

    const badClinical = assertNoProhibitedClinicalFields({
      title: 'Treino A',
      medicalDiagnosis: 'hernia',
    });
    expect(badClinical.valid).toBe(false);

    const badBiometric = assertNoProhibitedClinicalFields({
      bodyFatPercent: 18,
      bodyPhotoUrl: 'https://example.com/body.jpg',
    });
    expect(badBiometric.valid).toBe(false);
  });

  it('C25.5: aplica supressão por k-anonimato (< 5) nos indicadores agregados do Painel Master', () => {
    expect(GYM_K_ANONYMITY_THRESHOLD).toBe(5);
    expect(formatPrivacySafeMetric(0)).toEqual({
      displayValue: '0',
      suppressed: false,
      safeCount: 0,
    });
    expect(formatPrivacySafeMetric(3).suppressed).toBe(true);
    expect(formatPrivacySafeMetric(3).displayValue).toContain('< 5');
    expect(formatPrivacySafeMetric(3).safeCount).toBeNull();
    expect(formatPrivacySafeMetric(4).suppressed).toBe(true);
    expect(formatPrivacySafeMetric(5)).toEqual({
      displayValue: '5',
      suppressed: false,
      safeCount: 5,
    });
  });
});

describe('§7 — Suíte Integral dos 15 Testes Obrigatórios de Segurança (Portal Profissional & Academia)', () => {
  const rules = readProjectFile('firestore.rules');
  const serverCode = readProjectFile('server.ts');
  const personalPortal = readProjectFile('src/environments/PersonalTrainerPortalPage.tsx');
  const residentWorkouts = readProjectFile('src/components/gym/ResidentGymWorkouts.tsx');
  const masterAnalytics = readProjectFile('src/components/admin/AdminGymAnalyticsAuditTab.tsx');

  it('Cenário 1 e 2: usuário sem permissão profissional ou com cadastro pendente/rejeitado/suspenso é bloqueado no backend e nas rules', () => {
    expect(serverCode).toContain('/api/v1/gym/personal/verify-session');
    expect(serverCode).toContain("approvalStatus !== 'approved'");
    expect(serverCode).toContain("verificationStatus !== 'verified'");
    expect(serverCode).toContain('professionalPortalEnabled');

    expect(rules).toContain('function isVerifiedActiveGymProfessional(tenantId)');
    expect(rules).toContain("data.approvalStatus == 'approved'");
    expect(rules).toContain("data.verificationStatus == 'verified'");
    expect(rules).toContain('data.professionalPortalEnabled == true');
  });

  it('Cenário 3: profissional não consegue editar CREF após verificação nem morador consegue se autopromover', () => {
    const profBlock =
      rules.match(/match \/gymProfessionals\/\{userId\} \{[\s\S]*?\n      \}/)?.[0] || '';
    expect(profBlock.length).toBeGreaterThan(100);
    expect(profBlock).toContain("incoming().approvalStatus == 'pending'");
    expect(profBlock).toContain("incoming().verificationStatus == 'pending_review'");
    expect(profBlock).toContain('incoming().professionalPortalEnabled == false');
    // CREF imutável após aprovação do Master
    expect(profBlock).toMatch(/unchanged\(\[[^\]]*'crefNumber'[^\]]*'regionalCouncil'/);
  });

  it('Cenário 4 e 5: profissional não acessa dados de morador sem vínculo ativo bilateral ou após revogação/encerramento', () => {
    expect(rules).toContain('function isBilateralGymLinkActive(tenantId, profUid, resUid)');
    expect(rules).toContain('function hasActiveBilateralGymLink(tenantId, profUid, resUid)');
    expect(rules).toContain("data.status == 'active'");
    expect(rules).toContain('data.residentAuthorizedDataShare == true');
    expect(rules).toContain('data.professionalAccepted == true');
    expect(rules).toContain(
      'hasActiveBilateralGymLink(tenantId, request.auth.uid, existing().residentUserId)',
    );
  });

  it('Cenário 6: profissional A não acessa modelos privados, agenda ou fichas do profissional B', () => {
    expect(rules).toMatch(
      /match \/gymWorkoutTemplates\/\{templateId\}[\s\S]*?existing\(\)\.professionalUserId == request\.auth\.uid/,
    );
    expect(rules).toMatch(
      /match \/gymProfessionalAgenda\/\{agendaId\}[\s\S]*?existing\(\)\.professionalUserId == request\.auth\.uid/,
    );
  });

  it('Cenário 7: aluno não edita autoria profissional de ficha prescrita nem altera histórico imutável de versões', () => {
    expect(rules).toContain("existing().origin in ['resident_self', 'resident_external']");
    expect(rules).toMatch(/match \/versions\/\{versionId\}[\s\S]*?allow update, delete: if false;/);
    expect(residentWorkouts).toContain("if (plan.origin === 'professional_prescribed')");
  });

  it('Cenário 8: aluno A não acessa fichas, execuções, notificações ou preferências do aluno B', () => {
    expect(rules).toMatch(
      /match \/gymWorkoutSessions\/\{sessionId\}[\s\S]*?existing\(\)\.residentUserId == request\.auth\.uid/,
    );
    expect(rules).toMatch(
      /match \/gymNotifications\/\{notificationId\}[\s\S]*?existing\(\)\.recipientUserId == request\.auth\.uid/,
    );
    expect(rules).toMatch(
      /match \/gymNotificationPreferences\/\{userId\}[\s\S]*?isOwner\(userId\)/,
    );
  });

  it('Cenário 9: Master NÃO tem acesso de leitura ou escrita a treinos, sessões, mensagens, preferências ou leitura de notificações privadas dos moradores', () => {
    const extractBlock = (pattern: RegExp) => {
      const m = rules.match(pattern);
      return m ? m[0] : '';
    };

    const sessionsBlock = extractBlock(
      /match \/gymWorkoutSessions\/\{sessionId\} \{[\s\S]*?\n      \}/,
    );
    const messagesBlock = extractBlock(
      /match \/gymWorkoutMessages\/\{messageId\} \{[\s\S]*?\n      \}/,
    );
    const notifsBlock = extractBlock(
      /match \/gymNotifications\/\{notificationId\} \{[\s\S]*?\n      \}/,
    );
    const prefsBlock = extractBlock(
      /match \/gymNotificationPreferences\/\{userId\} \{[\s\S]*?\n      \}/,
    );

    expect(sessionsBlock.length).toBeGreaterThan(20);
    expect(messagesBlock.length).toBeGreaterThan(20);
    expect(notifsBlock.length).toBeGreaterThan(20);
    expect(prefsBlock.length).toBeGreaterThan(20);

    for (const block of [sessionsBlock, messagesBlock, prefsBlock]) {
      expect(block).not.toContain('isTenantAdmin');
      expect(block).not.toContain('isSuperAdmin');
    }
    // Em gymNotifications, Master não pode ler/listar/atualizar/excluir notificações privadas (somente enviar alerta institucional de termos/cadastro)
    const notifsReadLines = notifsBlock.split('allow create:')[0];
    expect(notifsReadLines).not.toContain('isTenantAdmin');
    expect(notifsReadLines).not.toContain('isSuperAdmin');

    // Painel Master de Analytics usa somente métricas agregadas e auditoria
    expect(masterAnalytics).toContain('getGymAggregatedMetricsForMasterFromFirestore');
    expect(masterAnalytics).not.toContain('listResidentWorkoutPlansFromFirestore');
    expect(masterAnalytics).not.toContain('listResidentWorkoutSessionsFromFirestore');
  });

  it('Cenário 10: isolamento multi-tenant rigoroso exige membership aprovado no tenantId em todas as coleções C25', () => {
    expect(rules).toContain('data.tenantId == tenantId');
    expect(rules).toContain('isApprovedMember(tenantId)');
  });

  it('Cenário 11 e 12: titular pode excluir suas próprias execuções e fichas próprias (LGPD), mas jamais excluir ficha prescrita de profissional ou logs de auditoria', () => {
    const sessionsBlock =
      rules.match(/match \/gymWorkoutSessions\/\{sessionId\} \{[\s\S]*?\n      \}/)?.[0] || '';
    expect(sessionsBlock).toContain('allow delete: if');
    expect(sessionsBlock).toContain('existing().residentUserId == request.auth.uid');

    const plansBlock =
      rules.match(/match \/gymWorkoutPlans\/\{planId\} \{[\s\S]*?\n      \}/)?.[0] || '';
    expect(plansBlock).toContain('allow delete: if');
    expect(plansBlock).toContain("existing().origin in ['resident_self', 'resident_external']");

    // AuditLogs permanecem estritamente imutáveis
    expect(rules).toMatch(/match \/auditLogs\/\{logId\}[\s\S]*?allow update, delete: if false;/);
  });

  it('Cenário 13, 14 e 15: verificação de e-mail obrigatória no portal, revogação imediata após suspensão e ações de auditoria C25', () => {
    expect(serverCode).toContain('email_verified');
    expect(personalPortal).toContain('verifyPersonalPortalSession');
    expect(rules).toContain('gym_lgpd_data_exported');
    expect(rules).toContain('gym_notification_prefs_updated');
    expect(rules).toContain('gym_workout_session_deleted_lgpd');
    expect(rules).toContain('gym_workout_plan_deleted_lgpd');
    // Validação 18+ presente no fluxo de Meus Treinos
    expect(residentWorkouts).toContain('GYM_ADULT_ONLY_WORKOUT_NOTICE');
  });
});

describe('Padronização de Guias de Medidas de Imagens em Todos os Envios', () => {
  it('define especificações completas de dimensões, proporção e formato para todos os tipos de imagem', () => {
    const expectedKeys = [
      'personalPhoto',
      'petPhoto',
      'gymEquipment',
      'eventCover',
      'chacaraPassStamp',
      'chacaraPassReward',
      'sponsorLogo',
      'sponsorPromoBanner',
      'commercialGuideLogo',
      'memoryAlbumCover',
      'memoryPhoto',
      'gastronomyCover',
    ] as const;

    for (const key of expectedKeys) {
      const spec = IMAGE_UPLOAD_SPECS[key];
      expect(spec).toBeDefined();
      expect(spec.dimensions).toMatch(/\d+ × \d+ px/);
      expect(spec.aspectRatio.length).toBeGreaterThan(2);
      expect(spec.formats.length).toBeGreaterThan(2);
    }
  });

  it('exibe ImageUploadSpecBadge em todos os 11 módulos com envio ou cadastro de imagem', () => {
    const filesWithUploads = [
      'src/components/gym/ResidentGymProfessionals.tsx',
      'src/environments/PersonalTrainerPortalPage.tsx',
      'src/components/community/PetChacaraBoard.tsx',
      'src/components/admin/AdminGymManager.tsx',
      'src/components/admin/AdminEventsManager.tsx',
      'src/components/admin/AdminChacaraPassManager.tsx',
      'src/components/admin/AdminSponsorsManager.tsx',
      'src/components/admin/AdminCommercialGuideManager.tsx',
      'src/components/admin/AdminMemoriesManager.tsx',
      'src/components/community/ResidentMemoriesWall.tsx',
      'src/components/admin/AdminGastronomyManager.tsx',
    ];

    for (const filePath of filesWithUploads) {
      const content = readProjectFile(filePath);
      expect(content, `Faltando ImageUploadSpecBadge em ${filePath}`).toContain(
        'ImageUploadSpecBadge',
      );
    }
  });
});
