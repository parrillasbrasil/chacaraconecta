/**
 * CHÁCARA CONECTA — PÁGINA COMPLETA DO EQUIPAMENTO (ACADEMIA CONECTA — CICLO C22)
 * Desenvolvido por MODTRAX | Versão 1.1.0
 *
 * Exibe galeria de fotos, vídeo demonstrativo seguro (YouTube/Vimeo/HTTPS),
 * aviso demonstrativo obrigatório, grupos musculares, instruções de uso,
 * regulagem, orientações de segurança, favoritos privados e CTA preparado para C24.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  ClipboardList,
  Dumbbell,
  Heart,
  Info,
  Share2,
  ShieldAlert,
  Sliders,
  Video,
  Wrench,
} from 'lucide-react';
import {
  buildGymEquipmentQrUrl,
  GYM_DEMO_VIDEO_DISCLAIMER,
  GymEquipment,
  GymSettings,
  validateAndResolveGymVideoUrl,
} from '../../domain/models';
import { recordGymAggregatedEventInFirestore } from '../../services/gymEvolutionService';
import { ResilientImage } from '../ui/DesignSystem';

interface GymEquipmentDetailViewProps {
  equipment: GymEquipment;
  gymSettings: GymSettings;
  isFavorite: boolean;
  onToggleFavorite: () => void;
  onBack: () => void;
  backLabel?: string;
}

export const GymEquipmentDetailView: React.FC<GymEquipmentDetailViewProps> = ({
  equipment,
  gymSettings,
  isFavorite,
  onToggleFavorite,
  onBack,
  backLabel = 'Voltar ao catálogo',
}) => {
  const photos = useMemo(() => {
    const list: string[] = [];
    if (equipment.primaryPhotoUrl) list.push(equipment.primaryPhotoUrl);
    for (const extra of equipment.additionalPhotoUrls || []) {
      if (extra && !list.includes(extra)) list.push(extra);
    }
    return list;
  }, [equipment.additionalPhotoUrls, equipment.primaryPhotoUrl]);

  const [selectedPhotoIdx, setSelectedPhotoIdx] = useState(0);
  const [copiedLink, setCopiedLink] = useState(false);
  const [workoutNoteOpen, setWorkoutNoteOpen] = useState(false);
  const recordedViewRef = useRef<string | null>(null);
  const recordedVideoRef = useRef<string | null>(null);

  const resolvedVideo = useMemo(
    () => validateAndResolveGymVideoUrl(equipment.videoUrl, equipment.videoSourceType),
    [equipment.videoSourceType, equipment.videoUrl],
  );

  // Registra contador estritamente agregado e anônimo de visualização do equipamento (C25.5)
  useEffect(() => {
    if (!equipment.equipmentId || !equipment.tenantId) return;
    if (recordedViewRef.current === equipment.equipmentId) return;
    recordedViewRef.current = equipment.equipmentId;
    void recordGymAggregatedEventInFirestore({
      tenantId: equipment.tenantId,
      event: 'equipment_view',
      equipmentId: equipment.equipmentId,
      equipmentName: equipment.name,
    });
  }, [equipment.equipmentId, equipment.name, equipment.tenantId]);

  const handleTrackVideoView = () => {
    if (!equipment.equipmentId || !equipment.tenantId) return;
    if (recordedVideoRef.current === equipment.equipmentId) return;
    recordedVideoRef.current = equipment.equipmentId;
    void recordGymAggregatedEventInFirestore({
      tenantId: equipment.tenantId,
      event: 'video_view',
      equipmentId: equipment.equipmentId,
      equipmentName: equipment.name,
    });
  };

  const handleShareLink = async () => {
    const origin =
      typeof window !== 'undefined' ? window.location.origin : 'https://chacaraconecta.app';
    const url = buildGymEquipmentQrUrl(origin, equipment.tenantId, equipment.equipmentId);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2400);
    } catch {
      // Silencioso caso navegador bloqueie clipboard
    }
  };

  const activePhoto = photos[selectedPhotoIdx] || photos[0] || '';

  return (
    <div className="space-y-5">
      {/* Barra superior de retorno e ações rápidas */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="px-3.5 py-2 rounded-xl bg-white border border-[#0B3B5A]/15 text-xs font-bold text-[#0B3B5A] hover:bg-[#F1F6F6] transition inline-flex items-center gap-1.5"
        >
          <ArrowLeft className="w-4 h-4" />
          {backLabel}
        </button>

        <div className="flex items-center gap-2">
          {gymSettings.allowResidentFavorites && (
            <button
              type="button"
              onClick={onToggleFavorite}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition inline-flex items-center gap-1.5 border ${
                isFavorite
                  ? 'bg-rose-50 border-rose-200 text-rose-700'
                  : 'bg-white border-[#0B3B5A]/15 text-[#0B3B5A] hover:bg-[#F1F6F6]'
              }`}
            >
              <Heart className={`w-4 h-4 ${isFavorite ? 'fill-rose-600 text-rose-600' : ''}`} />
              {isFavorite ? 'Nos meus favoritos' : 'Favoritar'}
            </button>
          )}
          <button
            type="button"
            onClick={() => void handleShareLink()}
            className="px-3.5 py-2 rounded-xl bg-white border border-[#0B3B5A]/15 text-xs font-bold text-[#0B3B5A] hover:bg-[#F1F6F6] transition inline-flex items-center gap-1.5"
          >
            {copiedLink ? (
              <>
                <Check className="w-4 h-4 text-[#2F7D24]" />
                Link copiado
              </>
            ) : (
              <>
                <Share2 className="w-4 h-4" />
                Compartilhar
              </>
            )}
          </button>
        </div>
      </div>

      {/* Cartão Principal: Galeria + Identificação */}
      <div className="bg-white rounded-3xl border border-[#0B3B5A]/12 overflow-hidden shadow-xs">
        <div className="grid grid-cols-1 lg:grid-cols-12">
          {/* Galeria de fotos */}
          <div className="lg:col-span-5 bg-[#F1F6F6] p-4 flex flex-col justify-between border-b lg:border-b-0 lg:border-r border-[#0B3B5A]/10">
            <div className="aspect-4/3 rounded-2xl overflow-hidden bg-white border border-[#0B3B5A]/10 flex items-center justify-center">
              {activePhoto ? (
                <ResilientImage
                  src={activePhoto}
                  alt={equipment.name}
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="text-center p-6 text-[#0B3B5A]/45">
                  <Dumbbell className="w-12 h-12 mx-auto mb-2" />
                  <p className="text-xs font-medium">Foto oficial ainda não cadastrada</p>
                </div>
              )}
            </div>

            {photos.length > 1 && (
              <div className="flex items-center gap-2 mt-3 overflow-x-auto pb-1">
                {photos.map((photo, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedPhotoIdx(idx)}
                    className={`w-16 h-14 rounded-xl overflow-hidden shrink-0 border-2 transition ${
                      selectedPhotoIdx === idx
                        ? 'border-[#0B3B5A] ring-2 ring-[#8BC34A]/60'
                        : 'border-transparent opacity-75 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={photo}
                      alt={`${equipment.name} foto ${idx + 1}`}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Informações gerais */}
          <div className="lg:col-span-7 p-6 space-y-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-bold uppercase tracking-wider text-[#2F7D24]">
                  {equipment.categoryName}
                </span>
                {(equipment.manufacturer || equipment.model) && (
                  <span className="text-[#0B3B5A]/60">
                    · {[equipment.manufacturer, equipment.model].filter(Boolean).join(' · ')}
                  </span>
                )}
              </div>
              <h1 className="text-2xl font-extrabold text-[#0B3B5A] mt-1 leading-tight">
                {equipment.name}
              </h1>
              <p className="text-sm text-[#0B3B5A]/80 mt-2 leading-relaxed">
                {equipment.description}
              </p>
            </div>

            {/* Grupos musculares */}
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-[#0B3B5A]/60 mb-1.5">
                Grupos musculares trabalhados
              </p>
              <div className="flex flex-wrap gap-1.5">
                {equipment.muscleGroupNames.map((mg) => (
                  <span
                    key={mg}
                    className="px-2.5 py-1 rounded-lg bg-[#0B3B5A]/8 text-[#0B3B5A] text-xs font-semibold"
                  >
                    {mg}
                  </span>
                ))}
              </div>
            </div>

            {/* Quantidade informativa (explicitamente sem reserva ou tempo real) */}
            <div className="rounded-xl bg-[#F1F6F6]/80 border border-[#0B3B5A]/10 px-4 py-3 text-xs text-[#0B3B5A] flex items-center justify-between gap-3">
              <span>
                <strong>Inventário informativo:</strong> {equipment.quantity}{' '}
                {equipment.quantity === 1 ? 'unidade na academia' : 'unidades na academia'}
              </span>
              <span className="text-[11px] text-[#0B3B5A]/65">
                Sem reserva ou controle de fila
              </span>
            </div>

            {/* CTA preparado para Fichas de Treino (Ciclo C24) */}
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setWorkoutNoteOpen((prev) => !prev)}
                className="w-full sm:w-auto px-5 py-3 rounded-xl bg-[#0B3B5A] text-white text-xs font-bold hover:bg-[#134E73] transition inline-flex items-center justify-center gap-2"
              >
                <ClipboardList className="w-4 h-4 text-[#8BC34A]" />
                Usar equipamento em ficha de treino
              </button>
              {workoutNoteOpen && (
                <div className="mt-3 rounded-xl bg-[#F1F6F6] border border-[#8BC34A]/50 p-3.5 text-xs text-[#0B3B5A] leading-relaxed">
                  <strong>Como incluir nas suas fichas:</strong> acesse a aba{' '}
                  <strong>Meus Treinos</strong> na Academia Conecta para selecionar{' '}
                  <strong>{equipment.name}</strong> diretamente do catálogo (com vínculo automático
                  ao vídeo demonstrativo) ou solicite a um Personal Trainer verificado (CREF) que o
                  inclua na sua prescrição.
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Vídeo Demonstrativo Seguro (C22.4) */}
      <div className="bg-white rounded-3xl border border-[#0B3B5A]/12 p-6 space-y-4 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold text-[#0B3B5A] flex items-center gap-2">
            <Video className="w-5 h-5 text-[#2F7D24]" />
            Vídeo Demonstrativo
          </h2>
          {equipment.contentSource && (
            <span className="text-[11px] text-[#0B3B5A]/65">
              Fonte: <strong>{equipment.contentSource}</strong>
            </span>
          )}
        </div>

        {/* Aviso demonstrativo obrigatório */}
        <div className="rounded-xl bg-amber-50 border border-amber-200/90 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
          <p>{GYM_DEMO_VIDEO_DISCLAIMER}</p>
        </div>

        {resolvedVideo.valid && resolvedVideo.embedUrl ? (
          <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black border border-[#0B3B5A]/15">
            <iframe
              src={resolvedVideo.embedUrl}
              title={`Vídeo demonstrativo — ${equipment.name}`}
              className="w-full h-full"
              loading="lazy"
              onLoad={handleTrackVideoView}
              referrerPolicy="strict-origin-when-cross-origin"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
              allowFullScreen
            />
          </div>
        ) : resolvedVideo.valid && resolvedVideo.directVideoUrl ? (
          <div className="aspect-video w-full rounded-2xl overflow-hidden bg-black border border-[#0B3B5A]/15">
            <video
              src={resolvedVideo.directVideoUrl}
              controls
              playsInline
              preload="metadata"
              onPlay={handleTrackVideoView}
              className="w-full h-full"
            />
          </div>
        ) : (
          <div className="rounded-2xl bg-[#F1F6F6]/70 border border-dashed border-[#0B3B5A]/20 p-6 text-center">
            <Video className="w-8 h-8 text-[#0B3B5A]/35 mx-auto mb-2" />
            <p className="text-xs font-bold text-[#0B3B5A]">
              Vídeo demonstrativo ainda não vinculado
            </p>
            <p className="text-xs text-[#0B3B5A]/70 mt-1 max-w-md mx-auto">
              Para manter a qualidade técnica, somente vídeos verificados cadastrados pelo Gestor
              Master são exibidos neste espaço.
            </p>
          </div>
        )}
      </div>

      {/* Instruções de Utilização, Regulagem e Segurança */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-5 space-y-2">
          <h3 className="text-sm font-extrabold text-[#0B3B5A] flex items-center gap-2">
            <Sliders className="w-4 h-4 text-[#2F7D24]" />
            Como utilizar
          </h3>
          <p className="text-xs text-[#0B3B5A]/80 whitespace-pre-line leading-relaxed">
            {equipment.usageInstructions?.trim() ||
              'Instruções demonstrativas detalhadas aguardando cadastro pelo Gestor Master.'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-[#0B3B5A]/12 p-5 space-y-2">
          <h3 className="text-sm font-extrabold text-[#0B3B5A] flex items-center gap-2">
            <Wrench className="w-4 h-4 text-[#2F7D24]" />
            Regulagens
          </h3>
          <p className="text-xs text-[#0B3B5A]/80 whitespace-pre-line leading-relaxed">
            {equipment.adjustmentInstructions?.trim() ||
              'Verifique altura do assento, encosto, pinos de carga e travas antes de iniciar o movimento.'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-amber-200/80 p-5 space-y-2">
          <h3 className="text-sm font-extrabold text-[#0B3B5A] flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-amber-700" />
            Segurança
          </h3>
          <p className="text-xs text-[#0B3B5A]/80 whitespace-pre-line leading-relaxed">
            {equipment.safetyGuidelines?.trim() || gymSettings.safetyGuidelines}
          </p>
        </div>
      </div>

      {/* Nota institucional obrigatória */}
      <div className="rounded-2xl bg-[#F1F6F6] border border-[#0B3B5A]/12 p-4 text-xs text-[#0B3B5A]/80 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
        <p>{gymSettings.institutionalNotice}</p>
      </div>
    </div>
  );
};
