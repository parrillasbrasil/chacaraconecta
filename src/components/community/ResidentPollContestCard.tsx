/**
 * CHÁCARA CONECTA — CONCURSO PARA O MORADOR
 * Vê fotos e vídeos de cada participante, escolhe um participante por quesito e confirma.
 * Durante a votação o resultado fica oculto; aparece quando a gestão encerra.
 */

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Lock, Star, Trophy } from 'lucide-react';
import type { CommunityPoll } from '../../domain/models';
import { formatPollDateTime, pollPhase } from '../../../shared/pollContest';
import { PollContestResults, PollMediaGallery } from '../polls/PollContestParts';

interface Props {
  poll: CommunityPoll;
  /** Escolhas já registradas pelo morador (quesito → participante), ou null se ainda não votou. */
  myChoices: Record<string, string> | null;
  busy: boolean;
  /** Relógio da tela (abre/fecha na hora marcada). */
  now?: number;
  onConfirm: (choices: Record<string, string>) => Promise<void> | void;
}

export const ResidentPollContestCard: React.FC<Props> = ({ poll, myChoices, busy, now, onConfirm }) => {
  const criteria = poll.criteria || [];
  const isClosed = pollPhase(poll, now) === 'closed';
  const hasVoted = Boolean(myChoices);
  const canVote = !isClosed && !hasVoted;
  const [choices, setChoices] = useState<Record<string, string>>({});
  const labelById = useMemo(
    () => Object.fromEntries(poll.options.map((o) => [o.optionId, o.label])),
    [poll.options],
  );
  const missing = criteria.filter((c) => !choices[c.criterionId]);

  const toggle = (criterionId: string, optionId: string) =>
    setChoices((prev) => {
      const next = { ...prev };
      if (next[criterionId] === optionId) delete next[criterionId];
      else next[criterionId] = optionId;
      return next;
    });

  return (
    <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-5 space-y-4">
      <div>
        <div className="text-xs text-[#2F7D24] font-medium inline-flex items-center gap-1">
          <Trophy className="w-3.5 h-3.5 text-[#C99A2E]" />
          <span>
            {poll.category} · {isClosed
              ? 'Encerrado'
              : `Votação até ${poll.votingEndsAtIso ? formatPollDateTime(poll.votingEndsAtIso) : poll.closesAt}`}
          </span>
        </div>
        <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A] mt-0.5">{poll.question}</h3>
        {poll.description && (
          <p className="text-sm text-[#16232D]/80 mt-1.5 whitespace-pre-line leading-relaxed">{poll.description}</p>
        )}
        {criteria.length > 0 && (
          <p className="text-[11px] text-[#16232D]/60 mt-1.5">
            Quesitos: {criteria.map((c) => c.label).join(' · ')}
            {canVote && ' — escolha um participante em cada quesito.'}
          </p>
        )}
      </div>

      {isClosed && (
        <div className="rounded-xl bg-[#FBF6EA] border border-[#C99A2E]/30 p-4">
          <PollContestResults options={poll.options} criteria={criteria} totalVoters={poll.totalVotes} />
        </div>
      )}

      <div className="space-y-4">
        {poll.options.map((opt, idx) => {
          const wonHere = criteria.filter((c) => choices[c.criterionId] === opt.optionId);
          return (
            <div
              key={opt.optionId}
              className={`rounded-2xl border p-4 space-y-3 ${
                wonHere.length > 0 ? 'border-[#2F7D24] bg-[#2F7D24]/5' : 'border-[#0B3B5A]/12'
              }`}
            >
              <div>
                <div className="font-semibold text-sm text-[#0B3B5A]">
                  <span className="font-mono text-[11px] text-[#16232D]/50 mr-1.5">{idx + 1}.</span>
                  {opt.label}
                </div>
                {opt.description && <p className="text-xs text-[#16232D]/70 mt-0.5">{opt.description}</p>}
              </div>
              <PollMediaGallery media={opt.media} title={opt.label} />
              {canVote && criteria.length > 0 && (
                <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Votar em ${opt.label}`}>
                  {criteria.map((c) => {
                    const selected = choices[c.criterionId] === opt.optionId;
                    return (
                      <button
                        key={c.criterionId}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => toggle(c.criterionId, opt.optionId)}
                        className={`px-3 py-1.5 rounded-full text-xs font-semibold border inline-flex items-center gap-1 cursor-pointer ${
                          selected
                            ? 'bg-[#2F7D24] border-[#2F7D24] text-white'
                            : 'border-[#0B3B5A]/20 text-[#0B3B5A] hover:border-[#2F7D24]'
                        }`}
                      >
                        <Star className={`w-3 h-3 ${selected ? 'fill-white' : ''}`} />
                        <span>{c.label}</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {canVote && (
        <div className="sticky bottom-2 rounded-2xl bg-[#0B3B5A] text-white p-4 space-y-2 shadow-lg">
          <div className="text-xs space-y-0.5">
            {criteria.map((c) => (
              <div key={c.criterionId} className="flex justify-between gap-2">
                <span className="text-white/70">{c.label}</span>
                <span className="font-semibold text-right">
                  {choices[c.criterionId] ? labelById[choices[c.criterionId]] : '—'}
                </span>
              </div>
            ))}
          </div>
          <button
            type="button"
            disabled={missing.length > 0 || busy}
            onClick={() => void onConfirm(choices)}
            className="w-full py-2.5 rounded-xl bg-[#8BC34A] text-[#0B3B5A] text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            {busy
              ? 'Registrando...'
              : missing.length > 0
                ? `Falta escolher: ${missing.map((c) => c.label).join(', ')}`
                : 'Confirmar meu voto'}
          </button>
          <p className="text-[10px] text-white/60 text-center">
            Voto único e anônimo. Depois de confirmar não dá para mudar.
          </p>
        </div>
      )}

      {hasVoted && !isClosed && myChoices && (
        <div className="rounded-xl bg-[#2F7D24]/8 border border-[#2F7D24]/25 p-3 text-xs space-y-1">
          <div className="font-semibold text-[#2F7D24] inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            <span>Seu voto foi registrado</span>
          </div>
          {criteria.map((c) =>
            myChoices[c.criterionId] ? (
              <div key={c.criterionId} className="flex justify-between gap-2 text-[#16232D]/80">
                <span>{c.label}</span>
                <span className="font-semibold">{labelById[myChoices[c.criterionId]] || '—'}</span>
              </div>
            ) : null,
          )}
          <div className="text-[11px] text-[#16232D]/60 inline-flex items-center gap-1 pt-1">
            <Lock className="w-3 h-3" />
            <span>O resultado aparece aqui quando a votação for encerrada.</span>
          </div>
        </div>
      )}
    </div>
  );
};
