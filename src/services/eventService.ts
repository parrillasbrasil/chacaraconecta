/**
 * CHÁCARA CONECTA — SERVIÇO DE GESTÃO DE EVENTOS E CALENDÁRIO (CICLOS C02 & C09)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Operações reais no Cloud Firestore em `/tenants/{tenantId}/events/{eventId}`
 * e subcoleção `/tenants/{tenantId}/events/{eventId}/schedules/{scheduleId}`,
 * com extensão não destrutiva para o Chácara Pass Digital (carimbo, edição e
 * geração automática de QR Code exclusivo por evento).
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
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CommunityEvent,
  EventScheduleInput,
  EventScheduleItem,
  EventStatus,
  EventUpsertInput,
  validateEventInput,
  validateEventScheduleInput,
} from '../domain/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

function timestampToIso(val: unknown): string | undefined {
  if (!val) return undefined;
  if (typeof val === 'string') return val;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'object' && val !== null && 'toDate' in val && typeof (val as { toDate: () => Date }).toDate === 'function') {
    return (val as { toDate: () => Date }).toDate().toISOString();
  }
  return undefined;
}

function isoToTimestampOrUndefined(iso?: string): Timestamp | undefined {
  if (!iso || !iso.trim()) return undefined;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return undefined;
  return Timestamp.fromMillis(ms);
}

/**
 * Lista os eventos comunitários de um tenant com query limitada (Quota Efficiency).
 */
export async function listTenantEventsFromFirestore(tenantId: string): Promise<CommunityEvent[]> {
  const path = `tenants/${tenantId}/events`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      limit(60),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const startDate = String(data.startDate || '');
        const inferredYear = Number(startDate.slice(0, 4));
        return {
          eventId: String(data.eventId || d.id),
          tenantId: String(data.tenantId || tenantId),
          title: String(data.title || ''),
          description: String(data.description || ''),
          category: String(data.category || 'Comunidade'),
          startDate,
          endDate: String(data.endDate || ''),
          timeRange: String(data.timeRange || ''),
          location: String(data.location || ''),
          coverImage: String(
            data.coverImage || '/src/assets/images/chacara_landscape_aerial_1796588530129.jpg',
          ),
          visibility:
            data.visibility === 'public_summary' ? 'public_summary' : 'residents_only',
          status: (data.status as EventStatus) || EventStatus.DRAFT,
          estimatedAudience: Number(data.estimatedAudience) || 0,
          confirmedAdults: 0,
          confirmedChildren: 0,
          confirmedGuests: 0,
          attractions: Array.isArray(data.attractions) ? data.attractions.map(String) : [],
          foodPartnersIds: Array.isArray(data.foodPartnersIds)
            ? data.foodPartnersIds.map(String)
            : [],
          sponsorIds: Array.isArray(data.sponsorIds) ? data.sponsorIds.map(String) : [],
          regulationSummary: String(data.regulationSummary || ''),
          audienceClassification: String(
            data.audienceClassification || 'Livre para todas as idades',
          ),
          passEditionYear:
            typeof data.passEditionYear === 'number'
              ? data.passEditionYear
              : Number.isInteger(inferredYear) && inferredYear >= 2025
                ? inferredYear
                : 2027,
          passCountsForEdition:
            typeof data.passCountsForEdition === 'boolean' ? data.passCountsForEdition : true,
          passStampImageUrl: data.passStampImageUrl ? String(data.passStampImageUrl) : undefined,
          passStampSubtitle: data.passStampSubtitle ? String(data.passStampSubtitle) : undefined,
          passCheckinEnabled:
            typeof data.passCheckinEnabled === 'boolean' ? data.passCheckinEnabled : false,
          passCheckinWindowStart: timestampToIso(data.passCheckinWindowStart),
          passCheckinWindowEnd: timestampToIso(data.passCheckinWindowEnd),
          authorId: String(data.authorId || ''),
          isDemoData: false,
        } satisfies CommunityEvent;
      })
      .sort((a, b) => a.startDate.localeCompare(b.startDate));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Cria ou atualiza um evento comunitário no Cloud Firestore validando contra o blueprint.
 */
