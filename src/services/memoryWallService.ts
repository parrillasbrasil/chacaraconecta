/**
 * CHÁCARA CONECTA — SERVIÇO DO MURAL DE MEMÓRIAS (CICLO C17)
 * Desenvolvido por MODTRAX | Versão 0.5.0
 *
 * Gerencia álbuns oficiais (`/tenants/{tenantId}/memoryAlbums/{albumId}`),
 * fotos moderadas (`/tenants/{tenantId}/memoryPhotos/{photoId}`) e curtidas
 * atômicas (`/likes/{userId}`) com isolamento multi-tenant e `handleFirestoreError`.
 */

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  MemoryAlbum,
  MemoryAlbumStatus,
  MemoryAlbumUpsertInput,
  MemoryPhoto,
  MemoryPhotoCreateInput,
  MemoryPhotoModerationStatus,
  MemoryPhotoOrigin,
  sortMemoryAlbums,
  sortMemoryPhotos,
  validateMemoryAlbumInput,
  validateMemoryPhotoInput,
} from '../domain/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

function formatTimestampLabel(value: unknown): string {
  if (
    value &&
    typeof value === 'object' &&
    'toDate' in value &&
    typeof (value as { toDate: () => Date }).toDate === 'function'
  ) {
    return (value as { toDate: () => Date }).toDate().toLocaleDateString('pt-BR');
  }
  return new Date().toLocaleDateString('pt-BR');
}

export function mapMemoryAlbumDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): MemoryAlbum {
  const rawStatus = String(data.status || 'published');
  const status: MemoryAlbumStatus =
    rawStatus === 'draft' || rawStatus === 'archived' ? rawStatus : 'published';
  const editionYear = Number.isFinite(Number(data.editionYear))
    ? Math.max(2024, Math.min(2035, Math.trunc(Number(data.editionYear))))
    : 2026;
  const displayOrder = Number.isFinite(Number(data.displayOrder))
    ? Math.max(0, Math.min(999, Math.trunc(Number(data.displayOrder))))
    : 10;

  return {
    albumId: String(data.albumId || docId),
    tenantId: String(data.tenantId || tenantId),
    title: String(data.title || ''),
    description: String(data.description || ''),
    editionYear,
    eventId: String(data.eventId || ''),
    eventTitle: String(data.eventTitle || ''),
    eventDateLabel: String(data.eventDateLabel || ''),
    coverPhotoUrl: String(data.coverPhotoUrl || ''),
    allowResidentSubmissions: Boolean(data.allowResidentSubmissions),
    displayOrder,
    status,
    authorId: String(data.authorId || ''),
    isDemoData: false,
  };
}

export function mapMemoryPhotoDoc(
  docId: string,
  tenantId: string,
  data: Record<string, unknown>,
): MemoryPhoto {
  const rawOrigin = String(data.submissionOrigin || 'admin');
  const submissionOrigin: MemoryPhotoOrigin = rawOrigin === 'resident' ? 'resident' : 'admin';
  const rawMod = String(data.moderationStatus || 'pending');
  const moderationStatus: MemoryPhotoModerationStatus =
    rawMod === 'approved' || rawMod === 'rejected' ? rawMod : 'pending';
  const likesCount = Number.isFinite(Number(data.likesCount))
    ? Math.max(0, Math.trunc(Number(data.likesCount)))
    : 0;

  return {
    photoId: String(data.photoId || docId),
    tenantId: String(data.tenantId || tenantId),
    albumId: String(data.albumId || ''),
    caption: String(data.caption || ''),
    photoUrl: String(data.photoUrl || ''),
    photographerName: String(data.photographerName || ''),
    submittedByUserId: String(data.submittedByUserId || ''),
    submissionOrigin,
    moderationStatus,
    moderatedByName: String(data.moderatedByName || ''),
    likesCount,
    featured: Boolean(data.featured),
    createdAtLabel: formatTimestampLabel(data.createdAt),
    isDemoData: false,
  };
}

