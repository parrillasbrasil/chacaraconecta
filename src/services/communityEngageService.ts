/**
 * CHÁCARA CONECTA — SERVIÇO DE ENQUETES, SORTEIOS E AUDITORIA OPERACIONAL (CICLOS C10 E C11)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Persistência real no Cloud Firestore com:
 * - Voto único anônimo e atômico (writeBatch: /polls/{pollId}/votes/{uid} + incremento +1)
 * - Inscrição única em sorteios gratuitos (writeBatch: /raffles/{raffleId}/entries/{uid} + incremento +1)
 * - Sorteio auditável com entropia criptográfica + registro imutável em /auditLogs
 * - Zero dados ou métricas financeiras
 */

import {
  collection,
  deleteDoc,
  deleteField,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  CommunityPoll,
  CommunityRaffle,
  pickCryptographicRaffleWinners,
  PollUpsertInput,
  RaffleEntryRecord,
  RaffleUpsertInput,
  RaffleWinnerRecord,
  TenantAuditLogRecord,
  TenantAuditModule,
  validatePollInput,
  validateRaffleInput,
} from '../domain/models';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  applyContestRatings,
  applyContestVote,
  contestUsesStars,
  formatPollDateTime,
  pollPhase,
  validateContestChoices,
  validateContestRatings,
  type ContestRatings,
  type PollContestOption,
  type PollCriterion,
  type PollMediaItem,
} from '../../shared/pollContest';

function parsePollOption(o: Record<string, unknown>, idx: number): PollContestOption {
  const option: PollContestOption = {
    optionId: String(o.optionId || `opt-${idx + 1}`),
    label: String(o.label || ''),
    votes: Number(o.votes || 0),
  };
  if (typeof o.description === 'string' && o.description) option.description = o.description;
  if (Array.isArray(o.media)) {
    option.media = (o.media as Array<Record<string, unknown>>)
      .filter((m) => m && typeof m.url === 'string')
      .map((m) => ({ type: m.type as PollMediaItem['type'], url: String(m.url) }));
  }
  if (o.criteriaVotes && typeof o.criteriaVotes === 'object') {
    const cv: Record<string, number> = {};
    for (const [k, v] of Object.entries(o.criteriaVotes as Record<string, unknown>)) cv[k] = Number(v || 0);
    option.criteriaVotes = cv;
  }
  if (o.stars && typeof o.stars === 'object') {
    const st: Record<string, number> = {};
    for (const [k, v] of Object.entries(o.stars as Record<string, unknown>)) st[k] = Number(v || 0);
    option.stars = st;
    option.starVoters = Math.max(0, Math.floor(Number(o.starVoters || 0)));
  }
  return option;
}

function parseCriteria(raw: unknown): PollCriterion[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  return (raw as Array<Record<string, unknown>>).map((c, idx) => ({
    criterionId: String(c.criterionId || `q${idx + 1}`),
    label: String(c.label || ''),
  }));
}

/** Grava só os campos conhecidos da opção (Firestore recusa `undefined`). */
function serializePollOption(opt: PollContestOption, idx: number, isContest: boolean, keepVotes: boolean) {
  const out: Record<string, unknown> = {
    optionId: opt.optionId.replace(/[^a-zA-Z0-9_-]/g, '') || `opt-${idx + 1}`,
    label: opt.label.trim().slice(0, 160),
    votes: keepVotes ? Math.max(0, Math.floor(opt.votes || 0)) : 0,
  };
  if (isContest) {
    out.description = (opt.description || '').trim().slice(0, 400);
    out.media = (opt.media || []).map((m) => ({ type: m.type, url: m.url }));
    const cv: Record<string, number> = {};
    if (keepVotes) {
      for (const [k, v] of Object.entries(opt.criteriaVotes || {})) cv[k] = Math.max(0, Math.floor(v || 0));
    }
    out.criteriaVotes = cv;
    // Formato estrelas: concurso novo já nasce com estrelas; na edição preserva as somas
    if (!keepVotes) {
      out.stars = {};
      out.starVoters = 0;
    } else if (opt.stars) {
      const st: Record<string, number> = {};
      for (const [k, v] of Object.entries(opt.stars)) st[k] = Math.max(0, Math.floor(v || 0));
      out.stars = st;
      out.starVoters = Math.max(0, Math.floor(opt.starVoters || 0));
    }
  }
  return out;
}

function tsToIso(value: unknown): string | undefined {
  if (!value) return undefined;
  if (value instanceof Timestamp) return value.toDate().toISOString();
  if (typeof value === 'object' && value !== null && 'toDate' in value) {
    const fn = (value as { toDate?: () => Date }).toDate;
    if (typeof fn === 'function') return fn().toISOString();
  }
  if (typeof value === 'string') return value;
  return undefined;
}

