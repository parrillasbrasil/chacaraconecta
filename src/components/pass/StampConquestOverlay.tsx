/**
 * CHÁCARA CONECTA — ANIMAÇÃO DE CONQUISTA DE CARIMBO (CICLO C14)
 * Desenvolvido por MODTRAX | Versão 0.2.0
 *
 * Apresenta a conquista do carimbo digital após validação autoritativa do check-in,
 * simulando a aplicação de tinta no passaporte (respeitando prefers-reduced-motion)
 * e exibindo a mensagem oficial de conclusão quando todos os eventos oficiais são completados.
 */

import React, { useEffect, useState } from 'react';
import { Award, CheckCircle2, Sparkles, Trophy, X } from 'lucide-react';
import { ResilientImage } from '../ui/DesignSystem';

interface StampConquestOverlayProps {
  eventTitle: string;
  stampImageUrl?: string;
  checkedInAtIso?: string;
  message?: string;
  editionCompleted?: boolean;
  completionMessage?: string;
  onClose: () => void;
  primaryActionLabel?: string;
  onPrimaryAction?: () => void;
}

export const StampConquestOverlay: React.FC<StampConquestOverlayProps> = ({
  eventTitle,
  stampImageUrl,
  checkedInAtIso,
  message = 'Parabéns! Você garantiu mais um carimbo no seu Chácara Pass!',
  editionCompleted = false,
  completionMessage,
  onClose,
  primaryActionLabel = 'Ver no Meu Passaporte',
  onPrimaryAction,
}) => {
  const [stamped, setStamped] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => setStamped(true), 70);
    return () => window.clearTimeout(timer);
  }, []);

  const formattedDate = checkedInAtIso
    ? new Intl.DateTimeFormat('pt-BR', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(checkedInAtIso))
    : '';

  return (
    <div
      className="fixed inset-0 z-50 bg-[#072B42]/80 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Carimbo conquistado no Chácara Pass"
    >
      <div className="relative bg-[#F8FBFB] rounded-3xl max-w-md w-full p-6 sm:p-8 text-center shadow-2xl border-2 border-[#8BC34A] space-y-5 overflow-hidden">
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 min-w-[40px] min-h-[40px] rounded-full bg-[#0B3B5A]/10 text-[#0B3B5A] flex items-center justify-center hover:bg-[#0B3B5A]/20 cursor-pointer"
          aria-label="Fechar conquista"
        >
          <X className="w-4 h-4" />
        </button>

        {/* Faixa de carimbo oficial */}
        <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2F7D24]">
          {editionCompleted ? (
            <Trophy className="w-4 h-4 text-[#8BC34A]" />
          ) : (
            <Sparkles className="w-4 h-4 text-[#8BC34A]" />
          )}
          <span>
            {editionCompleted
              ? 'Coleção Oficial Completa · Chácara Pass'
              : 'Check-in Validado Oficialmente'}
          </span>
        </div>

        {/* Carimbo circular com animação tátil de carimbada em tinta de passaporte */}
        <div className="relative mx-auto w-48 h-48 flex items-center justify-center">
          {/* Halo de tinta ao carimbar */}
          <div
            aria-hidden="true"
            className={`absolute inset-1 rounded-full border-2 border-dashed border-[#0B3B5A]/25 transition-all duration-700 ease-out motion-reduce:transition-none ${
              stamped ? 'scale-100 opacity-80 -rotate-6' : 'scale-75 opacity-0 rotate-12'
            }`}
          />
          <div
            className={`w-40 h-40 rounded-full border-[3px] border-dashed border-[#8BC34A] p-1.5 bg-[#F1F6F6] shadow-lg transition-all duration-500 ease-out motion-reduce:transition-none ${
              stamped
                ? 'scale-100 opacity-100 -rotate-3'
                : 'scale-[1.38] opacity-0 rotate-8'
            }`}
          >
            <div className="w-full h-full rounded-full overflow-hidden border-2 border-[#0B3B5A]/35 bg-white flex items-center justify-center ring-1 ring-inset ring-[#8BC34A]/50">
              {stampImageUrl ? (
                <ResilientImage
                  src={stampImageUrl}
                  alt={`Carimbo oficial ${eventTitle}`}
                  className="w-full h-full object-cover"
                />
              ) : (
                <Award className="w-16 h-16 text-[#0B3B5A]" />
              )}
            </div>
          </div>
          <div className="absolute bottom-1 right-3 w-10 h-10 rounded-full bg-[#0B3B5A] text-[#8BC34A] border-2 border-[#F8FBFB] flex items-center justify-center shadow-md">
            <CheckCircle2 className="w-5 h-5" />
          </div>
        </div>

        <div className="space-y-2">
          <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A] leading-snug">
            {editionCompleted && completionMessage ? completionMessage : message}
          </h2>
          <p className="text-sm font-semibold text-[#2F7D24]">{eventTitle}</p>
          {editionCompleted && (
            <div className="rounded-2xl bg-[#0B3B5A] text-[#F1F6F6] p-3 text-xs leading-relaxed">
              Você está elegível à recompensa final da edição. Acompanhe a aba Recompensa Final no seu passaporte.
            </div>
          )}
          {formattedDate && (
            <p className="text-xs font-mono tabular-nums text-[#16232D]/65">
              Carimbado em {formattedDate} · Registro validado no servidor
            </p>
          )}
        </div>

        <div className="pt-2 flex flex-col gap-2">
          <button
            type="button"
            onClick={onPrimaryAction || onClose}
            className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-sm font-semibold hover:bg-[#134E73] transition-colors cursor-pointer"
          >
            {primaryActionLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

