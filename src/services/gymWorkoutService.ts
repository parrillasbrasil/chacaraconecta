/**
 * CHÁCARA CONECTA — SERVIÇO DE FICHAS DE TREINO VERSIONADAS, EXECUÇÃO GUIADA,
 * BIBLIOTECA DE MODELOS, AGENDA PRIVADA, COMUNICAÇÃO E TERMOS (CICLO C24)
 * Desenvolvido por MODTRAX | Versão 1.3.0
 *
 * Persistência real no Cloud Firestore com isolamento multi-tenant rigoroso:
 * - `/tenants/{tenantId}/gymWorkoutPlans/{planId}`
 * - `/tenants/{tenantId}/gymWorkoutPlans/{planId}/versions/{versionId}` (imutável)
 * - `/tenants/{tenantId}/gymWorkoutTemplates/{templateId}` (estritamente privado do profissional)
 * - `/tenants/{tenantId}/gymWorkoutSessions/{sessionId}` (associado a planId e planVersion)
 * - `/tenants/{tenantId}/gymProfessionalAgenda/{agendaId}` (privado do profissional + leitura opcional do aluno quando notificado)
 * - `/tenants/{tenantId}/gymWorkoutMessages/{messageId}` (privado entre as partes vinculadas)
 * - `/tenants/{tenantId}/gymLiabilityAcceptances/{acceptanceId}` (imutável com hash verificável)
 *
 * Zero IA prescritiva: nenhuma recomendação automática de exercícios, cargas, séries, repetições ou intervalos.
 */

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  computeVerifiableTermHash,
  GymAgendaItemStatus,
  GymAgendaItemType,
  GymLiabilityAcceptance,
  GymLiabilityTermType,
  GymProfessionalAgendaItem,
  GymVideoSourceType,
  GymWeekday,
  GymWorkoutDivision,
  GymWorkoutExerciseExecutionRecord,
  GymWorkoutExerciseItem,
  GymWorkoutMessage,
  GymWorkoutMessageCategory,
  GymWorkoutMessageSenderRole,
  GymWorkoutMessageStatus,
  GymWorkoutOrigin,
  GymWorkoutPlan,
  GymWorkoutPlanStatus,
  GymWorkoutPlanVersion,
  GymWorkoutSession,
  GymWorkoutSessionStatus,
  GymWorkoutTemplate,
  InterruptedWorkoutSessionLocalDraft,
  validateGymLiabilityAcceptanceInput,
  validateGymProfessionalAgendaItemInput,
  validateGymWorkoutMessageInput,
  validateGymWorkoutPlanInput,
  validateGymWorkoutTemplateInput,
} from '../domain/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  recordGymAggregatedEventInFirestore,
  trySendGymNotificationInFirestore,
} from './gymEvolutionService';

