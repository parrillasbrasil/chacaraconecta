/**
 * CHÁCARA CONECTA — DESIGN SYSTEM & COMPONENTES REUTILIZÁVEIS (CICLO C00)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 */

import React, { Component, ErrorInfo, ReactNode, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Info,
  Maximize2,
  RefreshCw,
  Share,
  ShieldCheck,
  Smartphone,
  Trees,
  Wifi,
  WifiOff,
  X,
} from 'lucide-react';
import { APP_CYCLE, APP_DEVELOPER, APP_VERSION } from '../../domain/models';
import { useOnlineStatus, usePWAInstall, usePWAUpdate } from '../../hooks/usePWAInstall';

// ============================================================================
// 1. RESILIENT IMAGE (Zero-Broken-Image Policy + Lazy Loading C20)
// ============================================================================
interface ResilientImageProps {
  src?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  priority?: boolean;
}

export const ResilientImage: React.FC<ResilientImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  fallbackTitle,
  priority = false,
}) => {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    setHasError(false);
  }, [src]);

  if (!src || hasError) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-[#143D30] via-[#1E5240] to-[#39775B] text-[#F5F2E9] p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <Trees className="w-8 h-8 text-[#C8AD77] mb-2 opacity-90" />
        <span className="font-editorial text-sm font-medium text-[#F5F2E9]/90 max-w-xs">
          {fallbackTitle || alt}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      loading={priority ? 'eager' : 'lazy'}
      decoding="async"
      fetchPriority={priority ? 'high' : 'auto'}
      referrerPolicy="no-referrer"
      onError={() => setHasError(true)}
      className={className}
    />
  );
};

// ============================================================================
// 1B. APP SHELL SKELETON (Fallback Leve para Code Splitting por Rota — C20)
// ============================================================================
export const AppShellSkeleton: React.FC = () => {
  return (
    <div
      className="min-h-screen bg-[#F5F2E9] flex flex-col items-center justify-center p-6 text-center"
      role="status"
      aria-live="polite"
    >
      <div className="w-14 h-14 rounded-2xl bg-[#143D30] text-[#C8AD77] flex items-center justify-center shadow-sm mb-4">
        <Trees className="w-7 h-7 animate-pulse" />
      </div>
      <div className="font-editorial text-xl font-semibold text-[#143D30]">
        Chácara Conecta
      </div>
      <p className="text-xs text-[#242424]/70 mt-1">
        Carregando ambiente da comunidade...
      </p>
    </div>
  );
};

