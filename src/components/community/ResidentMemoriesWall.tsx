/**
 * CHÁCARA CONECTA — MURAL DE MEMÓRIAS DOS MORADORES (CICLO C17)
 * Desenvolvido por MODTRAX | Versão 0.5.0
 *
 * Galeria comunitária de álbuns oficiais por evento/edição anual,
 * curtidas comunitárias, compartilhamento de lembranças, lightbox
 * e envio moderado de fotos por moradores aprovados.
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Heart,
  Image as ImageIcon,
  Share2,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import {
  ApprovalStatus,
  MEMORY_PHOTO_MODERATION_LABELS,
  MemoryPhoto,
} from '../../domain/models';
import { useTenant } from '../../context/TenantContext';
import { compressMemoryImageFile } from '../../services/memoryWallService';
import { ImageUploadSpecBadge } from '../ui/DesignSystem';

interface ResidentMemoriesWallProps {
  initialAlbumId?: string | null;
}

function buildPhotoSlugId(raw: string): string {
  const base = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 28);
  const suffix = Date.now().toString(36).slice(-5);
  return `mem-${base || 'morador'}-${suffix}`;
}

export const ResidentMemoriesWall: React.FC<ResidentMemoriesWallProps> = ({
  initialAlbumId,
}) => {
  const {
    activeTenant,
    firebaseUser,
    approvalStatus,
    memoryAlbums,
    memoryPhotos,
    adminMemoryPhotos,
    likedMemoryPhotoIds,
    submitMemoryPhoto,
    toggleMemoryPhotoLike,
  } = useTenant();

  const [selectedYear, setSelectedYear] = useState<'all' | number>('all');
  const [selectedAlbumId, setSelectedAlbumId] = useState<string>('all');
  const [lightboxPhotoId, setLightboxPhotoId] = useState<string | null>(null);
  const [copiedPhotoId, setCopiedPhotoId] = useState<string | null>(null);

  // Submission Modal State
  const [submitModalOpen, setSubmitModalOpen] = useState(false);
  const [targetAlbumId, setTargetAlbumId] = useState('');
  const [caption, setCaption] = useState('');
  const [photographerName, setPhotographerName] = useState(
    firebaseUser?.displayName || 'Família Moradora',
  );
  const [photoDataUrl, setPhotoDataUrl] = useState('');
  const [compressing, setCompressing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );

  useEffect(() => {
    if (initialAlbumId && memoryAlbums.some((a) => a.albumId === initialAlbumId)) {
      setSelectedAlbumId(initialAlbumId);
    }
  }, [initialAlbumId, memoryAlbums]);

  const availableYears = useMemo(() => {
    const years = Array.from(new Set(memoryAlbums.map((a) => a.editionYear)));
    return years.sort((a, b) => b - a);
  }, [memoryAlbums]);

  const albumsOpenForSubmissions = useMemo(
    () => memoryAlbums.filter((a) => a.allowResidentSubmissions),
    [memoryAlbums],
  );

  const visibleAlbums = useMemo(() => {
    if (selectedYear === 'all') return memoryAlbums;
    return memoryAlbums.filter((a) => a.editionYear === selectedYear);
  }, [memoryAlbums, selectedYear]);

  const visibleAlbumIds = useMemo(
    () => new Set(visibleAlbums.map((a) => a.albumId)),
    [visibleAlbums],
  );

  const visiblePhotos = useMemo(() => {
    return memoryPhotos.filter((p) => {
      if (!visibleAlbumIds.has(p.albumId)) return false;
      if (selectedAlbumId !== 'all' && p.albumId !== selectedAlbumId) return false;
      return true;
    });
  }, [memoryPhotos, selectedAlbumId, visibleAlbumIds]);

  const mySubmittedPhotos = useMemo(() => {
    const uid = firebaseUser?.uid || 'resident-demo-uid';
    return adminMemoryPhotos.filter(
      (p) => p.submissionOrigin === 'resident' && p.submittedByUserId === uid,
    );
  }, [adminMemoryPhotos, firebaseUser?.uid]);

  const albumById = useMemo(() => {
    const map = new Map(memoryAlbums.map((a) => [a.albumId, a]));
    return map;
  }, [memoryAlbums]);

  const lightboxIndex = useMemo(
    () => (lightboxPhotoId ? visiblePhotos.findIndex((p) => p.photoId === lightboxPhotoId) : -1),
    [lightboxPhotoId, visiblePhotos],
  );
  const lightboxPhoto: MemoryPhoto | null =
    lightboxIndex >= 0 ? visiblePhotos[lightboxIndex] : null;

  const canSubmit =
    approvalStatus === ApprovalStatus.APPROVED && albumsOpenForSubmissions.length > 0;

  const openSubmitModal = () => {
    const defaultAlbum =
      selectedAlbumId !== 'all' &&
      albumsOpenForSubmissions.some((a) => a.albumId === selectedAlbumId)
        ? selectedAlbumId
        : albumsOpenForSubmissions[0]?.albumId || '';
    setTargetAlbumId(defaultAlbum);
    setCaption('');
    setPhotographerName(firebaseUser?.displayName || 'Família Moradora');
    setPhotoDataUrl('');
    setSubmitModalOpen(true);
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCompressing(true);
    try {
      const compressed = await compressMemoryImageFile(file);
      setPhotoDataUrl(compressed);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao processar a foto selecionada.',
      });
    } finally {
      setCompressing(false);
      e.target.value = '';
    }
  };

  const handleSubmitPhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!targetAlbumId || !photoDataUrl) return;
    setSubmitting(true);
    setFeedback(null);

    const res = await submitMemoryPhoto({
      photoId: buildPhotoSlugId(caption),
      tenantId: activeTenant.tenantId,
      albumId: targetAlbumId,
      caption: caption.trim(),
      photoUrl: photoDataUrl.trim(),
      photographerName: photographerName.trim() || 'Família Moradora',
      submissionOrigin: 'resident',
      moderationStatus: 'pending',
      featured: false,
    });

    setSubmitting(false);
    if (res.ok) {
      setFeedback({ type: 'success', text: res.message });
      setSubmitModalOpen(false);
    } else {
      setFeedback({ type: 'error', text: res.message });
    }
  };

  const handleLike = async (photo: MemoryPhoto) => {
    const res = await toggleMemoryPhotoLike(photo.photoId, photo.isDemoData);
    if (!res.ok && res.message) {
      setFeedback({ type: 'error', text: res.message });
    }
  };

  const handleShareMemory = async (photo: MemoryPhoto) => {
    const album = albumById.get(photo.albumId);
    const shareUrl = `${window.location.origin}/?tab=memories`;
    const shareText = `${photo.caption} — Mural de Memórias ${activeTenant.name}${album ? ` (${album.title})` : ''}`;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: `Mural de Memórias · ${activeTenant.name}`,
          text: shareText,
          url: shareUrl,
        });
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.clipboard) {
        await navigator.clipboard.writeText(`${shareText} ${shareUrl}`);
        setCopiedPhotoId(photo.photoId);
        setTimeout(() => {
          setCopiedPhotoId((curr) => (curr === photo.photoId ? null : curr));
        }, 2500);
      }
    } catch {
      // Usuário cancelou o compartilhamento nativo
    }
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho Editorial do Mural */}
      <div className="rounded-3xl bg-[#143D30] text-[#F5F2E9] p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C8AD77] uppercase tracking-wider">
            <Camera className="w-4 h-4" />
            <span>Mural de Memórias · {activeTenant.name}</span>
          </div>
          <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">
            Nossas Lembranças & Eventos Inesquecíveis
          </h2>
          <p className="text-xs sm:text-sm text-[#F5F2E9]/80 leading-relaxed">
            Reviva os melhores momentos da nossa comunidade, celebre as fotos com vizinhos e envie
            seus registros dos eventos (publicados após moderação da gestão comunitária).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <div className="rounded-2xl bg-white/10 border border-white/15 px-4 py-2.5 text-xs">
            <div className="font-mono text-lg font-semibold text-[#C8AD77] tabular-nums">
              {memoryPhotos.length}
            </div>
            <div className="text-[11px] text-[#F5F2E9]/80">
              fotos em {memoryAlbums.length} álbuns
            </div>
          </div>
          {canSubmit && (
            <button
              type="button"
              onClick={openSubmitModal}
              className="px-4 py-3 rounded-xl bg-[#C8AD77] hover:bg-[#d6bc88] text-[#143D30] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Upload className="w-4 h-4" />
              <span>Enviar minha foto</span>
            </button>
          )}
        </div>
      </div>

      {feedback && (
        <div
          className={`rounded-2xl p-4 text-xs flex items-center justify-between gap-3 border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current/70 hover:text-current cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Filtro por Edição Anual & Seletor de Álbuns */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="text-xs font-semibold text-[#143D30] uppercase tracking-wider">
            Álbuns da Comunidade
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setSelectedYear('all');
                setSelectedAlbumId('all');
              }}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                selectedYear === 'all'
                  ? 'bg-[#143D30] text-[#F5F2E9]'
                  : 'bg-white border border-[#143D30]/12 text-[#143D30]/80 hover:bg-[#ECE7DA]'
              }`}
            >
              Todas as edições
            </button>
            {availableYears.map((yr) => (
              <button
                key={yr}
                type="button"
                onClick={() => {
                  setSelectedYear(yr);
                  setSelectedAlbumId('all');
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono font-semibold cursor-pointer ${
                  selectedYear === yr
                    ? 'bg-[#39775B] text-white'
                    : 'bg-white border border-[#143D30]/12 text-[#143D30]/80 hover:bg-[#ECE7DA]'
                }`}
              >
                {yr}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setSelectedAlbumId('all')}
            className={`text-left rounded-2xl p-4 border transition-all cursor-pointer flex flex-col justify-between ${
              selectedAlbumId === 'all'
                ? 'bg-[#143D30] text-[#F5F2E9] border-[#143D30] shadow-sm'
                : 'bg-white text-[#143D30] border-[#143D30]/12 hover:border-[#39775B]/50'
            }`}
          >
            <div className="space-y-1">
              <div
                className={`text-[10px] font-semibold uppercase tracking-wider ${
                  selectedAlbumId === 'all' ? 'text-[#C8AD77]' : 'text-[#39775B]'
                }`}
              >
                Visão Geral
              </div>
              <div className="font-editorial text-base font-semibold">Todos os Álbuns</div>
            </div>
            <div
              className={`text-[11px] mt-3 font-mono ${
                selectedAlbumId === 'all' ? 'text-[#F5F2E9]/80' : 'text-[#242424]/60'
              }`}
            >
              {memoryPhotos.filter((p) => visibleAlbumIds.has(p.albumId)).length} fotos publicadas
            </div>
          </button>

          {visibleAlbums.map((album) => {
            const count = memoryPhotos.filter((p) => p.albumId === album.albumId).length;
            const isSelected = selectedAlbumId === album.albumId;
            return (
              <button
                key={album.albumId}
                type="button"
                onClick={() => setSelectedAlbumId(album.albumId)}
                className={`text-left rounded-2xl overflow-hidden border transition-all cursor-pointer flex flex-col justify-between ${
                  isSelected
                    ? 'border-2 border-[#143D30] bg-white shadow-md'
                    : 'border-[#143D30]/12 bg-white hover:border-[#39775B]/50'
                }`}
              >
                <div className="h-24 bg-[#143D30] relative overflow-hidden">
                  {album.coverPhotoUrl ? (
                    <img
                      src={album.coverPhotoUrl}
                      alt={album.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-[#C8AD77]/50">
                      <ImageIcon className="w-7 h-7" />
                    </div>
                  )}
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-[#143D30]/85 text-[#C8AD77] text-[10px] font-mono font-semibold">
                    {album.eventDateLabel || album.editionYear}
                  </span>
                </div>
                <div className="p-3 space-y-1">
                  <div className="font-editorial text-sm font-semibold text-[#143D30] line-clamp-1">
                    {album.title}
                  </div>
                  <div className="text-[11px] text-[#39775B] font-medium">
                    {count} {count === 1 ? 'lembrança' : 'lembranças'}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Descrição do Álbum Selecionado */}
      {selectedAlbumId !== 'all' && albumById.get(selectedAlbumId) && (
        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <div className="font-editorial text-lg font-semibold text-[#143D30]">
              {albumById.get(selectedAlbumId)!.title}
            </div>
            <p className="text-xs text-[#242424]/75">
              {albumById.get(selectedAlbumId)!.description}
            </p>
          </div>
          {canSubmit && albumById.get(selectedAlbumId)!.allowResidentSubmissions && (
            <button
              type="button"
              onClick={openSubmitModal}
              className="px-3.5 py-2 rounded-xl bg-[#F5F2E9] hover:bg-[#ECE7DA] border border-[#143D30]/15 text-xs font-semibold text-[#143D30] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-[#39775B]" />
              <span>Enviar foto neste álbum</span>
            </button>
          )}
        </div>
      )}

      {/* Galeria de Fotos */}
      {visiblePhotos.length === 0 ? (
        <div className="rounded-3xl bg-white border border-[#143D30]/10 p-10 text-center space-y-2">
          <Camera className="w-8 h-8 text-[#143D30]/35 mx-auto" />
          <div className="font-editorial text-lg font-semibold text-[#143D30]">
            Nenhuma foto publicada neste álbum ainda
          </div>
          <p className="text-xs text-[#242424]/65 max-w-md mx-auto">
            Assim que novas fotos forem aprovadas pela gestão comunitária, elas aparecerão aqui.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {visiblePhotos.map((photo) => {
            const album = albumById.get(photo.albumId);
            const liked = likedMemoryPhotoIds.includes(photo.photoId);
            const copied = copiedPhotoId === photo.photoId;

            return (
              <article
                key={photo.photoId}
                className="rounded-2xl bg-white border border-[#143D30]/12 overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col justify-between"
              >
                <div>
                  <button
                    type="button"
                    onClick={() => setLightboxPhotoId(photo.photoId)}
                    className="block w-full h-56 bg-[#143D30]/10 relative overflow-hidden group cursor-pointer"
                  >
                    <img
                      src={photo.photoUrl}
                      alt={photo.caption}
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                    {photo.featured && (
                      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-[#143D30]/90 text-[#C8AD77] text-[10px] font-semibold inline-flex items-center gap-1">
                        <Sparkles className="w-3 h-3" />
                        Destaque
                      </span>
                    )}
                    {album && (
                      <span className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-black/60 text-white text-[10px] font-medium backdrop-blur-xs max-w-[85%] truncate">
                        {album.title}
                      </span>
                    )}
                  </button>

                  <div className="p-4 space-y-2">
                    <p className="text-xs text-[#242424]/85 leading-relaxed">{photo.caption}</p>
                    <div className="flex items-center justify-between text-[11px] text-[#242424]/60">
                      <span className="truncate">Por {photo.photographerName}</span>
                      {photo.createdAtLabel && (
                        <span className="font-mono shrink-0">{photo.createdAtLabel}</span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="px-4 py-3 border-t border-[#143D30]/10 bg-[#FAF8F2] flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => void handleLike(photo)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      liked
                        ? 'bg-[#143D30] text-[#F5F2E9]'
                        : 'bg-white border border-[#143D30]/15 text-[#143D30] hover:bg-[#ECE7DA]'
                    }`}
                  >
                    <Heart
                      className={`w-3.5 h-3.5 ${
                        liked ? 'fill-[#C8AD77] text-[#C8AD77]' : 'text-[#39775B]'
                      }`}
                    />
                    <span className="font-mono tabular-nums">{photo.likesCount}</span>
                    <span>{liked ? 'Celebrada' : 'Celebrar'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleShareMemory(photo)}
                    className="px-3 py-1.5 rounded-xl bg-white border border-[#143D30]/15 hover:bg-[#ECE7DA] text-[#143D30] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#39775B]" />
                    <span>{copied ? 'Copiado!' : 'Compartilhar'}</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Acompanhamento dos Envios do Próprio Morador */}
      {mySubmittedPhotos.length > 0 && (
        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#143D30]">
            <Clock className="w-4 h-4 text-[#39775B]" />
            <span>Meus envios para o Mural ({mySubmittedPhotos.length})</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {mySubmittedPhotos.map((p) => (
              <div
                key={p.photoId}
                className="rounded-xl bg-[#F5F2E9]/70 border border-[#143D30]/10 p-3 flex items-center gap-3"
              >
                <img
                  src={p.photoUrl}
                  alt={p.caption}
                  className="w-12 h-12 rounded-lg object-cover shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-xs font-medium text-[#143D30] truncate">{p.caption}</div>
                  <span
                    className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-semibold ${
                      p.moderationStatus === 'approved'
                        ? 'bg-emerald-100 text-emerald-900'
                        : p.moderationStatus === 'rejected'
                          ? 'bg-red-100 text-red-900'
                          : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {MEMORY_PHOTO_MODERATION_LABELS[p.moderationStatus]}
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Lightbox de Foto */}
      {lightboxPhoto && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-3xl rounded-3xl bg-[#143D30] text-[#F5F2E9] overflow-hidden shadow-2xl border border-white/15">
            <div className="px-5 py-3.5 flex items-center justify-between border-b border-white/10">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#C8AD77] uppercase tracking-wider truncate">
                  {albumById.get(lightboxPhoto.albumId)?.title || 'Mural de Memórias'}
                </div>
                <div className="text-xs text-[#F5F2E9]/75">
                  Por {lightboxPhoto.photographerName}
                  {lightboxPhoto.createdAtLabel ? ` · ${lightboxPhoto.createdAtLabel}` : ''}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLightboxPhotoId(null)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
                aria-label="Fechar visualização"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative bg-black flex items-center justify-center max-h-[60vh]">
              <img
                src={lightboxPhoto.photoUrl}
                alt={lightboxPhoto.caption}
                className="max-h-[60vh] w-auto max-w-full object-contain"
              />
              {visiblePhotos.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      const prevIdx =
                        (lightboxIndex - 1 + visiblePhotos.length) % visiblePhotos.length;
                      setLightboxPhotoId(visiblePhotos[prevIdx].photoId);
                    }}
                    className="absolute left-3 p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white cursor-pointer"
                    aria-label="Foto anterior"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const nextIdx = (lightboxIndex + 1) % visiblePhotos.length;
                      setLightboxPhotoId(visiblePhotos[nextIdx].photoId);
                    }}
                    className="absolute right-3 p-2.5 rounded-full bg-black/60 hover:bg-black/80 text-white cursor-pointer"
                    aria-label="Próxima foto"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}
            </div>

            <div className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <p className="text-xs sm:text-sm text-[#F5F2E9]/90 leading-relaxed">
                {lightboxPhoto.caption}
              </p>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleLike(lightboxPhoto)}
                  className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Heart
                    className={`w-4 h-4 ${
                      likedMemoryPhotoIds.includes(lightboxPhoto.photoId)
                        ? 'fill-[#C8AD77] text-[#C8AD77]'
                        : 'text-[#C8AD77]'
                    }`}
                  />
                  <span className="font-mono">{lightboxPhoto.likesCount}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleShareMemory(lightboxPhoto)}
                  className="px-3.5 py-2 rounded-xl bg-[#C8AD77] text-[#143D30] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Share2 className="w-3.5 h-3.5" />
                  <span>
                    {copiedPhotoId === lightboxPhoto.photoId ? 'Copiado!' : 'Compartilhar'}
                  </span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Enviar Foto (com moderação obrigatória) */}
      {submitModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-3xl bg-white border border-[#143D30]/15 shadow-2xl overflow-hidden my-6">
            <div className="bg-[#143D30] text-[#F5F2E9] px-6 py-4 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-[#C8AD77] uppercase tracking-wider">
                  Mural de Memórias · Envio Moderado
                </div>
                <h3 className="font-editorial text-xl font-semibold">Compartilhar uma Foto</h3>
              </div>
              <button
                type="button"
                onClick={() => setSubmitModalOpen(false)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSubmitPhoto(e)} className="p-6 space-y-4">
              <div className="rounded-xl bg-[#F5F2E9] border border-[#143D30]/10 p-3 text-[11px] text-[#143D30]">
                Sua foto será encaminhada para revisão da gestão comunitária antes de aparecer no
                Mural de Memórias oficial.
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#143D30] mb-1">
                  Álbum do Evento *
                </label>
                <select
                  required
                  value={targetAlbumId}
                  onChange={(e) => setTargetAlbumId(e.target.value)}
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5 text-xs text-[#242424]"
                >
                  {albumsOpenForSubmissions.map((a) => (
                    <option key={a.albumId} value={a.albumId}>
                      {a.title} ({a.editionYear})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#143D30] mb-1">
                  Selecione sua foto *
                </label>
                <label className="w-full rounded-2xl border-2 border-dashed border-[#143D30]/20 bg-[#F5F2E9]/40 hover:bg-[#F5F2E9]/80 p-5 flex flex-col items-center justify-center gap-2 text-xs text-[#143D30] cursor-pointer">
                  <Upload className="w-6 h-6 text-[#39775B]" />
                  <span className="font-semibold">
                    {compressing
                      ? 'Otimizando imagem...'
                      : photoDataUrl
                        ? 'Trocar foto selecionada'
                        : 'Toque para escolher uma foto (JPG, PNG ou WebP)'}
                  </span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleFileChange(e)}
                    className="hidden"
                  />
                </label>
                <ImageUploadSpecBadge specKey="memoryPhoto" className="mt-2" />
                {photoDataUrl && (
                  <img
                    src={photoDataUrl}
                    alt="Prévia da lembrança"
                    className="mt-3 w-full max-h-48 object-cover rounded-xl border border-[#143D30]/10"
                  />
                )}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#143D30] mb-1">
                  Legenda da Lembrança *
                </label>
                <textarea
                  required
                  minLength={2}
                  maxLength={300}
                  rows={2}
                  value={caption}
                  onChange={(e) => setCaption(e.target.value)}
                  placeholder="Ex: Família reunida no acendimento das luzes da Praça do Coreto!"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5 text-xs text-[#242424]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#143D30] mb-1">
                  Crédito (seu nome ou família) *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={photographerName}
                  onChange={(e) => setPhotographerName(e.target.value)}
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5 text-xs text-[#242424]"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setSubmitModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#143D30]/15 text-xs font-semibold text-[#143D30] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting || !photoDataUrl}
                  className="px-5 py-2 rounded-xl bg-[#143D30] hover:bg-[#1c5240] text-[#F5F2E9] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Camera className="w-4 h-4 text-[#C8AD77]" />
                  <span>{submitting ? 'Enviando...' : 'Enviar para Moderação'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
