/**
 * CHÁCARA CONECTA — SERVIÇO DE PERSONAL TRAINERS, CREF, PORTAL PROFISSIONAL
 * E VÍNCULOS BILATERAIS DA ACADEMIA CONECTA (CICLO C23)
 * Desenvolvido por MODTRAX | Versão 1.2.0
 *
 * Persistência real no Cloud Firestore + verificação autoritativa no backend:
 * - `/tenants/{tenantId}/gymProfessionals/{userId}`
 * - `/tenants/{tenantId}/gymProfessionalVerifications/{userId}` (restrito ao Master)
 * - `/tenants/{tenantId}/gymResidentProfiles/{userId}` (privado ao titular)
 * - `/tenants/{tenantId}/gymProfessionalLinks/{linkId}` (bilateral consentido)
 * - `POST /api/v1/gym/personal/verify-session` (validação backend de token + CREF)
 * - Trilha imutável em `/tenants/{tenantId}/auditLogs/{logId}` (`module: 'gym'`)
 */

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
} from 'firebase/firestore';
import {
  ApprovalStatus,
  ApprovedResidentSummary,
  buildGymProfessionalLinkId,
  GYM_SELF_GUIDED_TERM_VERSION,
  GymCrefVerificationInput,
  GymCrefVerificationStatus,
  GymPersonalBackendVerification,
  GymProfessional,
  GymProfessionalApprovalStatus,
  GymProfessionalLink,
  GymProfessionalLinkStatus,
  GymProfessionalUpsertInput,
  GymProfessionalVerificationDossier,
  GymResidentProfile,
  GymResidentProfileInput,
  GymTrainingModality,
  sortGymProfessionals,
  UserRole,
  validateGymCrefVerificationInput,
  validateGymProfessionalInput,
  validateGymResidentProfileInput,
  validateSafeHttpsWebsiteUrl,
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

function mapGymProfessionalDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymProfessional {
  const approvalRaw = String(data.approvalStatus || 'pending');
  const approvalStatus: GymProfessionalApprovalStatus = (
    ['pending', 'approved', 'rejected', 'suspended', 'revoked', 'update_requested'] as const
  ).includes(approvalRaw as GymProfessionalApprovalStatus)
    ? (approvalRaw as GymProfessionalApprovalStatus)
    : 'pending';

  const verifRaw = String(data.verificationStatus || 'pending_review');
  const verificationStatus: GymCrefVerificationStatus = (
    ['incomplete', 'pending_review', 'in_verification', 'verified', 'rejected', 'suspended'] as const
  ).includes(verifRaw as GymCrefVerificationStatus)
    ? (verifRaw as GymCrefVerificationStatus)
    : 'pending_review';

  return {
    professionalId: String(data.professionalId || docId),
    userId: String(data.userId || docId),
    tenantId: String(data.tenantId || tenantId),
    fullName: String(data.fullName || ''),
    lotLabel: data.lotLabel ? String(data.lotLabel) : '',
    photoUrl: data.photoUrl ? String(data.photoUrl) : '',
    crefNumber: String(data.crefNumber || ''),
    regionalCouncil: String(data.regionalCouncil || ''),
    councilState: String(data.councilState || '').toUpperCase(),
    specialties: Array.isArray(data.specialties)
      ? data.specialties.map((s) => String(s)).filter(Boolean).slice(0, 10)
      : [],
    bio: String(data.bio || ''),
    additionalTraining: data.additionalTraining ? String(data.additionalTraining) : '',
    experienceSummary: data.experienceSummary ? String(data.experienceSummary) : '',
    serviceModes: Array.isArray(data.serviceModes)
      ? data.serviceModes.map((m) => String(m)).filter(Boolean).slice(0, 6)
      : [],
    availabilityHours: data.availabilityHours ? String(data.availabilityHours) : '',
    whatsapp: data.whatsapp ? String(data.whatsapp) : '',
    instagram: data.instagram ? String(data.instagram) : '',
    websiteUrl: data.websiteUrl ? String(data.websiteUrl) : '',
    publishAuthorized: data.publishAuthorized === true,
    approvalStatus,
    verificationStatus,
    professionalPortalEnabled:
      data.professionalPortalEnabled === true &&
      approvalStatus === 'approved' &&
      verificationStatus === 'verified',
    crefOfficialSource: data.crefOfficialSource ? String(data.crefOfficialSource) : '',
    crefVerifiedAt: data.crefVerifiedAt ? String(data.crefVerifiedAt) : '',
    crefVerifiedByUserId: data.crefVerifiedByUserId ? String(data.crefVerifiedByUserId) : '',
    crefVerifiedByName: data.crefVerifiedByName ? String(data.crefVerifiedByName) : '',
    crefVerificationResult: data.crefVerificationResult ? String(data.crefVerificationResult) : '',
    crefNextReviewAt: data.crefNextReviewAt ? String(data.crefNextReviewAt) : '',
    updateRequestNote: data.updateRequestNote ? String(data.updateRequestNote) : '',
    createdByUserId: String(data.createdByUserId || ''),
    updatedAtIso: toIsoString(data.updatedAt),
  };
}

function mapGymVerificationDossierDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymProfessionalVerificationDossier {
  const resultRaw = String(data.result || 'pending_review');
  const result: GymCrefVerificationStatus = (
    ['incomplete', 'pending_review', 'in_verification', 'verified', 'rejected', 'suspended'] as const
  ).includes(resultRaw as GymCrefVerificationStatus)
    ? (resultRaw as GymCrefVerificationStatus)
    : 'pending_review';

  return {
    userId: String(data.userId || docId),
    tenantId: String(data.tenantId || tenantId),
    crefNumber: String(data.crefNumber || ''),
    regionalCouncil: String(data.regionalCouncil || ''),
    councilState: String(data.councilState || '').toUpperCase(),
    officialSource: String(data.officialSource || ''),
    verifiedAt: String(data.verifiedAt || ''),
    verifiedByUserId: String(data.verifiedByUserId || ''),
    verifiedByName: String(data.verifiedByName || ''),
    result,
    internalNotes: data.internalNotes ? String(data.internalNotes) : '',
    nextReviewDate: data.nextReviewDate ? String(data.nextReviewDate) : '',
    updatedAtIso: toIsoString(data.updatedAt),
  };
}

function mapGymResidentProfileDoc(
  userId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymResidentProfile {
  const modRaw = String(data.modality || 'self_guided');
  const modality: GymTrainingModality = (
    ['self_guided', 'external_professional', 'community_professional'] as const
  ).includes(modRaw as GymTrainingModality)
    ? (modRaw as GymTrainingModality)
    : 'self_guided';

  return {
    userId: String(data.userId || userId),
    tenantId: String(data.tenantId || tenantId),
    modality,
    selfGuidedTermAccepted: data.selfGuidedTermAccepted === true,
    selfGuidedTermVersion: data.selfGuidedTermVersion ? String(data.selfGuidedTermVersion) : '',
    selfGuidedTermAcceptedAt: data.selfGuidedTermAcceptedAt
      ? String(data.selfGuidedTermAcceptedAt)
      : '',
    externalProfessionalName: data.externalProfessionalName
      ? String(data.externalProfessionalName)
      : '',
    externalCrefNumber: data.externalCrefNumber ? String(data.externalCrefNumber) : '',
    externalRegionalCouncil: data.externalRegionalCouncil
      ? String(data.externalRegionalCouncil)
      : '',
    externalCouncilState: data.externalCouncilState ? String(data.externalCouncilState) : '',
    externalContact: data.externalContact ? String(data.externalContact) : '',
    externalStartDate: data.externalStartDate ? String(data.externalStartDate) : '',
    externalNotes: data.externalNotes ? String(data.externalNotes) : '',
    externalDeclaredByResident: data.externalDeclaredByResident === true,
    activeLinkId: data.activeLinkId ? String(data.activeLinkId) : '',
    activeProfessionalUserId: data.activeProfessionalUserId
      ? String(data.activeProfessionalUserId)
      : '',
    updatedAtIso: toIsoString(data.updatedAt),
  };
}

function mapGymProfessionalLinkDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): GymProfessionalLink {
  const statusRaw = String(data.status || 'requested');
  const status: GymProfessionalLinkStatus = (
    ['requested', 'awaiting_acceptance', 'active', 'declined', 'ended', 'revoked'] as const
  ).includes(statusRaw as GymProfessionalLinkStatus)
    ? (statusRaw as GymProfessionalLinkStatus)
    : 'requested';

  return {
    linkId: String(data.linkId || docId),
    tenantId: String(data.tenantId || tenantId),
    professionalUserId: String(data.professionalUserId || ''),
    professionalName: String(data.professionalName || ''),
    professionalCref: String(data.professionalCref || ''),
    residentUserId: String(data.residentUserId || ''),
    residentName: String(data.residentName || ''),
    residentLotLabel: data.residentLotLabel ? String(data.residentLotLabel) : '',
    initiatedBy: data.initiatedBy === 'professional' ? 'professional' : 'resident',
    status,
    residentAuthorizedDataShare: data.residentAuthorizedDataShare === true,
    residentAuthorizedAt: data.residentAuthorizedAt ? String(data.residentAuthorizedAt) : '',
    professionalAccepted: data.professionalAccepted === true,
    professionalAcceptedAt: data.professionalAcceptedAt ? String(data.professionalAcceptedAt) : '',
    requestMessage: data.requestMessage ? String(data.requestMessage) : '',
    professionalNotes: data.professionalNotes ? String(data.professionalNotes) : '',
    endedByUserId: data.endedByUserId ? String(data.endedByUserId) : '',
    endedReason: data.endedReason ? String(data.endedReason) : '',
    endedAt: data.endedAt ? String(data.endedAt) : '',
    updatedAtIso: toIsoString(data.updatedAt),
  };
}

async function recordGymC23AuditLog(
  tenantId: string,
  action: string,
  summary: string,
  targetId?: string,
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const logId = `gym23-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  try {
    await setDoc(doc(db, 'tenants', tenantId, 'auditLogs', logId), {
      logId,
      tenantId,
      module: 'gym',
      action: action.slice(0, 80),
      summary: summary.slice(0, 500),
      ...(targetId ? { targetId: targetId.slice(0, 128) } : {}),
      actorUserId: user.uid,
      actorDisplayName: (user.displayName || user.email || 'Usuário').slice(0, 120),
      createdAt: serverTimestamp(),
    });
  } catch {
    // Log de auditoria secundário não deve mascarar mutação principal já confirmada
  }
}

// ============================================================================
// 1. VALIDAÇÃO AUTORITATIVA NO BACKEND (PORTAL DO PERSONAL TRAINER — C23)
// ============================================================================

export async function verifyPersonalPortalSessionWithBackend(
  tenantId: string,
): Promise<GymPersonalBackendVerification> {
  const user = auth.currentUser;
  if (!user) {
    return {
      authorized: false,
      code: 'unauthenticated',
      message: 'Faça login com sua conta individual de morador para acessar o Portal do Personal Trainer.',
    };
  }
  try {
    const idToken = await user.getIdToken(true);
    const resp = await fetch('/api/v1/gym/personal/verify-session', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({ tenantId }),
    });
    const data = (await resp.json()) as GymPersonalBackendVerification;
    return data;
  } catch (err) {
    return {
      authorized: false,
      code: 'server_error',
      message:
        err instanceof Error
          ? err.message
          : 'Não foi possível validar sua capacidade profissional no servidor.',
    };
  }
}

// ============================================================================
// 2. LEITURAS — GUIA DE PERSONAIS, PERFIL PRÓPRIO, MASTER E VÍNCULOS
// ============================================================================

export async function listApprovedGymProfessionalsFromFirestore(
  tenantId: string,
): Promise<GymProfessional[]> {
  const path = `tenants/${tenantId}/gymProfessionals`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('approvalStatus', '==', 'approved'),
      where('publishAuthorized', '==', true),
      limit(100),
    );
    const snap = await getDocs(q);
    return sortGymProfessionals(
      snap.docs.map((d) => mapGymProfessionalDoc(d.id, tenantId, d.data())),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listAllGymProfessionalsForMasterFromFirestore(
  tenantId: string,
): Promise<GymProfessional[]> {
  const path = `tenants/${tenantId}/gymProfessionals`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(120));
    const snap = await getDocs(q);
    return sortGymProfessionals(
      snap.docs.map((d) => mapGymProfessionalDoc(d.id, tenantId, d.data())),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getOwnGymProfessionalProfileFromFirestore(
  tenantId: string,
  userId: string,
): Promise<GymProfessional | null> {
  const path = `tenants/${tenantId}/gymProfessionals/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId, 'gymProfessionals', userId));
    if (!snap.exists()) return null;
    return mapGymProfessionalDoc(snap.id, tenantId, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listGymProfessionalVerificationsFromFirestore(
  tenantId: string,
): Promise<Record<string, GymProfessionalVerificationDossier>> {
  const path = `tenants/${tenantId}/gymProfessionalVerifications`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(120));
    const snap = await getDocs(q);
    const map: Record<string, GymProfessionalVerificationDossier> = {};
    for (const d of snap.docs) {
      map[d.id] = mapGymVerificationDossierDoc(d.id, tenantId, d.data());
    }
    return map;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function getOwnGymResidentProfileFromFirestore(
  tenantId: string,
  userId: string,
): Promise<GymResidentProfile | null> {
  const path = `tenants/${tenantId}/gymResidentProfiles/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId, 'gymResidentProfiles', userId));
    if (!snap.exists()) return null;
    return mapGymResidentProfileDoc(userId, tenantId, snap.data());
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function listResidentGymLinksFromFirestore(
  tenantId: string,
  residentUserId: string,
): Promise<GymProfessionalLink[]> {
  const path = `tenants/${tenantId}/gymProfessionalLinks`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('residentUserId', '==', residentUserId),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapGymProfessionalLinkDoc(d.id, tenantId, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listProfessionalGymLinksFromFirestore(
  tenantId: string,
  professionalUserId: string,
): Promise<GymProfessionalLink[]> {
  const path = `tenants/${tenantId}/gymProfessionalLinks`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('professionalUserId', '==', professionalUserId),
      limit(120),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapGymProfessionalLinkDoc(d.id, tenantId, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Lista somente moradores aprovados (Zero PII: apenas userId e displayName de /memberships)
 * para que o Personal Trainer verificado possa pesquisar e enviar convite bilateral,
 * ou para que o Master selecione um morador ao cadastrar um personal.
 */
export async function listApprovedTenantMembersZeroPii(
  tenantId: string,
): Promise<ApprovedResidentSummary[]> {
  const path = `tenants/${tenantId}/memberships`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('status', '==', 'approved'),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          userId: String(data.userId || d.id),
          displayName: String(data.displayName || 'Morador'),
          role: (data.role as UserRole) || UserRole.RESIDENT,
          status: (data.status as ApprovalStatus) || ApprovalStatus.APPROVED,
        };
      })
      .sort((a, b) => a.displayName.localeCompare(b.displayName, 'pt-BR'));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

// ============================================================================
// 3. CADASTRO DE PERSONAL TRAINER (MORADOR SOLICITA OU MASTER CADASTRA)
// ============================================================================

export async function submitOwnGymProfessionalApplicationInFirestore(
  input: GymProfessionalUpsertInput,
): Promise<GymProfessional> {
  const user = auth.currentUser;
  if (!user || user.uid !== input.userId) {
    throw new Error('Somente o próprio morador autenticado pode enviar sua solicitação profissional.');
  }
  const siteCheck = validateSafeHttpsWebsiteUrl(input.websiteUrl);
  if (!siteCheck.valid) {
    throw new Error(siteCheck.error || 'URL do site inválida.');
  }
  const normalized: GymProfessionalUpsertInput = {
    ...input,
    councilState: input.councilState.trim().toUpperCase(),
    websiteUrl: siteCheck.normalized,
    specialties: input.specialties.map((s) => s.trim()).filter(Boolean).slice(0, 10),
    serviceModes: input.serviceModes.map((m) => m.trim()).filter(Boolean).slice(0, 6),
  };
  const validation = validateGymProfessionalInput(normalized);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const ref = doc(db, 'tenants', normalized.tenantId, 'gymProfessionals', normalized.userId);
  const path = `tenants/${normalized.tenantId}/gymProfessionals/${normalized.userId}`;

  try {
    const existingSnap = await getDoc(ref);
    const baseProfileFields = {
      fullName: normalized.fullName.trim(),
      lotLabel: (normalized.lotLabel || '').trim(),
      photoUrl: (normalized.photoUrl || '').trim(),
      specialties: normalized.specialties,
      bio: normalized.bio.trim(),
      additionalTraining: (normalized.additionalTraining || '').trim(),
      experienceSummary: (normalized.experienceSummary || '').trim(),
      serviceModes: normalized.serviceModes,
      availabilityHours: (normalized.availabilityHours || '').trim(),
      whatsapp: (normalized.whatsapp || '').trim(),
      instagram: (normalized.instagram || '').trim(),
      websiteUrl: normalized.websiteUrl || '',
      publishAuthorized: Boolean(normalized.publishAuthorized),
    };

    if (!existingSnap.exists()) {
      await setDoc(ref, {
        professionalId: normalized.userId,
        userId: normalized.userId,
        tenantId: normalized.tenantId,
        ...baseProfileFields,
        crefNumber: normalized.crefNumber.trim(),
        regionalCouncil: normalized.regionalCouncil.trim(),
        councilState: normalized.councilState,
        approvalStatus: 'pending',
        verificationStatus: 'pending_review',
        professionalPortalEnabled: false,
        createdByUserId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await recordGymC23AuditLog(
        normalized.tenantId,
        'gym_professional_requested',
        `Solicitação de cadastro profissional enviada por "${baseProfileFields.fullName}" (CREF ${normalized.crefNumber.trim()} / ${normalized.regionalCouncil.trim()}).`,
        normalized.userId,
      );
    } else {
      const existingData = existingSnap.data();
      const canResubmitCref = ['pending', 'rejected', 'update_requested'].includes(
        String(existingData.approvalStatus || ''),
      );
      if (canResubmitCref) {
        await updateDoc(ref, {
          ...baseProfileFields,
          crefNumber: normalized.crefNumber.trim(),
          regionalCouncil: normalized.regionalCouncil.trim(),
          councilState: normalized.councilState,
          approvalStatus: 'pending',
          verificationStatus: 'pending_review',
          updatedAt: serverTimestamp(),
        });
        await recordGymC23AuditLog(
          normalized.tenantId,
          'gym_professional_resubmitted',
          `Cadastro profissional atualizado e reenviado para análise por "${baseProfileFields.fullName}".`,
          normalized.userId,
        );
      } else {
        await updateDoc(ref, {
          ...baseProfileFields,
          updatedAt: serverTimestamp(),
        });
      }
    }

    const updated = await getDoc(ref);
    return mapGymProfessionalDoc(normalized.userId, normalized.tenantId, updated.data() || {});
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function registerGymProfessionalByMasterInFirestore(
  input: GymProfessionalUpsertInput,
): Promise<GymProfessional> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para cadastrar profissional.');
  }
  const siteCheck = validateSafeHttpsWebsiteUrl(input.websiteUrl);
  if (!siteCheck.valid) {
    throw new Error(siteCheck.error || 'URL do site inválida.');
  }
  const normalized: GymProfessionalUpsertInput = {
    ...input,
    councilState: input.councilState.trim().toUpperCase(),
    websiteUrl: siteCheck.normalized,
    specialties: input.specialties.map((s) => s.trim()).filter(Boolean).slice(0, 10),
    serviceModes: input.serviceModes.map((m) => m.trim()).filter(Boolean).slice(0, 6),
  };
  const validation = validateGymProfessionalInput(normalized);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const ref = doc(db, 'tenants', normalized.tenantId, 'gymProfessionals', normalized.userId);
  const path = `tenants/${normalized.tenantId}/gymProfessionals/${normalized.userId}`;

  try {
    const existingSnap = await getDoc(ref);
    const fields = {
      fullName: normalized.fullName.trim(),
      lotLabel: (normalized.lotLabel || '').trim(),
      photoUrl: (normalized.photoUrl || '').trim(),
      crefNumber: normalized.crefNumber.trim(),
      regionalCouncil: normalized.regionalCouncil.trim(),
      councilState: normalized.councilState,
      specialties: normalized.specialties,
      bio: normalized.bio.trim(),
      additionalTraining: (normalized.additionalTraining || '').trim(),
      experienceSummary: (normalized.experienceSummary || '').trim(),
      serviceModes: normalized.serviceModes,
      availabilityHours: (normalized.availabilityHours || '').trim(),
      whatsapp: (normalized.whatsapp || '').trim(),
      instagram: (normalized.instagram || '').trim(),
      websiteUrl: normalized.websiteUrl || '',
      publishAuthorized: Boolean(normalized.publishAuthorized),
    };

    if (existingSnap.exists()) {
      await updateDoc(ref, {
        ...fields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        professionalId: normalized.userId,
        userId: normalized.userId,
        tenantId: normalized.tenantId,
        ...fields,
        approvalStatus: 'pending',
        verificationStatus: 'pending_review',
        professionalPortalEnabled: false,
        createdByUserId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await recordGymC23AuditLog(
      normalized.tenantId,
      existingSnap.exists() ? 'gym_professional_updated_master' : 'gym_professional_created_master',
      `Profissional "${fields.fullName}" (${fields.crefNumber} - ${fields.regionalCouncil}/${fields.councilState}) ${existingSnap.exists() ? 'atualizado' : 'cadastrado'} pelo Master.`,
      normalized.userId,
    );

    const fresh = await getDoc(ref);
    return mapGymProfessionalDoc(normalized.userId, normalized.tenantId, fresh.data() || {});
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ============================================================================
// 4. VERIFICAÇÃO MANUAL CREF E CONTROLE PELO MASTER (C23.2 & COMPLEMENTO §11)
// ============================================================================

export async function saveGymCrefVerificationByMasterInFirestore(
  input: GymCrefVerificationInput,
  masterDisplayName: string,
): Promise<{
  professional: GymProfessional;
  dossier: GymProfessionalVerificationDossier;
}> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para registrar verificação CREF.');
  }

  const normalized: GymCrefVerificationInput = {
    ...input,
    councilState: input.councilState.trim().toUpperCase(),
    professionalPortalEnabled:
      input.professionalPortalEnabled &&
      input.approvalStatus === 'approved' &&
      input.result === 'verified',
  };

  const validation = validateGymCrefVerificationInput(normalized);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const profRef = doc(db, 'tenants', normalized.tenantId, 'gymProfessionals', normalized.userId);
  const verifRef = doc(
    db,
    'tenants',
    normalized.tenantId,
    'gymProfessionalVerifications',
    normalized.userId,
  );
  const path = `tenants/${normalized.tenantId}/gymProfessionalVerifications/${normalized.userId}`;
  const verifierName = (masterDisplayName || user.displayName || user.email || 'Gestor Master')
    .trim()
    .slice(0, 120);

  try {
    const existingVerif = await getDoc(verifRef);
    const verifFields = {
      crefNumber: normalized.crefNumber.trim(),
      regionalCouncil: normalized.regionalCouncil.trim(),
      councilState: normalized.councilState,
      officialSource: normalized.officialSource.trim(),
      verifiedAt: normalized.verifiedAt.trim(),
      verifiedByUserId: user.uid,
      verifiedByName: verifierName,
      result: normalized.result,
      internalNotes: (normalized.internalNotes || '').trim(),
      nextReviewDate: (normalized.nextReviewDate || '').trim(),
    };

    if (existingVerif.exists()) {
      await updateDoc(verifRef, {
        ...verifFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(verifRef, {
        userId: normalized.userId,
        tenantId: normalized.tenantId,
        ...verifFields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await updateDoc(profRef, {
      crefNumber: verifFields.crefNumber,
      regionalCouncil: verifFields.regionalCouncil,
      councilState: verifFields.councilState,
      approvalStatus: normalized.approvalStatus,
      verificationStatus: normalized.result,
      professionalPortalEnabled: normalized.professionalPortalEnabled,
      crefOfficialSource: verifFields.officialSource,
      crefVerifiedAt: verifFields.verifiedAt,
      crefVerifiedByUserId: user.uid,
      crefVerifiedByName: verifierName,
      crefVerificationResult: normalized.result,
      crefNextReviewAt: verifFields.nextReviewDate,
      updateRequestNote: (normalized.updateRequestNote || '').trim(),
      updatedAt: serverTimestamp(),
    });

    await recordGymC23AuditLog(
      normalized.tenantId,
      `gym_professional_${normalized.approvalStatus}`,
      `Verificação CREF (${verifFields.crefNumber} / ${verifFields.regionalCouncil}) atualizada: aprovação="${normalized.approvalStatus}", verificação="${normalized.result}", portal=${normalized.professionalPortalEnabled ? 'ativo' : 'bloqueado'}.`,
      normalized.userId,
    );

    if (normalized.approvalStatus === 'update_requested') {
      await trySendGymNotificationInFirestore({
        tenantId: normalized.tenantId,
        recipientUserId: normalized.userId,
        eventType: 'professional_update_requested',
        title: 'Atualização cadastral profissional solicitada',
        body:
          (normalized.updateRequestNote || '').trim() ||
          'O Gestor Master solicitou a atualização dos dados do seu cadastro profissional (CREF) na Academia Conecta.',
        relatedEntityId: normalized.userId,
      });
    }

    const [freshProf, freshVerif] = await Promise.all([getDoc(profRef), getDoc(verifRef)]);
    return {
      professional: mapGymProfessionalDoc(
        normalized.userId,
        normalized.tenantId,
        freshProf.data() || {},
      ),
      dossier: mapGymVerificationDossierDoc(
        normalized.userId,
        normalized.tenantId,
        freshVerif.data() || {},
      ),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ============================================================================
// 5. MODALIDADE DE ACOMPANHAMENTO DO MORADOR (C23.4 — A, B, C)
// ============================================================================

export async function saveOwnGymResidentProfileInFirestore(
  input: GymResidentProfileInput,
): Promise<GymResidentProfile> {
  const user = auth.currentUser;
  if (!user || user.uid !== input.userId) {
    throw new Error('Somente o próprio morador autenticado pode salvar sua modalidade de treino.');
  }

  const validation = validateGymResidentProfileInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const ref = doc(db, 'tenants', input.tenantId, 'gymResidentProfiles', input.userId);
  const path = `tenants/${input.tenantId}/gymResidentProfiles/${input.userId}`;
  const nowIso = new Date().toISOString();

  const fields = {
    modality: input.modality,
    selfGuidedTermAccepted: input.modality === 'self_guided' ? true : Boolean(input.selfGuidedTermAccepted),
    selfGuidedTermVersion: input.selfGuidedTermAccepted ? GYM_SELF_GUIDED_TERM_VERSION : '',
    selfGuidedTermAcceptedAt: input.selfGuidedTermAccepted ? nowIso : '',
    externalProfessionalName:
      input.modality === 'external_professional'
        ? (input.externalProfessionalName || '').trim()
        : '',
    externalCrefNumber:
      input.modality === 'external_professional' ? (input.externalCrefNumber || '').trim() : '',
    externalRegionalCouncil:
      input.modality === 'external_professional'
        ? (input.externalRegionalCouncil || '').trim()
        : '',
    externalCouncilState:
      input.modality === 'external_professional'
        ? (input.externalCouncilState || '').trim().toUpperCase().slice(0, 2)
        : '',
    externalContact:
      input.modality === 'external_professional' ? (input.externalContact || '').trim() : '',
    externalStartDate:
      input.modality === 'external_professional' ? (input.externalStartDate || '').trim() : '',
    externalNotes:
      input.modality === 'external_professional' ? (input.externalNotes || '').trim() : '',
    externalDeclaredByResident: input.modality === 'external_professional',
    activeLinkId: input.activeLinkId || '',
    activeProfessionalUserId: input.activeProfessionalUserId || '',
  };

  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      await updateDoc(ref, {
        ...fields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: input.userId,
        tenantId: input.tenantId,
        ...fields,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await recordGymC23AuditLog(
      input.tenantId,
      'gym_modality_updated',
      `Morador definiu modalidade de acompanhamento: ${input.modality}.`,
      input.userId,
    );

    return {
      userId: input.userId,
      tenantId: input.tenantId,
      ...fields,
      updatedAtIso: nowIso,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ============================================================================
// 6. VÍNCULOS BILATERAIS CONSENTIDOS (C23.5 & COMPLEMENTO §3)
// ============================================================================

export async function requestProfessionalLinkByResidentInFirestore(params: {
  tenantId: string;
  professional: GymProfessional;
  residentUserId: string;
  residentName: string;
  residentLotLabel?: string;
  requestMessage?: string;
}): Promise<GymProfessionalLink> {
  const user = auth.currentUser;
  if (!user || user.uid !== params.residentUserId) {
    throw new Error('Somente o próprio morador autenticado pode solicitar acompanhamento.');
  }
  if (params.professional.userId === params.residentUserId) {
    throw new Error('Não é possível criar vínculo profissional consigo mesmo.');
  }

  const linkId = buildGymProfessionalLinkId(params.professional.userId, params.residentUserId);
  const ref = doc(db, 'tenants', params.tenantId, 'gymProfessionalLinks', linkId);
  const path = `tenants/${params.tenantId}/gymProfessionalLinks/${linkId}`;
  const nowIso = new Date().toISOString();

  try {
    const existing = await getDoc(ref);
    const crefSummary = `${params.professional.crefNumber} (${params.professional.regionalCouncil}/${params.professional.councilState})`.slice(
      0,
      60,
    );
    const msg = (params.requestMessage || '').trim().slice(0, 500);

    if (existing.exists()) {
      const currStatus = String(existing.data().status || '');
      if (currStatus === 'active' || currStatus === 'requested' || currStatus === 'awaiting_acceptance') {
        throw new Error('Já existe uma solicitação ou vínculo em andamento com este profissional.');
      }
      await updateDoc(ref, {
        initiatedBy: 'resident',
        status: 'requested',
        residentAuthorizedDataShare: true,
        residentAuthorizedAt: nowIso,
        professionalAccepted: false,
        requestMessage: msg,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        linkId,
        tenantId: params.tenantId,
        professionalUserId: params.professional.userId,
        professionalName: params.professional.fullName.slice(0, 120),
        professionalCref: crefSummary,
        residentUserId: params.residentUserId,
        residentName: params.residentName.trim().slice(0, 120),
        residentLotLabel: (params.residentLotLabel || '').trim().slice(0, 40),
        initiatedBy: 'resident',
        status: 'requested',
        residentAuthorizedDataShare: true,
        residentAuthorizedAt: nowIso,
        professionalAccepted: false,
        requestMessage: msg,
        professionalNotes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await recordGymC23AuditLog(
      params.tenantId,
      'gym_link_requested',
      `Morador solicitou acompanhamento ao personal "${params.professional.fullName}" com autorização de compartilhamento.`,
      linkId,
    );

    await trySendGymNotificationInFirestore({
      tenantId: params.tenantId,
      recipientUserId: params.professional.userId,
      eventType: 'link_request_received',
      title: 'Nova solicitação de acompanhamento',
      body: `${params.residentName.trim()} solicitou acompanhamento profissional na Academia Conecta. Acesse o Portal do Personal Trainer para responder.`,
      relatedEntityId: linkId,
    });

    const fresh = await getDoc(ref);
    return mapGymProfessionalLinkDoc(linkId, params.tenantId, fresh.data() || {});
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function inviteResidentByProfessionalInFirestore(params: {
  tenantId: string;
  professional: GymProfessional;
  residentUserId: string;
  residentName: string;
  requestMessage?: string;
}): Promise<GymProfessionalLink> {
  const user = auth.currentUser;
  if (!user || user.uid !== params.professional.userId) {
    throw new Error('Somente o profissional autenticado pode enviar convites de acompanhamento.');
  }
  if (params.professional.userId === params.residentUserId) {
    throw new Error('Não é possível convidar a si mesmo como aluno.');
  }

  const linkId = buildGymProfessionalLinkId(params.professional.userId, params.residentUserId);
  const ref = doc(db, 'tenants', params.tenantId, 'gymProfessionalLinks', linkId);
  const path = `tenants/${params.tenantId}/gymProfessionalLinks/${linkId}`;
  const nowIso = new Date().toISOString();

  try {
    const existing = await getDoc(ref);
    const crefSummary = `${params.professional.crefNumber} (${params.professional.regionalCouncil}/${params.professional.councilState})`.slice(
      0,
      60,
    );
    const msg = (params.requestMessage || '').trim().slice(0, 500);

    if (existing.exists()) {
      const currStatus = String(existing.data().status || '');
      if (currStatus === 'active' || currStatus === 'requested' || currStatus === 'awaiting_acceptance') {
        throw new Error('Já existe um convite ou vínculo em andamento com este morador.');
      }
      await updateDoc(ref, {
        initiatedBy: 'professional',
        status: 'awaiting_acceptance',
        residentAuthorizedDataShare: false,
        professionalAccepted: true,
        professionalAcceptedAt: nowIso,
        requestMessage: msg,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        linkId,
        tenantId: params.tenantId,
        professionalUserId: params.professional.userId,
        professionalName: params.professional.fullName.slice(0, 120),
        professionalCref: crefSummary,
        residentUserId: params.residentUserId,
        residentName: params.residentName.trim().slice(0, 120),
        initiatedBy: 'professional',
        status: 'awaiting_acceptance',
        residentAuthorizedDataShare: false,
        professionalAccepted: true,
        professionalAcceptedAt: nowIso,
        requestMessage: msg,
        professionalNotes: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    await recordGymC23AuditLog(
      params.tenantId,
      'gym_link_invited',
      `Personal "${params.professional.fullName}" enviou convite de acompanhamento para morador (aguardando aceite bilateral).`,
      linkId,
    );

    await trySendGymNotificationInFirestore({
      tenantId: params.tenantId,
      recipientUserId: params.residentUserId,
      eventType: 'link_request_received',
      title: 'Convite de acompanhamento recebido',
      body: `O Personal Trainer ${params.professional.fullName} enviou um convite de acompanhamento. Acesse Academia Conecta para aceitar ou recusar.`,
      relatedEntityId: linkId,
    });

    const fresh = await getDoc(ref);
    return mapGymProfessionalLinkDoc(linkId, params.tenantId, fresh.data() || {});
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function respondToGymLinkInFirestore(params: {
  tenantId: string;
  link: GymProfessionalLink;
  actorRole: 'resident' | 'professional';
  decision: 'accept' | 'decline' | 'end' | 'revoke';
  reason?: string;
}): Promise<GymProfessionalLink> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Autenticação obrigatória para gerenciar vínculos profissionais.');
  }
  const ref = doc(db, 'tenants', params.tenantId, 'gymProfessionalLinks', params.link.linkId);
  const path = `tenants/${params.tenantId}/gymProfessionalLinks/${params.link.linkId}`;
  const nowIso = new Date().toISOString();

  try {
    if (params.decision === 'accept') {
      if (params.actorRole === 'resident') {
        await updateDoc(ref, {
          status: 'active',
          residentAuthorizedDataShare: true,
          residentAuthorizedAt: nowIso,
          updatedAt: serverTimestamp(),
        });
      } else {
        await updateDoc(ref, {
          status: 'active',
          professionalAccepted: true,
          professionalAcceptedAt: nowIso,
          updatedAt: serverTimestamp(),
        });
      }
      await recordGymC23AuditLog(
        params.tenantId,
        'gym_link_accepted',
        `Vínculo profissional ativado mediante aceite bilateral (${params.actorRole}).`,
        params.link.linkId,
      );
      const notifyRecipientId =
        params.actorRole === 'resident'
          ? params.link.professionalUserId
          : params.link.residentUserId;
      await Promise.all([
        trySendGymNotificationInFirestore({
          tenantId: params.tenantId,
          recipientUserId: notifyRecipientId,
          eventType: 'link_request_accepted',
          title: 'Acompanhamento profissional ativado',
          body:
            params.actorRole === 'resident'
              ? `${params.link.residentName} aceitou o convite e autorizou o acompanhamento na Academia Conecta.`
              : `${params.link.professionalName} aceitou sua solicitação de acompanhamento na Academia Conecta.`,
          relatedEntityId: params.link.linkId,
        }),
        recordGymAggregatedEventInFirestore({
          tenantId: params.tenantId,
          event: 'link_activated',
        }),
      ]);
    } else {
      const nextStatus: GymProfessionalLinkStatus =
        params.decision === 'decline'
          ? 'declined'
          : params.decision === 'revoke' && params.actorRole === 'resident'
            ? 'revoked'
            : 'ended';
      await updateDoc(ref, {
        status: nextStatus,
        endedByUserId: user.uid,
        endedReason: (params.reason || '').trim().slice(0, 400),
        endedAt: nowIso,
        updatedAt: serverTimestamp(),
      });
      await recordGymC23AuditLog(
        params.tenantId,
        `gym_link_${nextStatus}`,
        `Vínculo profissional alterado para "${nextStatus}" por ${params.actorRole}. Acesso aos dados do aluno revogado imediatamente.`,
        params.link.linkId,
      );
      if (nextStatus === 'ended' || nextStatus === 'revoked') {
        const notifyRecipientId =
          params.actorRole === 'resident'
            ? params.link.professionalUserId
            : params.link.residentUserId;
        await trySendGymNotificationInFirestore({
          tenantId: params.tenantId,
          recipientUserId: notifyRecipientId,
          eventType: 'link_ended',
          title: 'Vínculo profissional encerrado',
          body: 'Um vínculo de acompanhamento na Academia Conecta foi encerrado e o compartilhamento de dados foi revogado.',
          relatedEntityId: params.link.linkId,
        });
      }
    }

    const fresh = await getDoc(ref);
    return mapGymProfessionalLinkDoc(params.link.linkId, params.tenantId, fresh.data() || {});
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProfessionalLinkNotesInFirestore(params: {
  tenantId: string;
  linkId: string;
  professionalNotes: string;
}): Promise<GymProfessionalLink> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Autenticação obrigatória.');
  }
  const ref = doc(db, 'tenants', params.tenantId, 'gymProfessionalLinks', params.linkId);
  const path = `tenants/${params.tenantId}/gymProfessionalLinks/${params.linkId}`;
  try {
    await updateDoc(ref, {
      professionalNotes: params.professionalNotes.trim().slice(0, 1000),
      updatedAt: serverTimestamp(),
    });
    const fresh = await getDoc(ref);
    return mapGymProfessionalLinkDoc(params.linkId, params.tenantId, fresh.data() || {});
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