export async function saveEventInFirestore(
  input: EventUpsertInput,
  isExistingFirestoreDoc: boolean,
): Promise<CommunityEvent> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error(
      'É necessário estar autenticado com e-mail verificado para gravar eventos no Cloud Firestore.',
    );
  }

  const validation = validateEventInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/events/${input.eventId}`;
  const eventRef = doc(db, 'tenants', input.tenantId, 'events', input.eventId);

  const sanitizedAttractions = input.attractions
    .map((a) => a.trim())
    .filter(Boolean)
    .slice(0, 15);
  const sanitizedFoodIds = input.foodPartnersIds.filter(Boolean).slice(0, 20);
  const sanitizedSponsorIds = input.sponsorIds.filter(Boolean).slice(0, 20);
  const inferredYear = Number(input.startDate.trim().slice(0, 4));
  const passEditionYear =
    input.passEditionYear ?? (Number.isInteger(inferredYear) && inferredYear >= 2025 ? inferredYear : 2027);
  const passCountsForEdition = input.passCountsForEdition ?? true;

  const optionalPassPayload: Record<string, unknown> = {
    passEditionYear,
    passCountsForEdition,
    passStampImageUrl: (input.passStampImageUrl || '').trim(),
    passStampSubtitle: (input.passStampSubtitle || '').trim(),
    passCheckinEnabled: input.passCheckinEnabled ?? false,
  };
  const startTs = isoToTimestampOrUndefined(input.passCheckinWindowStart);
  const endTs = isoToTimestampOrUndefined(input.passCheckinWindowEnd);
  if (startTs) optionalPassPayload.passCheckinWindowStart = startTs;
  if (endTs) optionalPassPayload.passCheckinWindowEnd = endTs;

  try {
    if (isExistingFirestoreDoc) {
      await updateDoc(eventRef, {
        title: input.title.trim(),
        description: input.description.trim(),
        category: input.category.trim(),
        location: input.location.trim(),
        startDate: input.startDate.trim(),
        endDate: input.endDate.trim(),
        timeRange: input.timeRange.trim(),
        coverImage: (input.coverImage || '').trim(),
        estimatedAudience: Math.trunc(input.estimatedAudience),
        audienceClassification: input.audienceClassification.trim(),
        regulationSummary: (input.regulationSummary || '').trim(),
        attractions: sanitizedAttractions,
        foodPartnersIds: sanitizedFoodIds,
        sponsorIds: sanitizedSponsorIds,
        visibility: input.visibility,
        status: input.status,
        ...optionalPassPayload,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(eventRef, {
        eventId: input.eventId,
        tenantId: input.tenantId,
        title: input.title.trim(),
        description: input.description.trim(),
        category: input.category.trim(),
        location: input.location.trim(),
        startDate: input.startDate.trim(),
        endDate: input.endDate.trim(),
        timeRange: input.timeRange.trim(),
        coverImage: (input.coverImage || '').trim(),
        estimatedAudience: Math.trunc(input.estimatedAudience),
        audienceClassification: input.audienceClassification.trim(),
        regulationSummary: (input.regulationSummary || '').trim(),
        attractions: sanitizedAttractions,
        foodPartnersIds: sanitizedFoodIds,
        sponsorIds: sanitizedSponsorIds,
        visibility: input.visibility,
        status: input.status,
        ...optionalPassPayload,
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
    eventId: input.eventId,
    tenantId: input.tenantId,
    title: input.title.trim(),
    description: input.description.trim(),
    category: input.category.trim(),
    location: input.location.trim(),
    startDate: input.startDate.trim(),
    endDate: input.endDate.trim(),
    timeRange: input.timeRange.trim(),
    coverImage:
      (input.coverImage || '').trim() ||
      '/src/assets/images/chacara_landscape_aerial_1796588530129.jpg',
    estimatedAudience: Math.trunc(input.estimatedAudience),
    confirmedAdults: 0,
    confirmedChildren: 0,
    confirmedGuests: 0,
    audienceClassification: input.audienceClassification.trim(),
    regulationSummary: (input.regulationSummary || '').trim(),
    attractions: sanitizedAttractions,
    foodPartnersIds: sanitizedFoodIds,
    sponsorIds: sanitizedSponsorIds,
    visibility: input.visibility,
    status: input.status,
    passEditionYear,
    passCountsForEdition,
    passStampImageUrl: (input.passStampImageUrl || '').trim() || undefined,
    passStampSubtitle: (input.passStampSubtitle || '').trim() || undefined,
    passCheckinEnabled: input.passCheckinEnabled ?? false,
    passCheckinWindowStart: input.passCheckinWindowStart,
    passCheckinWindowEnd: input.passCheckinWindowEnd,
    authorId: user.uid,
    isDemoData: false,
  };
}

/**
 * Exclui um evento do Cloud Firestore (permitido apenas para Administração Oficial).
 */
export async function deleteEventFromFirestore(tenantId: string, eventId: string): Promise<void> {
  const docPath = `tenants/${tenantId}/events/${eventId}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'events', eventId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

