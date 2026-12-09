/**
 * CHÁCARA CONECTA — GESTÃO DO MURAL DE MEMÓRIAS & MODERAÇÃO (CICLO C17)
 * Desenvolvido por MODTRAX | Versão 0.5.0
 *
 * Permite ao Gestor Geral gerenciar álbuns oficiais por evento/edição anual,
 * publicar registros fotográficos oficiais e moderar envios de moradores antes
 * de sua publicação no Mural de Memórias.
 */

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Edit3,
  Heart,
  Image as ImageIcon,
  Lock,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import {
  canManageMemoryWall,
  MEMORY_ALBUM_STATUS_LABELS,
  MEMORY_PHOTO_MODERATION_LABELS,
  MemoryAlbum,
  MemoryAlbumStatus,
  MemoryAlbumUpsertInput,
  MemoryPhoto,
  ROLE_LABELS,
} from '../../domain/models';
import { useTenant } from '../../context/TenantContext';
import { compressMemoryImageFile } from '../../services/memoryWallService';
import { ImageUploadSpecBadge } from '../ui/DesignSystem';

function buildSlugId(prefix: string, raw: string): string {
  const base = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 34);
  const suffix = Date.now().toString(36).slice(-4);
  return `${prefix}-${base || 'memoria'}-${suffix}`;
}

