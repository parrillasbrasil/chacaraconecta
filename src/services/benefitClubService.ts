/**
 * CHÁCARA CONECTA — CLUBE DE BENEFÍCIOS (v1)
 * Empresas parceiras em `/tenants/{tenantId}/benefitPartners/{benefitId}`.
 * A gestão cadastra direto; o morador sugere (status `pending`) e a gestão libera.
 */

import { useCallback, useEffect, useState } from 'react';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import {
  BenefitPartner,
  BenefitPartnerInput,
  parseModerationStatus,
  sortBenefitPartners,
  validateBenefitPartnerInput,
} from '../domain/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

const OPTIONAL_TEXT_FIELDS = ['address', 'whatsapp', 'instagram', 'websiteUrl', 'logoUrl', 'validUntil'] as const;

export function mapBenefitPartnerDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): BenefitPartner {
  const order = Number(data.displayOrder);
  return {
    benefitId: String(data.benefitId || docId),
    tenantId: String(data.tenantId || tenantId),
    companyName: String(data.companyName || ''),
    category: String(data.category || ''),
    description: String(data.description || ''),
    benefitHeadline: String(data.benefitHeadline || ''),
    benefitDetails: String(data.benefitDetails || ''),
    howToRedeem: String(data.howToRedeem || ''),
    address: String(data.address || ''),
    whatsapp: String(data.whatsapp || ''),
    instagram: String(data.instagram || ''),
    websiteUrl: String(data.websiteUrl || ''),
    logoUrl: String(data.logoUrl || ''),
    validUntil: String(data.validUntil || ''),
    displayOrder: Number.isFinite(order) ? Math.max(0, Math.min(999, Math.trunc(order))) : 10,
    status: parseModerationStatus(data.status),
    authorId: String(data.authorId || ''),
  };
}

export async function listBenefitPartnersFromFirestore(tenantId: string): Promise<BenefitPartner[]> {
  const path = `tenants/${tenantId}/benefitPartners`;
  try {
    const snap = await getDocs(
      query(collection(db, path), where('tenantId', '==', tenantId), limit(200)),
    );
    return sortBenefitPartners(snap.docs.map((d) => mapBenefitPartnerDoc(d.id, tenantId, d.data())));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveBenefitPartnerInFirestore(
  input: BenefitPartnerInput,
  existing: BenefitPartner | null,
): Promise<BenefitPartner> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Entre com uma conta de e-mail verificado para gerenciar o Clube de Benefícios.');
  }
  const validation = validateBenefitPartnerInput(input);
  if (!validation.valid) throw new Error(validation.errors.join(' '));

  const payload: Record<string, unknown> = {
    benefitId: input.benefitId,
    tenantId: input.tenantId,
    companyName: input.companyName.trim(),
    category: input.category.trim(),
    description: input.description.trim(),
    benefitHeadline: input.benefitHeadline.trim(),
    benefitDetails: input.benefitDetails.trim(),
    howToRedeem: input.howToRedeem.trim(),
    displayOrder: input.displayOrder,
    status: input.status,
    authorId: existing?.authorId || user.uid,
    updatedAt: serverTimestamp(),
  };
  for (const key of OPTIONAL_TEXT_FIELDS) {
    payload[key] = String(input[key] || '').trim();
  }
  const path = `tenants/${input.tenantId}/benefitPartners/${input.benefitId}`;
  try {
    if (existing) {
      await setDoc(doc(db, path), payload, { merge: true });
    } else {
      await setDoc(doc(db, path), { ...payload, createdAt: serverTimestamp() });
    }
  } catch (error) {
    handleFirestoreError(error, existing ? OperationType.UPDATE : OperationType.CREATE, path);
  }
  return mapBenefitPartnerDoc(input.benefitId, input.tenantId, payload);
}

export async function deleteBenefitPartnerFromFirestore(
  tenantId: string,
  benefitId: string,
): Promise<void> {
  const path = `tenants/${tenantId}/benefitPartners/${benefitId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/** Hook compartilhado entre o App do Morador e o Painel Master. */
export function useBenefitPartners(tenantId: string, firebaseUser: FirebaseUser | null) {
  const [items, setItems] = useState<BenefitPartner[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!firebaseUser || !firebaseUser.emailVerified) {
      setItems([]);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setItems(await listBenefitPartnersFromFirestore(tenantId));
    } catch {
      setError('Não foi possível carregar o Clube de Benefícios. Verifique sua conexão.');
    } finally {
      setLoading(false);
    }
  }, [firebaseUser, tenantId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const save = useCallback(
    async (input: BenefitPartnerInput) => {
      const existing = items.find((i) => i.benefitId === input.benefitId) || null;
      const saved = await saveBenefitPartnerInFirestore(input, existing);
      setItems((prev) =>
        sortBenefitPartners([saved, ...prev.filter((i) => i.benefitId !== saved.benefitId)]),
      );
      return saved;
    },
    [items],
  );

  const remove = useCallback(
    async (benefitId: string) => {
      await deleteBenefitPartnerFromFirestore(tenantId, benefitId);
      setItems((prev) => prev.filter((i) => i.benefitId !== benefitId));
    },
    [tenantId],
  );

  return { items, loading, error, refresh, save, remove };
}
