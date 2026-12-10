/**
 * CHÁCARA CONECTA — SERVIÇO DO MÓDULO ACADEMIA CONECTA (CICLO C22)
 * Desenvolvido por MODTRAX | Versão 1.1.0
 *
 * Persistência real no Cloud Firestore com isolamento multi-tenant rigoroso:
 * - `/tenants/{tenantId}/gymSettings/config`
 * - `/tenants/{tenantId}/gymEquipmentCategories/{categoryId}`
 * - `/tenants/{tenantId}/gymMuscleGroups/{muscleGroupId}`
 * - `/tenants/{tenantId}/gymEquipment/{equipmentId}` (sem delete: desativação preserva histórico)
 * - `/tenants/{tenantId}/gymEquipmentFavorites/{userId}` (estritamente privado do titular)
 * - Trilha de auditoria imutável em `/tenants/{tenantId}/auditLogs/{logId}` (`module: 'gym'`)
 */

import { GymImportPlanItem, missingMuscleGroups } from '../domain/gymEquipmentImport';
import {
  collection,
  doc,
  getDoc,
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
  DEFAULT_GYM_CATEGORIES,
  DEFAULT_GYM_DATA_SHARING_TERM_TEXT,
  DEFAULT_GYM_INSTITUTIONAL_NOTICE,
  DEFAULT_GYM_MUSCLE_GROUPS,
  DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT,
  DEFAULT_GYM_PROFESSIONAL_RESPONSIBILITY_TERM_TEXT,
  DEFAULT_GYM_SAFETY_GUIDELINES,
  GymCategoryUpsertInput,
  GymEquipment,
  GymEquipmentCategory,
  GymEquipmentStatus,
  GymEquipmentUpsertInput,
  GymMuscleGroup,
  GymMuscleGroupUpsertInput,
  GymSettings,
  GymVideoSourceType,
  sortGymCategories,
  sortGymEquipment,
  sortGymMuscleGroups,
  validateAndResolveGymVideoUrl,
  validateGymCategoryInput,
  validateGymEquipmentInput,
  validateGymMuscleGroupInput,
  validateGymSettingsInput,
} from '../domain/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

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

export function buildDefaultGymSettings(tenantId: string): GymSettings {
  return {
    settingId: 'config',
    tenantId,
    enabled: true,
    institutionalNotice: DEFAULT_GYM_INSTITUTIONAL_NOTICE,
    safetyGuidelines: DEFAULT_GYM_SAFETY_GUIDELINES,
    allowResidentFavorites: true,
    currentTermVersion: 'v1.0-c24',
    practiceTermText: DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT,
    professionalTermText: DEFAULT_GYM_PROFESSIONAL_RESPONSIBILITY_TERM_TEXT,
    dataSharingTermText: DEFAULT_GYM_DATA_SHARING_TERM_TEXT,
    legalReviewPending: true,
    notificationsEnabled: true,
    lockScreenNeutralPreview: true,
    requireAdultConfirmation: true,
    updatedBy: 'system',
  };
}

export function buildDefaultGymCategoriesPreview(tenantId: string): GymEquipmentCategory[] {
  return DEFAULT_GYM_CATEGORIES.map((c) => ({
    categoryId: c.categoryId,
    tenantId,
    name: c.name,
    description: c.description,
    displayOrder: c.displayOrder,
    active: true,
    isDefaultPreview: true,
  }));
}

export function buildDefaultGymMuscleGroupsPreview(tenantId: string): GymMuscleGroup[] {
  return DEFAULT_GYM_MUSCLE_GROUPS.map((m) => ({
    muscleGroupId: m.muscleGroupId,
    tenantId,
    name: m.name,
    displayOrder: m.displayOrder,
    active: true,
    isDefaultPreview: true,
  }));
}

