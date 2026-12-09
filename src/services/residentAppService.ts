/**
 * CHÁCARA CONECTA — SERVIÇO DO APLICATIVO DOS MORADORES (CICLO C04)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Integração real com o Cloud Firestore para:
 * - Confirmações de presença (RSVP) em `/tenants/{tenantId}/events/{eventId}/confirmations/{userId}`
 * - Sugestões comunitárias em `/tenants/{tenantId}/suggestions/{suggestionId}`
 * - Favoritos e leitura de notificações em `/tenants/{tenantId}/residentPreferences/{userId}`
 * - Leitura de Comunicados, Gastronomia e Patrocinadores do tenant autenticado.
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
  Announcement,
  EventConfirmationRecord,
  FoodPartner,
  ResidentPreferenceRecord,
  ResidentSuggestionRecord,
  Sponsor,
  SuggestionInput,
  SuggestionStatus,
  validateEventConfirmationInput,
  validateResidentPreferenceInput,
  validateSuggestionInput,
} from '../domain/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import { mapFoodPartnerDoc } from './gastronomyService';
import { mapSponsorDoc } from './sponsorService';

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

/**
 * Busca a confirmação de presença (RSVP) do morador para uma lista de eventos do Cloud Firestore.
 * Utiliza leituras pontuais (`getDoc`) para eficiência de cota e isolamento estrito por `userId`.
 */
export async function fetchResidentRsvpsFromFirestore(
  tenantId: string,
  eventIds: string[],
  userId: string,
): Promise<Record<string, EventConfirmationRecord>> {
  const results: Record<string, EventConfirmationRecord> = {};
  const boundedIds = eventIds.slice(0, 20);

  await Promise.all(
    boundedIds.map(async (eventId) => {
      const docPath = `tenants/${tenantId}/events/${eventId}/confirmations/${userId}`;
      try {
        const snap = await getDoc(
          doc(db, 'tenants', tenantId, 'events', eventId, 'confirmations', userId),
        );
        if (snap.exists()) {
          const data = snap.data();
          results[eventId] = {
            confirmationId: String(data.confirmationId || `${eventId}_${userId}`),
            tenantId: String(data.tenantId || tenantId),
            eventId: String(data.eventId || eventId),
            userId: String(data.userId || userId),
            displayName: data.displayName ? String(data.displayName) : undefined,
            adultsCount: Number(data.adultsCount) || 1,
            childrenCount: Number(data.childrenCount) || 0,
            guestsCount: Number(data.guestsCount) || 0,
            notes: data.notes ? String(data.notes) : undefined,
            status: data.status === 'cancelled' ? 'cancelled' : 'confirmed',
            confirmedAt: formatFirestoreDate(data.updatedAt || data.createdAt),
            persistedToFirestore: true,
          };
        }
      } catch (error) {
        handleFirestoreError(error, OperationType.GET, docPath);
      }
    }),
  );

  return results;
}

/**
 * Cria ou atualiza uma confirmação de presença (RSVP) do morador no Cloud Firestore.
 */