export const AdminMemoriesManager: React.FC = () => {
  const {
    activeTenant,
    activeRole,
    events,
    adminMemoryAlbums,
    adminMemoryPhotos,
    refreshMemoryWall,
    saveMemoryAlbum,
    removeMemoryAlbum,
    submitMemoryPhoto,
    moderateMemoryPhoto,
    removeMemoryPhoto,
  } = useTenant();

  const canManage = canManageMemoryWall(activeRole);

  const [activeTab, setActiveTab] = useState<'moderation' | 'albums' | 'publish'>('albums');
  const [selectedAlbumFilter, setSelectedAlbumFilter] = useState<string>('all');
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [confirmDeleteAlbumId, setConfirmDeleteAlbumId] = useState<string | null>(null);
  const [confirmDeletePhotoId, setConfirmDeletePhotoId] = useState<string | null>(null);

  // Album Modal
  const [albumModalOpen, setAlbumModalOpen] = useState(false);
  const [editingAlbum, setEditingAlbum] = useState<MemoryAlbum | null>(null);
  const [albumTitle, setAlbumTitle] = useState('');
  const [albumDescription, setAlbumDescription] = useState('');
  const [albumYear, setAlbumYear] = useState<number>(2026);
  const [albumEventId, setAlbumEventId] = useState('');
  const [albumDateLabel, setAlbumDateLabel] = useState('');
  const [albumCoverUrl, setAlbumCoverUrl] = useState('');
  const [albumAllowResidents, setAlbumAllowResidents] = useState(true);
  const [albumDisplayOrder, setAlbumDisplayOrder] = useState(1);
  const [albumStatus, setAlbumStatus] = useState<MemoryAlbumStatus>('published');
  const [savingAlbum, setSavingAlbum] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);

  // Official Photo Publish Form
  const [photoAlbumId, setPhotoAlbumId] = useState<string>(adminMemoryAlbums[0]?.albumId || '');
  const [photoCaption, setPhotoCaption] = useState('');
  const [photoAuthor, setPhotoAuthor] = useState('Comissão de Eventos');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoFeatured, setPhotoFeatured] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [publishingPhoto, setPublishingPhoto] = useState(false);

  const pendingPhotos = useMemo(
    () => adminMemoryPhotos.filter((p) => p.moderationStatus === 'pending'),
    [adminMemoryPhotos],
  );
  const rejectedPhotos = useMemo(
    () => adminMemoryPhotos.filter((p) => p.moderationStatus === 'rejected'),
    [adminMemoryPhotos],
  );
  const approvedPhotos = useMemo(
    () => adminMemoryPhotos.filter((p) => p.moderationStatus === 'approved'),
    [adminMemoryPhotos],
  );
  const publishedAlbumsCount = useMemo(
    () => adminMemoryAlbums.filter((a) => a.status === 'published').length,
    [adminMemoryAlbums],
  );
  const totalLikesCount = useMemo(
    () => approvedPhotos.reduce((acc, p) => acc + (p.likesCount || 0), 0),
    [approvedPhotos],
  );

  const albumTitleById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of adminMemoryAlbums) map.set(a.albumId, a.title);
    return map;
  }, [adminMemoryAlbums]);

  const filteredApprovedPhotos = useMemo(() => {
    if (selectedAlbumFilter === 'all') return approvedPhotos;
    return approvedPhotos.filter((p) => p.albumId === selectedAlbumFilter);
  }, [approvedPhotos, selectedAlbumFilter]);

  const openCreateAlbum = () => {
    setEditingAlbum(null);
    setAlbumTitle('');
    setAlbumDescription('');
    setAlbumYear(2027);
    setAlbumEventId('');
    setAlbumDateLabel('');
    setAlbumCoverUrl('');
    setAlbumAllowResidents(true);
    setAlbumDisplayOrder(adminMemoryAlbums.length + 1);
    setAlbumStatus('published');
    setAlbumModalOpen(true);
  };

  const openEditAlbum = (album: MemoryAlbum) => {
    setEditingAlbum(album);
    setAlbumTitle(album.title);
    setAlbumDescription(album.description);
    setAlbumYear(album.editionYear);
    setAlbumEventId(album.eventId || '');
    setAlbumDateLabel(album.eventDateLabel || '');
    setAlbumCoverUrl(album.coverPhotoUrl || '');
    setAlbumAllowResidents(Boolean(album.allowResidentSubmissions));
    setAlbumDisplayOrder(album.displayOrder ?? 1);
    setAlbumStatus(album.status);
    setAlbumModalOpen(true);
  };

  const handleSync = async () => {
    setSyncing(true);
    setFeedback(null);
    await refreshMemoryWall();
    setSyncing(false);
    setFeedback({
      type: 'success',
      text: 'Mural de Memórias sincronizado com o Cloud Firestore.',
    });
  };

  const handleUploadCover = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingCover(true);
    try {
      const compressed = await compressMemoryImageFile(file);
      setAlbumCoverUrl(compressed);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao comprimir imagem de capa.',
      });
    } finally {
      setUploadingCover(false);
      e.target.value = '';
    }
  };

  const handleUploadOfficialPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingPhoto(true);
    try {
      const compressed = await compressMemoryImageFile(file);
      setPhotoUrl(compressed);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao comprimir foto selecionada.',
      });
    } finally {
      setUploadingPhoto(false);
      e.target.value = '';
    }
  };

  const handleSaveAlbum = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setSavingAlbum(true);
    setFeedback(null);

    const linkedEvent = events.find((ev) => ev.eventId === albumEventId);
    const payload: MemoryAlbumUpsertInput = {
      albumId: editingAlbum ? editingAlbum.albumId : buildSlugId('album', albumTitle),
      tenantId: activeTenant.tenantId,
      title: albumTitle.trim(),
      description: albumDescription.trim(),
      editionYear: Number(albumYear) || 2027,
      eventId: linkedEvent ? linkedEvent.eventId : albumEventId.trim(),
      eventTitle: linkedEvent ? linkedEvent.title : '',
      eventDateLabel: albumDateLabel.trim(),
      coverPhotoUrl: albumCoverUrl.trim(),
      allowResidentSubmissions: albumAllowResidents,
      displayOrder: Math.max(0, Math.min(999, Math.trunc(Number(albumDisplayOrder) || 0))),
      status: albumStatus,
    };

    const result = await saveMemoryAlbum(payload);
    setSavingAlbum(false);
    if (result.ok) {
      setFeedback({ type: 'success', text: result.message });
      setAlbumModalOpen(false);
    } else {
      setFeedback({ type: 'error', text: result.message });
    }
  };

  const handlePublishOfficialPhoto = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    const targetAlbumId = photoAlbumId || adminMemoryAlbums[0]?.albumId || '';
    if (!targetAlbumId) {
      setFeedback({ type: 'error', text: 'Crie ao menos um álbum antes de publicar fotos.' });
      return;
    }

    setPublishingPhoto(true);
    setFeedback(null);
    const res = await submitMemoryPhoto({
      photoId: buildSlugId('mem', photoCaption),
      tenantId: activeTenant.tenantId,
      albumId: targetAlbumId,
      caption: photoCaption.trim(),
      photoUrl: photoUrl.trim(),
      photographerName: photoAuthor.trim() || 'Comissão de Eventos',
      submissionOrigin: 'admin',
      moderationStatus: 'approved',
      featured: photoFeatured,
    });
    setPublishingPhoto(false);
    if (res.ok) {
      setFeedback({ type: 'success', text: res.message });
      setPhotoCaption('');
      setPhotoUrl('');
      setPhotoFeatured(false);
      setActiveTab('albums');
    } else {
      setFeedback({ type: 'error', text: res.message });
    }
  };

  const handleModerate = async (
    photo: MemoryPhoto,
    moderationStatus: 'approved' | 'rejected',
    featured?: boolean,
  ) => {
    const res = await moderateMemoryPhoto(
      photo.photoId,
      {
        moderationStatus,
        ...(featured !== undefined ? { featured } : {}),
      },
      photo.isDemoData,
    );
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
  };

  const handleToggleFeatured = async (photo: MemoryPhoto) => {
    const res = await moderateMemoryPhoto(
      photo.photoId,
      { featured: !photo.featured },
      photo.isDemoData,
    );
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
  };

  const handleDeleteAlbum = async (album: MemoryAlbum) => {
    const res = await removeMemoryAlbum(album.albumId, album.isDemoData);
    setConfirmDeleteAlbumId(null);
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
  };

  const handleDeletePhoto = async (photo: MemoryPhoto) => {
    const res = await removeMemoryPhoto(photo.photoId, photo.isDemoData);
    setConfirmDeletePhotoId(null);
    setFeedback({ type: res.ok ? 'success' : 'error', text: res.message });
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho Institucional */}
      <div className="rounded-3xl bg-[#143D30] text-[#F5F2E9] p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#C8AD77] uppercase tracking-wider">
            <Camera className="w-4 h-4" />
            <span>Ciclo C17 · Mural de Memórias & Engajamento</span>
          </div>
          <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">
            Álbuns Oficiais & Moderação de Lembranças
          </h2>
          <p className="text-xs sm:text-sm text-[#F5F2E9]/80 leading-relaxed">
            Preserve a história visual dos eventos da Chácara das Nascentes. Organize álbuns por
            edição anual, publique registros oficiais e aprove envios de moradores antes da exibição
            no aplicativo.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleSync()}
            disabled={syncing}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-[#F5F2E9] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>Sincronizar Firestore</span>
          </button>
          {canManage && (
            <button
              type="button"
              onClick={openCreateAlbum}
              className="px-4 py-2.5 rounded-xl bg-[#C8AD77] hover:bg-[#d6bc88] text-[#143D30] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Novo Álbum</span>
            </button>
          )}
        </div>
      </div>

      {!canManage && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 flex items-start gap-3">
          <Lock className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Acesso somente leitura</div>
            <p className="mt-0.5">
              O perfil <strong>{ROLE_LABELS[activeRole]}</strong> pode visualizar o mural, mas
              apenas o <strong>Gestor geral</strong> pode criar álbuns, publicar fotos oficiais ou
              moderar envios dos moradores.
            </p>
          </div>
        </div>
      )}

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

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <div className="text-xs text-[#242424]/65">Álbuns Publicados</div>
          <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
            {publishedAlbumsCount}
          </div>
          <div className="text-[11px] text-[#39775B]">
            de {adminMemoryAlbums.length} cadastrados
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <div className="text-xs text-[#242424]/65">Fotos no Mural</div>
          <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
            {approvedPhotos.length}
          </div>
          <div className="text-[11px] text-[#39775B]">Aprovadas e visíveis</div>
        </div>
        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <div className="text-xs text-[#242424]/65">Fila de Moderação</div>
          <div
            className={`font-mono text-2xl font-semibold tabular-nums ${
              pendingPhotos.length > 0 ? 'text-amber-800' : 'text-[#143D30]'
            }`}
          >
            {pendingPhotos.length}
          </div>
          <div className="text-[11px] text-[#242424]/60">Envios aguardando revisão</div>
        </div>
        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <div className="text-xs text-[#242424]/65">Curtidas da Comunidade</div>
          <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
            {totalLikesCount}
          </div>
          <div className="text-[11px] text-[#39775B]">Celebrações nas lembranças</div>
        </div>
      </div>

      {/* Sub-abas */}
      <div className="inline-flex flex-wrap items-center gap-1 bg-white border border-[#143D30]/10 p-1.5 rounded-2xl">
        <button
          type="button"
          onClick={() => setActiveTab('albums')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'albums'
              ? 'bg-[#143D30] text-[#F5F2E9]'
              : 'text-[#143D30]/75 hover:text-[#143D30]'
          }`}
        >
          <ImageIcon className="w-3.5 h-3.5" />
          <span>Álbuns & Galeria ({adminMemoryAlbums.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('moderation')}
          className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
            activeTab === 'moderation'
              ? 'bg-[#143D30] text-[#F5F2E9]'
              : 'text-[#143D30]/75 hover:text-[#143D30]'
          }`}
        >
          <ShieldCheck className="w-3.5 h-3.5 text-[#C8AD77]" />
          <span>Fila de Moderação ({pendingPhotos.length})</span>
        </button>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              if (!photoAlbumId && adminMemoryAlbums[0]) {
                setPhotoAlbumId(adminMemoryAlbums[0].albumId);
              }
              setActiveTab('publish');
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              activeTab === 'publish'
                ? 'bg-[#143D30] text-[#F5F2E9]'
                : 'text-[#143D30]/75 hover:text-[#143D30]'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>Publicar Foto Oficial</span>
          </button>
        )}
      </div>

      {/* ABA 1: ÁLBUNS & GALERIA */}
      {activeTab === 'albums' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {adminMemoryAlbums.map((album) => {
              const photosInAlbum = approvedPhotos.filter((p) => p.albumId === album.albumId).length;
              const pendingInAlbum = pendingPhotos.filter((p) => p.albumId === album.albumId).length;
              const confirmingDelete = confirmDeleteAlbumId === album.albumId;

              return (
                <div
                  key={album.albumId}
                  className="rounded-2xl bg-white border border-[#143D30]/12 overflow-hidden flex flex-col justify-between shadow-sm"
                >
                  <div>
                    <div className="h-40 bg-[#143D30] relative overflow-hidden">
                      {album.coverPhotoUrl ? (
                        <img
                          src={album.coverPhotoUrl}
                          alt={album.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-[#C8AD77]/50">
                          <Camera className="w-10 h-10" />
                        </div>
                      )}
                      <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                        <span className="px-2.5 py-1 rounded-lg bg-[#143D30]/90 text-[#C8AD77] text-[10px] font-mono font-semibold">
                          {album.editionYear}
                        </span>
                        <span className="px-2.5 py-1 rounded-lg bg-white/95 text-[#143D30] text-[10px] font-semibold">
                          {MEMORY_ALBUM_STATUS_LABELS[album.status]}
                        </span>
                      </div>
                    </div>

                    <div className="p-4 space-y-2">
                      <h3 className="font-editorial text-lg font-semibold text-[#143D30] leading-snug">
                        {album.title}
                      </h3>
                      <p className="text-xs text-[#242424]/75 line-clamp-2">{album.description}</p>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[#39775B] font-medium pt-1">
                        <span>{photosInAlbum} fotos publicadas</span>
                        {pendingInAlbum > 0 && (
                          <span className="text-amber-800">· {pendingInAlbum} pendentes</span>
                        )}
                        {album.allowResidentSubmissions && <span>· Envio liberado</span>}
                      </div>
                    </div>
                  </div>

                  {canManage && (
                    <div className="px-4 py-3 border-t border-[#143D30]/10 bg-[#F5F2E9]/50 flex flex-wrap items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openEditAlbum(album)}
                        className="px-3 py-1.5 rounded-lg bg-[#143D30] text-[#F5F2E9] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar Álbum</span>
                      </button>
                      {confirmingDelete ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleDeleteAlbum(album)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAlbumId(null)}
                            className="px-2 py-1.5 rounded-lg border border-[#143D30]/15 text-[11px] cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAlbumId(album.albumId)}
                          className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                          aria-label={`Excluir álbum ${album.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Galeria de Fotos Aprovadas */}
          <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
                  Fotos Publicadas no Mural ({filteredApprovedPhotos.length})
                </h3>
                <p className="text-xs text-[#242424]/65">
                  Destaque registros especiais ou remova fotos publicadas.
                </p>
              </div>
              <select
                value={selectedAlbumFilter}
                onChange={(e) => setSelectedAlbumFilter(e.target.value)}
                className="px-3.5 py-2 rounded-xl border border-[#143D30]/15 bg-[#F5F2E9]/60 text-xs font-medium text-[#143D30]"
              >
                <option value="all">Todos os álbuns ({approvedPhotos.length})</option>
                {adminMemoryAlbums.map((a) => (
                  <option key={a.albumId} value={a.albumId}>
                    {a.title} ({a.editionYear})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredApprovedPhotos.map((photo) => {
                const confirmingDelete = confirmDeletePhotoId === photo.photoId;
                return (
                  <div
                    key={photo.photoId}
                    className="rounded-2xl border border-[#143D30]/10 overflow-hidden bg-[#FAF8F2] flex flex-col justify-between"
                  >
                    <div>
                      <div className="h-44 bg-[#143D30]/10 relative overflow-hidden">
                        <img
                          src={photo.photoUrl}
                          alt={photo.caption}
                          className="w-full h-full object-cover"
                        />
                        {photo.featured && (
                          <span className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#143D30]/90 text-[#C8AD77] text-[10px] font-semibold inline-flex items-center gap-1">
                            <Sparkles className="w-3 h-3" />
                            Destaque
                          </span>
                        )}
                      </div>
                      <div className="p-3.5 space-y-1.5">
                        <div className="text-[10px] font-semibold text-[#39775B] uppercase tracking-wider truncate">
                          {albumTitleById.get(photo.albumId) || photo.albumId}
                        </div>
                        <p className="text-xs text-[#242424]/85 line-clamp-2">{photo.caption}</p>
                        <div className="flex items-center justify-between text-[11px] text-[#242424]/60 pt-1">
                          <span className="truncate">Por {photo.photographerName}</span>
                          <span className="inline-flex items-center gap-1 font-mono font-semibold text-[#143D30]">
                            <Heart className="w-3 h-3 text-[#39775B]" />
                            {photo.likesCount}
                          </span>
                        </div>
                      </div>
                    </div>

                    {canManage && (
                      <div className="px-3.5 py-2.5 border-t border-[#143D30]/10 bg-white flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void handleToggleFeatured(photo)}
                          className="px-2.5 py-1 rounded-lg border border-[#143D30]/15 bg-[#F5F2E9]/70 text-[11px] font-semibold text-[#143D30] cursor-pointer"
                        >
                          {photo.featured ? 'Remover destaque' : 'Destacar'}
                        </button>
                        {confirmingDelete ? (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => void handleDeletePhoto(photo)}
                              className="px-2 py-1 rounded-lg bg-red-600 text-white text-[10px] font-semibold cursor-pointer"
                            >
                              Excluir
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeletePhotoId(null)}
                              className="px-2 py-1 rounded-lg border text-[10px] cursor-pointer"
                            >
                              Não
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeletePhotoId(photo.photoId)}
                            className="p-1 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                            aria-label="Excluir foto"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ABA 2: FILA DE MODERAÇÃO */}
      {activeTab === 'moderation' && (
        <div className="space-y-4">
          {pendingPhotos.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-10 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-emerald-700 mx-auto" />
              <div className="font-editorial text-lg font-semibold text-[#143D30]">
                Fila de moderação em dia
              </div>
              <p className="text-xs text-[#242424]/65">
                Nenhuma foto enviada por moradores aguardando revisão no momento.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {pendingPhotos.map((photo) => (
                <div
                  key={photo.photoId}
                  className="rounded-2xl bg-white border-2 border-amber-300/70 overflow-hidden shadow-sm flex flex-col justify-between"
                >
                  <div>
                    <div className="h-52 bg-[#143D30]/10 relative overflow-hidden">
                      <img
                        src={photo.photoUrl}
                        alt={photo.caption}
                        className="w-full h-full object-cover"
                      />
                      <span className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900 border border-amber-300 text-[11px] font-semibold">
                        {MEMORY_PHOTO_MODERATION_LABELS[photo.moderationStatus]}
                      </span>
                    </div>
                    <div className="p-4 space-y-1.5">
                      <div className="text-[11px] font-semibold text-[#39775B]">
                        Álbum: {albumTitleById.get(photo.albumId) || photo.albumId}
                      </div>
                      <p className="text-xs text-[#242424] leading-relaxed">{photo.caption}</p>
                      <div className="text-[11px] text-[#242424]/65">
                        Enviada por <strong>{photo.photographerName}</strong>
                        {photo.createdAtLabel ? ` · ${photo.createdAtLabel}` : ''}
                      </div>
                    </div>
                  </div>
                  {canManage && (
                    <div className="px-4 py-3 bg-[#F5F2E9]/70 border-t border-[#143D30]/10 flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleModerate(photo, 'approved', false)}
                        className="flex-1 py-2 px-3 rounded-xl bg-[#143D30] hover:bg-[#1c5240] text-[#F5F2E9] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
                      >
                        <CheckCircle2 className="w-4 h-4 text-[#C8AD77]" />
                        <span>Aprovar e Publicar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleModerate(photo, 'approved', true)}
                        className="py-2 px-3 rounded-xl bg-[#C8AD77] hover:bg-[#d6bc88] text-[#143D30] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Aprovar + Destaque</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleModerate(photo, 'rejected', false)}
                        className="py-2 px-3 rounded-xl bg-white border border-red-200 text-red-700 hover:bg-red-50 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Recusar</span>
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {rejectedPhotos.length > 0 && (
            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-2">
              <div className="text-xs font-semibold text-[#143D30]">
                Envios recusados ({rejectedPhotos.length})
              </div>
              <div className="space-y-2">
                {rejectedPhotos.map((photo) => (
                  <div
                    key={photo.photoId}
                    className="rounded-xl bg-[#F5F2E9]/60 p-3 flex items-center justify-between gap-3 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-[#143D30] truncate">{photo.caption}</div>
                      <div className="text-[11px] text-[#242424]/60">{photo.photographerName}</div>
                    </div>
                    {canManage && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => void handleModerate(photo, 'approved', false)}
                          className="px-2.5 py-1 rounded-lg bg-[#143D30] text-[#F5F2E9] text-[11px] font-semibold cursor-pointer"
                        >
                          Reaprovar
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeletePhoto(photo)}
                          className="px-2.5 py-1 rounded-lg border border-red-200 text-red-700 text-[11px] font-semibold cursor-pointer"
                        >
                          Excluir
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* ABA 3: PUBLICAR FOTO OFICIAL */}
      {activeTab === 'publish' && canManage && (
        <form
          onSubmit={(e) => void handlePublishOfficialPhoto(e)}
          className="rounded-2xl bg-white border border-[#143D30]/10 p-6 space-y-4 max-w-2xl"
        >
          <div>
            <h3 className="font-editorial text-xl font-semibold text-[#143D30]">
              Publicar Foto Oficial no Mural
            </h3>
            <p className="text-xs text-[#242424]/70 mt-0.5">
              Fotos publicadas pelo Gestor Geral entram imediatamente como aprovadas no álbum
              selecionado.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#143D30] mb-1">Álbum *</label>
              <select
                required
                value={photoAlbumId}
                onChange={(e) => setPhotoAlbumId(e.target.value)}
                className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5 text-xs text-[#242424]"
              >
                {adminMemoryAlbums.map((a) => (
                  <option key={a.albumId} value={a.albumId}>
                    {a.title} ({a.editionYear})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#143D30] mb-1">
                Crédito / Autor *
              </label>
              <input
                type="text"
                required
                minLength={2}
                maxLength={120}
                value={photoAuthor}
                onChange={(e) => setPhotoAuthor(e.target.value)}
                className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5 text-xs text-[#242424]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#143D30] mb-1">
              Legenda da Memória *
            </label>
            <textarea
              required
              minLength={2}
              maxLength={300}
              rows={2}
              value={photoCaption}
              onChange={(e) => setPhotoCaption(e.target.value)}
              placeholder="Descreva o momento especial registrado na foto..."
              className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5 text-xs text-[#242424]"
            />
          </div>

          <div className="rounded-2xl bg-[#F5F2E9]/60 border border-[#143D30]/10 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-[#143D30]">
                Arquivo da Foto ou URL *
              </label>
              <label className="px-3 py-1.5 rounded-lg bg-white border border-[#143D30]/15 text-[11px] font-semibold text-[#143D30] inline-flex items-center gap-1.5 cursor-pointer">
                <Upload className="w-3.5 h-3.5 text-[#39775B]" />
                <span>{uploadingPhoto ? 'Comprimindo...' : 'Selecionar foto'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => void handleUploadOfficialPhoto(e)}
                  className="hidden"
                />
              </label>
            </div>
            <ImageUploadSpecBadge specKey="memoryPhoto" />
            <input
              type="text"
              required
              value={photoUrl}
              onChange={(e) => setPhotoUrl(e.target.value)}
              placeholder="Envie a foto acima ou cole uma URL válida"
              className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2 text-xs text-[#242424]"
            />
            {photoUrl && (
              <img
                src={photoUrl}
                alt="Prévia da foto"
                className="w-full max-h-56 object-cover rounded-xl border border-[#143D30]/10"
              />
            )}
          </div>

          <label className="inline-flex items-center gap-2 text-xs text-[#143D30] cursor-pointer">
            <input
              type="checkbox"
              checked={photoFeatured}
              onChange={(e) => setPhotoFeatured(e.target.checked)}
              className="accent-[#143D30]"
            />
            <span className="font-medium">Exibir esta foto em Destaque no Mural e na Home</span>
          </label>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={publishingPhoto}
              className="px-5 py-2.5 rounded-xl bg-[#143D30] hover:bg-[#1c5240] text-[#F5F2E9] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4 text-[#C8AD77]" />
              <span>{publishingPhoto ? 'Publicando...' : 'Publicar Foto no Mural'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Modal Criar / Editar Álbum */}
      {albumModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-3xl bg-white border border-[#143D30]/15 shadow-2xl overflow-hidden my-6">
            <div className="bg-[#143D30] text-[#F5F2E9] px-6 py-4 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-[#C8AD77] uppercase tracking-wider">
                  Mural de Memórias · C17
                </div>
                <h3 className="font-editorial text-xl font-semibold">
                  {editingAlbum ? 'Editar Álbum de Memórias' : 'Novo Álbum de Memórias'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setAlbumModalOpen(false)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSaveAlbum(e)}
              className="p-6 space-y-4 max-h-[80vh] overflow-y-auto"
            >
              <div>
                <label className="block text-xs font-semibold text-[#143D30] mb-1">
                  Título do Álbum *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={140}
                  value={albumTitle}
                  onChange={(e) => setAlbumTitle(e.target.value)}
                  placeholder="Ex: Festa Junina da Chácara 2027"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5 text-xs text-[#242424]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#143D30] mb-1">
                  Descrição *
                </label>
                <textarea
                  required
                  minLength={5}
                  maxLength={600}
                  rows={2}
                  value={albumDescription}
                  onChange={(e) => setAlbumDescription(e.target.value)}
                  placeholder="Conte um pouco sobre esse encontro da comunidade..."
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5 text-xs text-[#242424]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#143D30] mb-1">
                    Ano da Edição *
                  </label>
                  <input
                    type="number"
                    min={2024}
                    max={2035}
                    value={albumYear}
                    onChange={(e) => setAlbumYear(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3 py-2.5 text-xs text-[#242424]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#143D30] mb-1">
                    Mês / Data
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={albumDateLabel}
                    onChange={(e) => setAlbumDateLabel(e.target.value)}
                    placeholder="Ex: Junho 2027"
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3 py-2.5 text-xs text-[#242424]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#143D30] mb-1">Status</label>
                  <select
                    value={albumStatus}
                    onChange={(e) => setAlbumStatus(e.target.value as MemoryAlbumStatus)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3 py-2.5 text-xs text-[#242424]"
                  >
                    <option value="published">Publicado</option>
                    <option value="draft">Rascunho</option>
                    <option value="archived">Arquivado</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#143D30] mb-1">
                    Vincular a um Evento Oficial (opcional)
                  </label>
                  <select
                    value={albumEventId}
                    onChange={(e) => setAlbumEventId(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3 py-2.5 text-xs text-[#242424]"
                  >
                    <option value="">Sem vínculo direto</option>
                    {events.map((ev) => (
                      <option key={ev.eventId} value={ev.eventId}>
                        {ev.title}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#143D30] mb-1">
                    Ordem de Exibição
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={999}
                    value={albumDisplayOrder}
                    onChange={(e) => setAlbumDisplayOrder(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3 py-2.5 text-xs text-[#242424]"
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-[#F5F2E9]/60 border border-[#143D30]/10 p-4 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#143D30]">
                    Foto de Capa do Álbum (opcional)
                  </label>
                  <label className="px-3 py-1.5 rounded-lg bg-white border border-[#143D30]/15 text-[11px] font-semibold text-[#143D30] inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[#39775B]" />
                    <span>{uploadingCover ? 'Comprimindo...' : 'Enviar capa'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => void handleUploadCover(e)}
                      className="hidden"
                    />
                  </label>
                </div>
                <ImageUploadSpecBadge specKey="memoryAlbumCover" />
                <input
                  type="text"
                  value={albumCoverUrl}
                  onChange={(e) => setAlbumCoverUrl(e.target.value)}
                  placeholder="Envie um arquivo acima ou cole a URL da foto de capa"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2 text-xs text-[#242424]"
                />
              </div>

              <label className="flex items-center gap-2.5 rounded-xl border border-[#143D30]/15 bg-[#F5F2E9]/50 px-3.5 py-2.5 text-xs text-[#143D30] cursor-pointer">
                <input
                  type="checkbox"
                  checked={albumAllowResidents}
                  onChange={(e) => setAlbumAllowResidents(e.target.checked)}
                  className="accent-[#143D30]"
                />
                <span className="font-medium">
                  Permitir que moradores enviem fotos para este álbum (com moderação obrigatória)
                </span>
              </label>

              <div className="pt-3 border-t border-[#143D30]/10 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setAlbumModalOpen(false)}
                  className="px-4 py-2 rounded-xl border border-[#143D30]/15 text-xs font-semibold text-[#143D30] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingAlbum}
                  className="px-5 py-2 rounded-xl bg-[#143D30] hover:bg-[#1c5240] text-[#F5F2E9] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4 text-[#C8AD77]" />
                  <span>{savingAlbum ? 'Salvando...' : 'Salvar Álbum'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