// ============================================================================
// 2. IN-APP PWA INSTALL PROMPT (Android / Desktop / iPhone Safari Guided Flow)
// ============================================================================
export const PWAInstallButton: React.FC<{ compact?: boolean }> = ({ compact = false }) => {
  const { isInstallable, isInstalled, isIOS, isCapacitorNative, install } = usePWAInstall();
  const [showModal, setShowModal] = useState(false);

  if (isInstalled || isCapacitorNative) {
    return null;
  }

  const handleInstallClick = async () => {
    if (isInstallable) {
      await install();
    } else {
      setShowModal(true);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={handleInstallClick}
        className={`inline-flex items-center justify-center gap-2 rounded-xl border border-[#C8AD77]/50 bg-[#143D30] text-[#F5F2E9] hover:bg-[#1C5240] transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
          compact ? 'px-3 py-2 text-xs font-medium min-h-[40px]' : 'px-4 py-2.5 text-xs font-semibold min-h-[44px]'
        }`}
      >
        <Download className="w-4 h-4 text-[#C8AD77]" />
        <span>{isIOS ? 'Instalar no iPhone' : 'Instalar App'}</span>
      </button>

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
        >
          <div className="w-full max-w-md rounded-2xl bg-[#F5F2E9] border border-[#143D30]/15 p-6 text-[#242424] shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#143D30] flex items-center justify-center text-[#C8AD77] shrink-0">
                  <Smartphone className="w-5 h-5" />
                </div>
                <div>
                  <h3 id="pwa-install-title" className="font-editorial text-lg font-semibold text-[#143D30]">
                    Instalar Chácara Conecta
                  </h3>
                  <p className="text-xs text-[#242424]/70">
                    Experiência PWA para iPhone (iOS) e Android via Capacitor/Web
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[#242424]/60 hover:text-[#242424] hover:bg-black/5 transition-colors"
                aria-label="Fechar instruções de instalação"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="mt-5 space-y-4 text-sm text-[#242424]/85">
              <div className="rounded-xl bg-white p-4 border border-[#143D30]/10">
                <p className="font-semibold text-[#143D30] text-xs mb-2">
                  No iPhone / iPad (Safari — Modo Standalone)
                </p>
                <ol className="list-decimal list-inside space-y-1.5 text-xs text-[#242424]/80">
                  <li>
                    Toque no ícone <strong>Compartilhar</strong> (<Share className="w-3.5 h-3.5 inline text-[#39775B]" />) na barra inferior do Safari.
                  </li>
                  <li>
                    Role o menu e selecione <strong>Adicionar à Tela de Início</strong>.
                  </li>
                  <li>
                    Confirme em <strong>Adicionar</strong> para habilitar tela cheia e Web Push (iOS 16.4+).
                  </li>
                </ol>
              </div>

              <div className="rounded-xl bg-white p-4 border border-[#143D30]/10">
                <p className="font-semibold text-[#143D30] text-xs mb-1.5">
                  No Android (PWA ou Empacotamento Capacitor)
                </p>
                <p className="text-xs text-[#242424]/80 leading-relaxed">
                  No Chrome para Android, utilize a opção <strong>Instalar aplicativo</strong> no menu do navegador. O empacotamento nativo Android via Capacitor (<code className="font-mono text-[11px]">br.com.modtrax.chacaraconecta</code>) também está pronto para geração de APK/AAB.
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="px-5 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] transition-colors min-h-[44px]"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

// ============================================================================
// 2B. AVISO DE ATUALIZAÇÃO DO SERVICE WORKER / PWA (CICLO C20)
// ============================================================================
export const PWAUpdatePrompt: React.FC = () => {
  const { needRefresh, updateServiceWorker, dismissUpdate } = usePWAUpdate();
  if (!needRefresh) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-20 lg:bottom-6 right-4 left-4 sm:left-auto sm:max-w-sm z-50 rounded-2xl bg-[#143D30] text-[#F5F2E9] border border-[#C8AD77]/50 shadow-xl p-4 flex items-start gap-3"
    >
      <div className="w-9 h-9 rounded-xl bg-white/10 text-[#C8AD77] flex items-center justify-center shrink-0">
        <RefreshCw className="w-4 h-4" />
      </div>
      <div className="flex-1 min-w-0 space-y-2">
        <div className="text-xs font-semibold text-[#F5F2E9]">
          Nova versão do Chácara Conecta disponível
        </div>
        <p className="text-[11px] text-[#F5F2E9]/80 leading-relaxed">
          Atualize agora para carregar as melhorias mais recentes de experiência e desempenho.
        </p>
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={() => void updateServiceWorker()}
            className="px-3.5 py-1.5 rounded-lg bg-[#C8AD77] hover:bg-[#d5bc89] text-[#143D30] text-xs font-semibold cursor-pointer"
          >
            Atualizar agora
          </button>
          <button
            type="button"
            onClick={dismissUpdate}
            className="px-2.5 py-1.5 rounded-lg text-[#F5F2E9]/75 hover:text-white text-xs cursor-pointer"
          >
            Depois
          </button>
        </div>
      </div>
    </div>
  );
};

// ============================================================================
// 2C. CARD DE EXPERIÊNCIA MOBILE / PWA NO PERFIL DO MORADOR (CICLO C20)
// ============================================================================
export const MobileDistributionCard: React.FC = () => {
  const { isInstalled, isCapacitorNative, platformLabel } = usePWAInstall();
  const isOnline = useOnlineStatus();
  const { checkingUpdate, checkForUpdates } = usePWAUpdate();
  const [updateFeedback, setUpdateFeedback] = useState<string | null>(null);

  const handleCheckUpdate = async () => {
    setUpdateFeedback(null);
    const result = await checkForUpdates();
    if (result === 'updated') {
      setUpdateFeedback('Nova atualização encontrada! Use o botão "Atualizar agora".');
    } else if (result === 'current') {
      setUpdateFeedback(`Você já está na versão mais recente (v${APP_VERSION}).`);
    } else {
      setUpdateFeedback('Verificação automática indisponível neste navegador.');
    }
  };

  return (
    <section className="rounded-3xl bg-white border border-[#143D30]/12 p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#143D30] text-[#C8AD77] flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
              Aplicativo Mobile & Experiência PWA
            </h3>
            <p className="text-xs text-[#242424]/70 mt-0.5">
              Instale o Chácara Conecta na tela inicial do seu celular para acesso rápido, atalhos diretos e navegação fluida em tela cheia.
            </p>
          </div>
        </div>
        <PWAInstallButton />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="rounded-2xl bg-[#FAF8F2] border border-[#143D30]/10 p-3.5 space-y-1">
          <div className="text-[11px] text-[#242424]/60">Modo de acesso</div>
          <div className="font-semibold text-[#143D30]">{platformLabel}</div>
        </div>
        <div className="rounded-2xl bg-[#FAF8F2] border border-[#143D30]/10 p-3.5 space-y-1">
          <div className="text-[11px] text-[#242424]/60">Conexão atual</div>
          <div className="font-semibold text-[#143D30] inline-flex items-center gap-1.5">
            {isOnline ? (
              <>
                <Wifi className="w-3.5 h-3.5 text-emerald-700" />
                <span>Online e sincronizado</span>
              </>
            ) : (
              <>
                <WifiOff className="w-3.5 h-3.5 text-amber-700" />
                <span>Offline (cache local)</span>
              </>
            )}
          </div>
        </div>
        <div className="rounded-2xl bg-[#FAF8F2] border border-[#143D30]/10 p-3.5 space-y-1">
          <div className="text-[11px] text-[#242424]/60">Versão instalada</div>
          <div className="font-semibold text-[#143D30] font-mono">
            v{APP_VERSION} · {APP_CYCLE}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="text-xs text-[#242424]/70 inline-flex items-center gap-1.5">
          {(isInstalled || isCapacitorNative) && (
            <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
          )}
          <span>
            {isInstalled || isCapacitorNative
              ? 'Aplicativo configurado em modo tela cheia com atalhos rápidos.'
              : 'Dica: após instalar, segure o ícone na tela inicial para abrir o Chácara Pass ou Guia Comercial direto.'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => void handleCheckUpdate()}
          disabled={checkingUpdate}
          className="px-3.5 py-2 rounded-xl bg-[#F5F2E9] hover:bg-[#ECE7DA] text-[#143D30] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#39775B] ${checkingUpdate ? 'animate-spin' : ''}`} />
          <span>{checkingUpdate ? 'Verificando...' : 'Verificar atualização'}</span>
        </button>
      </div>

      {updateFeedback && (
        <div className="rounded-xl bg-[#143D30]/[0.06] border border-[#143D30]/15 px-3.5 py-2 text-xs text-[#143D30]">
          {updateFeedback}
        </div>
      )}
    </section>
  );
};

// ============================================================================
// 3. OFFLINE CONNECTIVITY INDICATOR
// ============================================================================
export const OfflineBanner: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="bg-amber-900 text-[#F5F2E9] px-4 py-2 text-xs font-medium flex items-center justify-center gap-2"
    >
      <WifiOff className="w-3.5 h-3.5 text-[#C8AD77] shrink-0" />
      <span>Modo Offline ativo — Exibindo conteúdo em cache. Check-ins no Chácara Pass, votos e sorteios exigem conexão com a internet.</span>
    </div>
  );
};

// ============================================================================
// 4. DEMO DATA IDENTIFICATION BANNER (Regra Seção 26 e 27)
// ============================================================================
export const DemoDataNotice: React.FC<{ tenantName: string; compact?: boolean }> = ({
  tenantName,
  compact = false,
}) => {
  return (
    <div className="rounded-xl bg-[#143D30]/[0.06] border border-[#143D30]/15 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#143D30]">
      <div className="flex items-center gap-2">
        <Info className="w-4 h-4 text-[#39775B] shrink-0" />
        <span>
          <strong>Ciclo {APP_CYCLE} · Dados Demonstrativos Identificados:</strong> Visualização arquitetural para o tenant{' '}
          <span className="font-semibold">{tenantName}</span>. Nenhum dado pessoal real é exposto.
        </span>
      </div>
      {!compact && (
        <span className="font-mono text-[11px] text-[#143D30]/75 tabular-nums">
          Zero-Trust Rules · LGPD Active
        </span>
      )}
    </div>
  );
};

// ============================================================================
// 5. QR CODE DETERMINISTIC SVG GENERATOR (Para Chácara TV 16:9)
// ============================================================================
export const QrCodeGraphic: React.FC<{ value: string; size?: number }> = ({
  value,
  size = 96,
}) => {
  // Gera uma matriz visual 9x9 determinística a partir da URL para exibição no player 16:9
  const grid = 9;
  const cells: boolean[][] = [];
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < grid; r++) {
    const row: boolean[] = [];
    for (let c = 0; c < grid; c++) {
      const isFinderCorner =
        (r < 3 && c < 3) || (r < 3 && c >= grid - 3) || (r >= grid - 3 && c < 3);
      if (isFinderCorner) {
        row.push(true);
      } else {
        const bit = ((hash >>> ((r * grid + c) % 24)) & 1) === 1 || (r + c) % 3 === 0;
        row.push(bit);
      }
    }
    cells.push(row);
  }

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 110 110"
      className="rounded-xl bg-white p-2 shadow-sm shrink-0"
      role="img"
      aria-label={`QR Code para ${value}`}
    >
      <rect width="110" height="110" rx="8" fill="#FFFFFF" />
      {cells.map((row, rIdx) =>
        row.map((filled, cIdx) =>
          filled ? (
            <rect
              key={`${rIdx}-${cIdx}`}
              x={10 + cIdx * 10}
              y={10 + rIdx * 10}
              width="8.5"
              height="8.5"
              rx="1.5"
              fill="#143D30"
            />
          ) : null,
        ),
      )}
    </svg>
  );
};

