/**
 * CHÁCARA CONECTA — SERVIÇO DE GASTRONOMIA E CARDÁPIOS (CICLO C06)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Gerencia estabelecimentos gastronômicos (`/tenants/{tenantId}/foodPartners/{partnerId}`)
 * e subcoleção de itens de cardápio (`/tenants/{tenantId}/foodPartners/{partnerId}/menuItems/{itemId}`)
 * no Cloud Firestore com validações sincronizadas ao `firebase-blueprint.json` e `handleFirestoreError`.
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
} from 'firebase/firestore';
import {
  FOOD_PARTNER_CATEGORY_LABELS,
  FoodMenuItem,
  FoodMenuItemInput,
  FoodPartner,
  FoodPartnerCategory,
  FoodPartnerUpsertInput,
  validateFoodMenuItemInput,
  validateFoodPartnerInput,
} from '../domain/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

const DEFAULT_FOOD_COVER = '/src/assets/images/food_parrilla_truck_1796588530131.jpg';

export function mapFoodPartnerDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): FoodPartner {
  const rawCat = String(data.category || 'other') as FoodPartnerCategory;
  const category: FoodPartnerCategory =
    rawCat in FOOD_PARTNER_CATEGORY_LABELS ? rawCat : 'other';

  return {
    partnerId: String(data.partnerId || docId),
    tenantId: String(data.tenantId || tenantId),
    name: String(data.name || ''),
    category,
    categoryLabel: FOOD_PARTNER_CATEGORY_LABELS[category],
    description: String(data.description || ''),
    coverImage: String(data.coverImage || '').trim() || DEFAULT_FOOD_COVER,
    servingToday: typeof data.servingToday === 'boolean' ? data.servingToday : data.status === 'active',
    scheduleSummary: String(data.scheduleSummary || 'Agenda comunitária'),
    hours: String(data.hours || 'Consultar horários'),
    whatsapp: String(data.whatsapp || ''),
    instagram: String(data.instagram || ''),
    dietaryFlags: {
      hasVegetarian: Boolean(data.hasVegetarian),
      hasVegan: Boolean(data.hasVegan),
      glutenInfo:
        String(data.glutenInfo || '').trim() ||
        'Consulte a declaração de alergênicos do estabelecimento.',
      lactoseInfo:
        String(data.lactoseInfo || '').trim() ||
        'Consulte a declaração de alergênicos do estabelecimento.',
    },
    allergenDisclaimer: String(data.allergenDisclaimer || ''),
    menuPdfUrl: String(data.menuPdfUrl || ''),
    featuredItems: [],
    eventIds: Array.isArray(data.eventIds) ? data.eventIds.map(String).slice(0, 20) : [],
    ownerId: String(data.ownerId || ''),
    status: data.status === 'inactive' ? 'inactive' : 'active',
    isDemoData: false,
  };
}

/**
 * Lista todos os estabelecimentos gastronômicos do tenant (ativos e inativos) com limite de cota.
 */