function mapGymSettingsDoc(tenantId: string, data: Record<string, unknown>): GymSettings {
  return {
    settingId: 'config',
    tenantId: String(data.tenantId || tenantId),
    enabled: data.enabled !== false,
    institutionalNotice: String(data.institutionalNotice || DEFAULT_GYM_INSTITUTIONAL_NOTICE),
    safetyGuidelines: String(data.safetyGuidelines || DEFAULT_GYM_SAFETY_GUIDELINES),
    allowResidentFavorites: data.allowResidentFavorites !== false,
    currentTermVersion: String(data.currentTermVersion || 'v1.0-c24'),
    practiceTermText: String(data.practiceTermText || DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT),
    professionalTermText: String(
      data.professionalTermText || DEFAULT_GYM_PROFESSIONAL_RESPONSIBILITY_TERM_TEXT,
    ),
    dataSharingTermText: String(data.dataSharingTermText || DEFAULT_GYM_DATA_SHARING_TERM_TEXT),
    legalReviewPending: data.legalReviewPending !== false,
    notificationsEnabled: data.notificationsEnabled !== false,
    lockScreenNeutralPreview: data.lockScreenNeutralPreview !== false,
    requireAdultConfirmation: data.requireAdultConfirmation !== false,
    updatedBy: String(data.updatedBy || 'system'),
    updatedAtIso: toIsoString(data.updatedAt),
  };
}

function mapGymCategoryDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymEquipmentCategory {
  return {
    categoryId: String(data.categoryId || docId),
    tenantId: String(data.tenantId || tenantId),
    name: String(data.name || ''),
    description: String(data.description || ''),
    displayOrder: Number.isFinite(Number(data.displayOrder))
      ? Math.max(0, Math.min(999, Math.trunc(Number(data.displayOrder))))
      : 10,
    active: data.active !== false,
    isDefaultPreview: false,
  };
}

function mapGymMuscleGroupDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymMuscleGroup {
  return {
    muscleGroupId: String(data.muscleGroupId || docId),
    tenantId: String(data.tenantId || tenantId),
    name: String(data.name || ''),
    displayOrder: Number.isFinite(Number(data.displayOrder))
      ? Math.max(0, Math.min(999, Math.trunc(Number(data.displayOrder))))
      : 10,
    active: data.active !== false,
    isDefaultPreview: false,
  };
}

export function mapGymEquipmentDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymEquipment {
  const rawStatus = String(data.status || 'published');
  const status: GymEquipmentStatus = rawStatus === 'disabled' ? 'disabled' : 'published';
  const rawSource = String(data.videoSourceType || 'none');
  const videoSourceType: GymVideoSourceType =
    rawSource === 'youtube' || rawSource === 'vimeo' || rawSource === 'https_url'
      ? rawSource
      : 'none';

  return {
    equipmentId: String(data.equipmentId || docId),
    tenantId: String(data.tenantId || tenantId),
    name: String(data.name || ''),
    categoryId: String(data.categoryId || ''),
    categoryName: String(data.categoryName || ''),
    manufacturer: String(data.manufacturer || ''),
    model: String(data.model || ''),
    description: String(data.description || ''),
    quantity: Number.isFinite(Number(data.quantity))
      ? Math.max(1, Math.min(500, Math.trunc(Number(data.quantity))))
      : 1,
    primaryPhotoUrl: String(data.primaryPhotoUrl || ''),
    additionalPhotoUrls: Array.isArray(data.additionalPhotoUrls)
      ? data.additionalPhotoUrls.map((u) => String(u)).filter(Boolean).slice(0, 4)
      : [],
    muscleGroupIds: Array.isArray(data.muscleGroupIds)
      ? data.muscleGroupIds.map((id) => String(id)).filter(Boolean).slice(0, 12)
      : [],
    muscleGroupNames: Array.isArray(data.muscleGroupNames)
      ? data.muscleGroupNames.map((n) => String(n)).filter(Boolean).slice(0, 12)
      : [],
    videoSourceType,
    videoUrl: String(data.videoUrl || ''),
    usageInstructions: String(data.usageInstructions || ''),
    adjustmentInstructions: String(data.adjustmentInstructions || ''),
    safetyGuidelines: String(data.safetyGuidelines || ''),
    contentSource: String(data.contentSource || ''),
    displayOrder: Number.isFinite(Number(data.displayOrder))
      ? Math.max(0, Math.min(999, Math.trunc(Number(data.displayOrder))))
      : 10,
    status,
    createdByUserId: String(data.createdByUserId || ''),
    createdByName: String(data.createdByName || 'Gestor Master'),
    updatedAtIso: toIsoString(data.updatedAt),
    isDemoData: false,
  };
}

