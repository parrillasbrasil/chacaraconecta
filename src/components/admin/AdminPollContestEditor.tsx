/**
 * CHÁCARA CONECTA — EDITOR DO CONCURSO (GESTOR)
 * Quesitos + participantes, cada um com nome, descrição, fotos e vídeos (arquivo ou link).
 */

import React, { useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Film, ImagePlus, Link2, Loader2, Plus, Trash2, X } from 'lucide-react';
import {
  CONTEST_MAX_CRITERIA,
  CONTEST_MAX_IMAGES,
  CONTEST_MAX_OPTIONS,
  CONTEST_MAX_VIDEOS,
  CONTEST_OPTION_DESCRIPTION_MAX,
  countMedia,
  makeShortId,
  parsePollVideoLink,
  type PollContestOption,
  type PollCriterion,
  type PollMediaItem,
} from '../../../shared/pollContest';
import { uploadPollPhoto, uploadPollVideo, validatePollVideoFile } from '../../services/pollMediaUpload';

export function newContestOption(): PollContestOption {
  return { optionId: makeShortId('casa'), label: '', votes: 0, description: '', media: [] };
}

export function newCriterion(label = ''): PollCriterion {
  return { criterionId: makeShortId('q', 6), label };
}

interface Props {
  tenantId: string;
  criteria: PollCriterion[];
  onCriteriaChange: (next: PollCriterion[]) => void;
  options: PollContestOption[];
  onOptionsChange: (next: PollContestOption[]) => void;
  /** Avisa o formulário que há envio em andamento (bloqueia o "Publicar"). */
  onBusyChange: (busy: boolean) => void;
  hasVotes: boolean;
}

const inputCls = 'w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2';