function toIsoString(val: unknown): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'string') return val;
  if (typeof val === 'object' && val !== null && 'toDate' in val) {
    const fn = (val as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') {
      try {
        return fn().toISOString();
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

const VALID_WEEKDAYS: GymWeekday[] = ['seg', 'ter', 'qua', 'qui', 'sex', 'sab', 'dom'];

function sanitizeExercises(raw: unknown): GymWorkoutExerciseItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 40)
    .map((item, idx) => {
      const obj = (item || {}) as Record<string, unknown>;
      const rawSource = String(obj.equipmentVideoSourceType || 'none');
      const equipmentVideoSourceType: GymVideoSourceType =
        rawSource === 'youtube' || rawSource === 'vimeo' || rawSource === 'https_url'
          ? rawSource
          : 'none';

      const clean: GymWorkoutExerciseItem = {
        exerciseId: String(obj.exerciseId || `ex-${idx + 1}`).slice(0, 80),
        order: Number.isFinite(Number(obj.order))
          ? Math.max(1, Math.min(40, Math.trunc(Number(obj.order))))
          : idx + 1,
        name: String(obj.name || '').trim().slice(0, 140),
        sets: Number.isFinite(Number(obj.sets))
          ? Math.max(1, Math.min(30, Math.trunc(Number(obj.sets))))
          : 3,
        reps: String(obj.reps || '10').trim().slice(0, 60),
        load: String(obj.load || '').trim().slice(0, 60),
        restSeconds: Number.isFinite(Number(obj.restSeconds))
          ? Math.max(0, Math.min(1800, Math.trunc(Number(obj.restSeconds))))
          : 60,
        durationMinutes: Number.isFinite(Number(obj.durationMinutes))
          ? Math.max(0, Math.min(300, Math.trunc(Number(obj.durationMinutes))))
          : 0,
        notes: String(obj.notes || '').trim().slice(0, 600),
      };
      if (obj.equipmentId && String(obj.equipmentId).trim()) {
        clean.equipmentId = String(obj.equipmentId).trim().slice(0, 128);
      }
      if (obj.equipmentName && String(obj.equipmentName).trim()) {
        clean.equipmentName = String(obj.equipmentName).trim().slice(0, 140);
      }
      if (obj.equipmentVideoUrl && String(obj.equipmentVideoUrl).trim()) {
        clean.equipmentVideoUrl = String(obj.equipmentVideoUrl).trim().slice(0, 600);
        clean.equipmentVideoSourceType = equipmentVideoSourceType;
      }
      return clean;
    })
    .filter((ex) => ex.name.length >= 2);
}

function serializeExercisesForFirestore(exercises: GymWorkoutExerciseItem[]): Record<string, unknown>[] {
  return exercises.slice(0, 40).map((ex, idx) => ({
    exerciseId: (ex.exerciseId || `ex-${idx + 1}`).trim().slice(0, 80),
    order: Math.max(1, Math.min(40, Math.trunc(ex.order || idx + 1))),
    name: ex.name.trim().slice(0, 140),
    ...(ex.equipmentId ? { equipmentId: ex.equipmentId.trim().slice(0, 128) } : {}),
    ...(ex.equipmentName ? { equipmentName: ex.equipmentName.trim().slice(0, 140) } : {}),
    ...(ex.equipmentVideoUrl ? { equipmentVideoUrl: ex.equipmentVideoUrl.trim().slice(0, 600) } : {}),
    ...(ex.equipmentVideoSourceType ? { equipmentVideoSourceType: ex.equipmentVideoSourceType } : {}),
    sets: Math.max(1, Math.min(30, Math.trunc(ex.sets || 1))),
    reps: ex.reps.trim().slice(0, 60),
    load: (ex.load || '').trim().slice(0, 60),
    restSeconds: Math.max(0, Math.min(1800, Math.trunc(ex.restSeconds ?? 60))),
    durationMinutes: Math.max(0, Math.min(300, Math.trunc(ex.durationMinutes ?? 0))),
    notes: (ex.notes || '').trim().slice(0, 600),
  }));
}

export function mapGymWorkoutPlanDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymWorkoutPlan {
  const rawDivision = String(data.division || 'A');
  const division: GymWorkoutDivision =
    rawDivision === 'A' ||
    rawDivision === 'B' ||
    rawDivision === 'C' ||
    rawDivision === 'D' ||
    rawDivision === 'custom'
      ? rawDivision
      : 'A';

  const rawOrigin = String(data.origin || 'resident_self');
  const origin: GymWorkoutOrigin =
    rawOrigin === 'resident_self' ||
    rawOrigin === 'resident_external' ||
    rawOrigin === 'professional_prescribed'
      ? rawOrigin
      : 'resident_self';

  const rawStatus = String(data.status || 'active');
  const status: GymWorkoutPlanStatus =
    rawStatus === 'active' || rawStatus === 'scheduled' || rawStatus === 'archived'
      ? rawStatus
      : 'active';

  const weekdays: GymWeekday[] = Array.isArray(data.weekdays)
    ? data.weekdays
        .map((w) => String(w) as GymWeekday)
        .filter((w): w is GymWeekday => VALID_WEEKDAYS.includes(w))
    : [];

  return {
    planId: String(data.planId || docId),
    tenantId: String(data.tenantId || tenantId),
    residentUserId: String(data.residentUserId || ''),
    residentName: String(data.residentName || ''),
    residentUnitLabel: data.residentUnitLabel ? String(data.residentUnitLabel) : undefined,
    title: String(data.title || ''),
    objective: String(data.objective || ''),
    division,
    customDivisionLabel: data.customDivisionLabel ? String(data.customDivisionLabel) : undefined,
    weekdays,
    origin,
    status,
    versionNumber: Number.isFinite(Number(data.versionNumber))
      ? Math.max(1, Math.trunc(Number(data.versionNumber)))
      : 1,
    startDate: data.startDate ? String(data.startDate) : undefined,
    reviewDate: data.reviewDate ? String(data.reviewDate) : undefined,
    effectiveFrom: data.effectiveFrom ? String(data.effectiveFrom) : undefined,
    generalNotes: data.generalNotes ? String(data.generalNotes) : undefined,
    externalProfessionalDeclaration: data.externalProfessionalDeclaration
      ? String(data.externalProfessionalDeclaration)
      : undefined,
    linkId: data.linkId ? String(data.linkId) : undefined,
    professionalUserId: data.professionalUserId ? String(data.professionalUserId) : undefined,
    professionalName: data.professionalName ? String(data.professionalName) : undefined,
    professionalCrefNumber: data.professionalCrefNumber
      ? String(data.professionalCrefNumber)
      : undefined,
    professionalCrefRegion: data.professionalCrefRegion
      ? String(data.professionalCrefRegion)
      : undefined,
    adaptedFromPlanId: data.adaptedFromPlanId ? String(data.adaptedFromPlanId) : undefined,
    adaptedFromVersion: Number.isFinite(Number(data.adaptedFromVersion))
      ? Math.trunc(Number(data.adaptedFromVersion))
      : undefined,
    adaptedFromProfessionalName: data.adaptedFromProfessionalName
      ? String(data.adaptedFromProfessionalName)
      : undefined,
    exercises: sanitizeExercises(data.exercises),
    publishedAtIso: data.publishedAtIso ? String(data.publishedAtIso) : undefined,
    createdByUserId: String(data.createdByUserId || ''),
    createdByName: String(data.createdByName || ''),
    createdAtIso: toIsoString(data.createdAt),
    updatedAtIso: toIsoString(data.updatedAt),
  };
}

export function mapGymWorkoutPlanVersionDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymWorkoutPlanVersion {
  const rawDivision = String(data.division || 'A');
  const division: GymWorkoutDivision =
    rawDivision === 'A' ||
    rawDivision === 'B' ||
    rawDivision === 'C' ||
    rawDivision === 'D' ||
    rawDivision === 'custom'
      ? rawDivision
      : 'A';

  const rawOrigin = String(data.origin || 'resident_self');
  const origin: GymWorkoutOrigin =
    rawOrigin === 'resident_self' ||
    rawOrigin === 'resident_external' ||
    rawOrigin === 'professional_prescribed'
      ? rawOrigin
      : 'resident_self';

  const weekdays: GymWeekday[] = Array.isArray(data.weekdays)
    ? data.weekdays
        .map((w) => String(w) as GymWeekday)
        .filter((w): w is GymWeekday => VALID_WEEKDAYS.includes(w))
    : [];

  return {
    versionId: String(data.versionId || docId),
    planId: String(data.planId || ''),
    tenantId: String(data.tenantId || tenantId),
    residentUserId: String(data.residentUserId || ''),
    professionalUserId: data.professionalUserId ? String(data.professionalUserId) : undefined,
    professionalName: data.professionalName ? String(data.professionalName) : undefined,
    professionalCrefNumber: data.professionalCrefNumber
      ? String(data.professionalCrefNumber)
      : undefined,
    professionalCrefRegion: data.professionalCrefRegion
      ? String(data.professionalCrefRegion)
      : undefined,
    versionNumber: Number.isFinite(Number(data.versionNumber))
      ? Math.max(1, Math.trunc(Number(data.versionNumber)))
      : 1,
    origin,
    title: String(data.title || ''),
    objective: String(data.objective || ''),
    division,
    weekdays,
    startDate: data.startDate ? String(data.startDate) : undefined,
    reviewDate: data.reviewDate ? String(data.reviewDate) : undefined,
    generalNotes: data.generalNotes ? String(data.generalNotes) : undefined,
    exercises: sanitizeExercises(data.exercises),
    changeSummary: String(data.changeSummary || ''),
    createdByUserId: String(data.createdByUserId || ''),
    createdByName: String(data.createdByName || ''),
    createdAtIso: toIsoString(data.createdAt),
  };
}

export function mapGymWorkoutTemplateDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymWorkoutTemplate {
  const rawDivision = String(data.division || 'A');
  const division: GymWorkoutDivision =
    rawDivision === 'A' ||
    rawDivision === 'B' ||
    rawDivision === 'C' ||
    rawDivision === 'D' ||
    rawDivision === 'custom'
      ? rawDivision
      : 'A';

  const weekdays: GymWeekday[] = Array.isArray(data.weekdays)
    ? data.weekdays
        .map((w) => String(w) as GymWeekday)
        .filter((w): w is GymWeekday => VALID_WEEKDAYS.includes(w))
    : [];

  return {
    templateId: String(data.templateId || docId),
    tenantId: String(data.tenantId || tenantId),
    professionalUserId: String(data.professionalUserId || ''),
    title: String(data.title || ''),
    category: String(data.category || 'Geral'),
    objective: String(data.objective || ''),
    division,
    weekdays,
    generalNotes: data.generalNotes ? String(data.generalNotes) : undefined,
    exercises: sanitizeExercises(data.exercises),
    createdAtIso: toIsoString(data.createdAt),
    updatedAtIso: toIsoString(data.updatedAt),
  };
}

export function mapGymWorkoutSessionDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymWorkoutSession {
  const rawStatus = String(data.status || 'in_progress');
  const status: GymWorkoutSessionStatus =
    rawStatus === 'in_progress' ||
    rawStatus === 'paused' ||
    rawStatus === 'completed' ||
    rawStatus === 'interrupted'
      ? rawStatus
      : 'in_progress';

  const rawDivision = String(data.division || 'A');
  const division: GymWorkoutDivision =
    rawDivision === 'A' ||
    rawDivision === 'B' ||
    rawDivision === 'C' ||
    rawDivision === 'D' ||
    rawDivision === 'custom'
      ? rawDivision
      : 'A';

  const rawOrigin = String(data.origin || 'resident_self');
  const origin: GymWorkoutOrigin =
    rawOrigin === 'resident_self' ||
    rawOrigin === 'resident_external' ||
    rawOrigin === 'professional_prescribed'
      ? rawOrigin
      : 'resident_self';

  const executedExercises: GymWorkoutExerciseExecutionRecord[] = Array.isArray(data.executedExercises)
    ? data.executedExercises.slice(0, 40).map((item) => {
        const obj = (item || {}) as Record<string, unknown>;
        return {
          exerciseId: String(obj.exerciseId || ''),
          name: String(obj.name || ''),
          equipmentId: obj.equipmentId ? String(obj.equipmentId) : undefined,
          equipmentName: obj.equipmentName ? String(obj.equipmentName) : undefined,
          completed: Boolean(obj.completed),
          plannedSets: Number.isFinite(Number(obj.plannedSets))
            ? Math.max(1, Math.trunc(Number(obj.plannedSets)))
            : 3,
          completedSets: Number.isFinite(Number(obj.completedSets))
            ? Math.max(0, Math.trunc(Number(obj.completedSets)))
            : 0,
          plannedReps: String(obj.plannedReps || ''),
          recordedReps: String(obj.recordedReps || ''),
          plannedLoad: String(obj.plannedLoad || ''),
          recordedLoad: String(obj.recordedLoad || ''),
          notes: obj.notes ? String(obj.notes) : undefined,
        };
      })
    : [];

  return {
    sessionId: String(data.sessionId || docId),
    tenantId: String(data.tenantId || tenantId),
    residentUserId: String(data.residentUserId || ''),
    residentName: String(data.residentName || ''),
    planId: String(data.planId || ''),
    planTitle: String(data.planTitle || ''),
    planVersion: Number.isFinite(Number(data.planVersion))
      ? Math.max(1, Math.trunc(Number(data.planVersion)))
      : 1,
    division,
    origin,
    linkId: data.linkId ? String(data.linkId) : undefined,
    professionalUserId: data.professionalUserId ? String(data.professionalUserId) : undefined,
    status,
    startedAtIso: String(data.startedAtIso || ''),
    endedAtIso: data.endedAtIso ? String(data.endedAtIso) : undefined,
    durationSeconds: Number.isFinite(Number(data.durationSeconds))
      ? Math.max(0, Math.trunc(Number(data.durationSeconds)))
      : 0,
    totalExercisesPlanned: Number.isFinite(Number(data.totalExercisesPlanned))
      ? Math.max(1, Math.trunc(Number(data.totalExercisesPlanned)))
      : 1,
    completedExercisesCount: Number.isFinite(Number(data.completedExercisesCount))
      ? Math.max(0, Math.trunc(Number(data.completedExercisesCount)))
      : 0,
    totalSetsRecorded: Number.isFinite(Number(data.totalSetsRecorded))
      ? Math.max(0, Math.trunc(Number(data.totalSetsRecorded)))
      : 0,
    executedExercises,
    residentNotes: data.residentNotes ? String(data.residentNotes) : undefined,
    createdAtIso: toIsoString(data.createdAt),
    updatedAtIso: toIsoString(data.updatedAt),
  };
}

export function mapGymProfessionalAgendaItemDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymProfessionalAgendaItem {
  const rawType = String(data.itemType || 'atendimento');
  const itemType: GymAgendaItemType =
    rawType === 'atendimento' ||
    rawType === 'revisao_treino' ||
    rawType === 'atualizacao_ficha' ||
    rawType === 'acompanhamento_presencial' ||
    rawType === 'lembrete'
      ? rawType
      : 'atendimento';

  const rawStatus = String(data.status || 'scheduled');
  const status: GymAgendaItemStatus =
    rawStatus === 'scheduled' || rawStatus === 'completed' || rawStatus === 'cancelled'
      ? rawStatus
      : 'scheduled';

  return {
    agendaId: String(data.agendaId || docId),
    tenantId: String(data.tenantId || tenantId),
    professionalUserId: String(data.professionalUserId || ''),
    professionalName: String(data.professionalName || ''),
    residentUserId: data.residentUserId ? String(data.residentUserId) : undefined,
    residentName: data.residentName ? String(data.residentName) : undefined,
    linkId: data.linkId ? String(data.linkId) : undefined,
    planId: data.planId ? String(data.planId) : undefined,
    itemType,
    title: String(data.title || ''),
    scheduledDate: String(data.scheduledDate || ''),
    scheduledTime: data.scheduledTime ? String(data.scheduledTime) : undefined,
    notes: data.notes ? String(data.notes) : undefined,
    notifyResident: Boolean(data.notifyResident),
    status,
    createdAtIso: toIsoString(data.createdAt),
    updatedAtIso: toIsoString(data.updatedAt),
  };
}

export function mapGymWorkoutMessageDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymWorkoutMessage {
  const rawRole = String(data.senderRole || 'resident');
  const senderRole: GymWorkoutMessageSenderRole =
    rawRole === 'professional' ? 'professional' : 'resident';

  const rawCat = String(data.category || 'duvida_exercicio');
  const category: GymWorkoutMessageCategory =
    rawCat === 'duvida_exercicio' ||
    rawCat === 'observacao_execucao' ||
    rawCat === 'solicitar_revisao' ||
    rawCat === 'solicitar_substituicao' ||
    rawCat === 'relatar_dificuldade' ||
    rawCat === 'resposta_profissional'
      ? rawCat
      : 'duvida_exercicio';

  const rawStatus = String(data.status || 'open');
  const status: GymWorkoutMessageStatus = rawStatus === 'resolved' ? 'resolved' : 'open';

  return {
    messageId: String(data.messageId || docId),
    tenantId: String(data.tenantId || tenantId),
    planId: String(data.planId || ''),
    planTitle: String(data.planTitle || ''),
    planVersion: Number.isFinite(Number(data.planVersion))
      ? Math.max(1, Math.trunc(Number(data.planVersion)))
      : 1,
    linkId: String(data.linkId || ''),
    residentUserId: String(data.residentUserId || ''),
    residentName: String(data.residentName || ''),
    professionalUserId: String(data.professionalUserId || ''),
    professionalName: String(data.professionalName || ''),
    senderUserId: String(data.senderUserId || ''),
    senderRole,
    senderName: String(data.senderName || ''),
    category,
    exerciseName: data.exerciseName ? String(data.exerciseName) : undefined,
    messageText: String(data.messageText || ''),
    status,
    createdAtIso: toIsoString(data.createdAt),
    updatedAtIso: toIsoString(data.updatedAt),
  };
}

export function mapGymLiabilityAcceptanceDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymLiabilityAcceptance {
  const rawType = String(data.termType || 'workout_practice');
  const termType: GymLiabilityTermType =
    rawType === 'workout_practice' ||
    rawType === 'personal_adapted_copy' ||
    rawType === 'professional_prescription' ||
    rawType === 'data_sharing'
      ? rawType
      : 'workout_practice';

  return {
    acceptanceId: String(data.acceptanceId || docId),
    tenantId: String(data.tenantId || tenantId),
    userId: String(data.userId || ''),
    userDisplayName: String(data.userDisplayName || ''),
    termType,
    termVersion: String(data.termVersion || 'v1.0-c24'),
    termHash: String(data.termHash || ''),
    modality: String(data.modality || ''),
    acceptedCheckbox: Boolean(data.acceptedCheckbox),
    acceptedAtIso: String(data.acceptedAtIso || ''),
    createdAtIso: toIsoString(data.createdAt),
  };
}

async function recordGymWorkoutAuditLog(
  tenantId: string,
  action: string,
  summary: string,
  targetId?: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const logId = `gym-c24-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    const ref = doc(db, 'tenants', tenantId, 'auditLogs', logId);
    await setDoc(ref, {
      logId,
      tenantId,
      module: 'gym',
      action: action.slice(0, 80),
      summary: summary.slice(0, 500),
      ...(targetId ? { targetId: targetId.slice(0, 128) } : {}),
      actorUserId: user.uid,
      actorDisplayName: (user.displayName || user.email || 'Usuário Academia').slice(0, 120),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Auditoria secundária não-bloqueante
  }
}

// ============================================================================
// 1. FICHAS DE TREINO E VERSIONAMENTO IMUTÁVEL
// ============================================================================

export async function listResidentWorkoutPlansFromFirestore(
  tenantId: string,
  residentUserId: string,
): Promise<GymWorkoutPlan[]> {
  const path = `tenants/${tenantId}/gymWorkoutPlans`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('residentUserId', '==', residentUserId),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapGymWorkoutPlanDoc(d.id, tenantId, d.data()))
      .sort((a, b) => (b.updatedAtIso || '').localeCompare(a.updatedAtIso || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listProfessionalWorkoutPlansFromFirestore(
  tenantId: string,
  professionalUserId: string,
): Promise<GymWorkoutPlan[]> {
  const path = `tenants/${tenantId}/gymWorkoutPlans`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('professionalUserId', '==', professionalUserId),
      limit(150),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapGymWorkoutPlanDoc(d.id, tenantId, d.data()))
      .sort((a, b) => (b.updatedAtIso || '').localeCompare(a.updatedAtIso || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listWorkoutPlanVersionsFromFirestore(
  tenantId: string,
  planId: string,
): Promise<GymWorkoutPlanVersion[]> {
  const path = `tenants/${tenantId}/gymWorkoutPlans/${planId}/versions`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapGymWorkoutPlanVersionDoc(d.id, tenantId, d.data()))
      .sort((a, b) => b.versionNumber - a.versionNumber);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export interface CreateGymWorkoutPlanInput {
  tenantId: string;
  residentUserId: string;
  residentName: string;
  residentUnitLabel?: string;
  title: string;
  objective: string;
  division: GymWorkoutDivision;
  customDivisionLabel?: string;
  weekdays: GymWeekday[];
  origin: GymWorkoutOrigin;
  status: GymWorkoutPlanStatus;
  startDate?: string;
  reviewDate?: string;
  effectiveFrom?: string;
  generalNotes?: string;
  externalProfessionalDeclaration?: string;
  linkId?: string;
  professionalUserId?: string;
  professionalName?: string;
  professionalCrefNumber?: string;
  professionalCrefRegion?: string;
  exercises: GymWorkoutExerciseItem[];
  changeSummary?: string;
}

export async function createGymWorkoutPlanInFirestore(
  input: CreateGymWorkoutPlanInput,
): Promise<GymWorkoutPlan> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para criar ficha de treino.');
  }

  const validation = validateGymWorkoutPlanInput({
    title: input.title,
    objective: input.objective,
    division: input.division,
    weekdays: input.weekdays,
    origin: input.origin,
    status: input.status,
    exercises: input.exercises,
    externalProfessionalDeclaration: input.externalProfessionalDeclaration,
    linkId: input.linkId,
    professionalUserId: input.professionalUserId,
    professionalName: input.professionalName,
    professionalCrefNumber: input.professionalCrefNumber,
    professionalCrefRegion: input.professionalCrefRegion,
  });
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  if (input.origin === 'professional_prescribed' && user.uid !== input.professionalUserId) {
    throw new Error('Somente o próprio Personal Trainer habilitado pode publicar prescrição profissional.');
  }
  if (input.origin !== 'professional_prescribed' && user.uid !== input.residentUserId) {
    throw new Error('Fichas pessoais só podem ser criadas pelo próprio morador titular.');
  }

  const planId = `plan-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const versionId = 'v1';
  const nowIso = new Date().toISOString();
  const createdByName = (user.displayName || user.email || input.residentName).trim().slice(0, 140);
  const serializedExercises = serializeExercisesForFirestore(input.exercises);

  const planPayload: Record<string, unknown> = {
    planId,
    tenantId: input.tenantId,
    residentUserId: input.residentUserId,
    residentName: input.residentName.trim().slice(0, 140),
    ...(input.residentUnitLabel ? { residentUnitLabel: input.residentUnitLabel.trim().slice(0, 60) } : {}),
    title: input.title.trim().slice(0, 140),
    objective: (input.objective || '').trim().slice(0, 400),
    division: input.division,
    ...(input.customDivisionLabel
      ? { customDivisionLabel: input.customDivisionLabel.trim().slice(0, 80) }
      : {}),
    weekdays: input.weekdays.slice(0, 7),
    origin: input.origin,
    status: input.status,
    versionNumber: 1,
    ...(input.startDate ? { startDate: input.startDate.trim().slice(0, 20) } : {}),
    ...(input.reviewDate ? { reviewDate: input.reviewDate.trim().slice(0, 20) } : {}),
    ...(input.effectiveFrom ? { effectiveFrom: input.effectiveFrom.trim().slice(0, 20) } : {}),
    ...(input.generalNotes ? { generalNotes: input.generalNotes.trim().slice(0, 1200) } : {}),
    ...(input.externalProfessionalDeclaration
      ? {
          externalProfessionalDeclaration: input.externalProfessionalDeclaration
            .trim()
            .slice(0, 300),
        }
      : {}),
    ...(input.linkId ? { linkId: input.linkId.trim().slice(0, 128) } : {}),
    ...(input.professionalUserId ? { professionalUserId: input.professionalUserId } : {}),
    ...(input.professionalName
      ? { professionalName: input.professionalName.trim().slice(0, 140) }
      : {}),
    ...(input.professionalCrefNumber
      ? { professionalCrefNumber: input.professionalCrefNumber.trim().slice(0, 40) }
      : {}),
    ...(input.professionalCrefRegion
      ? { professionalCrefRegion: input.professionalCrefRegion.trim().slice(0, 20) }
      : {}),
    exercises: serializedExercises,
    publishedAtIso: nowIso,
    createdByUserId: user.uid,
    createdByName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const versionPayload: Record<string, unknown> = {
    versionId,
    planId,
    tenantId: input.tenantId,
    residentUserId: input.residentUserId,
    ...(input.professionalUserId ? { professionalUserId: input.professionalUserId } : {}),
    ...(input.professionalName
      ? { professionalName: input.professionalName.trim().slice(0, 140) }
      : {}),
    ...(input.professionalCrefNumber
      ? { professionalCrefNumber: input.professionalCrefNumber.trim().slice(0, 40) }
      : {}),
    ...(input.professionalCrefRegion
      ? { professionalCrefRegion: input.professionalCrefRegion.trim().slice(0, 20) }
      : {}),
    versionNumber: 1,
    origin: input.origin,
    title: input.title.trim().slice(0, 140),
    objective: (input.objective || '').trim().slice(0, 400),
    division: input.division,
    weekdays: input.weekdays.slice(0, 7),
    ...(input.startDate ? { startDate: input.startDate.trim().slice(0, 20) } : {}),
    ...(input.reviewDate ? { reviewDate: input.reviewDate.trim().slice(0, 20) } : {}),
    ...(input.generalNotes ? { generalNotes: input.generalNotes.trim().slice(0, 1200) } : {}),
    exercises: serializedExercises,
    changeSummary: (
      input.changeSummary ||
      (input.origin === 'professional_prescribed'
        ? 'Prescrição profissional inicial publicada (v1).'
        : 'Ficha de treino inicial criada (v1).')
    ).slice(0, 400),
    createdByUserId: user.uid,
    createdByName,
    createdAt: serverTimestamp(),
  };

  const planPath = `tenants/${input.tenantId}/gymWorkoutPlans/${planId}`;
  try {
    const batch = writeBatch(db);
    const planRef = doc(db, 'tenants', input.tenantId, 'gymWorkoutPlans', planId);
    const verRef = doc(
      db,
      'tenants',
      input.tenantId,
      'gymWorkoutPlans',
      planId,
      'versions',
      versionId,
    );
    batch.set(planRef, planPayload);
    batch.set(verRef, versionPayload);
    await batch.commit();

    await recordGymWorkoutAuditLog(
      input.tenantId,
      'gym_workout_plan_created',
      `Ficha de treino "${input.title.trim()}" (v1, origem: ${input.origin}) criada para ${input.residentName}.`,
      planId,
    );

    if (input.origin === 'professional_prescribed' && input.residentUserId !== user.uid) {
      await trySendGymNotificationInFirestore({
        tenantId: input.tenantId,
        recipientUserId: input.residentUserId,
        eventType: 'workout_plan_published',
        title: 'Nova ficha de treino disponibilizada',
        body: `Uma nova ficha de treino prescrita pelo seu Personal Trainer (${input.professionalName || 'CREF verificado'}) já está disponível em Meus Treinos.`,
        relatedEntityId: planId,
      });
    }

    return mapGymWorkoutPlanDoc(planId, input.tenantId, {
      ...planPayload,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, planPath);
  }
}

export interface UpdateGymWorkoutPlanWithNewVersionInput {
  currentPlan: GymWorkoutPlan;
  title: string;
  objective: string;
  division: GymWorkoutDivision;
  customDivisionLabel?: string;
  weekdays: GymWeekday[];
  status: GymWorkoutPlanStatus;
  startDate?: string;
  reviewDate?: string;
  effectiveFrom?: string;
  generalNotes?: string;
  externalProfessionalDeclaration?: string;
  exercises: GymWorkoutExerciseItem[];
  changeSummary: string;
}

export async function updateGymWorkoutPlanWithNewVersionInFirestore(
  input: UpdateGymWorkoutPlanWithNewVersionInput,
): Promise<GymWorkoutPlan> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória.');
  }

  const { currentPlan } = input;
  // Proteção estrita contra falsificação de autoria profissional (Complemento §§10 e 12)
  if (currentPlan.origin === 'professional_prescribed') {
    if (user.uid !== currentPlan.professionalUserId) {
      throw new Error(
        'O aluno não pode alterar uma ficha prescrita mantendo a autoria do Personal Trainer. Crie uma cópia pessoal adaptada.',
      );
    }
  } else if (user.uid !== currentPlan.residentUserId) {
    throw new Error('Somente o próprio morador titular pode editar sua ficha pessoal.');
  }

  const validation = validateGymWorkoutPlanInput({
    title: input.title,
    objective: input.objective,
    division: input.division,
    weekdays: input.weekdays,
    origin: currentPlan.origin,
    status: input.status,
    exercises: input.exercises,
    externalProfessionalDeclaration: input.externalProfessionalDeclaration,
    linkId: currentPlan.linkId,
    professionalUserId: currentPlan.professionalUserId,
    professionalName: currentPlan.professionalName,
    professionalCrefNumber: currentPlan.professionalCrefNumber,
    professionalCrefRegion: currentPlan.professionalCrefRegion,
  });
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const nextVersionNumber = currentPlan.versionNumber + 1;
  const versionId = `v${nextVersionNumber}`;
  const nowIso = new Date().toISOString();
  const actorName = (user.displayName || user.email || currentPlan.createdByName)
    .trim()
    .slice(0, 140);
  const serializedExercises = serializeExercisesForFirestore(input.exercises);

  const updateFields: Record<string, unknown> = {
    title: input.title.trim().slice(0, 140),
    objective: (input.objective || '').trim().slice(0, 400),
    division: input.division,
    ...(input.customDivisionLabel
      ? { customDivisionLabel: input.customDivisionLabel.trim().slice(0, 80) }
      : {}),
    weekdays: input.weekdays.slice(0, 7),
    status: input.status,
    versionNumber: nextVersionNumber,
    ...(input.startDate ? { startDate: input.startDate.trim().slice(0, 20) } : {}),
    ...(input.reviewDate ? { reviewDate: input.reviewDate.trim().slice(0, 20) } : {}),
    ...(input.effectiveFrom ? { effectiveFrom: input.effectiveFrom.trim().slice(0, 20) } : {}),
    ...(input.generalNotes ? { generalNotes: input.generalNotes.trim().slice(0, 1200) } : {}),
    ...(input.externalProfessionalDeclaration
      ? {
          externalProfessionalDeclaration: input.externalProfessionalDeclaration
            .trim()
            .slice(0, 300),
        }
      : {}),
    exercises: serializedExercises,
    updatedAt: serverTimestamp(),
  };

  const versionPayload: Record<string, unknown> = {
    versionId,
    planId: currentPlan.planId,
    tenantId: currentPlan.tenantId,
    residentUserId: currentPlan.residentUserId,
    ...(currentPlan.professionalUserId
      ? { professionalUserId: currentPlan.professionalUserId }
      : {}),
    ...(currentPlan.professionalName ? { professionalName: currentPlan.professionalName } : {}),
    ...(currentPlan.professionalCrefNumber
      ? { professionalCrefNumber: currentPlan.professionalCrefNumber }
      : {}),
    ...(currentPlan.professionalCrefRegion
      ? { professionalCrefRegion: currentPlan.professionalCrefRegion }
      : {}),
    versionNumber: nextVersionNumber,
    origin: currentPlan.origin,
    title: input.title.trim().slice(0, 140),
    objective: (input.objective || '').trim().slice(0, 400),
    division: input.division,
    weekdays: input.weekdays.slice(0, 7),
    ...(input.startDate ? { startDate: input.startDate.trim().slice(0, 20) } : {}),
    ...(input.reviewDate ? { reviewDate: input.reviewDate.trim().slice(0, 20) } : {}),
    ...(input.generalNotes ? { generalNotes: input.generalNotes.trim().slice(0, 1200) } : {}),
    exercises: serializedExercises,
    changeSummary: (
      input.changeSummary.trim() || `Atualização para versão v${nextVersionNumber}.`
    ).slice(0, 400),
    createdByUserId: user.uid,
    createdByName: actorName,
    createdAt: serverTimestamp(),
  };

  const planPath = `tenants/${currentPlan.tenantId}/gymWorkoutPlans/${currentPlan.planId}`;
  try {
    const batch = writeBatch(db);
    const planRef = doc(db, 'tenants', currentPlan.tenantId, 'gymWorkoutPlans', currentPlan.planId);
    const verRef = doc(
      db,
      'tenants',
      currentPlan.tenantId,
      'gymWorkoutPlans',
      currentPlan.planId,
      'versions',
      versionId,
    );
    batch.update(planRef, updateFields);
    batch.set(verRef, versionPayload);
    await batch.commit();

    await recordGymWorkoutAuditLog(
      currentPlan.tenantId,
      'gym_workout_plan_versioned',
      `Ficha "${input.title.trim()}" atualizada para versão v${nextVersionNumber} (${versionPayload.changeSummary}).`,
      currentPlan.planId,
    );

    if (currentPlan.origin === 'professional_prescribed' && currentPlan.residentUserId !== user.uid) {
      await trySendGymNotificationInFirestore({
        tenantId: currentPlan.tenantId,
        recipientUserId: currentPlan.residentUserId,
        eventType: 'workout_plan_updated',
        title: `Ficha de treino atualizada (v${nextVersionNumber})`,
        body: `Seu Personal Trainer publicou uma atualização na sua ficha de treino. Acesse Meus Treinos para conferir a nova versão.`,
        relatedEntityId: currentPlan.planId,
      });
    }

    return {
      ...currentPlan,
      title: input.title.trim(),
      objective: (input.objective || '').trim(),
      division: input.division,
      customDivisionLabel: input.customDivisionLabel,
      weekdays: input.weekdays,
      status: input.status,
      versionNumber: nextVersionNumber,
      startDate: input.startDate,
      reviewDate: input.reviewDate,
      effectiveFrom: input.effectiveFrom,
      generalNotes: input.generalNotes,
      externalProfessionalDeclaration: input.externalProfessionalDeclaration,
      exercises: sanitizeExercises(serializedExercises),
      updatedAtIso: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, planPath);
  }
}

export async function updateGymWorkoutPlanStatusInFirestore(
  plan: GymWorkoutPlan,
  nextStatus: GymWorkoutPlanStatus,
): Promise<GymWorkoutPlan> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação obrigatória.');
  }
  const ref = doc(db, 'tenants', plan.tenantId, 'gymWorkoutPlans', plan.planId);
  const path = `tenants/${plan.tenantId}/gymWorkoutPlans/${plan.planId}`;
  try {
    await updateDoc(ref, {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await recordGymWorkoutAuditLog(
      plan.tenantId,
      nextStatus === 'archived' ? 'gym_workout_plan_archived' : 'gym_workout_plan_updated',
      `Status da ficha "${plan.title}" (v${plan.versionNumber}) alterado para ${nextStatus}.`,
      plan.planId,
    );
    return {
      ...plan,
      status: nextStatus,
      updatedAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function restoreWorkoutPlanVersionAsNewVersionInFirestore(
  currentPlan: GymWorkoutPlan,
  snapshot: GymWorkoutPlanVersion,
): Promise<GymWorkoutPlan> {
  const updated = await updateGymWorkoutPlanWithNewVersionInFirestore({
    currentPlan,
    title: snapshot.title,
    objective: snapshot.objective,
    division: snapshot.division,
    customDivisionLabel: currentPlan.customDivisionLabel,
    weekdays: snapshot.weekdays,
    status: 'active',
    startDate: snapshot.startDate,
    reviewDate: snapshot.reviewDate,
    generalNotes: snapshot.generalNotes,
    exercises: snapshot.exercises,
    changeSummary: `Versão v${snapshot.versionNumber} restaurada como nova versão v${currentPlan.versionNumber + 1}.`,
  });
  await recordGymWorkoutAuditLog(
    currentPlan.tenantId,
    'gym_workout_plan_restored',
    `Versão histórica v${snapshot.versionNumber} da ficha "${currentPlan.title}" restaurada como v${updated.versionNumber}.`,
    currentPlan.planId,
  );
  return updated;
}

/**
 * Complemento §10 & C24.2: Cria uma cópia pessoal adaptada a partir de uma ficha prescrita
 * por profissional, removendo a autoria profissional ativa e registrando o aceite do termo correspondente.
 */
export async function createAdaptedPersonalCopyFromPrescribedPlanInFirestore(input: {
  prescribedPlan: GymWorkoutPlan;
  customTitle?: string;
  termVersion: string;
  termText: string;
  acceptedCheckbox: boolean;
}): Promise<{ newPlan: GymWorkoutPlan; acceptance: GymLiabilityAcceptance }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória.');
  }
  const { prescribedPlan } = input;
  if (user.uid !== prescribedPlan.residentUserId) {
    throw new Error('Somente o próprio morador titular pode criar uma cópia pessoal adaptada.');
  }
  if (!input.acceptedCheckbox) {
    throw new Error(
      'É obrigatório marcar o aceite do Termo de Ciência e Responsabilidade para criar uma cópia pessoal adaptada.',
    );
  }

  const acceptance = await recordGymLiabilityAcceptanceInFirestore({
    tenantId: prescribedPlan.tenantId,
    userId: user.uid,
    userDisplayName: prescribedPlan.residentName,
    termType: 'personal_adapted_copy',
    termVersion: input.termVersion,
    termText: input.termText,
    modality: `Cópia pessoal adaptada da ficha "${prescribedPlan.title}" (v${prescribedPlan.versionNumber})`,
    acceptedCheckbox: input.acceptedCheckbox,
  });

  const planId = `plan-copy-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const nowIso = new Date().toISOString();
  const title = (input.customTitle || `${prescribedPlan.title} (Cópia Pessoal)`).trim().slice(0, 140);
  const serializedExercises = serializeExercisesForFirestore(prescribedPlan.exercises);

  const planPayload: Record<string, unknown> = {
    planId,
    tenantId: prescribedPlan.tenantId,
    residentUserId: prescribedPlan.residentUserId,
    residentName: prescribedPlan.residentName,
    ...(prescribedPlan.residentUnitLabel
      ? { residentUnitLabel: prescribedPlan.residentUnitLabel }
      : {}),
    title,
    objective: prescribedPlan.objective,
    division: prescribedPlan.division,
    ...(prescribedPlan.customDivisionLabel
      ? { customDivisionLabel: prescribedPlan.customDivisionLabel }
      : {}),
    weekdays: prescribedPlan.weekdays,
    origin: 'resident_self',
    status: 'active',
    versionNumber: 1,
    ...(prescribedPlan.generalNotes ? { generalNotes: prescribedPlan.generalNotes } : {}),
    adaptedFromPlanId: prescribedPlan.planId,
    adaptedFromVersion: prescribedPlan.versionNumber,
    ...(prescribedPlan.professionalName
      ? { adaptedFromProfessionalName: prescribedPlan.professionalName }
      : {}),
    exercises: serializedExercises,
    publishedAtIso: nowIso,
    createdByUserId: user.uid,
    createdByName: prescribedPlan.residentName,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const versionPayload: Record<string, unknown> = {
    versionId: 'v1',
    planId,
    tenantId: prescribedPlan.tenantId,
    residentUserId: prescribedPlan.residentUserId,
    versionNumber: 1,
    origin: 'resident_self',
    title,
    objective: prescribedPlan.objective,
    division: prescribedPlan.division,
    weekdays: prescribedPlan.weekdays,
    ...(prescribedPlan.generalNotes ? { generalNotes: prescribedPlan.generalNotes } : {}),
    exercises: serializedExercises,
    changeSummary: `Cópia pessoal adaptada criada pelo morador a partir da prescrição "${prescribedPlan.title}" (v${prescribedPlan.versionNumber}).`,
    createdByUserId: user.uid,
    createdByName: prescribedPlan.residentName,
    createdAt: serverTimestamp(),
  };

  const planPath = `tenants/${prescribedPlan.tenantId}/gymWorkoutPlans/${planId}`;
  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'tenants', prescribedPlan.tenantId, 'gymWorkoutPlans', planId), planPayload);
    batch.set(
      doc(db, 'tenants', prescribedPlan.tenantId, 'gymWorkoutPlans', planId, 'versions', 'v1'),
      versionPayload,
    );
    await batch.commit();

    await recordGymWorkoutAuditLog(
      prescribedPlan.tenantId,
      'gym_workout_plan_copied_personal',
      `Morador ${prescribedPlan.residentName} criou cópia pessoal adaptada "${title}" a partir da prescrição ${prescribedPlan.planId} (v${prescribedPlan.versionNumber}).`,
      planId,
    );

    return {
      newPlan: mapGymWorkoutPlanDoc(planId, prescribedPlan.tenantId, {
        ...planPayload,
        createdAt: nowIso,
        updatedAt: nowIso,
      }),
      acceptance,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, planPath);
  }
}

// ============================================================================
// 2. BIBLIOTECA PRIVADA DE MODELOS DE TREINO DO PERSONAL TRAINER (COMPLEMENTO §6)
// ============================================================================

export async function listProfessionalWorkoutTemplatesFromFirestore(
  tenantId: string,
  professionalUserId: string,
): Promise<GymWorkoutTemplate[]> {
  const path = `tenants/${tenantId}/gymWorkoutTemplates`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('professionalUserId', '==', professionalUserId),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapGymWorkoutTemplateDoc(d.id, tenantId, d.data()))
      .sort((a, b) => a.title.localeCompare(b.title, 'pt-BR'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveGymWorkoutTemplateInFirestore(
  input: {
    templateId?: string;
    tenantId: string;
    professionalUserId: string;
    title: string;
    category: string;
    objective: string;
    division: GymWorkoutDivision;
    weekdays: GymWeekday[];
    generalNotes?: string;
    exercises: GymWorkoutExerciseItem[];
  },
  isExistingDoc: boolean,
): Promise<GymWorkoutTemplate> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || user.uid !== input.professionalUserId) {
    throw new Error('Somente o próprio Personal Trainer titular pode gerenciar sua biblioteca privada de modelos.');
  }

  const validation = validateGymWorkoutTemplateInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const templateId =
    input.templateId || `tpl-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const serializedExercises = serializeExercisesForFirestore(input.exercises);
  const fields: Record<string, unknown> = {
    title: input.title.trim().slice(0, 140),
    category: input.category.trim().slice(0, 80),
    objective: (input.objective || '').trim().slice(0, 400),
    division: input.division,
    weekdays: input.weekdays.slice(0, 7),
    ...(input.generalNotes ? { generalNotes: input.generalNotes.trim().slice(0, 1200) } : {}),
    exercises: serializedExercises,
  };

  const ref = doc(db, 'tenants', input.tenantId, 'gymWorkoutTemplates', templateId);
  const path = `tenants/${input.tenantId}/gymWorkoutTemplates/${templateId}`;
  try {
    if (isExistingDoc) {
      await updateDoc(ref, {
        ...fields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        templateId,
        tenantId: input.tenantId,
        professionalUserId: input.professionalUserId,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await recordGymWorkoutAuditLog(
      input.tenantId,
      isExistingDoc ? 'gym_workout_template_updated' : 'gym_workout_template_created',
      `Modelo de treino privado "${input.title.trim()}" (${input.category.trim()}) ${isExistingDoc ? 'atualizado' : 'criado'}.`,
      templateId,
    );

    const nowIso = new Date().toISOString();
    return mapGymWorkoutTemplateDoc(templateId, input.tenantId, {
      templateId,
      tenantId: input.tenantId,
      professionalUserId: input.professionalUserId,
      ...fields,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  } catch (error) {
    handleFirestoreError(
      error,
      isExistingDoc ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function duplicateGymWorkoutTemplateInFirestore(
  template: GymWorkoutTemplate,
): Promise<GymWorkoutTemplate> {
  return saveGymWorkoutTemplateInFirestore(
    {
      tenantId: template.tenantId,
      professionalUserId: template.professionalUserId,
      title: `${template.title} (Cópia)`.slice(0, 140),
      category: template.category,
      objective: template.objective,
      division: template.division,
      weekdays: template.weekdays,
      generalNotes: template.generalNotes,
      exercises: template.exercises,
    },
    false,
  );
}

export async function deleteGymWorkoutTemplateInFirestore(
  tenantId: string,
  templateId: string,
  title: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação obrigatória.');
  }
  const ref = doc(db, 'tenants', tenantId, 'gymWorkoutTemplates', templateId);
  const path = `tenants/${tenantId}/gymWorkoutTemplates/${templateId}`;
  try {
    await deleteDoc(ref);
    await recordGymWorkoutAuditLog(
      tenantId,
      'gym_workout_template_deleted',
      `Modelo privado "${title}" removido da biblioteca do profissional.`,
      templateId,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// 3. MODO DE EXECUÇÃO DO TREINO + RECUPERAÇÃO LOCAL DE SESSÃO INTERROMPIDA (C24.3)
// ============================================================================

function getInterruptedDraftStorageKey(tenantId: string, residentUserId: string): string {
  return `chacara_conecta_c24_workout_draft_${tenantId}_${residentUserId}`;
}

export function getInterruptedWorkoutSessionDraft(
  tenantId: string,
  residentUserId: string,
): InterruptedWorkoutSessionLocalDraft | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(
      getInterruptedDraftStorageKey(tenantId, residentUserId),
    );
    if (!raw) return null;
    const parsed = JSON.parse(raw) as InterruptedWorkoutSessionLocalDraft;
    if (
      !parsed ||
      parsed.tenantId !== tenantId ||
      parsed.residentUserId !== residentUserId ||
      !parsed.planId
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function saveInterruptedWorkoutSessionDraft(
  draft: InterruptedWorkoutSessionLocalDraft,
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(
      getInterruptedDraftStorageKey(draft.tenantId, draft.residentUserId),
      JSON.stringify(draft),
    );
  } catch {
    // Armazenamento local indisponível ou cheio
  }
}

export function clearInterruptedWorkoutSessionDraft(
  tenantId: string,
  residentUserId: string,
): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.removeItem(getInterruptedDraftStorageKey(tenantId, residentUserId));
  } catch {
    // Ignore
  }
}

export async function listResidentWorkoutSessionsFromFirestore(
  tenantId: string,
  residentUserId: string,
): Promise<GymWorkoutSession[]> {
  const path = `tenants/${tenantId}/gymWorkoutSessions`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('residentUserId', '==', residentUserId),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapGymWorkoutSessionDoc(d.id, tenantId, d.data()))
      .sort((a, b) => (b.startedAtIso || '').localeCompare(a.startedAtIso || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listProfessionalAuthorizedSessionsFromFirestore(
  tenantId: string,
  professionalUserId: string,
): Promise<GymWorkoutSession[]> {
  const path = `tenants/${tenantId}/gymWorkoutSessions`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('professionalUserId', '==', professionalUserId),
      limit(100),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapGymWorkoutSessionDoc(d.id, tenantId, d.data()))
      .sort((a, b) => (b.startedAtIso || '').localeCompare(a.startedAtIso || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function startGymWorkoutSessionInFirestore(input: {
  sessionId?: string;
  tenantId: string;
  residentUserId: string;
  residentName: string;
  plan: GymWorkoutPlan;
  activeLinkId?: string;
  activeProfessionalUserId?: string;
}): Promise<GymWorkoutSession> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || user.uid !== input.residentUserId) {
    throw new Error('Somente o próprio morador autenticado pode iniciar uma sessão de treino.');
  }

  const sessionId =
    input.sessionId || `sess-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const startedAtIso = new Date().toISOString();
  const initialRecords: GymWorkoutExerciseExecutionRecord[] = input.plan.exercises.map((ex) => ({
    exerciseId: ex.exerciseId,
    name: ex.name,
    ...(ex.equipmentId ? { equipmentId: ex.equipmentId } : {}),
    ...(ex.equipmentName ? { equipmentName: ex.equipmentName } : {}),
    completed: false,
    plannedSets: ex.sets,
    completedSets: 0,
    plannedReps: ex.reps,
    recordedReps: ex.reps,
    plannedLoad: ex.load || '',
    recordedLoad: ex.load || '',
    notes: '',
  }));

  const linkId = input.plan.linkId || input.activeLinkId;
  const professionalUserId = input.plan.professionalUserId || input.activeProfessionalUserId;

  const payload: Record<string, unknown> = {
    sessionId,
    tenantId: input.tenantId,
    residentUserId: input.residentUserId,
    residentName: input.residentName.trim().slice(0, 140),
    planId: input.plan.planId,
    planTitle: input.plan.title.trim().slice(0, 140),
    planVersion: input.plan.versionNumber,
    division: input.plan.division,
    origin: input.plan.origin,
    ...(linkId && professionalUserId ? { linkId, professionalUserId } : {}),
    status: 'in_progress',
    startedAtIso,
    durationSeconds: 0,
    totalExercisesPlanned: Math.max(1, input.plan.exercises.length),
    completedExercisesCount: 0,
    totalSetsRecorded: 0,
    executedExercises: initialRecords,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const ref = doc(db, 'tenants', input.tenantId, 'gymWorkoutSessions', sessionId);
  const path = `tenants/${input.tenantId}/gymWorkoutSessions/${sessionId}`;
  try {
    await setDoc(ref, payload);
    await recordGymWorkoutAuditLog(
      input.tenantId,
      'gym_workout_session_started',
      `Sessão de treino iniciada para "${input.plan.title}" (v${input.plan.versionNumber}).`,
      sessionId,
    );
    return mapGymWorkoutSessionDoc(sessionId, input.tenantId, {
      ...payload,
      createdAt: startedAtIso,
      updatedAt: startedAtIso,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function finalizeOrUpdateGymWorkoutSessionInFirestore(input: {
  session: GymWorkoutSession;
  status: GymWorkoutSessionStatus;
  durationSeconds: number;
  executedExercises: GymWorkoutExerciseExecutionRecord[];
  residentNotes?: string;
}): Promise<GymWorkoutSession> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || user.uid !== input.session.residentUserId) {
    throw new Error('Somente o próprio morador titular pode atualizar ou finalizar sua sessão de treino.');
  }

  const completedExercisesCount = input.executedExercises.filter((e) => e.completed).length;
  const totalSetsRecorded = input.executedExercises.reduce(
    (acc, e) => acc + Math.max(0, Math.trunc(e.completedSets || 0)),
    0,
  );
  const endedAtIso =
    input.status === 'completed' || input.status === 'interrupted'
      ? new Date().toISOString()
      : undefined;

  const updatePayload: Record<string, unknown> = {
    status: input.status,
    ...(endedAtIso ? { endedAtIso } : {}),
    durationSeconds: Math.max(0, Math.min(86400, Math.trunc(input.durationSeconds))),
    completedExercisesCount,
    totalSetsRecorded,
    executedExercises: input.executedExercises,
    ...(input.residentNotes !== undefined
      ? { residentNotes: input.residentNotes.trim().slice(0, 1000) }
      : {}),
    updatedAt: serverTimestamp(),
  };

  const ref = doc(db, 'tenants', input.session.tenantId, 'gymWorkoutSessions', input.session.sessionId);
  const path = `tenants/${input.session.tenantId}/gymWorkoutSessions/${input.session.sessionId}`;
  try {
    await updateDoc(ref, updatePayload);
    if (input.status === 'completed') {
      await Promise.all([
        recordGymWorkoutAuditLog(
          input.session.tenantId,
          'gym_workout_session_completed',
          `Sessão de treino "${input.session.planTitle}" (v${input.session.planVersion}) concluída (${completedExercisesCount}/${input.session.totalExercisesPlanned} exercícios, ${totalSetsRecorded} séries).`,
          input.session.sessionId,
        ),
        recordGymAggregatedEventInFirestore({
          tenantId: input.session.tenantId,
          event: 'session_recorded',
        }),
      ]);
    }
    return {
      ...input.session,
      status: input.status,
      endedAtIso,
      durationSeconds: Math.max(0, Math.min(86400, Math.trunc(input.durationSeconds))),
      completedExercisesCount,
      totalSetsRecorded,
      executedExercises: input.executedExercises,
      residentNotes: input.residentNotes?.trim(),
      updatedAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// 4. AGENDA PRIVADA DO PERSONAL TRAINER (COMPLEMENTO §8)
// ============================================================================

export async function listProfessionalAgendaFromFirestore(
  tenantId: string,
  professionalUserId: string,
): Promise<GymProfessionalAgendaItem[]> {
  const path = `tenants/${tenantId}/gymProfessionalAgenda`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('professionalUserId', '==', professionalUserId),
      limit(120),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapGymProfessionalAgendaItemDoc(d.id, tenantId, d.data()))
      .sort((a, b) =>
        `${a.scheduledDate} ${a.scheduledTime || ''}`.localeCompare(
          `${b.scheduledDate} ${b.scheduledTime || ''}`,
        ),
      );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listResidentNotifiedAgendaFromFirestore(
  tenantId: string,
  residentUserId: string,
): Promise<GymProfessionalAgendaItem[]> {
  const path = `tenants/${tenantId}/gymProfessionalAgenda`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('residentUserId', '==', residentUserId),
      where('notifyResident', '==', true),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapGymProfessionalAgendaItemDoc(d.id, tenantId, d.data()))
      .sort((a, b) =>
        `${a.scheduledDate} ${a.scheduledTime || ''}`.localeCompare(
          `${b.scheduledDate} ${b.scheduledTime || ''}`,
        ),
      );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveGymProfessionalAgendaItemInFirestore(
  input: {
    agendaId?: string;
    tenantId: string;
    professionalUserId: string;
    professionalName: string;
    residentUserId?: string;
    residentName?: string;
    linkId?: string;
    planId?: string;
    itemType: GymAgendaItemType;
    title: string;
    scheduledDate: string;
    scheduledTime?: string;
    notes?: string;
    notifyResident: boolean;
    status: GymAgendaItemStatus;
  },
  isExistingDoc: boolean,
): Promise<GymProfessionalAgendaItem> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || user.uid !== input.professionalUserId) {
    throw new Error('Somente o próprio Personal Trainer titular pode gerenciar sua agenda profissional.');
  }

  const validation = validateGymProfessionalAgendaItemInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const agendaId =
    input.agendaId || `ag-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const fields: Record<string, unknown> = {
    professionalName: input.professionalName.trim().slice(0, 140),
    ...(input.residentUserId ? { residentUserId: input.residentUserId } : {}),
    ...(input.residentName ? { residentName: input.residentName.trim().slice(0, 140) } : {}),
    ...(input.linkId ? { linkId: input.linkId } : {}),
    ...(input.planId ? { planId: input.planId } : {}),
    itemType: input.itemType,
    title: input.title.trim().slice(0, 160),
    scheduledDate: input.scheduledDate.trim().slice(0, 20),
    ...(input.scheduledTime ? { scheduledTime: input.scheduledTime.trim().slice(0, 15) } : {}),
    ...(input.notes ? { notes: input.notes.trim().slice(0, 1000) } : {}),
    notifyResident: Boolean(input.notifyResident && input.residentUserId && input.linkId),
    status: input.status,
  };

  const ref = doc(db, 'tenants', input.tenantId, 'gymProfessionalAgenda', agendaId);
  const path = `tenants/${input.tenantId}/gymProfessionalAgenda/${agendaId}`;
  try {
    if (isExistingDoc) {
      await updateDoc(ref, {
        ...fields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        agendaId,
        tenantId: input.tenantId,
        professionalUserId: input.professionalUserId,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await recordGymWorkoutAuditLog(
      input.tenantId,
      isExistingDoc ? 'gym_agenda_item_updated' : 'gym_agenda_item_created',
      `Compromisso na agenda profissional "${input.title.trim()}" (${input.scheduledDate}) ${isExistingDoc ? 'atualizado' : 'registrado'}.`,
      agendaId,
    );

    const nowIso = new Date().toISOString();
    return mapGymProfessionalAgendaItemDoc(agendaId, input.tenantId, {
      agendaId,
      tenantId: input.tenantId,
      professionalUserId: input.professionalUserId,
      ...fields,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  } catch (error) {
    handleFirestoreError(
      error,
      isExistingDoc ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function deleteGymProfessionalAgendaItemInFirestore(
  tenantId: string,
  agendaId: string,
  title: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação obrigatória.');
  }
  const ref = doc(db, 'tenants', tenantId, 'gymProfessionalAgenda', agendaId);
  const path = `tenants/${tenantId}/gymProfessionalAgenda/${agendaId}`;
  try {
    await deleteDoc(ref);
    await recordGymWorkoutAuditLog(
      tenantId,
      'gym_agenda_item_deleted',
      `Item da agenda profissional "${title}" removido.`,
      agendaId,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// 5. COMUNICAÇÃO PRIVADA VINCULADA ÀS FICHAS DE TREINO (COMPLEMENTO §9)
// ============================================================================

export async function listResidentWorkoutMessagesFromFirestore(
  tenantId: string,
  residentUserId: string,
): Promise<GymWorkoutMessage[]> {
  const path = `tenants/${tenantId}/gymWorkoutMessages`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('residentUserId', '==', residentUserId),
      limit(120),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapGymWorkoutMessageDoc(d.id, tenantId, d.data()))
      .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listProfessionalWorkoutMessagesFromFirestore(
  tenantId: string,
  professionalUserId: string,
): Promise<GymWorkoutMessage[]> {
  const path = `tenants/${tenantId}/gymWorkoutMessages`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('professionalUserId', '==', professionalUserId),
      limit(120),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapGymWorkoutMessageDoc(d.id, tenantId, d.data()))
      .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function sendGymWorkoutMessageInFirestore(input: {
  tenantId: string;
  planId: string;
  planTitle: string;
  planVersion: number;
  linkId: string;
  residentUserId: string;
  residentName: string;
  professionalUserId: string;
  professionalName: string;
  senderRole: GymWorkoutMessageSenderRole;
  category: GymWorkoutMessageCategory;
  exerciseName?: string;
  messageText: string;
}): Promise<GymWorkoutMessage> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para enviar mensagem.');
  }

  const validation = validateGymWorkoutMessageInput({
    planId: input.planId,
    linkId: input.linkId,
    category: input.category,
    messageText: input.messageText,
  });
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  if (input.senderRole === 'resident' && user.uid !== input.residentUserId) {
    throw new Error('Somente o próprio aluno vinculado pode enviar mensagem como morador.');
  }
  if (input.senderRole === 'professional' && user.uid !== input.professionalUserId) {
    throw new Error('Somente o próprio Personal Trainer vinculado pode responder como profissional.');
  }

  const messageId = `wmsg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const senderName =
    input.senderRole === 'professional'
      ? input.professionalName.trim().slice(0, 140)
      : input.residentName.trim().slice(0, 140);

  const payload: Record<string, unknown> = {
    messageId,
    tenantId: input.tenantId,
    planId: input.planId,
    planTitle: input.planTitle.trim().slice(0, 140),
    planVersion: Math.max(1, Math.trunc(input.planVersion || 1)),
    linkId: input.linkId,
    residentUserId: input.residentUserId,
    residentName: input.residentName.trim().slice(0, 140),
    professionalUserId: input.professionalUserId,
    professionalName: input.professionalName.trim().slice(0, 140),
    senderUserId: user.uid,
    senderRole: input.senderRole,
    senderName,
    category: input.category,
    ...(input.exerciseName ? { exerciseName: input.exerciseName.trim().slice(0, 140) } : {}),
    messageText: input.messageText.trim().slice(0, 1200),
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const ref = doc(db, 'tenants', input.tenantId, 'gymWorkoutMessages', messageId);
  const path = `tenants/${input.tenantId}/gymWorkoutMessages/${messageId}`;
  try {
    await setDoc(ref, payload);
    await recordGymWorkoutAuditLog(
      input.tenantId,
      'gym_workout_message_sent',
      `Mensagem privada vinculada à ficha "${input.planTitle}" registrada (${input.category}).`,
      messageId,
    );
    const nowIso = new Date().toISOString();
    return mapGymWorkoutMessageDoc(messageId, input.tenantId, {
      ...payload,
      createdAt: nowIso,
      updatedAt: nowIso,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateGymWorkoutMessageStatusInFirestore(
  tenantId: string,
  messageId: string,
  nextStatus: GymWorkoutMessageStatus,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação obrigatória.');
  }
  const ref = doc(db, 'tenants', tenantId, 'gymWorkoutMessages', messageId);
  const path = `tenants/${tenantId}/gymWorkoutMessages/${messageId}`;
  try {
    await updateDoc(ref, {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// 6. ACEITE VERSIONADO DOS TERMOS DE CIÊNCIA E RESPONSABILIDADE (C24.5)
// ============================================================================

export async function listUserGymLiabilityAcceptancesFromFirestore(
  tenantId: string,
  userId: string,
): Promise<GymLiabilityAcceptance[]> {
  const path = `tenants/${tenantId}/gymLiabilityAcceptances`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('userId', '==', userId),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => mapGymLiabilityAcceptanceDoc(d.id, tenantId, d.data()))
      .sort((a, b) => (b.acceptedAtIso || '').localeCompare(a.acceptedAtIso || ''));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function recordGymLiabilityAcceptanceInFirestore(input: {
  tenantId: string;
  userId: string;
  userDisplayName: string;
  termType: GymLiabilityTermType;
  termVersion: string;
  termText: string;
  modality: string;
  acceptedCheckbox: boolean;
}): Promise<GymLiabilityAcceptance> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified || user.uid !== input.userId) {
    throw new Error('Somente o próprio usuário autenticado pode registrar o aceite do termo.');
  }

  const validation = validateGymLiabilityAcceptanceInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const acceptanceId = `term-${input.termType}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const acceptedAtIso = new Date().toISOString();
  const termHash = computeVerifiableTermHash(input.termText, input.termVersion);

  const payload: Record<string, unknown> = {
    acceptanceId,
    tenantId: input.tenantId,
    userId: input.userId,
    userDisplayName: (input.userDisplayName || user.displayName || user.email || 'Morador')
      .trim()
      .slice(0, 140),
    termType: input.termType,
    termVersion: input.termVersion.trim().slice(0, 40),
    termHash,
    modality: input.modality.trim().slice(0, 160),
    acceptedCheckbox: true,
    acceptedAtIso,
    createdAt: serverTimestamp(),
  };

  const ref = doc(db, 'tenants', input.tenantId, 'gymLiabilityAcceptances', acceptanceId);
  const path = `tenants/${input.tenantId}/gymLiabilityAcceptances/${acceptanceId}`;
  try {
    await setDoc(ref, payload);
    await recordGymWorkoutAuditLog(
      input.tenantId,
      'gym_liability_term_accepted',
      `Aceite registrado para Termo (${input.termType}, versão ${input.termVersion}, hash ${termHash}).`,
      acceptanceId,
    );
    return mapGymLiabilityAcceptanceDoc(acceptanceId, input.tenantId, {
      ...payload,
      createdAt: acceptedAtIso,
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