function generateTicketCode(prefix: string): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = new Uint8Array(6);
  if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < 6; i += 1) bytes[i] = Math.floor(Math.random() * 256);
  }
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[bytes[i] % chars.length];
  }
  return `${prefix}-${suffix}`;
}

// ============================================================================
// 1. AUDITORIA OPERACIONAL IMUTÁVEL (CICLO C11)
// ============================================================================

export async function recordTenantAuditLogInFirestore(input: {
  tenantId: string;
  module: TenantAuditModule;
  action: string;
  summary: string;
  targetId?: string;
  actorDisplayName?: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const logId = `aud-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `tenants/${input.tenantId}/auditLogs/${logId}`;
  try {
    const payload: Record<string, unknown> = {
      logId,
      tenantId: input.tenantId,
      module: input.module,
      action: input.action.trim().slice(0, 80),
      summary: input.summary.trim().slice(0, 500),
      actorUserId: user.uid,
      actorDisplayName: (input.actorDisplayName || user.displayName || 'Gestor Geral')
        .trim()
        .slice(0, 120),
      createdAt: serverTimestamp(),
    };
    if (input.targetId) {
      payload.targetId = input.targetId.slice(0, 128);
    }
    await setDoc(doc(db, 'tenants', input.tenantId, 'auditLogs', logId), payload);
  } catch (err) {
    // Log de auditoria nunca deve derrubar fluxo principal caso falhe em ambiente demo
    console.warn('[MODTRAX Audit]', path, err);
  }
}

export async function listTenantAuditLogsFromFirestore(
  tenantId: string,
): Promise<TenantAuditLogRecord[]> {
  const path = `tenants/${tenantId}/auditLogs`;
  try {
    const q = query(
      collection(db, 'tenants', tenantId, 'auditLogs'),
      where('tenantId', '==', tenantId),
      orderBy('createdAt', 'desc'),
      limit(150),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        logId: String(data.logId || d.id),
        tenantId: String(data.tenantId || tenantId),
        module: (data.module as TenantAuditModule) || 'system',
        action: String(data.action || ''),
        summary: String(data.summary || ''),
        targetId: data.targetId ? String(data.targetId) : undefined,
        actorUserId: String(data.actorUserId || ''),
        actorDisplayName: String(data.actorDisplayName || 'Gestor'),
        createdAtIso: tsToIso(data.createdAt),
      };
    });
  } catch (err) {
    // Fallback sem orderBy se índice composto ainda estiver construindo
    try {
      const qFallback = query(
        collection(db, 'tenants', tenantId, 'auditLogs'),
        where('tenantId', '==', tenantId),
        limit(150),
      );
      const snap = await getDocs(qFallback);
      return snap.docs
        .map((d) => {
          const data = d.data();
          return {
            logId: String(data.logId || d.id),
            tenantId: String(data.tenantId || tenantId),
            module: (data.module as TenantAuditModule) || 'system',
            action: String(data.action || ''),
            summary: String(data.summary || ''),
            targetId: data.targetId ? String(data.targetId) : undefined,
            actorUserId: String(data.actorUserId || ''),
            actorDisplayName: String(data.actorDisplayName || 'Gestor'),
            createdAtIso: tsToIso(data.createdAt),
          };
        })
        .sort((a, b) => (b.createdAtIso || '').localeCompare(a.createdAtIso || ''));
    } catch {
      handleFirestoreError(err, OperationType.LIST, path);
    }
  }
}

// ============================================================================
// 2. ENQUETES COMUNITÁRIAS & VOTO ÚNICO ANÔNIMO (CICLO C10)
// ============================================================================

export async function listTenantPollsFromFirestore(tenantId: string): Promise<CommunityPoll[]> {
  const path = `tenants/${tenantId}/polls`;
  try {
    const q = query(
      collection(db, 'tenants', tenantId, 'polls'),
      where('tenantId', '==', tenantId),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const rawOptions = Array.isArray(data.options) ? data.options : [];
        return {
          pollId: String(data.pollId || d.id),
          tenantId: String(data.tenantId || tenantId),
          question: String(data.question || ''),
          description: data.description ? String(data.description) : undefined,
          category: String(data.category || 'Comunidade'),
          closesAt: String(data.closesAt || ''),
          status: (data.status === 'closed' ? 'closed' : 'open') as 'open' | 'closed',
          totalVotes: Number(data.totalVotes || 0),
          kind: (data.kind === 'contest' ? 'contest' : 'simple') as CommunityPoll['kind'],
          criteria: parseCriteria(data.criteria),
          votingStartsAtIso: tsToIso(data.votingStartsAt),
          votingEndsAtIso: tsToIso(data.votingEndsAt),
          options: rawOptions.map((o: Record<string, unknown>, idx: number) => parsePollOption(o, idx)),
          authorId: data.authorId ? String(data.authorId) : undefined,
          isDemoData: false,
        };
      })
      .sort((a, b) => (a.status === 'open' ? -1 : 1) - (b.status === 'open' ? -1 : 1));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

/** Mensagem amigável quando o voto chega fora do período (ou null se está aberto). */
function votingWindowMessage(data: Record<string, unknown>): string | null {
  const phase = pollPhase({
    status: data.status === 'closed' ? 'closed' : 'open',
    votingStartsAtIso: tsToIso(data.votingStartsAt),
    votingEndsAtIso: tsToIso(data.votingEndsAt),
  });
  if (phase === 'scheduled') {
    return `A votação ainda não começou. Abre em ${formatPollDateTime(tsToIso(data.votingStartsAt))}.`;
  }
  if (phase === 'closed') return 'Esta votação já foi encerrada.';
  return null;
}

function scheduleValue(iso: string | null | undefined, isUpdate: boolean): unknown {
  if (iso) return Timestamp.fromDate(new Date(iso));
  return isUpdate && iso === null ? deleteField() : undefined;
}

export async function savePollInFirestore(
  input: PollUpsertInput,
  isUpdate: boolean,
): Promise<{ ok: boolean; message: string }> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Autenticação obrigatória para salvar enquetes.' };
  const check = validatePollInput(input);
  if (!check.valid) return { ok: false, message: check.errors[0] };

  const path = `tenants/${input.tenantId}/polls/${input.pollId}`;
  const ref = doc(db, 'tenants', input.tenantId, 'polls', input.pollId);
  try {
    const isContest = input.kind === 'contest';
    const normalizedOptions = input.options.map((opt, idx) =>
      serializePollOption(opt, idx, isContest, true),
    );
    const criteria = (input.criteria || []).map((c) => ({
      criterionId: c.criterionId,
      label: c.label.trim().slice(0, 60),
    }));

    if (isUpdate) {
      // No concurso, totalVotes = nº de votantes (não a soma das opções); preserva o valor salvo
      let totalVotes = normalizedOptions.reduce((sum, o) => sum + Number(o.votes || 0), 0);
      if (isContest) {
        // Usa a contagem mais recente do banco (votos podem ter chegado enquanto o gestor editava)
        const snap = await getDoc(ref);
        const latest = snap.data() || {};
        totalVotes = Number(latest.totalVotes || 0);
        const latestById = new Map<string, PollContestOption>(
          (Array.isArray(latest.options) ? latest.options : []).map(
            (o: Record<string, unknown>, idx: number) => {
              const parsed = parsePollOption(o, idx);
              return [parsed.optionId, parsed] as const;
            },
          ),
        );
        const usesStars = contestUsesStars({ totalVotes, options: [...latestById.values()] });
        for (const o of normalizedOptions) {
          const fresh = latestById.get(String(o.optionId));
          o.votes = fresh ? Math.max(0, Math.floor(fresh.votes || 0)) : 0;
          o.criteriaVotes = fresh?.criteriaVotes || {};
          if (usesStars) {
            o.stars = fresh?.stars || {};
            o.starVoters = fresh ? Math.max(0, Math.floor(fresh.starVoters || 0)) : 0;
          } else {
            delete o.stars;
            delete o.starVoters;
          }
        }
      }
      const updatePayload: Record<string, unknown> = {
        question: input.question.trim(),
        category: input.category.trim(),
        closesAt: input.closesAt.trim(),
        status: input.status,
        options: normalizedOptions,
        totalVotes,
        kind: isContest ? 'contest' : 'simple',
        criteria: isContest ? criteria : [],
        updatedAt: serverTimestamp(),
      };
      for (const [field, iso] of [
        ['votingStartsAt', input.votingStartsAtIso],
        ['votingEndsAt', input.votingEndsAtIso],
      ] as const) {
        const v = scheduleValue(iso, true);
        if (v !== undefined) updatePayload[field] = v;
      }
      if (input.description !== undefined) {
        updatePayload.description = input.description.trim();
      }
      await updateDoc(ref, updatePayload);
      await recordTenantAuditLogInFirestore({
        tenantId: input.tenantId,
        module: 'polls',
        action: input.status === 'closed' ? 'poll_closed' : 'poll_updated',
        summary: `Enquete "${input.question.trim()}" atualizada (status: ${input.status}).`,
        targetId: input.pollId,
      });
    } else {
      const createPayload: Record<string, unknown> = {
        pollId: input.pollId,
        tenantId: input.tenantId,
        question: input.question.trim(),
        category: input.category.trim(),
        closesAt: input.closesAt.trim(),
        status: input.status,
        options: input.options.map((opt, idx) => serializePollOption(opt, idx, isContest, false)),
        totalVotes: 0,
        kind: isContest ? 'contest' : 'simple',
        criteria: isContest ? criteria : [],
        authorId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      for (const [field, iso] of [
        ['votingStartsAt', input.votingStartsAtIso],
        ['votingEndsAt', input.votingEndsAtIso],
      ] as const) {
        const v = scheduleValue(iso, false);
        if (v !== undefined) createPayload[field] = v;
      }
      if (input.description && input.description.trim()) {
        createPayload.description = input.description.trim();
      }
      await setDoc(ref, createPayload);
      await recordTenantAuditLogInFirestore({
        tenantId: input.tenantId,
        module: 'polls',
        action: 'poll_created',
        summary: `Enquete comunitária criada: "${input.question.trim()}".`,
        targetId: input.pollId,
      });
    }
    return { ok: true, message: 'Enquete salva com sucesso.' };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deletePollFromFirestore(tenantId: string, pollId: string): Promise<void> {
  const path = `tenants/${tenantId}/polls/${pollId}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'polls', pollId));
    await recordTenantAuditLogInFirestore({
      tenantId,
      module: 'polls',
      action: 'poll_deleted',
      summary: `Enquete (${pollId}) removida pelo gestor.`,
      targetId: pollId,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function fetchResidentPollVoteFromFirestore(
  tenantId: string,
  pollId: string,
  userId: string,
): Promise<string | null> {
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId, 'polls', pollId, 'votes', userId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return data.optionId ? String(data.optionId) : null;
  } catch {
    return null;
  }
}

/**
 * Registra voto único anônimo e atômico em batch:
 * 1) Cria /polls/{pollId}/votes/{uid}
 * 2) Incrementa o contador agregado em /polls/{pollId} (+1 exato)
 */
export async function castAnonymousPollVoteInFirestore(
  tenantId: string,
  poll: CommunityPoll,
  optionId: string,
): Promise<{ ok: boolean; message: string }> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Entre com sua conta de morador para votar.' };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, message: 'Sem internet. Conecte-se para registrar seu voto.' };
  }
  if (poll.status === 'closed') {
    return { ok: false, message: 'Esta enquete já foi encerrada.' };
  }

  const voteRef = doc(db, 'tenants', tenantId, 'polls', poll.pollId, 'votes', user.uid);
  const pollRef = doc(db, 'tenants', tenantId, 'polls', poll.pollId);
  try {
    const existingVote = await getDoc(voteRef);
    if (existingVote.exists()) {
      return { ok: false, message: 'Seu voto nesta enquete já foi registrado.' };
    }
    const latestPollSnap = await getDoc(pollRef);
    if (!latestPollSnap.exists()) {
      return { ok: false, message: 'Enquete não encontrada.' };
    }
    const latestData = latestPollSnap.data();
    const windowMsg = votingWindowMessage(latestData);
    if (windowMsg) return { ok: false, message: windowMsg };
    const latestOptions = (Array.isArray(latestData.options) ? latestData.options : []) as Array<{
      optionId: string;
      label: string;
      votes: number;
    }>;
    const hasOption = latestOptions.some((o) => o.optionId === optionId);
    if (!hasOption) {
      return { ok: false, message: 'Opção de voto inválida.' };
    }
    const updatedOptions = latestOptions.map((o) =>
      o.optionId === optionId ? { ...o, votes: Number(o.votes || 0) + 1 } : o,
    );
    const nextTotal = Number(latestData.totalVotes || 0) + 1;

    const batch = writeBatch(db);
    batch.set(voteRef, {
      voteId: user.uid,
      tenantId,
      pollId: poll.pollId,
      userId: user.uid,
      optionId,
      createdAt: serverTimestamp(),
    });
    batch.update(pollRef, {
      options: updatedOptions,
      totalVotes: nextTotal,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { ok: true, message: 'Voto anônimo registrado com sucesso!' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED')) {
      return {
        ok: false,
        message: 'Apenas moradores aprovados podem votar (ou seu voto já foi computado).',
      };
    }
    return { ok: false, message: 'Não foi possível registrar seu voto agora. Tente novamente.' };
  }
}

/**
 * Voto de concurso: um participante por quesito, tudo num lote atômico.
 * Guarda as escolhas no voto (anônimo para os outros moradores) e soma nas opções.
 */
export async function castContestPollVoteInFirestore(
  tenantId: string,
  poll: CommunityPoll,
  ballot: Record<string, string> | ContestRatings,
): Promise<{ ok: boolean; message: string }> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Entre com sua conta de morador para votar.' };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, message: 'Sem internet. Conecte-se para registrar seu voto.' };
  }
  if (poll.status === 'closed') return { ok: false, message: 'Esta votação já foi encerrada.' };

  const voteRef = doc(db, 'tenants', tenantId, 'polls', poll.pollId, 'votes', user.uid);
  const pollRef = doc(db, 'tenants', tenantId, 'polls', poll.pollId);
  try {
    const existingVote = await getDoc(voteRef);
    if (existingVote.exists()) return { ok: false, message: 'Seu voto nesta votação já foi registrado.' };
    const latestSnap = await getDoc(pollRef);
    if (!latestSnap.exists()) return { ok: false, message: 'Votação não encontrada.' };
    const latest = latestSnap.data();
    const windowMsg = votingWindowMessage(latest);
    if (windowMsg) return { ok: false, message: windowMsg };
    const latestOptions = (Array.isArray(latest.options) ? latest.options : []).map(
      (o: Record<string, unknown>, idx: number) => parsePollOption(o, idx),
    );
    const criteria = parseCriteria(latest.criteria) || [];
    const rawOptions = (Array.isArray(latest.options) ? latest.options : []) as Array<Record<string, unknown>>;
    const stars = contestUsesStars({ totalVotes: Number(latest.totalVotes || 0), options: latestOptions });

    let updatedOptions: Array<Record<string, unknown>>;
    let cleanChoices: Record<string, unknown>;
    let mainOptionId: string;
    if (stars) {
      const ratings = ballot as ContestRatings;
      const ratingError = validateContestRatings(ratings, latestOptions, criteria);
      if (ratingError) return { ok: false, message: ratingError };
      const clean: ContestRatings = {};
      for (const c of criteria) {
        clean[c.criterionId] = {};
        for (const o of latestOptions) clean[c.criterionId][o.optionId] = ratings[c.criterionId][o.optionId];
      }
      // Regrava as opções preservando todos os campos (fotos, vídeos, descrição)
      const counted = applyContestRatings(latestOptions, clean);
      updatedOptions = rawOptions.map((raw, idx) => ({
        ...raw,
        votes: counted[idx].votes,
        stars: counted[idx].stars || {},
        starVoters: counted[idx].starVoters || 0,
      }));
      cleanChoices = clean;
      // Participante com mais estrelas nesta cédula (campo obrigatório do registro de voto)
      mainOptionId = [...latestOptions].sort(
        (a, b) =>
          criteria.reduce((n, c) => n + clean[c.criterionId][b.optionId], 0) -
          criteria.reduce((n, c) => n + clean[c.criterionId][a.optionId], 0),
      )[0].optionId;
    } else {
      const choices = ballot as Record<string, string>;
      const choiceError = validateContestChoices(choices, latestOptions, criteria);
      if (choiceError) return { ok: false, message: choiceError };
      const counted = applyContestVote(latestOptions, choices);
      updatedOptions = rawOptions.map((raw, idx) => ({
        ...raw,
        votes: counted[idx].votes,
        criteriaVotes: counted[idx].criteriaVotes || {},
      }));
      const picks: Record<string, string> = {};
      for (const c of criteria) picks[c.criterionId] = choices[c.criterionId];
      cleanChoices = picks;
      mainOptionId = picks[criteria[0].criterionId];
    }

    const batch = writeBatch(db);
    batch.set(voteRef, {
      voteId: user.uid,
      tenantId,
      pollId: poll.pollId,
      userId: user.uid,
      optionId: mainOptionId,
      choices: cleanChoices,
      createdAt: serverTimestamp(),
    });
    batch.update(pollRef, {
      options: updatedOptions,
      totalVotes: Number(latest.totalVotes || 0) + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { ok: true, message: 'Voto registrado! O resultado sai quando a votação for encerrada.' };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED')) {
      return { ok: false, message: 'Apenas moradores aprovados podem votar (ou seu voto já foi computado).' };
    }
    return { ok: false, message: 'Não foi possível registrar seu voto agora. Tente novamente.' };
  }
}

