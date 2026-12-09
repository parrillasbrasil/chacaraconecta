/**
 * CHÁCARA CONECTA — SERVIÇO DO GUIA COMERCIAL EXTERNO (CICLO C16)
 * Desenvolvido por MODTRAX | Versão 0.4.0
 *
 * Gerencia o catálogo curado de comércios e prestadores externos
 * (`/tenants/{tenantId}/commercialGuide/{businessId}`) com isolamento
 * multi-tenant, validação alinhada às Security Rules e `handleFirestoreError`.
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
  CommercialGuideItem,
  CommercialGuideStatus,
  CommercialGuideUpsertInput,
  sortCommercialGuideItems,
  validateCommercialGuideInput,
} from '../domain/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export function mapCommercialGuideDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): CommercialGuideItem {
  const rawStatus = String(data.status || 'active');
  const status: CommercialGuideStatus = rawStatus === 'inactive' ? 'inactive' : 'active';
  const displayOrder = Number.isFinite(Number(data.displayOrder))
    ? Math.max(0, Math.min(999, Math.trunc(Number(data.displayOrder))))
    : 10;

  return {
    businessId: String(data.businessId || docId),
    tenantId: String(data.tenantId || tenantId),
    section: data.section === 'chacara' ? 'chacara' : 'externo',
    listingType: data.listingType === 'prestador' ? 'prestador' : 'empresa',
    name: String(data.name || ''),
    category: String(data.category || 'Outros Serviços'),
    description: String(data.description || ''),
    address: String(data.address || ''),
    openingHours: String(data.openingHours || ''),
    phone: String(data.phone || ''),
    whatsapp: String(data.whatsapp || ''),
    instagram: String(data.instagram || ''),
    websiteUrl: String(data.websiteUrl || ''),
    logoUrl: String(data.logoUrl || ''),
    deliveryAvailable: Boolean(data.deliveryAvailable),
    featured: Boolean(data.featured),
    displayOrder,
    status,
    authorId: String(data.authorId || ''),
    isDemoData: false,
  };
}

/**
 * Comprime logotipo ou imagem do comércio no navegador para persistência segura no Firestore.
 */
export async function compressCommercialGuideImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler o arquivo de imagem selecionado.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido ou corrompido.'));
      img.onload = () => {
        const maxWidth = 480;
        const maxHeight = 320;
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
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        const mimeType = file.type === 'image/png' ? 'image/png' : 'image/jpeg';
        const dataUrl = canvas.toDataURL(mimeType, mimeType === 'image/png' ? 0.88 : 0.82);
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

/**
 * Lista todos os itens do Guia Comercial Externo do tenant com limite seguro de cota.
 */
export async function listTenantCommercialGuideFromFirestore(
  tenantId: string,
): Promise<CommercialGuideItem[]> {
  const path = `tenants/${tenantId}/commercialGuide`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(100));
    const snap = await getDocs(q);
    return sortCommercialGuideItems(
      snap.docs.map((d) => mapCommercialGuideDoc(d.id, tenantId, d.data())),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Cria ou atualiza um estabelecimento no Guia Comercial Externo no Cloud Firestore.
 */
export async function saveCommercialGuideItemInFirestore(
  input: CommercialGuideUpsertInput,
  isExistingFirestoreDoc: boolean,
): Promise<CommercialGuideItem> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error(
      'É necessário estar autenticado com e-mail verificado para gerenciar o Guia Comercial no Cloud Firestore.',
    );
  }

  const normalizedDisplayOrder = Math.max(0, Math.min(999, Math.trunc(input.displayOrder ?? 10)));
  const normalizedInput: CommercialGuideUpsertInput = {
    ...input,
    displayOrder: normalizedDisplayOrder,
  };

  const validation = validateCommercialGuideInput(normalizedInput);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/commercialGuide/${input.businessId}`;
  const ref = doc(db, 'tenants', input.tenantId, 'commercialGuide', input.businessId);

  const payloadFields = {
    section: input.section,
    listingType: input.listingType,
    name: input.name.trim(),
    category: input.category.trim(),
    description: input.description.trim(),
    address: (input.address || '').trim(),
    openingHours: (input.openingHours || '').trim(),
    phone: (input.phone || '').trim(),
    whatsapp: (input.whatsapp || '').trim(),
    instagram: (input.instagram || '').trim(),
    websiteUrl: (input.websiteUrl || '').trim(),
    logoUrl: (input.logoUrl || '').trim(),
    deliveryAvailable: Boolean(input.deliveryAvailable),
    featured: Boolean(input.featured),
    displayOrder: normalizedDisplayOrder,
    status: input.status,
  };

  try {
    if (isExistingFirestoreDoc) {
      await updateDoc(ref, {
        ...payloadFields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        businessId: input.businessId,
        tenantId: input.tenantId,
        ...payloadFields,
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

  return mapCommercialGuideDoc(input.businessId, input.tenantId, {
    ...payloadFields,
    businessId: input.businessId,
    tenantId: input.tenantId,
    authorId: user.uid,
  });
}

/**
 * Exclui definitivamente um item do Guia Comercial Externo no Cloud Firestore.
 */
export async function deleteCommercialGuideItemFromFirestore(
  tenantId: string,
  businessId: string,
): Promise<void> {
  const docPath = `tenants/${tenantId}/commercialGuide/${businessId}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'commercialGuide', businessId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
