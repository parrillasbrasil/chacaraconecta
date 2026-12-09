/**
 * CHÁCARA CONECTA — SERVIÇO PET DO CHÁCARA
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Cadastro comunitário de pets dos moradores em `/tenants/{tenantId}/pets/{petId}`
 * (foto, nome do pet, espécie/raça, nome e telefone do tutor, endereço no bairro e status),
 * restrito exclusivamente a moradores aprovados do tenant (isolamento multi-tenant + LGPD).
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
  CommunityPet,
  CommunityPetInput,
  PetSpecies,
  PetStatus,
  validateCommunityPetInput,
} from '../domain/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

function formatFirestoreDate(val: unknown): string {
  if (
    val &&
    typeof val === 'object' &&
    'toDate' in val &&
    typeof (val as { toDate: () => Date }).toDate === 'function'
  ) {
    return (val as { toDate: () => Date }).toDate().toLocaleDateString('pt-BR');
  }
  return new Date().toLocaleDateString('pt-BR');
}

export async function listCommunityPetsFromFirestore(
  tenantId: string,
): Promise<CommunityPet[]> {
  const path = `tenants/${tenantId}/pets`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(100));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const rawSpecies = String(data.species || 'dog');
      const species: PetSpecies =
        rawSpecies === 'cat' || rawSpecies === 'other' ? rawSpecies : 'dog';
      const status: PetStatus = data.status === 'lost' ? 'lost' : 'active';

      return {
        petId: String(data.petId || d.id),
        tenantId: String(data.tenantId || tenantId),
        ownerUserId: String(data.ownerUserId || ''),
        petName: String(data.petName || 'Pet'),
        species,
        breed: data.breed ? String(data.breed) : undefined,
        ownerName: String(data.ownerName || 'Morador'),
        ownerPhone: String(data.ownerPhone || ''),
        address: String(data.address || ''),
        photoUrl: data.photoUrl ? String(data.photoUrl) : undefined,
        notes: data.notes ? String(data.notes) : undefined,
        status,
        createdAtLabel: formatFirestoreDate(data.createdAt),
        isDemoData: false,
      } satisfies CommunityPet;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveCommunityPetInFirestore(
  input: CommunityPetInput,
  existsInFirestore: boolean,
): Promise<CommunityPet> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para cadastrar um pet.');
  }

  const validation = validateCommunityPetInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/pets/${input.petId}`;
  const ref = doc(db, 'tenants', input.tenantId, 'pets', input.petId);

  const sanitized = {
    petName: input.petName.trim(),
    species: input.species,
    breed: (input.breed || '').trim(),
    ownerName: input.ownerName.trim(),
    ownerPhone: input.ownerPhone.trim(),
    address: input.address.trim(),
    photoUrl: (input.photoUrl || '').trim(),
    notes: (input.notes || '').trim(),
    status: input.status,
  };

  try {
    if (existsInFirestore) {
      await updateDoc(ref, {
        ...sanitized,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        petId: input.petId,
        tenantId: input.tenantId,
        ownerUserId: user.uid,
        ...sanitized,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }

  return {
    petId: input.petId,
    tenantId: input.tenantId,
    ownerUserId: user.uid,
    ...sanitized,
    breed: sanitized.breed || undefined,
    photoUrl: sanitized.photoUrl || undefined,
    notes: sanitized.notes || undefined,
    createdAtLabel: new Date().toLocaleDateString('pt-BR'),
    isDemoData: false,
  };
}

export async function deleteCommunityPetFromFirestore(
  tenantId: string,
  petId: string,
): Promise<void> {
  const docPath = `tenants/${tenantId}/pets/${petId}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'pets', petId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

/**
 * Redimensiona e comprime uma fotografia escolhida pelo morador no celular/computador
 * para um data URL JPEG otimizado (< ~150KB), compatível com armazenamento direto no Firestore.
 */
export function compressPetImageFile(file: File, maxDimension = 720, quality = 0.78): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!file.type.startsWith('image/')) {
      reject(new Error('Selecione um arquivo de imagem válido (JPG, PNG ou WebP).'));
      return;
    }
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Não foi possível ler a imagem selecionada.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Não foi possível processar a imagem selecionada.'));
      img.onload = () => {
        const scale = Math.min(1, maxDimension / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Não foi possível inicializar o processamento da imagem.'));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', quality);
        if (dataUrl.length > 380000) {
          resolve(canvas.toDataURL('image/jpeg', 0.55));
        } else {
          resolve(dataUrl);
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}