// ============================================================================
// 6. ASSINATURA OBRIGATÓRIA MODTRAX (Regra Seção 5)
// ============================================================================
export const ModtraxFooter: React.FC<{ dark?: boolean; className?: string }> = ({
  dark = false,
  className = '',
}) => {
  return (
    <footer
      className={`border-t py-4 px-6 text-xs flex flex-wrap items-center justify-between gap-3 ${
        dark
          ? 'border-white/10 bg-[#0D2920] text-[#F5F2E9]/70'
          : 'border-[#143D30]/10 bg-[#ECE7DA]/60 text-[#242424]/70'
      } ${className}`}
    >
      <div className="flex items-center gap-2">
        <ShieldCheck className="w-3.5 h-3.5 text-[#39775B]" />
        <span>Chácara Conecta · Arquitetura Multi-Tenant & LGPD</span>
      </div>
      <div className="font-medium tracking-tight tabular-nums">
        Desenvolvido por {APP_DEVELOPER} | Versão {APP_VERSION}
      </div>
    </footer>
  );
};

// ============================================================================
// 7. REACT ERROR BOUNDARY (Para capturar FirestoreErrorInfo estruturado)
// ============================================================================
interface ErrorBoundaryState {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<{ children: ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: ReactNode }) {
    super(props);
    this.state = { hasError: false, errorMessage: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      errorMessage: error.message || 'Erro inesperado na aplicação.',
    };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('Chácara Conecta ErrorBoundary:', error, errorInfo);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F5F2E9] text-[#242424] flex items-center justify-center p-6">
          <div className="max-w-lg w-full rounded-2xl bg-white border border-red-200 p-6 shadow-sm">
            <div className="flex items-center gap-3 text-red-800 mb-3">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h2 className="font-editorial text-lg font-semibold">
                Alerta de Segurança ou Permissão Detectado
              </h2>
            </div>
            <p className="text-xs text-[#242424]/80 mb-4 leading-relaxed">
              A operação foi interrompida pelas regras de proteção Zero-Trust ou por falha de comunicação:
            </p>
            <pre className="rounded-xl bg-[#F5F2E9] p-3 text-[11px] font-mono overflow-x-auto text-[#242424] mb-4">
              {this.state.errorMessage}
            </pre>
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-[#242424]/60">
                Desenvolvido por {APP_DEVELOPER} | Versão {APP_VERSION}
              </span>
              <button
                type="button"
                onClick={() => this.setState({ hasError: false, errorMessage: '' })}
                className="px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240]"
              >
                Retomar Aplicação
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

// ============================================================================
// 8. PADRONIZAÇÃO VISUAL DE MEDIDAS DE IMAGENS (GUIAS AO LADO DO ENVIO)
// ============================================================================
export interface ImageUploadSpec {
  id: string;
  label: string;
  dimensions: string;
  aspectRatio: string;
  formats: string;
  maxSize: string;
  tip?: string;
}

export const IMAGE_UPLOAD_SPECS = {
  personalPhoto: {
    id: 'personalPhoto',
    label: 'Foto do Personal Trainer',
    dimensions: '600 × 600 px',
    aspectRatio: '1:1 (quadrada)',
    formats: 'JPG, PNG ou WebP',
    maxSize: 'até 12 MB',
    tip: 'Rosto centralizado e boa iluminação; recortada em miniatura quadrada.',
  },
  petPhoto: {
    id: 'petPhoto',
    label: 'Foto do Pet',
    dimensions: '800 × 600 px',
    aspectRatio: '4:3 (horizontal)',
    formats: 'JPG, PNG ou WebP',
    maxSize: 'até 5 MB',
    tip: 'Prefira foto nítida na horizontal mostrando o pet inteiro.',
  },
  gymEquipment: {
    id: 'gymEquipment',
    label: 'Foto do Equipamento',
    dimensions: '960 × 720 px',
    aspectRatio: '4:3 (horizontal)',
    formats: 'JPG, PNG ou WebP',
    maxSize: 'até 12 MB',
    tip: 'Enquadre o equipamento completo na horizontal para melhor visualização.',
  },
  eventCover: {
    id: 'eventCover',
    label: 'Capa do Evento',
    dimensions: '1200 × 675 px',
    aspectRatio: '16:9 (horizontal)',
    formats: 'JPG, PNG ou WebP',
    maxSize: 'Envio de até 15 MB (otimizado automaticamente), preset ou URL',
    tip: 'Formato widescreen ideal para cards do app e telas Chácara TV 16:9.',
  },
  chacaraPassStamp: {
    id: 'chacaraPassStamp',
    label: 'Carimbo do Chácara Pass',
    dimensions: '512 × 512 px',
    aspectRatio: '1:1 (quadrada)',
    formats: 'PNG transparente, JPG ou WebP',
    maxSize: 'até 5 MB',
    tip: 'Arte centralizada; fica ainda melhor em PNG com fundo transparente.',
  },
  chacaraPassReward: {
    id: 'chacaraPassReward',
    label: 'Imagem da Recompensa',
    dimensions: '600 × 600 px',
    aspectRatio: '1:1 (quadrada)',
    formats: 'PNG, JPG ou WebP',
    maxSize: 'até 5 MB',
    tip: 'Foto ou arte quadrada do brinde/recompensa em boa iluminação.',
  },
  sponsorLogo: {
    id: 'sponsorLogo',
    label: 'Logotipo do Patrocinador',
    dimensions: '400 × 400 px',
    aspectRatio: '1:1 (ou 2:1 horizontal)',
    formats: 'PNG transparente, JPG, WebP ou SVG',
    maxSize: 'até 15 MB (otimizado automaticamente)',
    tip: 'Use fundo transparente ou branco sem margens excessivas.',
  },
  sponsorPromoBanner: {
    id: 'sponsorPromoBanner',
    label: 'Arte/Banner Promocional',
    dimensions: '1200 × 675 px',
    aspectRatio: '16:9 (horizontal)',
    formats: 'JPG, PNG ou WebP',
    maxSize: 'até 15 MB (otimizado automaticamente)',
    tip: 'Exibido em destaque no app e no player Chácara TV 16:9.',
  },
  commercialGuideLogo: {
    id: 'commercialGuideLogo',
    label: 'Logotipo ou Fachada',
    dimensions: '400 × 400 px',
    aspectRatio: '1:1 (quadrada)',
    formats: 'PNG, JPG ou WebP',
    maxSize: 'até 5 MB',
    tip: 'Imagem quadrada garante alinhamento uniforme nos cards do Guia Comercial.',
  },
  memoryAlbumCover: {
    id: 'memoryAlbumCover',
    label: 'Capa do Álbum',
    dimensions: '1200 × 800 px',
    aspectRatio: '3:2 (horizontal)',
    formats: 'JPG, PNG ou WebP',
    maxSize: 'até 8 MB',
    tip: 'Foto horizontal em boa resolução para destaque do álbum.',
  },
  memoryPhoto: {
    id: 'memoryPhoto',
    label: 'Foto do Mural de Memórias',
    dimensions: '1200 × 900 px',
    aspectRatio: '4:3 (horizontal)',
    formats: 'JPG, PNG ou WebP',
    maxSize: 'até 8 MB',
    tip: 'Evite capturas de tela com bordas pretas; otimizada automaticamente no envio.',
  },
  gastronomyCover: {
    id: 'gastronomyCover',
    label: 'Capa de Food Truck / Parceiro',
    dimensions: '1200 × 675 px',
    aspectRatio: '16:9 (horizontal)',
    formats: 'JPG, PNG ou WebP',
    maxSize: 'URL HTTPS',
    tip: 'Foto horizontal nítida do food truck ou dos pratos servidos.',
  },
} as const satisfies Record<string, ImageUploadSpec>;

export type ImageUploadSpecKey = keyof typeof IMAGE_UPLOAD_SPECS;

interface ImageUploadSpecBadgeProps {
  specKey: ImageUploadSpecKey;
  compact?: boolean;
  className?: string;
}

export const ImageUploadSpecBadge: React.FC<ImageUploadSpecBadgeProps> = ({
  specKey,
  compact = false,
  className = '',
}) => {
  const spec = IMAGE_UPLOAD_SPECS[specKey];
  return (
    <div
      data-image-spec={spec.id}
      className={`rounded-lg bg-[#F5F2E9] border border-[#143D30]/15 px-3 py-2 text-[11px] text-[#143D30] leading-snug ${className}`}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
        <span className="inline-flex items-center gap-1 font-bold text-[#143D30]">
          <Maximize2 className="w-3 h-3 text-[#39775B] shrink-0" />
          <span>Medida recomendada:</span>
        </span>
        <span className="font-mono font-bold text-[#143D30] tabular-nums">{spec.dimensions}</span>
        <span className="text-[#143D30]/75">· {spec.aspectRatio}</span>
        <span className="text-[#143D30]/70">
          · {spec.formats} ({spec.maxSize})
        </span>
      </div>
      {!compact && spec.tip && (
        <p className="text-[11px] text-[#143D30]/70 mt-0.5">{spec.tip}</p>
      )}
    </div>
  );
};

