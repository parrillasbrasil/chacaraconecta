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
import {
  AlertCircle,
  Award,
  CheckCircle2,
  Gift,
  ShieldCheck,
  Sparkles,
  Ticket,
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
  enterCommunityRaffleInFirestore,
  fetchResidentPollVoteFromFirestore,
  fetchResidentRaffleEntryFromFirestore,
  listTenantPollsFromFirestore,
  listTenantRafflesFromFirestore,
} from '../../services/communityEngageService';
import { DEMO_POLLS, DEMO_RAFFLES } from '../../data/demoData';
import { isDemoDataEnabled } from '../../services/firebaseConfig';
import { useTenant } from '../../context/TenantContext';

export const ResidentRafflesPolls: React.FC = () => {
  const { activeTenant, firebaseUser, approvalStatus, residentMembership } = useTenant();
  const isApproved =
    Boolean(firebaseUser && firebaseUser.emailVerified) &&
    approvalStatus === ApprovalStatus.APPROVED;

  const allowDemo = isDemoDataEnabled();
  const [polls, setPolls] = useState<CommunityPoll[]>(() => (allowDemo ? DEMO_POLLS : []));
  const [raffles, setRaffles] = useState<CommunityRaffle[]>(() => (allowDemo ? DEMO_RAFFLES : []));
  const [myPollVotes, setMyPollVotes] = useState<Record<string, string>>({});
  const [myRaffleEntries, setMyRaffleEntries] = useState<Record<string, RaffleEntryRecord>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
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
      listTenantRafflesFromFirestore(activeTenant.tenantId).catch(() => []),
    ]);
    const activePolls = livePolls.length > 0 || !allowDemo ? livePolls : DEMO_POLLS;
    const activeRaffles = liveRaffles.length > 0 || !allowDemo ? liveRaffles : DEMO_RAFFLES;
    setPolls(activePolls);
    setRaffles(activeRaffles);

    const voteMap: Record<string, string> = {};
    for (const p of livePolls) {
      const voted = await fetchResidentPollVoteFromFirestore(
        activeTenant.tenantId,
        p.pollId,
        firebaseUser.uid,
      );
      if (voted) voteMap[p.pollId] = voted;
    }
    setMyPollVotes(voteMap);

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
  }, [activeTenant.tenantId, firebaseUser, isApproved]);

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
        message: `Participação demonstrativa confirmada (${demoTicket}). Em sorteios reais, sua inscrição fica registrada no Firestore.`,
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

  return (
    <div className="space-y-6">
      {feedback && (
        <div
          className={`rounded-2xl p-3.5 text-xs border flex items-start gap-2 ${
            feedback.type === 'success'
              ? 'bg-[#143D30]/10 border-[#143D30]/25 text-[#143D30]'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#39775B]" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {/* SORTEIOS COMUNITÁRIOS GRATUITOS */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#143D30]">
          <Gift className="w-4 h-4 text-[#C8AD77]" />
          <span>Sorteios da Comunidade (Gratuitos)</span>
        </div>
        {raffles.map((raffle) => {
          const myEntry = myRaffleEntries[raffle.raffleId];
          const isOpen = raffle.status === 'open';
          return (
            <div
              key={raffle.raffleId}
              className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-3.5"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="text-[11px] font-semibold text-[#39775B]">
                    {RAFFLE_STATUS_LABELS[raffle.status]} · Sorteio em {raffle.drawDate}
                  </div>
                  <h3 className="font-editorial text-lg font-semibold text-[#143D30] mt-0.5">
                    {raffle.title}
                  </h3>
                </div>
                <span className="font-mono text-[11px] text-[#242424]/65 shrink-0">
                  {raffle.entriesCount} inscritos
                </span>
              </div>

              <p className="text-xs text-[#242424]/75 leading-relaxed">{raffle.description}</p>

              <div className="rounded-xl bg-[#F5F2E9] p-3 text-xs space-y-1">
                <div className="font-semibold text-[#143D30] flex items-center gap-1.5">
                  <Award className="w-3.5 h-3.5 text-[#C8AD77]" />
                  <span>Brinde: {raffle.prizeDescription}</span>
                </div>
                {raffle.sponsorName && (
                  <div className="text-[11px] text-[#242424]/65">Apoio: {raffle.sponsorName}</div>
                )}
              </div>

              {raffle.status === 'drawn' && raffle.winners.length > 0 ? (
                <div className="rounded-xl bg-[#143D30] text-[#F5F2E9] p-3.5 space-y-1.5 text-xs">
                  <div className="font-semibold text-[#C8AD77] flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Ganhadores Sorteados</span>
                  </div>
                  {raffle.winners.map((w) => (
                    <div key={w.userId} className="flex items-center justify-between">
                      <span>
                        #{w.position} · {w.residentDisplayName}
                      </span>
                      <span className="font-mono text-[#C8AD77]">{w.ticketCode}</span>
                    </div>
                  ))}
                  {raffle.drawSeedHash && (
                    <div className="pt-1 border-t border-white/15 font-mono text-[10px] text-[#F5F2E9]/70 flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3 text-[#C8AD77]" />
                      <span>Código de auditoria: {raffle.drawSeedHash}</span>
                    </div>
                  )}
                </div>
              ) : myEntry ? (
                <div className="rounded-xl bg-[#39775B]/10 border border-[#39775B]/25 p-3 flex items-center justify-between text-xs text-[#143D30]">
                  <span className="font-semibold inline-flex items-center gap-1.5">
                    <Ticket className="w-4 h-4 text-[#39775B]" />
                    <span>Você está participando!</span>
                  </span>
                  <span className="font-mono font-bold text-[#143D30]">{myEntry.ticketCode}</span>
                </div>
              ) : isOpen ? (
                <button
                  type="button"
                  disabled={busyId === raffle.raffleId}
                  onClick={() => void handleEnterRaffle(raffle)}
                  className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Gift className="w-4 h-4 text-[#C8AD77]" />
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

      {/* ENQUETES COMUNITÁRIAS */}
      <div className="space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-[#143D30]">
          <Vote className="w-4 h-4 text-[#39775B]" />
          <span>Enquetes da Comunidade</span>
        </div>
        {polls.map((poll) => {
          const userVotedOption = myPollVotes[poll.pollId];
          const isClosed = poll.status === 'closed';
          return (
            <div
              key={poll.pollId}
              className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-4"
            >
              <div>
                <div className="text-xs text-[#39775B] font-medium">
                  {poll.category} · {isClosed ? 'Encerrada' : `Encerra em ${poll.closesAt}`}
                </div>
                <h3 className="font-editorial text-lg font-semibold text-[#143D30] mt-0.5">
                  {poll.question}
                </h3>
                {poll.description && (
                  <p className="text-xs text-[#242424]/70 mt-1">{poll.description}</p>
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
                          ? 'border-[#143D30] bg-[#143D30]/5'
                          : 'border-[#143D30]/15 hover:border-[#39775B]'
                      } disabled:cursor-default cursor-pointer`}
                    >
                      <div className="flex items-center justify-between text-xs font-medium text-[#143D30] mb-1.5">
                        <span>{opt.label}</span>
                        <span className="font-mono tabular-nums">
                          {pct}% ({opt.votes})
                        </span>
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[#ECE7DA] overflow-hidden">
                        <div className="h-full bg-[#39775B]" style={{ width: `${pct}%` }} />
                      </div>
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-[#242424]/60 font-mono tabular-nums">
                Total de {poll.totalVotes} participações agregadas · Voto único anônimo sem ranking individual.
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
};