/**
 * Lista a programação por horários (subcoleção `schedules`) de um evento.
 */
export async function listEventSchedulesFromFirestore(
  tenantId: string,
  eventId: string,
): Promise<EventScheduleItem[]> {
  const path = `tenants/${tenantId}/events/${eventId}/schedules`;
  try {
    const q = query(
      collection(db, path),
      where('tenantId', '==', tenantId),
      where('eventId', '==', eventId),
      limit(30),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          scheduleId: String(data.scheduleId || d.id),
          tenantId: String(data.tenantId || tenantId),
          eventId: String(data.eventId || eventId),
          timeSlot: String(data.timeSlot || ''),
          title: String(data.title || ''),
          location: String(data.location || ''),
          notes: data.notes ? String(data.notes) : undefined,
          authorId: String(data.authorId || ''),
          isDemoData: false,
        } satisfies EventScheduleItem;
      })
      .sort((a, b) => a.timeSlot.localeCompare(b.timeSlot));
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Adiciona um item à programação por horários de um evento no Cloud Firestore.
 */
export async function saveEventScheduleInFirestore(
  input: EventScheduleInput,
): Promise<EventScheduleItem> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para salvar programação.');
  }

  const validation = validateEventScheduleInput(input);
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/events/${input.eventId}/schedules/${input.scheduleId}`;
  try {
    await setDoc(
      doc(db, 'tenants', input.tenantId, 'events', input.eventId, 'schedules', input.scheduleId),
      {
        scheduleId: input.scheduleId,
        tenantId: input.tenantId,
        eventId: input.eventId,
        timeSlot: input.timeSlot.trim(),
        title: input.title.trim(),
        location: input.location.trim(),
        notes: (input.notes || '').trim(),
        authorId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, docPath);
  }

  return {
    scheduleId: input.scheduleId,
    tenantId: input.tenantId,
    eventId: input.eventId,
    timeSlot: input.timeSlot.trim(),
    title: input.title.trim(),
    location: input.location.trim(),
    notes: (input.notes || '').trim() || undefined,
    authorId: user.uid,
    isDemoData: false,
  };
}

/**
 * Remove um item de programação por horário no Cloud Firestore.
 */
export async function deleteEventScheduleFromFirestore(
  tenantId: string,
  eventId: string,
  scheduleId: string,
): Promise<void> {
  const docPath = `tenants/${tenantId}/events/${eventId}/schedules/${scheduleId}`;
  try {
    await deleteDoc(
      doc(db, 'tenants', tenantId, 'events', eventId, 'schedules', scheduleId),
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}
