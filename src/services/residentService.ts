/**
 * CHÁCARA CONECTA — SERVIÇO DE AUTENTICAÇÃO, MORADORES E MULTI-TENANCY (CICLO C01)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Implementa as operações reais no Cloud Firestore e Firebase Authentication
 * respeitando `firebase-blueprint.json`, `firestore.rules` e LGPD.
 */

import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
  User as FirebaseUser,
} from 'firebase/auth';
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
  ApprovalStatus,
  MembershipRecord,
  ResidentDirectoryItem,
  ResidentPrivateRecord,
  ResidentRegistrationInput,
  Tenant,
  LOT_LOCKED_MESSAGE,
  stripLotPrefix,
  UserRole,
  validateLotIdentifier,
  validateResidentRegistrationInput,
} from '../domain/models';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from './firebase';
import { ensureVerifiedIdToken } from './authSession';
import { logTechnicalError } from './errorMessages';

export const BOOTSTRAPPED_SUPER_ADMIN_EMAIL = 'parrillasbrasil@gmail.com';

export function isBootstrappedSuperAdminEmail(email?: string | null): boolean {
  return Boolean(email && email.toLowerCase() === BOOTSTRAPPED_SUPER_ADMIN_EMAIL);
}

// ============================================================================
// 1. OPERAÇÕES DE AUTENTICAÇÃO FIREBASE (Seção 8)
// ============================================================================
export async function loginWithGooglePopup(): Promise<FirebaseUser> {
  const credential = await signInWithPopup(auth, googleProvider);
  return credential.user;
}

export async function registerWithEmailPassword(input: {
  fullName: string;
  email: string;
  password: string;
}): Promise<FirebaseUser> {
  const credential = await createUserWithEmailAndPassword(
    auth,
    input.email.trim(),
    input.password,
  );
  if (input.fullName.trim()) {
    await updateProfile(credential.user, {
      displayName: input.fullName.trim().slice(0, 120),
    });
  }
  await sendEmailVerification(credential.user);
  return credential.user;
}

export async function loginWithEmailPassword(
  email: string,
  password: string,
): Promise<FirebaseUser> {
  const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
  return credential.user;
}

export async function requestPasswordReset(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email.trim());
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Nenhum usuário autenticado para reenviar verificação.');
  }
  await sendEmailVerification(auth.currentUser);
}