/** Escolhas que o próprio morador fez num concurso (para mostrar "seu voto"). */
export async function fetchResidentContestChoicesFromFirestore(
  tenantId: string,
  pollId: string,
  userId: string,
): Promise<Record<string, string> | ContestRatings | null> {
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId, 'polls', pollId, 'votes', userId));
    if (!snap.exists()) return null;
    const data = snap.data();
    if (data.choices && typeof data.choices === 'object') {
      return data.choices as Record<string, string> | ContestRatings;
    }
    return data.optionId ? { _: String(data.optionId) } : null;
  } catch {
    return null;
  }
}

/**
 * Auditoria (só gestão): todas as cédulas da votação, com quem votou e quando.
 * As regras só deixam o administrador da comunidade listar os votos de todos.
 */
export async function listPollVotesForAdmin(
  tenantId: string,
  pollId: string,
): Promise<Array<{ userId: string; createdAtMs: number | null; optionId?: string; choices?: Record<string, unknown> }>> {
  // O filtro por tenantId é exigido pelas regras para a listagem da gestão
  const snap = await getDocs(
    query(collection(db, 'tenants', tenantId, 'polls', pollId, 'votes'), where('tenantId', '==', tenantId)),
  );
  return snap.docs.map((d) => {
    const data = d.data();
    const iso = tsToIso(data.createdAt);
    const ms = iso ? Date.parse(iso) : NaN;
    return {
      userId: String(data.userId || d.id),
      createdAtMs: Number.isFinite(ms) ? ms : null,
      optionId: data.optionId ? String(data.optionId) : undefined,
      choices: data.choices && typeof data.choices === 'object' ? (data.choices as Record<string, unknown>) : undefined,
    };
  });
}

