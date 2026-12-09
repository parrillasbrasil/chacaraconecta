/**
 * CHÁCARA CONECTA — SERVIÇO DE PARTICIPAÇÃO COMUNITÁRIA E CONFIRMAÇÕES (CICLO C08)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Responsabilidades:
 * - Leitura de confirmações de presença (RSVP) de eventos para estimativa operacional de público.
 * - Cálculo agregado de adultos, crianças, convidados e taxa de ocupação vs estimativa.
 * - Exportação operacional em CSV (Zero PII: sem endereço, telefone ou e-mail).
 * - Gestão da fila de sugestões comunitárias (leitura admin/comissão, resposta oficial e exclusão admin).
 * - Respeito integral à Seção 15 e 22: zero ranking público de moradores e isolamento multi-tenant.
 */

import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  CommunityEvent,
  EventAttendanceSummary,
  EventConfirmationRecord,
  ResidentSuggestionRecord,
  SuggestionReplyInput,
  SuggestionStatus,
  validateSuggestionReplyInput,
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

/**
 * Lista confirmações de presença de um evento no Cloud Firestore (limite de 200 registros por consulta).
 * Acesso autorizado em `firestore.rules` para Comissão de Eventos e Administração Oficial.
 */
export async function listEventConfirmationsFromFirestore(
  tenantId: string,
  eventId: string,
): Promise<EventConfirmationRecord[]> {
  const path = `tenants/${tenantId}/events/${eventId}/confirmations`;
  try {
    const q = query(
      collection(db, 'tenants', tenantId, 'events', eventId, 'confirmations'),
      where('tenantId', '==', tenantId),
      where('eventId', '==', eventId),
      limit(200),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        confirmationId: String(data.confirmationId || d.id),
        tenantId: String(data.tenantId || tenantId),
        eventId: String(data.eventId || eventId),
        userId: String(data.userId || d.id),
        displayName: data.displayName ? String(data.displayName) : 'Morador Confirmado',
        adultsCount: Math.max(0, Number(data.adultsCount) || 0),
        childrenCount: Math.max(0, Number(data.childrenCount) || 0),
        guestsCount: Math.max(0, Number(data.guestsCount) || 0),
        notes: data.notes ? String(data.notes) : undefined,
        status: data.status === 'cancelled' ? 'cancelled' : 'confirmed',
        confirmedAt: formatFirestoreDate(data.updatedAt || data.createdAt),
        persistedToFirestore: true,
      } satisfies EventConfirmationRecord;
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

/**
 * Calcula o resumo operacional de público confirmado para planejamento da comissão.
 * Função pura reutilizável em UI e testes automatizados.
 */
export function computeEventAttendanceSummary(
  event: Pick<CommunityEvent, 'eventId' | 'estimatedAudience'>,
  confirmations: EventConfirmationRecord[],
): EventAttendanceSummary {
  let confirmedRecordsCount = 0;
  let cancelledRecordsCount = 0;
  let adultsTotal = 0;
  let childrenTotal = 0;
  let guestsTotal = 0;

  for (const item of confirmations) {
    if (item.status === 'confirmed') {
      confirmedRecordsCount += 1;
      adultsTotal += Math.max(0, Math.trunc(item.adultsCount));
      childrenTotal += Math.max(0, Math.trunc(item.childrenCount));
      guestsTotal += Math.max(0, Math.trunc(item.guestsCount));
    } else {
      cancelledRecordsCount += 1;
    }
  }

  const totalPeople = adultsTotal + childrenTotal + guestsTotal;
  const estimatedAudience = Math.max(0, Math.trunc(event.estimatedAudience || 0));
  const occupancyPercent =
    estimatedAudience > 0 ? Math.min(999, Math.round((totalPeople / estimatedAudience) * 100)) : 0;

  return {
    eventId: event.eventId,
    confirmedRecordsCount,
    cancelledRecordsCount,
    adultsTotal,
    childrenTotal,
    guestsTotal,
    totalPeople,
    estimatedAudience,
    occupancyPercent,
  };
}

/**
 * Lista a fila de sugestões comunitárias do tenant para Administração, Comissão de Eventos ou Comunicação.
 */
export async function listTenantSuggestionsForAdminFromFirestore(
  tenantId: string,
): Promise<ResidentSuggestionRecord[]> {
  const path = `tenants/${tenantId}/suggestions`;
  try {
    const q = query(collection(db, path), where('tenantId', '==', tenantId), limit(60));
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      const rawStatus = String(data.status || 'submitted');
      const status: SuggestionStatus =
        rawStatus === 'in_review' || rawStatus === 'answered' || rawStatus === 'archived'
          ? rawStatus
          : 'submitted';
      return {
        suggestionId: String(data.suggestionId || d.id),
        tenantId: String(data.tenantId || tenantId),
        userId: String(data.userId || ''),
        authorDisplayName: data.authorDisplayName ? String(data.authorDisplayName) : 'Morador',
        category: String(data.category || 'Comunidade'),
        message: String(data.message || ''),
        status,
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
 * Registra resposta oficial e transição de status em uma sugestão comunitária no Cloud Firestore.
 */
export async function replyToSuggestionInFirestore(
  input: SuggestionReplyInput,
): Promise<{
  suggestionId: string;
  status: SuggestionStatus;
  adminReply: string;
  repliedByName: string;
}> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) {
    throw new Error('Autenticação com e-mail verificado obrigatória para responder sugestões no Cloud Firestore.');
  }

  const sanitizedReply = (input.adminReply || '').trim().slice(0, 1000);
  const sanitizedResponder = (input.repliedByName || user.displayName || 'Comissão Organizadora')
    .trim()
    .slice(0, 120);

  const validation = validateSuggestionReplyInput({
    ...input,
    adminReply: sanitizedReply,
    repliedByName: sanitizedResponder,
  });
  if (!validation.valid) {
    throw new Error(validation.errors.join(' '));
  }

  const docPath = `tenants/${input.tenantId}/suggestions/${input.suggestionId}`;
  try {
    await updateDoc(doc(db, 'tenants', input.tenantId, 'suggestions', input.suggestionId), {
      status: input.status,
      adminReply: sanitizedReply,
      repliedByName: sanitizedResponder,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, docPath);
  }

  return {
    suggestionId: input.suggestionId,
    status: input.status,
    adminReply: sanitizedReply,
    repliedByName: sanitizedResponder,
  };
}

/**
 * Exclui uma sugestão comunitária do Cloud Firestore (restrito a Community Admin / Super Admin em firestore.rules).
 */
export async function deleteSuggestionFromFirestore(
  tenantId: string,
  suggestionId: string,
): Promise<void> {
  const docPath = `tenants/${tenantId}/suggestions/${suggestionId}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'suggestions', suggestionId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, docPath);
  }
}

function escapeCsvCell(value: string | number): string {
  const str = String(value ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

/**
 * Gera relatório operacional em CSV de confirmações de presença (Zero PII: sem telefone, e-mail ou endereço).
 */
export function buildAttendanceCsv(
  eventTitle: string,
  confirmations: EventConfirmationRecord[],
): string {
  const headers = [
    'Evento',
    'Participante (Nome de Exibição)',
    'Adultos',
    'Crianças',
    'Convidados',
    'Total de Pessoas',
    'Status',
    'Observações Operacionais',
    'Data da Confirmação',
  ];

  const rows = confirmations.map((item) => {
    const total =
      item.status === 'confirmed'
        ? item.adultsCount + item.childrenCount + item.guestsCount
        : 0;
    return [
      escapeCsvCell(eventTitle),
      escapeCsvCell(item.displayName || 'Morador'),
      escapeCsvCell(item.adultsCount),
      escapeCsvCell(item.childrenCount),
      escapeCsvCell(item.guestsCount),
      escapeCsvCell(total),
      escapeCsvCell(item.status === 'confirmed' ? 'Confirmado' : 'Cancelado'),
      escapeCsvCell(item.notes || ''),
      escapeCsvCell(item.confirmedAt),
    ].join(';');
  });

  return [headers.map(escapeCsvCell).join(';'), ...rows].join('\n');
}