export const AdminPollContestEditor: React.FC<Props> = ({
  tenantId,
  criteria,
  onCriteriaChange,
  options,
  onOptionsChange,
  onBusyChange,
  hasVotes,
}) => {
  // optionId → texto do progresso ("Enviando foto 2 de 5", "Vídeo 37%")
  const [progress, setProgress] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [linkDraft, setLinkDraft] = useState<Record<string, string>>({});
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const activeUploads = useRef(0);

  const patchOption = (optionId: string, patch: (o: PollContestOption) => PollContestOption) => {
    onOptionsChange(optionsRef.current.map((o) => (o.optionId === optionId ? patch(o) : o)));
  };

  const addMedia = (optionId: string, item: PollMediaItem) => {
    // Usa a lista mais recente: vários envios podem terminar fora de ordem
    const next = optionsRef.current.map((o) =>
      o.optionId === optionId ? { ...o, media: [...(o.media || []), item] } : o,
    );
    optionsRef.current = next;
    onOptionsChange(next);
  };

  const beginUpload = () => {
    activeUploads.current += 1;
    onBusyChange(true);
  };
  const endUpload = () => {
    activeUploads.current = Math.max(0, activeUploads.current - 1);
    if (activeUploads.current === 0) onBusyChange(false);
  };

  const setOptionError = (optionId: string, message: string) =>
    setErrors((prev) => ({ ...prev, [optionId]: message }));

  const handlePhotos = async (optionId: string, files: FileList | null) => {
    if (!files || files.length === 0) return;
    const option = optionsRef.current.find((o) => o.optionId === optionId);
    const already = countMedia(option?.media).images;
    const room = CONTEST_MAX_IMAGES - already;
    const list = Array.from(files).slice(0, Math.max(0, room));
    setOptionError(optionId, files.length > room ? `Máximo de ${CONTEST_MAX_IMAGES} fotos por participante.` : '');
    if (list.length === 0) return;
    beginUpload();
    try {
      for (let i = 0; i < list.length; i += 1) {
        setProgress((p) => ({ ...p, [optionId]: `Enviando foto ${i + 1} de ${list.length}...` }));
        try {
          const url = await uploadPollPhoto(tenantId, list[i]);
          addMedia(optionId, { type: 'image', url });
        } catch (err) {
          setOptionError(optionId, err instanceof Error ? err.message : 'Falha ao enviar a foto.');
        }
      }
    } finally {
      setProgress((p) => ({ ...p, [optionId]: '' }));
      endUpload();
    }
  };

  const handleVideo = async (optionId: string, files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    const option = optionsRef.current.find((o) => o.optionId === optionId);
    if (countMedia(option?.media).videos >= CONTEST_MAX_VIDEOS) {
      setOptionError(optionId, `Máximo de ${CONTEST_MAX_VIDEOS} vídeos por participante.`);
      return;
    }
    const invalid = validatePollVideoFile(file);
    if (invalid) {
      setOptionError(optionId, invalid);
      return;
    }
    setOptionError(optionId, '');
    beginUpload();
    try {
      const url = await uploadPollVideo(tenantId, file, (pct) =>
        setProgress((p) => ({ ...p, [optionId]: `Enviando vídeo... ${pct}%` })),
      );
      addMedia(optionId, { type: 'video', url });
    } catch (err) {
      setOptionError(optionId, err instanceof Error ? err.message : 'Falha ao enviar o vídeo.');
    } finally {
      setProgress((p) => ({ ...p, [optionId]: '' }));
      endUpload();
    }
  };

  const handleAddLink = (optionId: string) => {
    const raw = (linkDraft[optionId] || '').trim();
    const option = optionsRef.current.find((o) => o.optionId === optionId);
    if (!parsePollVideoLink(raw)) {
      setOptionError(optionId, 'Link inválido. Use um link do YouTube ou do Vimeo (https).');
      return;
    }
    if (countMedia(option?.media).videos >= CONTEST_MAX_VIDEOS) {
      setOptionError(optionId, `Máximo de ${CONTEST_MAX_VIDEOS} vídeos por participante.`);
      return;
    }
    setOptionError(optionId, '');
    addMedia(optionId, { type: 'video_link', url: raw });
    setLinkDraft((d) => ({ ...d, [optionId]: '' }));
  };

  const removeMedia = (optionId: string, url: string) =>
    patchOption(optionId, (o) => ({ ...o, media: (o.media || []).filter((m) => m.url !== url) }));

  const moveOption = (idx: number, dir: -1 | 1) => {
    const next = [...options];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    onOptionsChange(next);
  };

  return (
    <div className="space-y-5 text-xs">
      {/* QUESITOS */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="font-semibold text-[#0B3B5A]">
            Quesitos (1 a {CONTEST_MAX_CRITERIA}) — o morador escolhe um participante em cada
          </label>
          {criteria.length < CONTEST_MAX_CRITERIA && !hasVotes && (
            <button
              type="button"
              onClick={() => onCriteriaChange([...criteria, newCriterion()])}
              className="text-[#2F7D24] font-semibold hover:underline cursor-pointer"
            >
              + Adicionar quesito
            </button>
          )}
        </div>
        {hasVotes && (
          <p className="text-[11px] text-amber-800 bg-amber-50 rounded-lg px-3 py-2">
            Já há votos: dá para renomear quesitos, mas não incluir ou remover.
          </p>
        )}
        {criteria.map((c, idx) => (
          <div key={c.criterionId} className="flex items-center gap-2">
            <input
              maxLength={60}
              value={c.label}
              onChange={(e) =>
                onCriteriaChange(criteria.map((x) => (x.criterionId === c.criterionId ? { ...x, label: e.target.value } : x)))
              }
              placeholder={`Quesito ${idx + 1} (ex.: Criatividade)`}
              className={`flex-1 ${inputCls}`}
            />
            {criteria.length > 1 && !hasVotes && (
              <button
                type="button"
                onClick={() => onCriteriaChange(criteria.filter((x) => x.criterionId !== c.criterionId))}
                className="p-2 text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                aria-label="Remover quesito"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        ))}
      </div>

      {/* PARTICIPANTES */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <label className="font-semibold text-[#0B3B5A]">
            Participantes ({options.length} de até {CONTEST_MAX_OPTIONS})
          </label>
        </div>

        {options.map((opt, idx) => {
          const { images, videos } = countMedia(opt.media);
          const busy = Boolean(progress[opt.optionId]);
          return (
            <div key={opt.optionId} className="rounded-2xl border border-[#0B3B5A]/15 p-4 space-y-3 bg-[#F8FBFB]">
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-[#16232D]/50 w-6">{idx + 1}.</span>
                <input
                  maxLength={160}
                  value={opt.label}
                  onChange={(e) => patchOption(opt.optionId, (o) => ({ ...o, label: e.target.value }))}
                  placeholder="Nome do participante (ex.: Casa da Família Souza — Rua 3, nº 45)"
                  className={`flex-1 ${inputCls} bg-white`}
                />
                <button type="button" onClick={() => moveOption(idx, -1)} disabled={idx === 0} className="p-1.5 rounded-lg hover:bg-white disabled:opacity-30 cursor-pointer" aria-label="Subir">
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button type="button" onClick={() => moveOption(idx, 1)} disabled={idx === options.length - 1} className="p-1.5 rounded-lg hover:bg-white disabled:opacity-30 cursor-pointer" aria-label="Descer">
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                {options.length > 2 && !(hasVotes && opt.votes > 0) && (
                  <button
                    type="button"
                    onClick={() => onOptionsChange(options.filter((o) => o.optionId !== opt.optionId))}
                    className="p-1.5 text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                    aria-label="Remover participante"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <textarea
                maxLength={CONTEST_OPTION_DESCRIPTION_MAX}
                rows={2}
                value={opt.description || ''}
                onChange={(e) => patchOption(opt.optionId, (o) => ({ ...o, description: e.target.value }))}
                placeholder="Descrição curta (opcional): tema, destaques da decoração..."
                className={`${inputCls} bg-white resize-y`}
              />

              {(opt.media || []).length > 0 && (
                <div className="grid grid-cols-4 sm:grid-cols-6 gap-2">
                  {(opt.media || []).map((m) => (
                    <div key={m.url} className="relative rounded-lg overflow-hidden aspect-square bg-[#0B3B5A]/5 border border-[#0B3B5A]/10">
                      {m.type === 'image' ? (
                        <img src={m.url} alt="" className="w-full h-full object-cover" />
                      ) : m.type === 'video' ? (
                        <video src={m.url} muted preload="metadata" className="w-full h-full object-cover bg-black" />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center text-[10px] text-[#0B3B5A] gap-1 p-1 text-center">
                          <Link2 className="w-4 h-4" />
                          <span>{parsePollVideoLink(m.url)?.provider === 'vimeo' ? 'Vimeo' : 'YouTube'}</span>
                        </div>
                      )}
                      {m.type !== 'image' && (
                        <span className="absolute bottom-1 left-1 bg-black/60 text-white rounded px-1 text-[9px] inline-flex items-center gap-0.5">
                          <Film className="w-2.5 h-2.5" /> vídeo
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => removeMedia(opt.optionId, m.url)}
                        className="absolute top-1 right-1 p-0.5 rounded-full bg-black/60 text-white cursor-pointer"
                        aria-label="Remover arquivo"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <label className={`px-3 py-1.5 rounded-xl border border-[#0B3B5A]/20 bg-white text-[#0B3B5A] font-semibold inline-flex items-center gap-1.5 ${images >= CONTEST_MAX_IMAGES || busy ? 'opacity-40 pointer-events-none' : 'cursor-pointer hover:bg-[#F1F6F6]'}`}>
                  <ImagePlus className="w-3.5 h-3.5 text-[#2F7D24]" />
                  <span>Fotos ({images}/{CONTEST_MAX_IMAGES})</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      void handlePhotos(opt.optionId, e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
                <label className={`px-3 py-1.5 rounded-xl border border-[#0B3B5A]/20 bg-white text-[#0B3B5A] font-semibold inline-flex items-center gap-1.5 ${videos >= CONTEST_MAX_VIDEOS || busy ? 'opacity-40 pointer-events-none' : 'cursor-pointer hover:bg-[#F1F6F6]'}`}>
                  <Film className="w-3.5 h-3.5 text-[#2F7D24]" />
                  <span>Vídeo ({videos}/{CONTEST_MAX_VIDEOS})</span>
                  <input
                    type="file"
                    accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm"
                    className="hidden"
                    onChange={(e) => {
                      void handleVideo(opt.optionId, e.target.files);
                      e.target.value = '';
                    }}
                  />
                </label>
                <div className="flex items-center gap-1 flex-1 min-w-[220px]">
                  <input
                    value={linkDraft[opt.optionId] || ''}
                    onChange={(e) => setLinkDraft((d) => ({ ...d, [opt.optionId]: e.target.value }))}
                    placeholder="ou cole um link do YouTube/Vimeo"
                    className={`flex-1 ${inputCls} bg-white py-1.5`}
                  />
                  <button
                    type="button"
                    onClick={() => handleAddLink(opt.optionId)}
                    className="px-2.5 py-1.5 rounded-xl bg-[#0B3B5A] text-white font-semibold cursor-pointer"
                  >
                    Adicionar
                  </button>
                </div>
              </div>

              {busy && (
                <div className="text-[11px] text-[#0B3B5A] inline-flex items-center gap-1.5">
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>{progress[opt.optionId]} Não feche esta tela.</span>
                </div>
              )}
              {errors[opt.optionId] && (
                <div className="text-[11px] text-red-700">{errors[opt.optionId]}</div>
              )}
            </div>
          );
        })}

        {options.length < CONTEST_MAX_OPTIONS && (
          <button
            type="button"
            onClick={() => onOptionsChange([...options, newContestOption()])}
            className="w-full rounded-2xl border border-dashed border-[#2F7D24]/50 text-[#2F7D24] font-semibold py-3 hover:bg-[#2F7D24]/5 inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Adicionar participante</span>
          </button>
        )}
        <p className="text-[11px] text-[#16232D]/60">
          Vídeos: MP4, MOV ou WebM até 500 MB (enviados em partes, pode demorar no 4G). Vídeos do iPhone
          gravados em "Alta Eficiência" (HEVC) podem não tocar em alguns Android — se acontecer, use o link do YouTube.
        </p>
      </div>
    </div>
  );
};
