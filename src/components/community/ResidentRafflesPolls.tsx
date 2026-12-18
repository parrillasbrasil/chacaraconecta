/**
 * CHÁCARA CONECTA — SORTEIOS E ENQUETES DOS MORADORES (CICLO C10)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Integra com Cloud Firestore:
 * - Enquetes comunitárias com voto único anônimo (/polls/{pollId}/votes/{uid})
 * - Sorteios gratuitos com inscrição única (/raffles/{raffleId}/entries/{uid})
 *   e divulgação transparente dos ganhadores + código de auditoria
 */

import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  Award,
  CalendarClock,
  CheckCircle2,
  Gift,
  ShieldCheck,
  Sparkles,
  Ticket,
  Trophy,
  Vote,
} from 'lucide-react';
import {
  ApprovalStatus,
  CommunityPoll,
  CommunityRaffle,
  RAFFLE_STATUS_LABELS,
  RaffleEntryRecord,
} from '../../domain/models';
import {
  castAnonymousPollVoteInFirestore,
  castContestPollVoteInFirestore,
  fetchResidentContestChoicesFromFirestore,
  enterCommunityRaffleInFirestore,
  fetchResidentPollVoteFromFirestore,
  fetchResidentRaffleEntryFromFirestore,
  listTenantPollsFromFirestore,
  listTenantRafflesFromFirestore,
} from '../../services/communityEngageService';
import { DEMO_POLLS, DEMO_RAFFLES } from '../../data/demoData';
import { isDemoDataEnabled } from '../../services/firebaseConfig';
import { useTenant } from '../../context/TenantContext';
import {
  applyContestRatings,
  applyContestVote,
  contestUsesStars,
  formatPollDateTime,
  pollPhase,
  type ContestBallot,
  type ContestRatings,
} from '../../../shared/pollContest';
import { ResidentPollContestCard } from './ResidentPollContestCard';

/**
 * `full`: aba Comunidade (sorteios + enquetes em votação).
 * `highlight`: topo do Início, antes dos eventos — só enquetes/concursos programados ou em votação.
 * Em ambos, enquete encerrada some da tela do morador.
 */