export async function saveEventConfirmationInFirestore(input: {
  tenantId: string;
  eventId: string;
  displayName?: string;
  adultsCount: number;
  childrenCount: number;
  guestsCount: number;
  notes?: string;
  status: 'confirmed' | 'cancelled';
}): Promise<EventConfirmationRecord> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para registrar presença no Cloud Firestore.');
  }

  const sanitizedDisplayName = (input.displayName || user.displayName || 'Morador')
    .trim()
    .slice(0, 120);
  const sanitizedNotes = (input.notes || '').trim().slice(0, 300);

  const validation = validateEventConfirmationInput({
    tenantId: input.tenantId,
    eventId: input.eventId,
    userId: user.uid,
    displayName: sanitizedDisplayName,
    adultsCount: input.adultsCount,
    childrenCount: input.childrenCount,
    guestsCount: input.guestsCount,
    notes: sanitizedNotes,
  });
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/events/${input.eventId}/confirmations/${user.uid}`;
  const ref = doc(
    db,
    'tenants',
    input.tenantId,
    'events',
    input.eventId,
    'confirmations',
    user.uid,
  );
  const confirmationId = `rsvp-${input.eventId.slice(0, 40)}-${user.uid.slice(0, 20)}`;

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        displayName: sanitizedDisplayName,
        adultsCount: Math.trunc(input.adultsCount),
        childrenCount: Math.trunc(input.childrenCount),
        guestsCount: Math.trunc(input.guestsCount),
        notes: sanitizedNotes,
        status: input.status,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        confirmationId,
        tenantId: input.tenantId,
        eventId: input.eventId,
        userId: user.uid,
        displayName: sanitizedDisplayName,
        adultsCount: Math.trunc(input.adultsCount),
        childrenCount: Math.trunc(input.childrenCount),
        guestsCount: Math.trunc(input.guestsCount),
        notes: sanitizedNotes,
        status: input.status,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }

  return {
    confirmationId,
    tenantId: input.tenantId,
    eventId: input.eventId,
    userId: user.uid,
    displayName: sanitizedDisplayName,
    adultsCount: Math.trunc(input.adultsCount),
    childrenCount: Math.trunc(input.childrenCount),
    guestsCount: Math.trunc(input.guestsCount),
    notes: sanitizedNotes || undefined,
    status: input.status,
    confirmedAt: new Date().toLocaleDateString('pt-BR'),
    persistedToFirestore: true,
  };
}

/**
 * Carrega as preferências do morador (favoritos e comunicados lidos) no Cloud Firestore.
 */
export async function fetchResidentPreferencesFromFirestore(
  tenantId: string,
  userId: string,
): Promise<ResidentPreferenceRecord | null> {
  const docPath = `tenants/${tenantId}/residentPreferences/${userId}`;
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId, 'residentPreferences', userId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      userId: String(data.userId || userId),
      tenantId: String(data.tenantId || tenantId),
      favoriteEventIds: Array.isArray(data.favoriteEventIds)
        ? data.favoriteEventIds.map(String).slice(0, 30)
        : [],
      favoritePartnerIds: Array.isArray(data.favoritePartnerIds)
        ? data.favoritePartnerIds.map(String).slice(0, 30)
        : [],
      readAnnouncementIds: Array.isArray(data.readAnnouncementIds)
        ? data.readAnnouncementIds.map(String).slice(0, 50)
        : [],
      isDemoData: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, docPath);
  }
}

/**
 * Persiste favoritos (eventos/parceiros) e comunicados lidos do morador no Cloud Firestore.
 */
export async function saveResidentPreferencesInFirestore(input: {
  tenantId: string;
  favoriteEventIds: string[];
  favoritePartnerIds: string[];
  readAnnouncementIds: string[];
}): Promise<ResidentPreferenceRecord> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para salvar preferências.');
  }

  const sanitizedFavoriteEvents = Array.from(new Set(input.favoriteEventIds)).slice(0, 30);
  const sanitizedFavoritePartners = Array.from(new Set(input.favoritePartnerIds)).slice(0, 30);
  const sanitizedReadAnnouncements = Array.from(new Set(input.readAnnouncementIds)).slice(0, 50);

  const validation = validateResidentPreferenceInput({
    userId: user.uid,
    tenantId: input.tenantId,
    favoriteEventIds: sanitizedFavoriteEvents,
    favoritePartnerIds: sanitizedFavoritePartners,
    readAnnouncementIds: sanitizedReadAnnouncements,
  });
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/residentPreferences/${user.uid}`;
  const ref = doc(db, 'tenants', input.tenantId, 'residentPreferences', user.uid);

  try {
    const existingSnap = await getDoc(ref);
    if (existingSnap.exists()) {
      await updateDoc(ref, {
        favoriteEventIds: sanitizedFavoriteEvents,
        favoritePartnerIds: sanitizedFavoritePartners,
        readAnnouncementIds: sanitizedReadAnnouncements,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(ref, {
        userId: user.uid,
        tenantId: input.tenantId,
        favoriteEventIds: sanitizedFavoriteEvents,
        favoritePartnerIds: sanitizedFavoritePartners,
        readAnnouncementIds: sanitizedReadAnnouncements,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, docPath);
  }

  return {
    userId: user.uid,
    tenantId: input.tenantId,
    favoriteEventIds: sanitizedFavoriteEvents,
    favoritePartnerIds: sanitizedFavoritePartners,
    readAnnouncementIds: sanitizedReadAnnouncements,
    isDemoData: false,
  };
}

/**
 * Lista as sugestões enviadas pelo morador autenticado no tenant.
 */
export async function listResidentSuggestionsFromFirestore(
  tenantId: string,
  userId: string,
): Promise<ResidentSuggestionRecord[]> {
  const path = `tenants/${tenantId}/suggestions`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('userId', '==', userId),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        suggestionId: String(data.suggestionId || d.id),
        tenantId: String(data.tenantId || tenantId),
        userId: String(data.userId || userId),
        authorDisplayName: data.authorDisplayName ? String(data.authorDisplayName) : undefined,
        category: String(data.category || 'Comunidade'),
        message: String(data.message || ''),
        status: (data.status as SuggestionStatus) || 'submitted',
        adminReply: data.adminReply ? String(data.adminReply) : undefined,
        repliedByName: data.repliedByName ? String(data.repliedByName) : undefined,
        createdAtLabel: formatFirestoreDate(data.createdAt),
        isDemoData: false,
      } satisfies ResidentSuggestionRecord;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Registra uma nova sugestão comunitária do morador no Cloud Firestore.
 */
export async function createSuggestionInFirestore(input: {
  tenantId: string;
  authorDisplayName?: string;
  category: string;
  message: string;
}): Promise<ResidentSuggestionRecord> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para enviar sugestões ao Cloud Firestore.');
  }

  const suggestionId = `sug-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const sanitizedAuthor = (input.authorDisplayName || user.displayName || 'Morador')
    .trim()
    .slice(0, 120);
  const payload: SuggestionInput = {
    suggestionId,
    tenantId: input.tenantId,
    userId: user.uid,
    authorDisplayName: sanitizedAuthor,
    category: input.category.trim(),
    message: input.message.trim(),
  };

  const validation = validateSuggestionInput(payload);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/suggestions/${suggestionId}`;
  try {
    await setDoc(doc(db, 'tenants', input.tenantId, 'suggestions', suggestionId), {
      suggestionId,
      tenantId: input.tenantId,
      userId: user.uid,
      authorDisplayName: sanitizedAuthor,
      category: payload.category,
      message: payload.message,
      status: 'submitted',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }

  return {
    suggestionId,
    tenantId: input.tenantId,
    userId: user.uid,
    authorDisplayName: sanitizedAuthor,
    category: payload.category,
    message: payload.message,
    status: 'submitted',
    createdAtLabel: new Date().toLocaleDateString('pt-BR'),
    isDemoData: false,
  };
}

/**
 * Lista comunicados publicados do tenant no Cloud Firestore.
 */
export async function listTenantAnnouncementsFromFirestore(
  tenantId: string,
): Promise<Announcement[]> {
  const path = `tenants/${tenantId}/announcements`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(30));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const allowedChannels = ['app', 'push', 'whatsapp', 'email'] as const;
      const parsedChannels = Array.isArray(data.channels)
        ? data.channels
            .map(String)
            .filter((c): c is Announcement['channels'][number] =>
              (allowedChannels as readonly string[]).includes(c),
            )
            .slice(0, 4)
        : (['app'] as Announcement['channels']);

      return {
        announcementId: String(data.announcementId || d.id),
        tenantId: String(data.tenantId || tenantId),
        title: String(data.title || ''),
        body: String(data.body || ''),
        category: String(data.category || 'Comunicado Oficial'),
        priority:
          data.priority === 'urgent' || data.priority === 'high' ? data.priority : 'normal',
        publishedAt: formatFirestoreDate(data.createdAt),
        expiresAt: String(data.expiresAt || ''),
        channels: parsedChannels.length > 0 ? parsedChannels : ['app'],
        status:
          data.status === 'draft' || data.status === 'expired' ? data.status : 'published',
        authorId: String(data.authorId || ''),
        isDemoData: false,
      } satisfies Announcement;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Lista parceiros gastronômicos do tenant no Cloud Firestore.
 */
export async function listTenantFoodPartnersFromFirestore(
  tenantId: string,
): Promise<FoodPartner[]> {
  const path = `tenants/${tenantId}/foodPartners`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapFoodPartnerDoc(d.id, tenantId, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Lista patrocinadores oficiais do tenant no Cloud Firestore.
 */
export async function listTenantSponsorsFromFirestore(tenantId: string): Promise<Sponsor[]> {
  const path = `tenants/${tenantId}/sponsors`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(40));
    const snap = await getDocs(q);
    return snap.docs.map((d) => mapSponsorDoc(d.id, tenantId, d.data()));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}