export async function listAllTenantFoodPartnersFromFirestore(
  tenantId: string,
): Promise<FoodPartner[]> {
  const path = `tenants/${tenantId}/foodPartners`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(50));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapFoodPartnerDoc(d.id, tenantId, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Cria ou atualiza um estabelecimento gastronômico no Cloud Firestore.
 */
export async function saveFoodPartnerInFirestore(
  input: FoodPartnerUpsertInput,
  isExistingFirestoreDoc: boolean,
): Promise<FoodPartner> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error(
      'É necessário estar autenticado com e-mail verificado para gerenciar estabelecimentos no Cloud Firestore.',
    );
  }

  const validation = validateFoodPartnerInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/foodPartners/${input.partnerId}`;
  const ref = doc(db, 'tenants', input.tenantId, 'foodPartners', input.partnerId);
  const sanitizedEventIds = Array.from(new Set(input.eventIds.map((e) => e.trim()).filter(Boolean))).slice(
    0,
    20,
  );
  const coverImage = (input.coverImage || '').trim() || DEFAULT_FOOD_COVER;

  try {
    if (isExistingFirestoreDoc) {
      await updateDoc(ref, {
        name: input.name.trim(),
        category: input.category,
        description: input.description.trim(),
        coverImage,
        servingToday: Boolean(input.servingToday),
        scheduleSummary: (input.scheduleSummary || '').trim() || 'Agenda comunitária',
        hours: (input.hours || '').trim() || 'Consultar horários',
        whatsapp: (input.whatsapp || '').trim(),
        instagram: (input.instagram || '').trim(),
        hasVegetarian: Boolean(input.hasVegetarian),
        hasVegan: Boolean(input.hasVegan),
        glutenInfo: (input.glutenInfo || '').trim(),
        lactoseInfo: (input.lactoseInfo || '').trim(),
        allergenDisclaimer: input.allergenDisclaimer.trim(),
        menuPdfUrl: (input.menuPdfUrl || '').trim(),
        eventIds: sanitizedEventIds,
        status: input.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        partnerId: input.partnerId,
        tenantId: input.tenantId,
        name: input.name.trim(),
        category: input.category,
        description: input.description.trim(),
        coverImage,
        servingToday: Boolean(input.servingToday),
        scheduleSummary: (input.scheduleSummary || '').trim() || 'Agenda comunitária',
        hours: (input.hours || '').trim() || 'Consultar horários',
        whatsapp: (input.whatsapp || '').trim(),
        instagram: (input.instagram || '').trim(),
        hasVegetarian: Boolean(input.hasVegetarian),
        hasVegan: Boolean(input.hasVegan),
        glutenInfo: (input.glutenInfo || '').trim(),
        lactoseInfo: (input.lactoseInfo || '').trim(),
        allergenDisclaimer: input.allergenDisclaimer.trim(),
        menuPdfUrl: (input.menuPdfUrl || '').trim(),
        eventIds: sanitizedEventIds,
        ownerId: user.uid,
        status: input.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isExistingFirestoreDoc ? OperationType.UPDATE : OperationType.CREATE,
      docPath,
    );
  }

  return mapFoodPartnerDoc(input.partnerId, input.tenantId, {
    ...input,
    name: input.name.trim(),
    description: input.description.trim(),
    coverImage,
    scheduleSummary: (input.scheduleSummary || '').trim() || 'Agenda comunitária',
    hours: (input.hours || '').trim() || 'Consultar horários',
    whatsapp: (input.whatsapp || '').trim(),
    instagram: (input.instagram || '').trim(),
    glutenInfo: (input.glutenInfo || '').trim(),
    lactoseInfo: (input.lactoseInfo || '').trim(),
    allergenDisclaimer: input.allergenDisclaimer.trim(),
    eventIds: sanitizedEventIds,
    ownerId: user.uid,
  });
}

/**
 * Exclui um estabelecimento gastronômico no Cloud Firestore (Administração Oficial).
 */
export async function deleteFoodPartnerFromFirestore(
  tenantId: string,
  partnerId: string,
): Promise<void> {
  const docPath = `tenants/${tenantId}/foodPartners/${partnerId}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'foodPartners', partnerId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

/**
 * Lista os itens de cardápio de um estabelecimento na subcoleção `/menuItems`.
 */
export async function listPartnerMenuItemsFromFirestore(
  tenantId: string,
  partnerId: string,
): Promise<FoodMenuItem[]> {
  const path = `tenants/${tenantId}/foodPartners/${partnerId}/menuItems`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('partnerId', '==', partnerId),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        itemId: String(data.itemId || d.id),
        tenantId: String(data.tenantId || tenantId),
        partnerId: String(data.partnerId || partnerId),
        name: String(data.name || ''),
        category: String(data.category || 'Prato Principal'),
        description: String(data.description || ''),
        priceLabel: String(data.priceLabel || ''),
        isVegetarian: Boolean(data.isVegetarian),
        isVegan: Boolean(data.isVegan),
        allergenNote: String(data.allergenNote || ''),
        available: data.available !== false,
        authorId: String(data.authorId || ''),
        isDemoData: false,
      } satisfies FoodMenuItem;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Cria ou atualiza um item de cardápio na subcoleção `/menuItems`.
 */