export const ResidentRafflesPolls: React.FC<{ variant?: 'full' | 'highlight' }> = ({ variant = 'full' }) => {
  const isHighlight = variant === 'highlight';
  const navigate = useNavigate();
  const { activeTenant, firebaseUser, approvalStatus, residentMembership } = useTenant();
  const isApproved =
    Boolean(firebaseUser && firebaseUser.emailVerified) &&
    approvalStatus === ApprovalStatus.APPROVED;

  const allowDemo = isDemoDataEnabled();
  const [polls, setPolls] = useState<CommunityPoll[]>(() => (allowDemo ? DEMO_POLLS : []));
  const [raffles, setRaffles] = useState<CommunityRaffle[]>(() => (allowDemo ? DEMO_RAFFLES : []));
  const [myPollVotes, setMyPollVotes] = useState<Record<string, string>>({});
  const [myContestChoices, setMyContestChoices] = useState<Record<string, ContestBallot>>({});
  const [myRaffleEntries, setMyRaffleEntries] = useState<Record<string, RaffleEntryRecord>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  // Relógio de 30 s: a enquete abre/fecha na hora marcada mesmo com a tela aberta
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);
  const visiblePolls = polls.filter((p) => {
    const phase = pollPhase(p, now);
    return phase === 'open' || (isHighlight && phase === 'scheduled');
  });
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const loadData = useCallback(async () => {
    if (!isApproved || !firebaseUser) {
      setPolls(allowDemo ? DEMO_POLLS : []);
      setRaffles(allowDemo ? DEMO_RAFFLES : []);
      return;
    }
    const [livePolls, liveRaffles] = await Promise.all([
      listTenantPollsFromFirestore(activeTenant.tenantId).catch(() => []),
      isHighlight ? Promise.resolve([] as CommunityRaffle[]) : listTenantRafflesFromFirestore(activeTenant.tenantId).catch(() => []),
    ]);
    const activePolls = livePolls.length > 0 || !allowDemo ? livePolls : DEMO_POLLS;
    const activeRaffles = liveRaffles.length > 0 || !allowDemo ? liveRaffles : DEMO_RAFFLES;
    setPolls(activePolls);
    setRaffles(activeRaffles);

    const voteMap: Record<string, string> = {};
    const contestMap: Record<string, ContestBallot> = {};
    for (const p of livePolls) {
      if (p.kind === 'contest') {
        const choices = await fetchResidentContestChoicesFromFirestore(
          activeTenant.tenantId,
          p.pollId,
          firebaseUser.uid,
        );
        if (choices) contestMap[p.pollId] = choices;
        continue;
      }
      const voted = await fetchResidentPollVoteFromFirestore(
        activeTenant.tenantId,
        p.pollId,
        firebaseUser.uid,
      );
      if (voted) voteMap[p.pollId] = voted;
    }
    setMyPollVotes(voteMap);
    setMyContestChoices(contestMap);

    const entryMap: Record<string, RaffleEntryRecord> = {};
    for (const r of liveRaffles) {
      const entry = await fetchResidentRaffleEntryFromFirestore(
        activeTenant.tenantId,
        r.raffleId,
        firebaseUser.uid,
      );
      if (entry) entryMap[r.raffleId] = entry;
    }
    setMyRaffleEntries(entryMap);
  }, [activeTenant.tenantId, firebaseUser, isApproved, isHighlight]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleVote = async (poll: CommunityPoll, optionId: string) => {
    setFeedback(null);
    if (myPollVotes[poll.pollId]) return;
    if (poll.isDemoData || !isApproved) {
      setMyPollVotes((prev) => ({ ...prev, [poll.pollId]: optionId }));
      setPolls((prev) =>
        prev.map((p) =>
          p.pollId !== poll.pollId
            ? p
            : {
                ...p,
                totalVotes: p.totalVotes + 1,
                options: p.options.map((o) =>
                  o.optionId === optionId ? { ...o, votes: o.votes + 1 } : o,
                ),
              },
        ),
      );
      setFeedback({
        type: 'success',
        message: 'Voto registrado no modo demonstrativo. Com cadastro aprovado, seu voto é gravado de forma anônima no servidor.',
      });
      return;
    }
    setBusyId(poll.pollId);
    try {
      const res = await castAnonymousPollVoteInFirestore(activeTenant.tenantId, poll, optionId);
      setFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) await loadData();
    } finally {
      setBusyId(null);
    }
  };

  const handleContestVote = async (poll: CommunityPoll, choices: ContestBallot) => {
    setFeedback(null);
    if (myContestChoices[poll.pollId]) return;
    if (poll.isDemoData || !isApproved) {
      setMyContestChoices((prev) => ({ ...prev, [poll.pollId]: choices }));
      setPolls((prev) =>
        prev.map((p) =>
          p.pollId !== poll.pollId
            ? p
            : {
                ...p,
                totalVotes: p.totalVotes + 1,
                options: contestUsesStars(p)
                  ? applyContestRatings(p.options, choices as ContestRatings)
                  : applyContestVote(p.options, choices as Record<string, string>),
              },
        ),
      );
      setFeedback({ type: 'success', message: 'Voto registrado no modo demonstrativo.' });
      return;
    }
    setBusyId(poll.pollId);
    try {
      const res = await castContestPollVoteInFirestore(activeTenant.tenantId, poll, choices);
      setFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) await loadData();
    } finally {
      setBusyId(null);
    }
  };

  const handleEnterRaffle = async (raffle: CommunityRaffle) => {
    setFeedback(null);
    if (myRaffleEntries[raffle.raffleId]) return;
    const residentName =
      residentMembership?.displayName || firebaseUser?.displayName || 'Morador';
    if (raffle.isDemoData || !isApproved) {
      const demoTicket = `SRT-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;
      setMyRaffleEntries((prev) => ({
        ...prev,
        [raffle.raffleId]: {
          entryId: 'demo',
          tenantId: activeTenant.tenantId,
          raffleId: raffle.raffleId,
          userId: 'demo',
          residentDisplayName: residentName,
          ticketCode: demoTicket,
          isDemoData: true,
        },
      }));
      setRaffles((prev) =>
        prev.map((r) =>
          r.raffleId === raffle.raffleId ? { ...r, entriesCount: r.entriesCount + 1 } : r,
        ),
      );
      setFeedback({
        type: 'success',
        message: `Participação demonstrativa confirmada (${demoTicket}).`,
      });
      return;
    }
    setBusyId(raffle.raffleId);
    try {
      const res = await enterCommunityRaffleInFirestore(
        activeTenant.tenantId,
        raffle,
        residentName,
      );
      setFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) await loadData();
    } finally {
      setBusyId(null);
    }
  };

  if (isHighlight && visiblePolls.length === 0) return null;

  // Início: só um banner por enquete/concurso; o voto acontece na aba Comunidade
  if (isHighlight) {
    return (
      <div id="home-polls" className="space-y-3" aria-label="Enquetes e concursos">
        {visiblePolls.map((poll) => {
          const scheduled = pollPhase(poll, now) === 'scheduled';
          const isContest = poll.kind === 'contest';
          const voted = Boolean(isContest ? myContestChoices[poll.pollId] : myPollVotes[poll.pollId]);
          const Icon = isContest ? Trophy : Vote;
          return (
            <section
              key={poll.pollId}
              className="rounded-2xl bg-gradient-to-r from-[#0B3B5A] to-[#2F7D24] text-[#F1F6F6] px-4 py-3.5 sm:px-5 flex flex-wrap items-center gap-3 sm:gap-4"
            >
              <div className="w-11 h-11 rounded-xl bg-white/15 flex items-center justify-center shrink-0">
                <Icon className={`w-5 h-5 ${isContest ? 'text-[#F2C94C]' : 'text-[#8BC34A]'}`} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-[11px] font-semibold text-[#8BC34A] inline-flex items-center gap-1">
                  {scheduled && <CalendarClock className="w-3.5 h-3.5" />}
                  {isContest ? 'Concurso' : 'Enquete'} ·{' '}
                  {scheduled
                    ? `Votação abre em ${formatPollDateTime(poll.votingStartsAtIso)}`
                    : voted
                      ? 'Você já votou'
                      : poll.votingEndsAtIso
                        ? `Votação aberta até ${formatPollDateTime(poll.votingEndsAtIso)}`
                        : 'Votação aberta'}
                </div>
                <h2 className="font-editorial text-base sm:text-lg font-semibold leading-snug truncate">
                  {poll.question}
                </h2>
              </div>
              {!scheduled && (
                <button
                  type="button"
                  onClick={() =>
                    navigate(`/?tab=general&poll=${encodeURIComponent(poll.pollId)}`, {
                      state: { at: Date.now() },
                    })
                  }
                  className={`min-h-[44px] px-5 rounded-xl text-sm font-bold whitespace-nowrap cursor-pointer w-full sm:w-auto ${
                    voted
                      ? 'bg-white/15 text-[#F1F6F6] hover:bg-white/25'
                      : 'bg-[#8BC34A] text-[#0B3B5A] hover:bg-[#9DD05E]'
                  }`}
                >
                  {voted ? 'Ver meu voto' : 'Votar agora'}
                </button>
              )}
            </section>
          );
        })}
      </div>
    );
  }

  return (
    <div className="space-y-6" id={isHighlight ? 'home-polls' : undefined}>
      {isHighlight && (
        <div className="flex items-center gap-2">
          <Vote className="w-5 h-5 text-[#2F7D24]" />
          <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
            {visiblePolls.some((p) => p.kind === 'contest') ? 'Concursos e enquetes' : 'Enquetes da comunidade'}
          </h2>
        </div>
      )}
      {feedback && (
        <div
          className={`rounded-2xl p-3.5 text-xs border flex items-start gap-2 ${
            feedback.type === 'success'
              ? 'bg-[#0B3B5A]/10 border-[#0B3B5A]/25 text-[#0B3B5A]'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#2F7D24]" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* SORTEIOS COMUNITÁRIOS GRATUITOS */}
      {!isHighlight && (
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#0B3B5A]">
          <Gift className="w-4 h-4 text-[#8BC34A]" />
          <span>Sorteios da Comunidade (Gratuitos)</span>
        </div>
        {raffles.map((raffle) => {
          const myEntry = myRaffleEntries[raffle.raffleId];
          const isOpen = raffle.status === 'open';
          return (
            <div
              key={raffle.raffleId}
              className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-5 space-y-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-[#2F7D24]">
                    {RAFFLE_STATUS_LABELS[raffle.status]} · Sorteio em {raffle.drawDate}
                  </div>
                  <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A] mt-0.5">
                    {raffle.title}
                  </h3>
                </div>
                <span className="font-mono text-[11px] text-[#16232D]/65 shrink-0">
                  {raffle.entriesCount} inscritos
                </span>
              </div>

              <p className="text-xs text-[#16232D]/75 leading-relaxed">{raffle.description}</p>

              <div className="rounded-xl bg-[#F1F6F6] p-3 text-xs space-y-1">
                <div className="font-semibold text-[#0B3B5A] flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-[#8BC34A]" />
                  <span>Brinde: {raffle.prizeDescription}</span>
                </div>
                {raffle.sponsorName && (
                  <div className="text-[11px] text-[#16232D]/65">Apoio: {raffle.sponsorName}</div>
                )}
              </div>

              {raffle.status === 'drawn' && raffle.winners.length > 0 ? (
                <div className="rounded-xl bg-[#0B3B5A] text-[#F1F6F6] p-3.5 space-y-1.5 text-xs">
                  <div className="font-semibold text-[#8BC34A] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Ganhadores Sorteados</span>
                  </div>
                  {raffle.winners.map((w) => (
                    <div key={w.userId} className="flex items-center justify-between">
                      <span>
                        #{w.position} · {w.residentDisplayName}
                      </span>
                      <span className="font-mono text-[#8BC34A]">{w.ticketCode}</span>
                    </div>
                  ))}
                  {raffle.drawSeedHash && (
                    <div className="pt-1 border-t border-white/15 font-mono text-[10px] text-[#F1F6F6]/70 flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3 text-[#8BC34A]" />
                      <span>Código de auditoria: {raffle.drawSeedHash}</span>
                    </div>
                  )}
                </div>
              ) : myEntry ? (
                <div className="rounded-xl bg-[#2F7D24]/10 border border-[#2F7D24]/25 p-3 flex items-center justify-between text-xs text-[#0B3B5A]">
                  <span className="font-semibold inline-flex items-center gap-1.5">
                    <Ticket className="w-4 h-4 text-[#2F7D24]" />
                    <span>Você está participando!</span>
                  </span>
                  <span className="font-mono font-bold text-[#0B3B5A]">{myEntry.ticketCode}</span>
                </div>
              ) : isOpen ? (
                <button
                  type="button"
                  disabled={busyId === raffle.raffleId}
                  onClick={() => void handleEnterRaffle(raffle)}
                  className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Gift className="w-4 h-4 text-[#8BC34A]" />
                  <span>
                    {busyId === raffle.raffleId
                      ? 'Confirmando inscrição...'
                      : 'Participar Gratuitamente'}
                  </span>
                </button>
              ) : null}
            </div>
          );
        })}
      </div>
      )}

      {/* ENQUETES COMUNITÁRIAS */}
      <div className={isHighlight ? 'grid grid-cols-1 lg:grid-cols-2 gap-4 items-start' : 'space-y-3'}>
        {!isHighlight && (
          <div className="flex items-center gap-2 text-xs font-semibold text-[#0B3B5A]">
            <Vote className="w-4 h-4 text-[#2F7D24]" />
            <span>Enquetes da Comunidade</span>
          </div>
        )}
        {!isHighlight && visiblePolls.length === 0 && (
          <p className="rounded-2xl bg-white/70 border border-[#0B3B5A]/10 p-4 text-xs text-[#16232D]/65">
            Nenhuma enquete em votação agora. Quando abrir uma nova, ela aparece aqui e no Início.
          </p>
        )}
        {visiblePolls.map((poll) => {
          if (pollPhase(poll, now) === 'scheduled') {
            return (
              <div
                key={poll.pollId}
                id={`poll-${poll.pollId}`}
                className="rounded-2xl bg-[#0B3B5A] text-[#F1F6F6] p-5 space-y-2 scroll-mt-24"
              >
                <div className="text-[11px] font-semibold text-[#8BC34A] inline-flex items-center gap-1.5">
                  <CalendarClock className="w-3.5 h-3.5" />
                  {poll.kind === 'contest' ? 'Concurso' : 'Enquete'} · Vem aí
                </div>
                <h3 className="font-editorial text-lg font-semibold leading-snug">{poll.question}</h3>
                {poll.description && (
                  <p className="text-xs text-[#F1F6F6]/80 whitespace-pre-line line-clamp-4">{poll.description}</p>
                )}
                <p className="text-xs font-semibold">
                  Votação abre em {formatPollDateTime(poll.votingStartsAtIso)}
                  {poll.votingEndsAtIso ? ` e vai até ${formatPollDateTime(poll.votingEndsAtIso)}` : ''}.
                </p>
              </div>
            );
          }
          if (poll.kind === 'contest') {
            return (
              <div key={poll.pollId} id={`poll-${poll.pollId}`} className={`scroll-mt-24 ${isHighlight ? 'lg:col-span-2' : ''}`}>
                <ResidentPollContestCard
                  poll={poll}
                  now={now}
                  myChoices={myContestChoices[poll.pollId] || null}
                  busy={busyId === poll.pollId}
                  onConfirm={(choices) => handleContestVote(poll, choices)}
                />
              </div>
            );
          }
          const userVotedOption = myPollVotes[poll.pollId];
          const isClosed = pollPhase(poll, now) === 'closed';
          return (
            <div
              key={poll.pollId}
              id={`poll-${poll.pollId}`}
              className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-5 space-y-4 scroll-mt-24"
            >
              <div>
                <div className="text-xs text-[#2F7D24] font-medium">
                  {poll.category} ·{' '}
                  {isClosed
                    ? 'Encerrada'
                    : `Encerra em ${poll.votingEndsAtIso ? formatPollDateTime(poll.votingEndsAtIso) : poll.closesAt}`}
                </div>
                <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A] mt-0.5">
                  {poll.question}
                </h3>
                {poll.description && (
                  <p className="text-xs text-[#16232D]/70 mt-1 whitespace-pre-line">{poll.description}</p>
                )}
              </div>
              <div className="space-y-2.5">
                {poll.options.map((opt) => {
                  const pct =
                    poll.totalVotes > 0 ? Math.round((opt.votes / poll.totalVotes) * 100) : 0;
                  const isSelected = userVotedOption === opt.optionId;
                  return (
                    <button
                      key={opt.optionId}
                      type="button"
                      disabled={Boolean(userVotedOption) || isClosed || busyId === poll.pollId}
                      onClick={() => void handleVote(poll, opt.optionId)}
                      className={`w-full text-left rounded-xl p-3 border transition-colors ${
                        isSelected
                          ? 'border-[#0B3B5A] bg-[#0B3B5A]/5'
                          : 'border-[#0B3B5A]/15 hover:border-[#2F7D24]'
                      } disabled:cursor-default cursor-pointer`}
                    >
                      <div className="flex items-center justify-between text-xs font-medium text-[#0B3B5A] mb-1.5">
                        <span>{opt.label}</span>
                        <span className="font-mono tabular-nums">
                          {pct}% ({opt.votes})
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[#E1ECEC] overflow-hidden">
                        <div className="h-full bg-[#2F7D24]" style={{ width: `${pct}%` }} />
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#16232D]/60 font-mono tabular-nums">
                Total de {poll.totalVotes} participações agregadas · Voto único anônimo sem ranking individual.
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};
