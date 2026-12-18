/**
 * CHÁCARA CONECTA — PEÇAS VISUAIS DAS ENQUETES-CONCURSO
 * Galeria de fotos/vídeos de cada participante e quadro de resultado por quesito.
 */

import React, { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, Image as ImageIcon, Star, Trophy, Users, X } from 'lucide-react';
import {
  CONTEST_MAX_STARS,
  pollVideoEmbedUrl,
  rankContest,
  rankContestStars,
  type PollContestOption,
  type PollCriterion,
  type PollMediaItem,
} from '../../../shared/pollContest';

export const PollMediaGallery: React.FC<{ media?: PollMediaItem[]; title: string; compact?: boolean }> = ({
  media,
  title,
  compact,
}) => {
  const images = (media || []).filter((m) => m.type === 'image');
  const videos = (media || []).filter((m) => m.type !== 'image');
  const [openIndex, setOpenIndex] = useState<number | null>(null);

  useEffect(() => {
    if (openIndex === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenIndex(null);
      if (e.key === 'ArrowRight') setOpenIndex((i) => (i === null ? i : (i + 1) % images.length));
      if (e.key === 'ArrowLeft') setOpenIndex((i) => (i === null ? i : (i - 1 + images.length) % images.length));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openIndex, images.length]);

  if (images.length === 0 && videos.length === 0) {
    return (
      <div className="rounded-xl bg-[#F1F6F6] border border-dashed border-[#0B3B5A]/15 text-[11px] text-[#16232D]/50 py-4 text-center inline-flex w-full items-center justify-center gap-1.5">
        <ImageIcon className="w-3.5 h-3.5" />
        <span>Sem fotos ou vídeos</span>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {videos.map((v) => {
        const embed = pollVideoEmbedUrl(v.url);
        if (!embed) return null;
        return (
          <div key={v.url} className="rounded-xl overflow-hidden bg-black aspect-video">
            <iframe
              src={embed}
              title={`Vídeo de ${title}`}
              className="w-full h-full"
              loading="lazy"
              allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox="allow-scripts allow-same-origin allow-presentation"
            />
          </div>
        );
      })}

      {images.length > 0 && (
        <div className={`grid gap-1.5 ${compact ? 'grid-cols-4' : 'grid-cols-3'}`}>
          {images.map((img, idx) => (
            <button
              key={img.url}
              type="button"
              onClick={() => setOpenIndex(idx)}
              className="block rounded-lg overflow-hidden aspect-square bg-[#F1F6F6] cursor-zoom-in"
              aria-label={`Ampliar foto ${idx + 1} de ${title}`}
            >
              <img src={img.url} alt="" loading="lazy" className="w-full h-full object-cover" />
            </button>
          ))}
        </div>
      )}

      {openIndex !== null && images[openIndex] && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Fotos de ${title}`}
          className="fixed inset-0 z-[80] bg-black/90 flex items-center justify-center p-4"
          onClick={() => setOpenIndex(null)}
        >
          <img
            src={images[openIndex].url}
            alt={`Foto ${openIndex + 1} de ${title}`}
            className="max-w-full max-h-[85vh] object-contain rounded-lg"
            onClick={(e) => e.stopPropagation()}
          />
          <button
            type="button"
            onClick={() => setOpenIndex(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/15 text-white cursor-pointer"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenIndex((openIndex - 1 + images.length) % images.length);
                }}
                className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/15 text-white cursor-pointer"
                aria-label="Foto anterior"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setOpenIndex((openIndex + 1) % images.length);
                }}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-white/15 text-white cursor-pointer"
                aria-label="Próxima foto"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
              <div className="absolute bottom-4 left-0 right-0 text-center text-xs text-white/80 font-mono">
                {openIndex + 1} / {images.length}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};

/** Resumo rápido de mídia (ex.: "4 fotos · 1 vídeo"). */
export function mediaSummary(media?: PollMediaItem[]): string {
  const images = (media || []).filter((m) => m.type === 'image').length;
  const videos = (media || []).filter((m) => m.type !== 'image').length;
  const parts: string[] = [];
  if (images) parts.push(`${images} foto${images > 1 ? 's' : ''}`);
  if (videos) parts.push(`${videos} vídeo${videos > 1 ? 's' : ''}`);
  return parts.join(' · ') || 'sem mídia';
}

const fmtAvg = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });

/** Apuração do concurso em estrelas: média geral e média por quesito. */
const PollContestStarResults: React.FC<{
  options: PollContestOption[];
  criteria: PollCriterion[];
  totalVoters: number;
}> = ({ options, criteria, totalVoters }) => {
  const overall = rankContestStars(options, criteria);
  return (
    <div className="space-y-4 text-xs">
      <div className="space-y-1.5">
        <div className="font-semibold text-[#0B3B5A] inline-flex items-center gap-1.5">
          <Trophy className="w-4 h-4 text-[#C99A2E]" />
          <span>Classificação geral (média das estrelas em todos os quesitos)</span>
        </div>
        {overall.map((r) => {
          const lead = r.position === 1 && r.average > 0;
          return (
            <div key={r.optionId} className="space-y-0.5">
              <div className="flex items-center justify-between text-[#0B3B5A]">
                <span className={lead ? 'font-semibold' : ''}>
                  {r.position}º · {r.label}
                </span>
                <span className="font-mono tabular-nums inline-flex items-center gap-1">
                  <Star className="w-3 h-3 fill-[#E0A82E] text-[#E0A82E]" />
                  {fmtAvg(r.average)}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-[#E1ECEC] overflow-hidden">
                <div
                  className={`h-full ${lead ? 'bg-[#C99A2E]' : 'bg-[#2F7D24]'}`}
                  style={{ width: `${Math.round((r.average / CONTEST_MAX_STARS) * 100)}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {criteria.map((c) => {
          const rows = rankContestStars(options, criteria, c.criterionId).slice(0, 3);
          return (
            <div key={c.criterionId} className="rounded-xl border border-[#0B3B5A]/10 p-3 space-y-1">
              <div className="font-semibold text-[#0B3B5A]">{c.label}</div>
              {rows.map((r) => (
                <div key={r.optionId} className="flex items-center justify-between text-[#16232D]/80">
                  <span>
                    {r.position}º {r.label}
                  </span>
                  <span className="font-mono tabular-nums inline-flex items-center gap-1">
                    <Star className="w-3 h-3 fill-[#E0A82E] text-[#E0A82E]" />
                    {fmtAvg(r.average)}
                  </span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-[#16232D]/60 inline-flex items-center gap-1">
        <Users className="w-3 h-3" />
        <span>{totalVoters} morador(es) votaram · cada um dá de 1 a 5 estrelas a cada participante em cada quesito.</span>
      </p>
    </div>
  );
};

export const PollContestResults: React.FC<{
  options: PollContestOption[];
  criteria: PollCriterion[];
  totalVoters: number;
  /** Concurso no formato de estrelas (1 a 5 por quesito). */
  stars?: boolean;
}> = ({ options, criteria, totalVoters, stars }) => {
  if (stars) return <PollContestStarResults options={options} criteria={criteria} totalVoters={totalVoters} />;
  const overall = rankContest(options);
  const maxOverall = Math.max(1, ...overall.map((r) => r.votes));
  return (
    <div className="space-y-4 text-xs">
      <div className="space-y-1.5">
        <div className="font-semibold text-[#0B3B5A] inline-flex items-center gap-1.5">
          <Trophy className="w-4 h-4 text-[#C99A2E]" />
          <span>Classificação geral (soma dos quesitos)</span>
        </div>
        {overall.map((r) => (
          <div key={r.optionId} className="space-y-0.5">
            <div className="flex items-center justify-between text-[#0B3B5A]">
              <span className={r.position === 1 && r.votes > 0 ? 'font-semibold' : ''}>
                {r.position}º · {r.label}
              </span>
              <span className="font-mono tabular-nums">{r.votes} pts</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#E1ECEC] overflow-hidden">
              <div
                className={`h-full ${r.position === 1 && r.votes > 0 ? 'bg-[#C99A2E]' : 'bg-[#2F7D24]'}`}
                style={{ width: `${Math.round((r.votes / maxOverall) * 100)}%` }}
              />
            </div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {criteria.map((c) => {
          const rows = rankContest(options, c.criterionId).slice(0, 3);
          return (
            <div key={c.criterionId} className="rounded-xl border border-[#0B3B5A]/10 p-3 space-y-1">
              <div className="font-semibold text-[#0B3B5A]">{c.label}</div>
              {rows.map((r) => (
                <div key={r.optionId} className="flex items-center justify-between text-[#16232D]/80">
                  <span>
                    {r.position}º {r.label}
                  </span>
                  <span className="font-mono tabular-nums">
                    {totalVoters > 0 ? Math.round((r.votes / totalVoters) * 100) : 0}% ({r.votes})
                  </span>
                </div>
              ))}
            </div>
          );
        })}
      </div>
      <p className="text-[11px] text-[#16232D]/60 inline-flex items-center gap-1">
        <Users className="w-3 h-3" />
        <span>{totalVoters} morador(es) votaram · cada um escolhe um participante por quesito.</span>
      </p>
    </div>
  );
};
