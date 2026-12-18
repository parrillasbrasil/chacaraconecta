/**
 * CHÁCARA CONECTA — CONCURSO PARA O MORADOR
 * Vê fotos e vídeos de cada participante e dá de 1 a 5 estrelas em cada quesito.
 * Concursos antigos que já tinham votos seguem no formato "um participante por quesito".
 * Durante a votação o resultado fica oculto; aparece quando a gestão encerra.
 */

import React, { useMemo, useState } from 'react';
import { CheckCircle2, Lock, Star, Trophy } from 'lucide-react';
import type { CommunityPoll } from '../../domain/models';
import {
  CONTEST_MAX_STARS,
  contestUsesStars,
  formatPollDateTime,
  missingContestRatings,
  pollPhase,
  type ContestBallot,
  type ContestRatings,
} from '../../../shared/pollContest';
import { PollContestResults, PollMediaGallery } from '../polls/PollContestParts';

interface Props {
  poll: CommunityPoll;
  /** Cédula já registrada pelo morador, ou null se ainda não votou. */
  myChoices: ContestBallot | null;
  busy: boolean;
  /** Relógio da tela (abre/fecha na hora marcada). */
  now?: number;
  onConfirm: (ballot: ContestBallot) => Promise<void> | void;
}

const STAR_LABELS = ['', 'Fraco', 'Regular', 'Bom', 'Muito bom', 'Excelente'];