// ============================================================================
// 2. PROVISIONAMENTO E LEITURA DE TENANTS NO CLOUD FIRESTORE (C01)
// ============================================================================
export async function ensureTenantProvisionedInFirestore(tenant: Tenant): Promise<boolean> {
  const uid = auth.currentUser?.uid;
  const emailVerified = auth.currentUser?.emailVerified;
  if (!uid || !emailVerified) return false;

  const tenantPath = `tenants/${tenant.tenantId}`;
  try {
    const tenantRef = doc(db, 'tenants', tenant.tenantId);
    const snap = await getDoc(tenantRef);
    if (snap.exists()) {
      return true;
    }

    // Somente o Super Admin pode criar um novo documento /tenants/{tenantId}
    if (!isBootstrappedSuperAdminEmail(auth.currentUser?.email)) {
      return false;
    }

    await setDoc(tenantRef, {
      tenantId: tenant.tenantId,
      name: tenant.name.slice(0, 120),
      slug: tenant.slug.slice(0, 80),
      slogan: tenant.slogan.slice(0, 200),
      primaryColor: tenant.primaryColor,
      secondaryColor: tenant.secondaryColor,
      accentColor: tenant.accentColor,
      status: tenant.status,
      ownerId: uid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, tenantPath);
  }
}

export async function createOrUpdateTenantInFirestore(input: {
  tenantId: string;
  name: string;
  slug: string;
  slogan: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  status: 'active' | 'suspended' | 'onboarding';
}): Promise<void> {
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('Autenticação obrigatória para gerenciar comunidades.');
  }
  const path = `tenants/${input.tenantId}`;
  try {
    const ref = doc(db, 'tenants', input.tenantId);
    const existing = await getDoc(ref);
    if (!existing.exists()) {
      await setDoc(ref, {
        tenantId: input.tenantId,
        name: input.name.trim().slice(0, 120),
        slug: input.slug.trim().slice(0, 80),
        slogan: input.slogan.trim().slice(0, 200),
        primaryColor: input.primaryColor,
        secondaryColor: input.secondaryColor,
        accentColor: input.accentColor,
        status: input.status,
        ownerId: uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(ref, {
        name: input.name.trim().slice(0, 120),
        slogan: input.slogan.trim().slice(0, 200),
        primaryColor: input.primaryColor,
        secondaryColor: input.secondaryColor,
        accentColor: input.accentColor,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

// ============================================================================
// 3. CADASTRO DE MORADOR, MEMBERSHIP E ISOLAMENTO LGPD (Seção 8, 21 e 22)
// ============================================================================
export async function fetchResidentProfileAndMembership(
  tenantId: string,
  userId: string,
): Promise<{
  membership: MembershipRecord | null;
  privateProfile: ResidentPrivateRecord | null;
}> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return { membership: null, privateProfile: null };
  }

  const membershipPath = `tenants/${tenantId}/memberships/${userId}`;
  const privatePath = `tenants/${tenantId}/residentsPrivate/${userId}`;

  let membership: MembershipRecord | null = null;
  let privateProfile: ResidentPrivateRecord | null = null;

  try {
    const memSnap = await getDoc(doc(db, 'tenants', tenantId, 'memberships', userId));
    if (memSnap.exists()) {
      membership = memSnap.data() as MembershipRecord;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, membershipPath);
  }

  try {
    const privSnap = await getDoc(doc(db, 'tenants', tenantId, 'residentsPrivate', userId));
    if (privSnap.exists()) {
      privateProfile = privSnap.data() as ResidentPrivateRecord;
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, privatePath);
  }

  return { membership, privateProfile };
}

export async function registerOrUpdateResidentInFirestore(
  input: ResidentRegistrationInput,
  defaultTenantMeta: Tenant,
): Promise<{
  membership: MembershipRecord;
  privateProfile: ResidentPrivateRecord;
}> {
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Você precisa estar autenticado para concluir o cadastro de morador.');
  }
  if (!currentUser.emailVerified) {
    throw new Error(
      'Confirme seu e-mail (pelo link enviado à sua caixa de entrada) antes de enviar o cadastro.',
    );
  }

  const validation = validateResidentRegistrationInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  // Se o usuário for o Super Admin, garante que o documento do tenant exista no Firestore
  if (isBootstrappedSuperAdminEmail(currentUser.email)) {
    await ensureTenantProvisionedInFirestore(defaultTenantMeta);
  }

  // BUG-002: garante que o token enviado ao Firestore já contenha email_verified=true
  // (cadastros interrompidos são retomados sem precisar sair da conta).
  await ensureVerifiedIdToken(currentUser, (err) =>
    logTechnicalError('auth.ensureVerifiedIdToken', err),
  );

  const tenantPath = `tenants/${input.tenantId}`;
  const tenantRef = doc(db, 'tenants', input.tenantId);
  let tenantSnap;
  try {
    tenantSnap = await getDoc(tenantRef);
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, tenantPath);
  }
  if (!tenantSnap.exists()) {
    throw new Error(
      `O tenant "${input.tenantId}" ainda não foi inicializado no Cloud Firestore pelo Super Admin MODTRAX.`,
    );
  }

  const userRef = doc(db, 'users', input.userId);
  const membershipRef = doc(db, 'tenants', input.tenantId, 'memberships', input.userId);
  const privateRef = doc(db, 'tenants', input.tenantId, 'residentsPrivate', input.userId);

  const readOrExplain = async (ref: typeof userRef, path: string) => {
    try {
      return await getDoc(ref);
    } catch (error) {
      handleFirestoreError(error, OperationType.GET, path);
    }
  };
  const [userSnap, memSnap, privSnap] = await Promise.all([
    readOrExplain(userRef, `users/${input.userId}`),
    readOrExplain(membershipRef, `tenants/${input.tenantId}/memberships/${input.userId}`),
    readOrExplain(privateRef, `tenants/${input.tenantId}/residentsPrivate/${input.userId}`),
  ]);

  const isSuper = isBootstrappedSuperAdminEmail(currentUser.email);
  const initialRole = isSuper ? UserRole.SUPER_ADMIN_MODTRAX : UserRole.RESIDENT;
  const initialStatus = isSuper ? ApprovalStatus.APPROVED : ApprovalStatus.PENDING_APPROVAL;

  const cleanFullName = input.fullName.trim().slice(0, 120);
  const cleanEmail = input.email.trim().slice(0, 160);
  const cleanPhone = input.phone.trim().slice(0, 32);
  const cleanStreet = input.street.trim().slice(0, 120);
  const cleanHouseNumber = input.houseNumber.trim().slice(0, 24);
  const cleanPhotoUrl = (input.photoUrl || '').trim().slice(0, 500);

  // TRAVA DO LOTE: após o primeiro envio do cadastro, o morador não altera o lote.
  // Somente a administração corrige (updateResidentLotByAdmin). Regras Firestore
  // aplicam a mesma trava no servidor.
  if (privSnap.exists() && !isSuper) {
    const lockedLot = String((privSnap.data() as ResidentPrivateRecord).houseNumber || '');
    if (lockedLot && lockedLot !== cleanHouseNumber) {
      throw new Error(LOT_LOCKED_MESSAGE);
    }
  }

  const batch = writeBatch(db);

  // 1. Documento público /users/{userId}
  if (!userSnap.exists()) {
    batch.set(userRef, {
      uid: input.userId,
      displayName: cleanFullName,
      defaultTenantId: input.tenantId,
      approvalStatus: initialStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(userRef, {
      displayName: cleanFullName,
      updatedAt: serverTimestamp(),
    });
  }

  // 2. Documento /tenants/{tenantId}/memberships/{userId}
  const membershipId = `${input.tenantId}_${input.userId}`.slice(0, 128);
  let resultingRole = initialRole;
  let resultingStatus = initialStatus;

  if (!memSnap.exists()) {
    batch.set(membershipRef, {
      membershipId,
      tenantId: input.tenantId,
      userId: input.userId,
      displayName: cleanFullName,
      role: initialRole,
      status: initialStatus,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    const existingMem = memSnap.data() as MembershipRecord;
    resultingRole = existingMem.role;
    resultingStatus = existingMem.status;
    batch.update(membershipRef, {
      displayName: cleanFullName,
      updatedAt: serverTimestamp(),
    });
  }

  // 3. Documento privado LGPD /tenants/{tenantId}/residentsPrivate/{userId}
  if (!privSnap.exists()) {
    batch.set(privateRef, {
      userId: input.userId,
      tenantId: input.tenantId,
      fullName: cleanFullName,
      email: cleanEmail,
      phone: cleanPhone,
      street: cleanStreet,
      houseNumber: cleanHouseNumber,
      photoUrl: cleanPhotoUrl,
      commPush: Boolean(input.commPush),
      commEmail: Boolean(input.commEmail),
      commWhatsapp: Boolean(input.commWhatsapp),
      lgpdConsent: true,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    batch.update(privateRef, {
      fullName: cleanFullName,
      phone: cleanPhone,
      street: cleanStreet,
      houseNumber: cleanHouseNumber,
      photoUrl: cleanPhotoUrl,
      commPush: Boolean(input.commPush),
      commEmail: Boolean(input.commEmail),
      commWhatsapp: Boolean(input.commWhatsapp),
      updatedAt: serverTimestamp(),
    });
  }

  try {
    await batch.commit();
  } catch (error) {
    handleFirestoreError(
      error,
      OperationType.WRITE,
      `batch users/${input.userId} + tenants/${input.tenantId}/memberships|residentsPrivate/${input.userId}`,
    );
  }

  return {
    membership: {
      membershipId,
      tenantId: input.tenantId,
      userId: input.userId,
      displayName: cleanFullName,
      role: resultingRole,
      status: resultingStatus,
    },
    privateProfile: {
      userId: input.userId,
      tenantId: input.tenantId,
      fullName: cleanFullName,
      email: cleanEmail,
      phone: cleanPhone,
      street: cleanStreet,
      houseNumber: cleanHouseNumber,
      photoUrl: cleanPhotoUrl,
      commPush: Boolean(input.commPush),
      commEmail: Boolean(input.commEmail),
      commWhatsapp: Boolean(input.commWhatsapp),
      lgpdConsent: true,
    },
  };
}

// ============================================================================
// 4. GESTÃO ADMINISTRATIVA DE MORADORES E PERMISSÕES RBAC (C01)
// ============================================================================
export async function listTenantResidentsForAdmin(
  tenantId: string,
): Promise<ResidentDirectoryItem[]> {
  if (!auth.currentUser || !auth.currentUser.emailVerified) {
    return [];
  }

  const membershipsPath = `tenants/${tenantId}/memberships`;
  const privatePath = `tenants/${tenantId}/residentsPrivate`;

  try {
    const memQuery = query(
      collection(db, 'tenants', tenantId, 'memberships'),
      where('tenantId', '==', tenantId),
      limit(50),
    );
    const privQuery = query(
      collection(db, 'tenants', tenantId, 'residentsPrivate'),
      where('tenantId', '==', tenantId),
      limit(50),
    );

    const [memSnap, privSnap] = await Promise.all([getDocs(memQuery), getDocs(privQuery)]);

    const privateByUser = new Map<string, ResidentPrivateRecord>();
    privSnap.forEach((docSnap) => {
      const data = docSnap.data() as ResidentPrivateRecord;
      privateByUser.set(data.userId, data);
    });

    const directory: ResidentDirectoryItem[] = [];
    memSnap.forEach((docSnap) => {
      const membership = docSnap.data() as MembershipRecord;
      directory.push({
        membership,
        privateInfo: privateByUser.get(membership.userId),
      });
    });

    return directory;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `${membershipsPath} | ${privatePath}`);
  }
}

/** Correção do lote pela administração (Master ou gestor da comunidade). */
export async function updateResidentLotByAdmin(input: {
  tenantId: string;
  targetUserId: string;
  lot: string;
}): Promise<string> {
  const cleanLot = stripLotPrefix(input.lot);
  const lotError = validateLotIdentifier(cleanLot);
  if (lotError) throw new Error(lotError);
  const houseNumber = `Lote ${cleanLot}`;
  const path = `tenants/${input.tenantId}/residentsPrivate/${input.targetUserId}`;
  try {
    await updateDoc(doc(db, 'tenants', input.tenantId, 'residentsPrivate', input.targetUserId), {
      houseNumber,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
  return houseNumber;
}

export async function updateResidentMembershipByAdmin(input: {
  tenantId: string;
  targetUserId: string;
  role: UserRole;
  status: ApprovalStatus;
  displayName: string;
}): Promise<void> {
  const path = `tenants/${input.tenantId}/memberships/${input.targetUserId}`;
  try {
    const ref = doc(db, 'tenants', input.tenantId, 'memberships', input.targetUserId);
    await updateDoc(ref, {
      role: input.role,
      status: input.status,
      displayName: input.displayName.trim().slice(0, 120),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}