// ============================================================================
// 3. SORTEIOS COMUNITÁRIOS GRATUITOS & SORTEIO AUDITÁVEL (CICLO C10)
// ============================================================================

export async function listTenantRafflesFromFirestore(tenantId: string): Promise<CommunityRaffle[]> {
  const path = `tenants/${tenantId}/raffles`;
  try {
    const q = query(
      collection(db, 'tenants', tenantId, 'raffles'),
      where('tenantId', '==', tenantId),
      limit(50),
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        const rawWinners = Array.isArray(data.winners) ? data.winners : [];
        return {
          raffleId: String(data.raffleId || d.id),
          tenantId: String(data.tenantId || tenantId),
          title: String(data.title || ''),
          description: String(data.description || ''),
          prizeDescription: String(data.prizeDescription || ''),
          sponsorName: data.sponsorName ? String(data.sponsorName) : undefined,
          linkedEventId: data.linkedEventId ? String(data.linkedEventId) : undefined,
          linkedEventTitle: data.linkedEventTitle ? String(data.linkedEventTitle) : undefined,
          eligibilityMode:
            data.eligibilityMode === 'event_checked_in'
              ? 'event_checked_in'
              : 'all_approved_residents',
          winnersCount: Number(data.winnersCount || 1),
          drawDate: String(data.drawDate || ''),
          status: (data.status as CommunityRaffle['status']) || 'open',
          entriesCount: Number(data.entriesCount || 0),
          winners: rawWinners.map((w: Record<string, unknown>, idx: number) => ({
            userId: String(w.userId || ''),
            residentDisplayName: String(w.residentDisplayName || ''),
            ticketCode: String(w.ticketCode || ''),
            position: Number(w.position || idx + 1),
          })),
          drawSeedHash: data.drawSeedHash ? String(data.drawSeedHash) : undefined,
          drawnByAdminId: data.drawnByAdminId ? String(data.drawnByAdminId) : undefined,
          drawnAtIso: tsToIso(data.drawnAt),
          authorId: String(data.authorId || ''),
          isDemoData: false,
        } as CommunityRaffle;
      })
      .sort((a, b) => (a.status === 'open' ? -1 : 1) - (b.status === 'open' ? -1 : 1));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function saveRaffleInFirestore(
  input: RaffleUpsertInput,
  isUpdate: boolean,
): Promise<{ ok: boolean; message: string }> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Autenticação obrigatória para salvar sorteios.' };
  const check = validateRaffleInput(input);
  if (!check.valid) return { ok: false, message: check.errors[0] };

  const path = `tenants/${input.tenantId}/raffles/${input.raffleId}`;
  const ref = doc(db, 'tenants', input.tenantId, 'raffles', input.raffleId);
  try {
    if (isUpdate) {
      const updatePayload: Record<string, unknown> = {
        title: input.title.trim(),
        description: input.description.trim(),
        prizeDescription: input.prizeDescription.trim(),
        eligibilityMode: input.eligibilityMode,
        winnersCount: input.winnersCount,
        drawDate: input.drawDate.trim(),
        status: input.status,
        updatedAt: serverTimestamp(),
      };
      if (input.sponsorName !== undefined) updatePayload.sponsorName = input.sponsorName.trim();
      if (input.linkedEventId !== undefined) updatePayload.linkedEventId = input.linkedEventId.trim();
      if (input.linkedEventTitle !== undefined) {
        updatePayload.linkedEventTitle = input.linkedEventTitle.trim();
      }
      await updateDoc(ref, updatePayload);
      await recordTenantAuditLogInFirestore({
        tenantId: input.tenantId,
        module: 'raffles',
        action: 'raffle_updated',
        summary: `Sorteio "${input.title.trim()}" atualizado (status: ${input.status}).`,
        targetId: input.raffleId,
      });
    } else {
      const createPayload: Record<string, unknown> = {
        raffleId: input.raffleId,
        tenantId: input.tenantId,
        title: input.title.trim(),
        description: input.description.trim(),
        prizeDescription: input.prizeDescription.trim(),
        eligibilityMode: input.eligibilityMode,
        winnersCount: input.winnersCount,
        drawDate: input.drawDate.trim(),
        status: input.status,
        entriesCount: 0,
        winners: [],
        authorId: user.uid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (input.sponsorName?.trim()) createPayload.sponsorName = input.sponsorName.trim();
      if (input.linkedEventId?.trim()) createPayload.linkedEventId = input.linkedEventId.trim();
      if (input.linkedEventTitle?.trim()) {
        createPayload.linkedEventTitle = input.linkedEventTitle.trim();
      }
      await setDoc(ref, createPayload);
      await recordTenantAuditLogInFirestore({
        tenantId: input.tenantId,
        module: 'raffles',
        action: 'raffle_created',
        summary: `Sorteio comunitário criado: "${input.title.trim()}" (prêmio: ${input.prizeDescription.trim()}).`,
        targetId: input.raffleId,
      });
    }
    return { ok: true, message: 'Sorteio salvo com sucesso.' };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function deleteRaffleFromFirestore(tenantId: string, raffleId: string): Promise<void> {
  const path = `tenants/${tenantId}/raffles/${raffleId}`;
  try {
    await deleteDoc(doc(db, 'tenants', tenantId, 'raffles', raffleId));
    await recordTenantAuditLogInFirestore({
      tenantId,
      module: 'raffles',
      action: 'raffle_deleted',
      summary: `Sorteio (${raffleId}) removido pelo gestor.`,
      targetId: raffleId,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }
}

export async function listRaffleEntriesFromFirestore(
  tenantId: string,
  raffleId: string,
): Promise<RaffleEntryRecord[]> {
  const path = `tenants/${tenantId}/raffles/${raffleId}/entries`;
  try {
    const q = query(
      collection(db, 'tenants', tenantId, 'raffles', raffleId, 'entries'),
      where('tenantId', '==', tenantId),
      limit(500),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => {
      const data = d.data();
      return {
        entryId: String(data.entryId || d.id),
        tenantId: String(data.tenantId || tenantId),
        raffleId: String(data.raffleId || raffleId),
        userId: String(data.userId || d.id),
        residentDisplayName: String(data.residentDisplayName || 'Morador'),
        ticketCode: String(data.ticketCode || ''),
        createdAtIso: tsToIso(data.createdAt),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchResidentRaffleEntryFromFirestore(
  tenantId: string,
  raffleId: string,
  userId: string,
): Promise<RaffleEntryRecord | null> {
  try {
    const snap = await getDoc(doc(db, 'tenants', tenantId, 'raffles', raffleId, 'entries', userId));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      entryId: String(data.entryId || snap.id),
      tenantId: String(data.tenantId || tenantId),
      raffleId: String(data.raffleId || raffleId),
      userId: String(data.userId || userId),
      residentDisplayName: String(data.residentDisplayName || 'Morador'),
      ticketCode: String(data.ticketCode || ''),
      createdAtIso: tsToIso(data.createdAt),
    };
  } catch {
    return null;
  }
}

/**
 * Inscrição única e atômica de morador aprovado em sorteio comunitário gratuito.
 */
export async function enterCommunityRaffleInFirestore(
  tenantId: string,
  raffle: CommunityRaffle,
  residentDisplayName: string,
): Promise<{ ok: boolean; message: string; entry?: RaffleEntryRecord }> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Entre com sua conta de morador para participar.' };
  if (typeof navigator !== 'undefined' && !navigator.onLine) {
    return { ok: false, message: 'Sem internet. Conecte-se para confirmar sua inscrição.' };
  }
  if (raffle.status !== 'open') {
    return { ok: false, message: 'As inscrições deste sorteio não estão mais abertas.' };
  }

  const entryRef = doc(db, 'tenants', tenantId, 'raffles', raffle.raffleId, 'entries', user.uid);
  const raffleRef = doc(db, 'tenants', tenantId, 'raffles', raffle.raffleId);
  try {
    const existingEntry = await getDoc(entryRef);
    if (existingEntry.exists()) {
      const data = existingEntry.data();
      return {
        ok: false,
        message: `Você já está participando deste sorteio (cupom ${String(data.ticketCode || '')}).`,
      };
    }

    // Se o sorteio exige check-in no Chácara Pass do evento vinculado, valida antes
    if (raffle.eligibilityMode === 'event_checked_in' && raffle.linkedEventId) {
      const checkinDocId = `${raffle.linkedEventId}_${user.uid}`;
      const checkinSnap = await getDoc(doc(db, 'tenants', tenantId, 'passCheckins', checkinDocId));
      if (!checkinSnap.exists() || checkinSnap.data()?.status !== 'valid') {
        return {
          ok: false,
          message: `Este sorteio é exclusivo para moradores com check-in validado no Chácara Pass do evento "${raffle.linkedEventTitle || raffle.linkedEventId}".`,
        };
      }
    }

    const latestRaffleSnap = await getDoc(raffleRef);
    if (!latestRaffleSnap.exists() || latestRaffleSnap.data()?.status !== 'open') {
      return { ok: false, message: 'Este sorteio não está mais aceitando inscrições.' };
    }
    const currentEntriesCount = Number(latestRaffleSnap.data()?.entriesCount || 0);
    const ticketCode = generateTicketCode('SRT');
    const cleanName = (residentDisplayName || user.displayName || 'Morador').trim().slice(0, 120);

    const batch = writeBatch(db);
    batch.set(entryRef, {
      entryId: user.uid,
      tenantId,
      raffleId: raffle.raffleId,
      userId: user.uid,
      residentDisplayName: cleanName,
      ticketCode,
      createdAt: serverTimestamp(),
    });
    batch.update(raffleRef, {
      entriesCount: currentEntriesCount + 1,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    return {
      ok: true,
      message: `Inscrição confirmada! Seu código de participação é ${ticketCode}.`,
      entry: {
        entryId: user.uid,
        tenantId,
        raffleId: raffle.raffleId,
        userId: user.uid,
        residentDisplayName: cleanName,
        ticketCode,
        createdAtIso: new Date().toISOString(),
      },
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : '';
    if (msg.includes('permission-denied') || msg.includes('PERMISSION_DENIED')) {
      return {
        ok: false,
        message: 'Apenas moradores aprovados podem participar dos sorteios da comunidade.',
      };
    }
    return { ok: false, message: 'Não foi possível concluir sua inscrição agora.' };
  }
}

/**
 * Executa sorteio criptográfico auditável, grava ganhadores e sela o status como 'drawn'.
 */
export async function executeAuditableRaffleDrawInFirestore(
  tenantId: string,
  raffle: CommunityRaffle,
  entries: RaffleEntryRecord[],
): Promise<{ ok: boolean; message: string; winners?: RaffleWinnerRecord[]; seed?: string }> {
  const user = auth.currentUser;
  if (!user) return { ok: false, message: 'Autenticação administrativa obrigatória.' };
  if (raffle.status === 'drawn') {
    return { ok: false, message: 'Este sorteio já foi realizado e está selado.' };
  }
  if (entries.length === 0) {
    return { ok: false, message: 'Não há participantes inscritos para realizar o sorteio.' };
  }

  const { winners, seedFingerprint } = pickCryptographicRaffleWinners(entries, raffle.winnersCount);
  const path = `tenants/${tenantId}/raffles/${raffle.raffleId}`;
  try {
    await updateDoc(doc(db, 'tenants', tenantId, 'raffles', raffle.raffleId), {
      status: 'drawn',
      entriesCount: entries.length,
      winners,
      drawSeedHash: seedFingerprint,
      drawnByAdminId: user.uid,
      drawnAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await recordTenantAuditLogInFirestore({
      tenantId,
      module: 'raffles',
      action: 'raffle_drawn',
      summary: `Sorteio "${raffle.title}" realizado entre ${entries.length} inscritos. Ganhador(es): ${winners
        .map((w) => `${w.residentDisplayName} (${w.ticketCode})`)
        .join(', ')}. Código: ${seedFingerprint}.`,
      targetId: raffle.raffleId,
    });
    return {
      ok: true,
      message: `Sorteio concluído e auditado (${seedFingerprint})!`,
      winners,
      seed: seedFingerprint,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}