export async function saveFoodMenuItemInFirestore(
  input: FoodMenuItemInput,
  isExistingFirestoreDoc: boolean,
): Promise<FoodMenuItem> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para salvar itens de cardápio.');
  }

  const validation = validateFoodMenuItemInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/foodPartners/${input.partnerId}/menuItems/${input.itemId}`;
  const ref = doc(
    db,
    'tenants',
    input.tenantId,
    'foodPartners',
    input.partnerId,
    'menuItems',
    input.itemId,
  );

  try {
    if (isExistingFirestoreDoc) {
      await updateDoc(ref, {
        name: input.name.trim(),
        category: input.category.trim(),
        description: input.description.trim(),
        priceLabel: input.priceLabel.trim(),
        isVegetarian: Boolean(input.isVegetarian),
        isVegan: Boolean(input.isVegan),
        allergenNote: (input.allergenNote || '').trim(),
        available: Boolean(input.available),
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        itemId: input.itemId,
        tenantId: input.tenantId,
        partnerId: input.partnerId,
        name: input.name.trim(),
        category: input.category.trim(),
        description: input.description.trim(),
        priceLabel: input.priceLabel.trim(),
        isVegetarian: Boolean(input.isVegetarian),
        isVegan: Boolean(input.isVegan),
        allergenNote: (input.allergenNote || '').trim(),
        available: Boolean(input.available),
        authorId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(
      error,
      isExistingFirestoreDoc ? OperationType.UPDATE : OperationType.CREATE,
      docPath,
    );
  }

  return {
    itemId: input.itemId,
    tenantId: input.tenantId,
    partnerId: input.partnerId,
    name: input.name.trim(),
    category: input.category.trim(),
    description: input.description.trim(),
    priceLabel: input.priceLabel.trim(),
    isVegetarian: Boolean(input.isVegetarian),
    isVegan: Boolean(input.isVegan),
    allergenNote: (input.allergenNote || '').trim(),
    available: Boolean(input.available),
    authorId: user.uid,
    isDemoData: false,
  };
}

/**
 * Exclui um item de cardápio no Cloud Firestore.
 */
export async function deleteFoodMenuItemFromFirestore(
  tenantId: string,
  partnerId: string,
  itemId: string,
): Promise<void> {
  const docPath = `tenants/${tenantId}/foodPartners/${partnerId}/menuItems/${itemId}`;
  try {
    await deleteDoc(
      doc(db, 'tenants', tenantId, 'foodPartners', partnerId, 'menuItems', itemId),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

/**
 * Envia o cardápio em PDF ao backend (volume persistente do VPS) e devolve o caminho público.
 * O caminho retornado deve ser salvo em `menuPdfUrl` do estabelecimento.
 */
export async function uploadMenuPdfToServer(
  tenantId: string,
  partnerId: string,
  file: File,
): Promise<string> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Entre com uma conta de e-mail verificado para enviar o cardápio.');
  }
  if (file.type && file.type !== 'application/pdf') {
    throw new Error('Selecione um arquivo PDF.');
  }
  if (file.size > 10 * 1024 * 1024) {
    throw new Error('O PDF deve ter no máximo 10 MB.');
  }
  const token = await user.getIdToken();
  const params = new URLSearchParams({ tenantId, partnerId });
  const resp = await fetch(`/api/v1/uploads/menu-pdf?${params.toString()}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/pdf' },
    body: file,
  });
  const data = (await resp.json().catch(() => ({}))) as { ok?: boolean; url?: string; error?: string };
  if (!resp.ok || !data.ok || !data.url) {
    throw new Error(data.error || `Falha ao enviar o PDF (HTTP ${resp.status}).`);
  }
  return data.url;
}