/**
 * Comprime fotos enviadas para o Mural de Memórias em JPEG otimizado (< 220 KB)
 * respeitando o limite estrutural de 350.000 caracteres do blueprint Firestore.
 */
export async function compressMemoryImageFile(file: File): Promise<string> {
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
        ctx.clearRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        let quality = 0.8;
        let dataUrl = canvas.toDataURL('image/jpeg', quality);
        while (dataUrl.length > 330000 && quality > 0.4) {
          quality -= 0.1;
          dataUrl = canvas.toDataURL('image/jpeg', quality);
        }
        resolve(dataUrl);
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export async function listTenantMemoryAlbumsFromFirestore(
  tenantId: string,
): Promise<MemoryAlbum[]> {
  const path = `tenants/${tenantId}/memoryAlbums`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(60));
    const snap = await getDocs(q);
    return sortMemoryAlbums(
      snap.docs.map((d) => mapMemoryAlbumDoc(d.id, tenantId, d.data())),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function listTenantMemoryPhotosFromFirestore(
  tenantId: string,
): Promise<MemoryPhoto[]> {
  const path = `tenants/${tenantId}/memoryPhotos`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(150));
    const snap = await getDocs(q);
    return sortMemoryPhotos(
      snap.docs.map((d) => mapMemoryPhotoDoc(d.id, tenantId, d.data())),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function saveMemoryAlbumInFirestore(
  input: MemoryAlbumUpsertInput,
  isExistingFirestoreDoc: boolean,
): Promise<MemoryAlbum> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação verificada obrigatória para gerenciar álbuns do Mural de Memórias.');
  }

  const normalizedInput: MemoryAlbumUpsertInput = {
    ...input,
    editionYear: Math.max(2024, Math.min(2035, Math.trunc(input.editionYear))),
    displayOrder: Math.max(0, Math.min(999, Math.trunc(input.displayOrder ?? 10))),
  };
  const validation = validateMemoryAlbumInput(normalizedInput);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/memoryAlbums/${input.albumId}`;
  const ref = doc(db, 'tenants', input.tenantId, 'memoryAlbums', input.albumId);

  const fields = {
    title: input.title.trim(),
    description: input.description.trim(),
    editionYear: normalizedInput.editionYear,
    eventId: (input.eventId || '').trim(),
    eventTitle: (input.eventTitle || '').trim(),
    eventDateLabel: (input.eventDateLabel || '').trim(),
    coverPhotoUrl: (input.coverPhotoUrl || '').trim(),
    allowResidentSubmissions: Boolean(input.allowResidentSubmissions),
    displayOrder: normalizedInput.displayOrder,
    status: input.status,
  };

  try {
    if (isExistingFirestoreDoc) {
      await updateDoc(ref, {
        ...fields,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        albumId: input.albumId,
        tenantId: input.tenantId,
        ...fields,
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

  return mapMemoryAlbumDoc(input.albumId, input.tenantId, {
    ...fields,
    albumId: input.albumId,
    tenantId: input.tenantId,
    authorId: user.uid,
  });
}

export async function deleteMemoryAlbumFromFirestore(
  tenantId: string,
  albumId: string,
): Promise<void> {
  const docPath = `tenants/${tenantId}/memoryAlbums/${albumId}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'memoryAlbums', albumId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

export async function createMemoryPhotoInFirestore(
  input: MemoryPhotoCreateInput,
): Promise<MemoryPhoto> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação verificada obrigatória para enviar fotos ao Mural de Memórias.');
  }

  const moderationStatus: MemoryPhotoModerationStatus =
    input.submissionOrigin === 'resident'
      ? 'pending'
      : input.moderationStatus || 'approved';
  const featured = input.submissionOrigin === 'resident' ? false : Boolean(input.featured);

  const normalizedInput: MemoryPhotoCreateInput = {
    ...input,
    moderationStatus,
    featured,
  };
  const validation = validateMemoryPhotoInput(normalizedInput);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/memoryPhotos/${input.photoId}`;
  const ref = doc(db, 'tenants', input.tenantId, 'memoryPhotos', input.photoId);

  const payload = {
    photoId: input.photoId,
    tenantId: input.tenantId,
    albumId: input.albumId,
    caption: input.caption.trim(),
    photoUrl: input.photoUrl.trim(),
    photographerName: input.photographerName.trim(),
    submittedByUserId: user.uid,
    submissionOrigin: input.submissionOrigin,
    moderationStatus,
    moderatedByName: input.submissionOrigin === 'admin' ? user.displayName || 'Gestor geral' : '',
    likesCount: 0,
    featured,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }

  return mapMemoryPhotoDoc(input.photoId, input.tenantId, payload);
}

export async function moderateMemoryPhotoInFirestore(
  tenantId: string,
  photoId: string,
  updates: {
    moderationStatus?: MemoryPhotoModerationStatus;
    featured?: boolean;
    caption?: string;
    photographerName?: string;
    moderatedByName?: string;
  },
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação verificada obrigatória para moderar fotos no Mural de Memórias.');
  }

  const docPath = `tenants/${tenantId}/memoryPhotos/${photoId}`;
  const ref = doc(db, 'tenants', tenantId, 'memoryPhotos', photoId);

  const payload: Record<string, unknown> = {
    updatedAt: serverTimestamp(),
  };
  if (updates.moderationStatus !== undefined) payload.moderationStatus = updates.moderationStatus;
  if (updates.featured !== undefined) payload.featured = Boolean(updates.featured);
  if (updates.caption !== undefined) payload.caption = updates.caption.trim();
  if (updates.photographerName !== undefined) {
    payload.photographerName = updates.photographerName.trim();
  }
  if (updates.moderatedByName !== undefined) {
    payload.moderatedByName = updates.moderatedByName.trim();
  }

  try {
    await updateDoc(ref, payload);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }
}

export async function deleteMemoryPhotoFromFirestore(
  tenantId: string,
  photoId: string,
): Promise<void> {
  const docPath = `tenants/${tenantId}/memoryPhotos/${photoId}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'memoryPhotos', photoId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

/**
 * Alterna a curtida única do morador aprovado de forma atômica via `runTransaction`,
 * sincronizando `/memoryPhotos/{photoId}/likes/{userId}` e `likesCount` (+/- 1).
 */
export async function toggleMemoryPhotoLikeInFirestore(
  tenantId: string,
  photoId: string,
): Promise<{ liked: boolean; likesCount: number }> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Faça login com conta verificada para curtir lembranças no Mural.');
  }

  const photoPath = `tenants/${tenantId}/memoryPhotos/${photoId}`;
  const photoRef = doc(db, 'tenants', tenantId, 'memoryPhotos', photoId);
  const likeRef = doc(db, 'tenants', tenantId, 'memoryPhotos', photoId, 'likes', user.uid);

  try {
    return await runTransaction(db, async (tx) => {
      const [photoSnap, likeSnap] = await Promise.all([tx.get(photoRef), tx.get(likeRef)]);
      if (!photoSnap.exists()) {
        throw new Error('Foto não encontrada no Mural de Memórias.');
      }
      const currentLikes = Math.max(0, Math.trunc(Number(photoSnap.data().likesCount) || 0));

      if (likeSnap.exists()) {
        const nextLikes = Math.max(0, currentLikes - 1);
        tx.delete(likeRef);
        tx.update(photoRef, {
          likesCount: nextLikes,
          updatedAt: serverTimestamp(),
        });
        return { liked: false, likesCount: nextLikes };
      }

      const nextLikes = currentLikes + 1;
      tx.set(likeRef, {
        likeId: user.uid,
        tenantId,
        photoId,
        userId: user.uid,
        createdAt: serverTimestamp(),
      });
      tx.update(photoRef, {
        likesCount: nextLikes,
        updatedAt: serverTimestamp(),
      });
      return { liked: true, likesCount: nextLikes };
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, photoPath);
  }
}