/** Fileira de 5 estrelas (toque grande, acessível como grupo de opções). */
export const StarPicker: React.FC<{
  value: number;
  label: string;
  readOnly?: boolean;
  onChange?: (v: number) => void;
}> = ({ value, label, readOnly, onChange }) => (
  <div
    role={readOnly ? 'img' : 'radiogroup'}
    aria-label={readOnly ? `${label}: ${value} de ${CONTEST_MAX_STARS} estrelas` : label}
    className="inline-flex items-center"
  >
    {Array.from({ length: CONTEST_MAX_STARS }, (_, i) => i + 1).map((n) => {
      const filled = n <= value;
      const icon = (
        <Star
          className={`${readOnly ? 'w-3.5 h-3.5' : 'w-7 h-7'} ${
            filled ? 'fill-[#E0A82E] text-[#E0A82E]' : 'text-[#0B3B5A]/25'
          }`}
        />
      );
      if (readOnly) return <span key={n}>{icon}</span>;
      return (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={`${n} estrela${n > 1 ? 's' : ''} · ${STAR_LABELS[n]}`}
          onClick={() => onChange?.(n)}
          className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-[#E0A82E]/10 cursor-pointer"
        >
          {icon}
        </button>
      );
    })}
  </div>
);

export const ResidentPollContestCard: React.FC<Props> = ({ poll, myChoices, busy, now, onConfirm }) => {
  const criteria = poll.criteria || [];
  const isClosed = pollPhase(poll, now) === 'closed';
  const hasVoted = Boolean(myChoices);
  const canVote = !isClosed && !hasVoted;
  const usesStars = contestUsesStars(poll);

  // ---- Formato estrelas ----
  const [ratings, setRatings] = useState<ContestRatings>({});
  const totalNeeded = poll.options.length * criteria.length;
  const missingStars = missingContestRatings(ratings, poll.options, criteria);
  const setStar = (criterionId: string, optionId: string, value: number) =>
    setRatings((prev) => ({ ...prev, [criterionId]: { ...(prev[criterionId] || {}), [optionId]: value } }));

  // ---- Formato antigo (um participante por quesito) ----
  const [choices, setChoices] = useState<Record<string, string>>({});
  const labelById = useMemo(
    () => Object.fromEntries(poll.options.map((o) => [o.optionId, o.label])),
    [poll.options],
  );
  const missingPicks = criteria.filter((c) => !choices[c.criterionId]);
  const toggle = (criterionId: string, optionId: string) =>
    setChoices((prev) => {
      const next = { ...prev };
      if (next[criterionId] === optionId) delete next[criterionId];
      else next[criterionId] = optionId;
      return next;
    });

  const myRatings = usesStars && myChoices ? (myChoices as ContestRatings) : null;
  const myPicks = !usesStars && myChoices ? (myChoices as Record<string, string>) : null;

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
            {canVote &&
              (usesStars
                ? ' — dê de 1 a 5 estrelas para cada participante em cada quesito.'
                : ' — escolha um participante em cada quesito.')}
          </p>
        )}
      </div>

      {isClosed && (
        <div className="rounded-xl bg-[#FBF6EA] border border-[#C99A2E]/30 p-4">
          <PollContestResults options={poll.options} criteria={criteria} totalVoters={poll.totalVotes} stars={usesStars} />
        </div>
      )}

      <div className="space-y-4">
        {poll.options.map((opt, idx) => {
          const wonHere = !usesStars ? criteria.filter((c) => choices[c.criterionId] === opt.optionId) : [];
          const ratedAll = usesStars && criteria.every((c) => (ratings[c.criterionId]?.[opt.optionId] || 0) > 0);
          return (
            <div
              key={opt.optionId}
              className={`rounded-2xl border p-4 space-y-3 ${
                wonHere.length > 0 || (canVote && ratedAll) ? 'border-[#2F7D24] bg-[#2F7D24]/5' : 'border-[#0B3B5A]/12'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-sm text-[#0B3B5A]">
                    <span className="font-mono text-[11px] text-[#16232D]/50 mr-1.5">{idx + 1}.</span>
                    {opt.label}
                  </div>
                  {opt.description && <p className="text-xs text-[#16232D]/70 mt-0.5">{opt.description}</p>}
                </div>
                {canVote && ratedAll && <CheckCircle2 className="w-5 h-5 text-[#2F7D24] shrink-0" aria-label="Avaliado" />}
              </div>
              <PollMediaGallery media={opt.media} title={opt.label} />

              {canVote && usesStars && criteria.length > 0 && (
                <div className="rounded-xl bg-[#F1F6F6] p-2 space-y-1">
                  {criteria.map((c) => {
                    const v = ratings[c.criterionId]?.[opt.optionId] || 0;
                    return (
                      <div key={c.criterionId} className="flex flex-wrap items-center justify-between gap-x-2">
                        <span className="text-xs font-semibold text-[#0B3B5A] pl-1">
                          {c.label}
                          {v > 0 && <span className="ml-1.5 font-normal text-[#16232D]/60">{STAR_LABELS[v]}</span>}
                        </span>
                        <StarPicker
                          value={v}
                          label={`${c.label} · ${opt.label}`}
                          onChange={(n) => setStar(c.criterionId, opt.optionId, n)}
                        />
                      </div>
                    );
                  })}
                </div>
              )}

              {hasVoted && !isClosed && myRatings && (
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-[#16232D]/70">
                  {criteria.map((c) => (
                    <span key={c.criterionId} className="inline-flex items-center gap-1">
                      {c.label}
                      <StarPicker readOnly value={myRatings[c.criterionId]?.[opt.optionId] || 0} label={c.label} />
                    </span>
                  ))}
                </div>
              )}

              {canVote && !usesStars && criteria.length > 0 && (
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

      {canVote && usesStars && (
        <div className="sticky bottom-20 lg:bottom-2 rounded-2xl bg-[#0B3B5A] text-white p-4 space-y-2 shadow-lg">
          <div className="flex items-center justify-between text-xs">
            <span className="text-white/75">Notas dadas</span>
            <span className="font-mono font-semibold tabular-nums">
              {totalNeeded - missingStars} de {totalNeeded}
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-white/15 overflow-hidden">
            <div
              className="h-full bg-[#8BC34A] transition-all"
              style={{ width: `${totalNeeded > 0 ? Math.round(((totalNeeded - missingStars) / totalNeeded) * 100) : 0}%` }}
            />
          </div>
          <button
            type="button"
            disabled={missingStars > 0 || busy}
            onClick={() => void onConfirm(ratings)}
            className="w-full py-2.5 rounded-xl bg-[#8BC34A] text-[#0B3B5A] text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            {busy
              ? 'Registrando...'
              : missingStars > 0
                ? `Falta${missingStars > 1 ? 'm' : ''} ${missingStars} nota${missingStars > 1 ? 's' : ''}`
                : 'Confirmar meu voto'}
          </button>
          <p className="text-[10px] text-white/60 text-center">
            Avalie todos os participantes em todos os quesitos. Voto único e anônimo; depois de confirmar não dá para mudar.
          </p>
        </div>
      )}

      {canVote && !usesStars && (
        <div className="sticky bottom-20 lg:bottom-2 rounded-2xl bg-[#0B3B5A] text-white p-4 space-y-2 shadow-lg">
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
            disabled={missingPicks.length > 0 || busy}
            onClick={() => void onConfirm(choices)}
            className="w-full py-2.5 rounded-xl bg-[#8BC34A] text-[#0B3B5A] text-sm font-semibold disabled:opacity-50 cursor-pointer"
          >
            {busy
              ? 'Registrando...'
              : missingPicks.length > 0
                ? `Falta escolher: ${missingPicks.map((c) => c.label).join(', ')}`
                : 'Confirmar meu voto'}
          </button>
          <p className="text-[10px] text-white/60 text-center">
            Voto único e anônimo. Depois de confirmar não dá para mudar.
          </p>
        </div>
      )}

      {hasVoted && !isClosed && (
        <div className="rounded-xl bg-[#2F7D24]/8 border border-[#2F7D24]/25 p-3 text-xs space-y-1">
          <div className="font-semibold text-[#2F7D24] inline-flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4" />
            <span>Seu voto foi registrado</span>
          </div>
          {myPicks &&
            criteria.map((c) =>
              myPicks[c.criterionId] ? (
                <div key={c.criterionId} className="flex justify-between gap-2 text-[#16232D]/80">
                  <span>{c.label}</span>
                  <span className="font-semibold">{labelById[myPicks[c.criterionId]] || '—'}</span>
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