async function recordGymAuditLog(
  tenantId: string,
  action: string,
  summary: string,
  targetId?: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;
  const logId = `gym-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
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
      actorDisplayName: (user.displayName || user.email || 'Gestor Master').slice(0, 120),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Falha não-bloqueante na auditoria secundária não interrompe operação principal já persistida
  }
}

/**
 * Comprime foto de equipamento no navegador (JPEG otimizado ≤ ~180 KB) para persistência rápida.
 */
export async function compressGymPhotoFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Selecione um arquivo de imagem válido (JPG, PNG ou WebP).');
  }
  if (file.size > 12 * 1024 * 1024) {
    throw new Error('A imagem original excede 12 MB. Escolha uma foto menor.');
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler a foto selecionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido ou corrompido.'));
      img.onload = () => {
        const maxWidth = 960;
        const maxHeight = 720;
        let width = img.width;
        let height = img.height;
        if (width > maxWidth || height > maxHeight) {
          const ratio = Math.min(maxWidth / width, maxHeight / height);
          width = Math.max(1, Math.round(width * ratio));
          height = Math.max(1, Math.round(height * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(String(reader.result || ''));
          return;
        }
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);

        let quality = 0.8;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 260000 && quality > 0.42) {
          quality -= 0.12;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        if (dataUrl.length > 340000) {
          reject(new Error('A foto comprimida ainda excede o limite otimizado. Tente outra imagem.'));
          return;
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

// ============================================================================
// LEITURAS (MULTI-TENANT ISOLADAS)
// ============================================================================

export async function getGymSettingsFromFirestore(tenantId: string): Promise<GymSettings> {
  const path = `tenants/${tenantId}/gymSettings/config`;
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId, 'gymSettings', 'config'));
    if (!snap.exists()) {
      return buildDefaultGymSettings(tenantId);
    }
    return mapGymSettingsDoc(tenantId, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listGymCategoriesFromFirestore(
  tenantId: string,
): Promise<GymEquipmentCategory[]> {
  const path = `tenants/${tenantId}/gymEquipmentCategories`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(60));
    const snap = await getDocs(q);
    return sortGymCategories(
      snap.docs.map((d) => mapGymCategoryDoc(d.id, tenantId, d.data())),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listGymMuscleGroupsFromFirestore(
  tenantId: string,
): Promise<GymMuscleGroup[]> {
  const path = `tenants/${tenantId}/gymMuscleGroups`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(60));
    const snap = await getDocs(q);
    return sortGymMuscleGroups(
      snap.docs.map((d) => mapGymMuscleGroupDoc(d.id, tenantId, d.data())),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listGymEquipmentFromFirestore(tenantId: string): Promise<GymEquipment[]> {
  const path = `tenants/${tenantId}/gymEquipment`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(150));
    const snap = await getDocs(q);
    return sortGymEquipment(
      snap.docs.map((d) => mapGymEquipmentDoc(d.id, tenantId, d.data())),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getGymEquipmentByIdFromFirestore(
  tenantId: string,
  equipmentId: string,
): Promise<GymEquipment | null> {
  const path = `tenants/${tenantId}/gymEquipment/${equipmentId}`;
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId, 'gymEquipment', equipmentId));
    if (!snap.exists()) return null;
    return mapGymEquipmentDoc(snap.id, tenantId, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function getUserGymFavoritesFromFirestore(
  tenantId: string,
  userId: string,
): Promise<string[]> {
  const path = `tenants/${tenantId}/gymEquipmentFavorites/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId, 'gymEquipmentFavorites', userId));
    if (!snap.exists()) return [];
    const data = snap.data();
    return Array.isArray(data.equipmentIds)
      ? data.equipmentIds.map((id) => String(id)).filter(Boolean).slice(0, 200)
      : [];
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

// ============================================================================
// ESCRITAS MASTER (GESTOR GERAL / SUPER ADMIN) + AUDITORIA
// ============================================================================

export async function saveGymSettingsInFirestore(input: {
  tenantId: string;
  enabled: boolean;
  institutionalNotice: string;
  safetyGuidelines: string;
  allowResidentFavorites: boolean;
  currentTermVersion?: string;
  practiceTermText?: string;
  professionalTermText?: string;
  dataSharingTermText?: string;
  legalReviewPending?: boolean;
  notificationsEnabled?: boolean;
  lockScreenNeutralPreview?: boolean;
  requireAdultConfirmation?: boolean;
}): Promise<GymSettings> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para salvar configurações.');
  }
  const validation = validateGymSettingsInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const ref = doc(db, 'tenants', input.tenantId, 'gymSettings', 'config');
  const path = `tenants/${input.tenantId}/gymSettings/config`;

  try {
    const existing = await getDoc(ref);
    const payload: Record<string, unknown> = {
      enabled: Boolean(input.enabled),
      institutionalNotice: input.institutionalNotice.trim(),
      safetyGuidelines: input.safetyGuidelines.trim(),
      allowResidentFavorites: Boolean(input.allowResidentFavorites),
      ...(input.currentTermVersion !== undefined
        ? { currentTermVersion: input.currentTermVersion.trim() }
        : {}),
      ...(input.practiceTermText !== undefined
        ? { practiceTermText: input.practiceTermText.trim() }
        : {}),
      ...(input.professionalTermText !== undefined
        ? { professionalTermText: input.professionalTermText.trim() }
        : {}),
      ...(input.dataSharingTermText !== undefined
        ? { dataSharingTermText: input.dataSharingTermText.trim() }
        : {}),
      ...(input.legalReviewPending !== undefined
        ? { legalReviewPending: Boolean(input.legalReviewPending) }
        : {}),
      ...(input.notificationsEnabled !== undefined
        ? { notificationsEnabled: Boolean(input.notificationsEnabled) }
        : {}),
      ...(input.lockScreenNeutralPreview !== undefined
        ? { lockScreenNeutralPreview: Boolean(input.lockScreenNeutralPreview) }
        : {}),
      ...(input.requireAdultConfirmation !== undefined
        ? { requireAdultConfirmation: Boolean(input.requireAdultConfirmation) }
        : {}),
      updatedBy: user.uid,
    };

    if (existing.exists()) {
      await updateDoc(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        settingId: 'config',
        tenantId: input.tenantId,
        ...payload,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await recordGymAuditLog(
      input.tenantId,
      'gym_settings_updated',
      `Configurações da Academia Conecta atualizadas (módulo ${payload.enabled ? 'ativo' : 'pausado'}${input.currentTermVersion ? `, Termo ${input.currentTermVersion}` : ''}).`,
      'config',
    );

    return {
      settingId: 'config',
      tenantId: input.tenantId,
      enabled: Boolean(input.enabled),
      institutionalNotice: input.institutionalNotice.trim(),
      safetyGuidelines: input.safetyGuidelines.trim(),
      allowResidentFavorites: Boolean(input.allowResidentFavorites),
      currentTermVersion: (input.currentTermVersion || 'v1.0-c24').trim(),
      practiceTermText: (input.practiceTermText || DEFAULT_GYM_PRACTICE_LIABILITY_TERM_TEXT).trim(),
      professionalTermText: (
        input.professionalTermText || DEFAULT_GYM_PROFESSIONAL_RESPONSIBILITY_TERM_TEXT
      ).trim(),
      dataSharingTermText: (input.dataSharingTermText || DEFAULT_GYM_DATA_SHARING_TERM_TEXT).trim(),
      legalReviewPending: input.legalReviewPending !== false,
      notificationsEnabled: input.notificationsEnabled !== false,
      lockScreenNeutralPreview: input.lockScreenNeutralPreview !== false,
      requireAdultConfirmation: input.requireAdultConfirmation !== false,
      updatedBy: user.uid,
      updatedAtIso: new Date().toISOString(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/**
 * Inicializa no Firestore as categorias e grupos musculares padrão da Academia Conecta
 * (ação explícita do Gestor Master — nunca executada automaticamente em montagem).
 */
export async function initializeDefaultGymTaxonomyInFirestore(tenantId: string): Promise<{
  categories: GymEquipmentCategory[];
  muscleGroups: GymMuscleGroup[];
}> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória.');
  }

  const path = `tenants/${tenantId}/gymEquipmentCategories`;
  try {
    const [existingCats, existingMgs] = await Promise.all([
      listGymCategoriesFromFirestore(tenantId),
      listGymMuscleGroupsFromFirestore(tenantId),
    ]);

    const existingCatIds = new Set(existingCats.map((c) => c.categoryId));
    const existingMgIds = new Set(existingMgs.map((m) => m.muscleGroupId));

    const batch = writeBatch(db);
    let createdCount = 0;

    for (const cat of DEFAULT_GYM_CATEGORIES) {
      if (!existingCatIds.has(cat.categoryId)) {
        const ref = doc(db, 'tenants', tenantId, 'gymEquipmentCategories', cat.categoryId);
        batch.set(ref, {
          categoryId: cat.categoryId,
          tenantId,
          name: cat.name,
          description: cat.description,
          displayOrder: cat.displayOrder,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        createdCount += 1;
      }
    }

    for (const mg of DEFAULT_GYM_MUSCLE_GROUPS) {
      if (!existingMgIds.has(mg.muscleGroupId)) {
        const ref = doc(db, 'tenants', tenantId, 'gymMuscleGroups', mg.muscleGroupId);
        batch.set(ref, {
          muscleGroupId: mg.muscleGroupId,
          tenantId,
          name: mg.name,
          displayOrder: mg.displayOrder,
          active: true,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        createdCount += 1;
      }
    }

    if (createdCount > 0) {
      await batch.commit();
      await recordGymAuditLog(
        tenantId,
        'gym_taxonomy_initialized',
        `Taxonomia padrão da Academia Conecta inicializada (${createdCount} registros criados).`,
      );
    }

    const [categories, muscleGroups] = await Promise.all([
      listGymCategoriesFromFirestore(tenantId),
      listGymMuscleGroupsFromFirestore(tenantId),
    ]);
    return { categories, muscleGroups };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveGymCategoryInFirestore(
  input: GymCategoryUpsertInput,
  isExistingDoc: boolean,
): Promise<GymEquipmentCategory> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória.');
  }
  const normalized: GymCategoryUpsertInput = {
    ...input,
    displayOrder: Math.max(0, Math.min(999, Math.trunc(input.displayOrder ?? 10))),
  };
  const validation = validateGymCategoryInput(normalized);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const ref = doc(db, 'tenants', input.tenantId, 'gymEquipmentCategories', input.categoryId);
  const path = `tenants/${input.tenantId}/gymEquipmentCategories/${input.categoryId}`;
  const fields = {
    name: input.name.trim(),
    description: (input.description || '').trim(),
    displayOrder: normalized.displayOrder,
    active: Boolean(input.active),
  };

  try {
    if (isExistingDoc) {
      await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        categoryId: input.categoryId,
        tenantId: input.tenantId,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await recordGymAuditLog(
      input.tenantId,
      isExistingDoc ? 'gym_category_updated' : 'gym_category_created',
      `Categoria "${fields.name}" ${isExistingDoc ? 'atualizada' : 'criada'} (${fields.active ? 'ativa' : 'inativa'}).`,
      input.categoryId,
    );

    return {
      categoryId: input.categoryId,
      tenantId: input.tenantId,
      ...fields,
      isDefaultPreview: false,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      isExistingDoc ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function saveGymMuscleGroupInFirestore(
  input: GymMuscleGroupUpsertInput,
  isExistingDoc: boolean,
): Promise<GymMuscleGroup> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória.');
  }
  const normalized: GymMuscleGroupUpsertInput = {
    ...input,
    displayOrder: Math.max(0, Math.min(999, Math.trunc(input.displayOrder ?? 10))),
  };
  const validation = validateGymMuscleGroupInput(normalized);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const ref = doc(db, 'tenants', input.tenantId, 'gymMuscleGroups', input.muscleGroupId);
  const path = `tenants/${input.tenantId}/gymMuscleGroups/${input.muscleGroupId}`;
  const fields = {
    name: input.name.trim(),
    displayOrder: normalized.displayOrder,
    active: Boolean(input.active),
  };

  try {
    if (isExistingDoc) {
      await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
    } else {
      await setDoc(ref, {
        muscleGroupId: input.muscleGroupId,
        tenantId: input.tenantId,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await recordGymAuditLog(
      input.tenantId,
      isExistingDoc ? 'gym_muscle_group_updated' : 'gym_muscle_group_created',
      `Grupo muscular "${fields.name}" ${isExistingDoc ? 'atualizado' : 'criado'} (${fields.active ? 'ativo' : 'inativo'}).`,
      input.muscleGroupId,
    );

    return {
      muscleGroupId: input.muscleGroupId,
      tenantId: input.tenantId,
      ...fields,
      isDefaultPreview: false,
    };
  } catch (error) {
    handleFirestoreError(
      error,
      isExistingDoc ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

export async function saveGymEquipmentInFirestore(
  input: GymEquipmentUpsertInput,
  isExistingDoc: boolean,
  actorDisplayName?: string,
): Promise<GymEquipment> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para cadastrar equipamentos.');
  }

  const videoResolved = validateAndResolveGymVideoUrl(input.videoUrl, input.videoSourceType);
  if (!videoResolved.valid) {
    throw new Error(videoResolved.error || 'URL de vídeo demonstrativo inválida.');
  }

  const normalized: GymEquipmentUpsertInput = {
    ...input,
    quantity: Math.max(1, Math.min(500, Math.trunc(input.quantity || 1))),
    displayOrder: Math.max(0, Math.min(999, Math.trunc(input.displayOrder ?? 10))),
    videoUrl: videoResolved.normalizedUrl,
    additionalPhotoUrls: (input.additionalPhotoUrls || []).filter(Boolean).slice(0, 4),
    muscleGroupIds: (input.muscleGroupIds || []).filter(Boolean).slice(0, 12),
    muscleGroupNames: (input.muscleGroupNames || []).filter(Boolean).slice(0, 12),
  };

  const validation = validateGymEquipmentInput(normalized);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const ref = doc(db, 'tenants', input.tenantId, 'gymEquipment', input.equipmentId);
  const path = `tenants/${input.tenantId}/gymEquipment/${input.equipmentId}`;

  const fields = {
    name: normalized.name.trim(),
    categoryId: normalized.categoryId.trim(),
    categoryName: normalized.categoryName.trim(),
    manufacturer: (normalized.manufacturer || '').trim(),
    model: (normalized.model || '').trim(),
    description: normalized.description.trim(),
    quantity: normalized.quantity,
    primaryPhotoUrl: (normalized.primaryPhotoUrl || '').trim(),
    additionalPhotoUrls: normalized.additionalPhotoUrls,
    muscleGroupIds: normalized.muscleGroupIds,
    muscleGroupNames: normalized.muscleGroupNames,
    videoSourceType: normalized.videoSourceType,
    videoUrl: normalized.videoUrl || '',
    usageInstructions: (normalized.usageInstructions || '').trim(),
    adjustmentInstructions: (normalized.adjustmentInstructions || '').trim(),
    safetyGuidelines: (normalized.safetyGuidelines || '').trim(),
    contentSource: (normalized.contentSource || '').trim(),
    displayOrder: normalized.displayOrder,
    status: normalized.status,
  };

  const createdByName = (actorDisplayName || user.displayName || user.email || 'Gestor Master')
    .trim()
    .slice(0, 120);

  try {
    if (isExistingDoc) {
      await updateDoc(ref, {
        ...fields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        equipmentId: normalized.equipmentId,
        tenantId: normalized.tenantId,
        ...fields,
        createdByUserId: user.uid,
        createdByName,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await recordGymAuditLog(
      normalized.tenantId,
      isExistingDoc ? 'gym_equipment_updated' : 'gym_equipment_created',
      `Equipamento "${fields.name}" ${isExistingDoc ? 'atualizado' : 'cadastrado'} (${fields.status === 'published' ? 'publicado' : 'desativado'}).`,
      normalized.equipmentId,
    );

    return mapGymEquipmentDoc(normalized.equipmentId, normalized.tenantId, {
      ...fields,
      equipmentId: normalized.equipmentId,
      tenantId: normalized.tenantId,
      createdByUserId: user.uid,
      createdByName,
      updatedAt: new Date().toISOString(),
    });
  } catch (error) {
    handleFirestoreError(
      error,
      isExistingDoc ? OperationType.UPDATE : OperationType.CREATE,
      path,
    );
  }
}

/**
 * Desativa ou republica um equipamento sem NUNCA excluir o registro do Firestore,
 * preservando a integridade do histórico de treinos dos moradores.
 */
/**
 * Importação em lote de equipamentos a partir da ficha técnica (texto colado).
 * 1. Garante a taxonomia padrão (categorias e grupos) — só cria o que falta.
 * 2. Cria os grupos musculares extras usados pela ficha (adutores, lombar…).
 * 3. Grava cada equipamento novo; os já cadastrados (mesmo nome) são ignorados.
 * Nunca altera equipamentos existentes.
 */
export async function importGymEquipmentBatchInFirestore(params: {
  tenantId: string;
  items: GymImportPlanItem[];
  status: GymEquipmentStatus;
  actorDisplayName?: string;
  onProgress?: (done: number, total: number) => void;
}): Promise<{ created: string[]; skipped: string[]; failed: Array<{ name: string; error: string }> }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para importar equipamentos.');
  }
  const toImport = params.items.filter((i) => !i.duplicateOf && i.errors.length === 0);
  const skipped = params.items.filter((i) => i.duplicateOf || i.errors.length > 0).map((i) => i.name);

  const taxonomy = await initializeDefaultGymTaxonomyInFirestore(params.tenantId);
  for (const mg of missingMuscleGroups(toImport, taxonomy.muscleGroups)) {
    await saveGymMuscleGroupInFirestore(
      { muscleGroupId: mg.muscleGroupId, tenantId: params.tenantId, name: mg.name, displayOrder: mg.displayOrder, active: true },
      false,
    );
  }

  const created: string[] = [];
  const failed: Array<{ name: string; error: string }> = [];
  let done = 0;
  params.onProgress?.(0, toImport.length);
  for (const item of toImport) {
    try {
      await saveGymEquipmentInFirestore(
        {
          equipmentId: item.equipmentId,
          tenantId: params.tenantId,
          name: item.name,
          categoryId: item.categoryId,
          categoryName: item.categoryName,
          description: item.description,
          quantity: item.quantity,
          additionalPhotoUrls: [],
          muscleGroupIds: item.muscleGroupIds,
          muscleGroupNames: item.muscleGroupNames,
          videoSourceType: 'none',
          usageInstructions: item.usageInstructions || undefined,
          adjustmentInstructions: item.adjustmentInstructions || undefined,
          safetyGuidelines: item.safetyGuidelines || undefined,
          contentSource: item.contentSource || undefined,
          displayOrder: item.order,
          status: params.status,
        },
        false,
        params.actorDisplayName,
      );
      created.push(item.name);
    } catch (err) {
      failed.push({ name: item.name, error: err instanceof Error ? err.message : String(err) });
    }
    done += 1;
    params.onProgress?.(done, toImport.length);
  }

  if (created.length > 0) {
    await recordGymAuditLog(
      params.tenantId,
      'gym_equipment_imported',
      `Importação de ficha técnica: ${created.length} equipamento(s) criado(s), ${skipped.length} ignorado(s), ${failed.length} com falha.`,
    );
  }
  return { created, skipped, failed };
}

export async function toggleGymEquipmentStatusInFirestore(
  tenantId: string,
  equipmentId: string,
  equipmentName: string,
  nextStatus: GymEquipmentStatus,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória.');
  }
  const ref = doc(db, 'tenants', tenantId, 'gymEquipment', equipmentId);
  const path = `tenants/${tenantId}/gymEquipment/${equipmentId}`;
  try {
    await updateDoc(ref, {
      status: nextStatus,
      updatedAt: serverTimestamp(),
    });
    await recordGymAuditLog(
      tenantId,
      nextStatus === 'published' ? 'gym_equipment_published' : 'gym_equipment_disabled',
      `Equipamento "${equipmentName}" marcado como ${nextStatus === 'published' ? 'Publicado' : 'Desativado'} (histórico preservado).`,
      equipmentId,
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateGymEquipmentOrderInFirestore(
  tenantId: string,
  equipmentId: string,
  displayOrder: number,
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória.');
  }
  const clamped = Math.max(0, Math.min(999, Math.trunc(displayOrder)));
  const ref = doc(db, 'tenants', tenantId, 'gymEquipment', equipmentId);
  const path = `tenants/${tenantId}/gymEquipment/${equipmentId}`;
  try {
    await updateDoc(ref, {
      displayOrder: clamped,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// ============================================================================
// FAVORITOS PRIVADOS DO MORADOR (ISOLADO AO TITULAR)
// ============================================================================

export async function toggleUserGymFavoriteInFirestore(
  tenantId: string,
  userId: string,
  equipmentId: string,
  currentFavorites: string[],
): Promise<string[]> {
  const user = auth.currentUser;
  if (!user || user.uid !== userId) {
    throw new Error('Somente o próprio morador autenticado pode gerenciar seus favoritos.');
  }

  const existsAlready = currentFavorites.includes(equipmentId);
  const nextFavorites = existsAlready
    ? currentFavorites.filter((id) => id !== equipmentId)
    : Array.from(new Set([...currentFavorites, equipmentId])).slice(0, 200);

  const ref = doc(db, 'tenants', tenantId, 'gymEquipmentFavorites', userId);
  const path = `tenants/${tenantId}/gymEquipmentFavorites/${userId}`;

  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      await updateDoc(ref, {
        equipmentIds: nextFavorites,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId,
        tenantId,
        equipmentIds: nextFavorites,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    return nextFavorites;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}
