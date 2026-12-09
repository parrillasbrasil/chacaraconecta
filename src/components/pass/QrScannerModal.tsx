/**
 * CHÁCARA CONECTA — SCANNER DE QR CODE NO APP (CICLO C09)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Compatível com Android, iOS Safari/PWA e Desktop:
 * - Usa BarcodeDetector nativo quando disponível e fallback universal com jsQR em Canvas
 * - Trata permissão negada de câmera, câmera indisponível e modo offline sem falhar
 * - Oferece entrada alternativa por link/código do QR caso a câmera não esteja disponível
 * - Encerra todas as tracks de câmera imediatamente ao fechar ou ler um QR válido
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  CameraOff,
  Link2,
  Loader2,
  QrCode,
  WifiOff,
  X,
} from 'lucide-react';
import { ParsedPassQrPayload, parseChacaraPassQrPayload } from '../../domain/models';

interface QrScannerModalProps {
  onDetected: (payload: ParsedPassQrPayload) => void;
  onClose: () => void;
  busy?: boolean;
}

type CameraStatus = 'starting' | 'active' | 'denied' | 'unavailable';

export const QrScannerModal: React.FC<QrScannerModalProps> = ({
  onDetected,
  onClose,
  busy = false,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const detectedRef = useRef(false);

  const [cameraStatus, setCameraStatus] = useState<CameraStatus>('starting');
  const [cameraError, setCameraError] = useState<string>('');
  const [manualInput, setManualInput] = useState('');
  const [manualError, setManualError] = useState('');
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  const stopCamera = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  }, []);

  const handleRawCode = useCallback(
    (rawValue: string) => {
      if (detectedRef.current) return;
      const parsed = parseChacaraPassQrPayload(rawValue);
      if (!parsed) {
        setManualError(
          'QR Code não reconhecido como um código oficial de check-in do Chácara Pass.',
        );
        return;
      }
      detectedRef.current = true;
      stopCamera();
      onDetected(parsed);
    },
    [onDetected, stopCamera],
  );

  useEffect(() => {
    let cancelled = false;

    const startScanner = async () => {
      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices ||
        typeof navigator.mediaDevices.getUserMedia !== 'function'
      ) {
        setCameraStatus('unavailable');
        setCameraError(
          'A câmera não está acessível neste navegador ou ambiente. Você pode apontar a câmera nativa do celular ou colar o link oficial do check-in abaixo.',
        );
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        const video = videoRef.current;
        if (!video) return;
        video.srcObject = stream;
        video.setAttribute('playsinline', 'true');
        await video.play();
        setCameraStatus('active');

        const NativeDetector = (
          window as unknown as {
            BarcodeDetector?: new (opts: { formats: string[] }) => {
              detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
            };
          }
        ).BarcodeDetector;
        const detector = NativeDetector ? new NativeDetector({ formats: ['qr_code'] }) : null;

        let lastScanMs = 0;

        const scanFrame = (now: number) => {
          if (cancelled || detectedRef.current) return;
          if (now - lastScanMs >= 160 && video.readyState >= 2) {
            lastScanMs = now;
            if (detector) {
              void detector
                .detect(video)
                .then((codes) => {
                  const first = codes.find((c) => c.rawValue)?.rawValue;
                  if (first) handleRawCode(first);
                })
                .catch(() => {
                  // Fallback contínuo
                });
            } else {
              const canvas = canvasRef.current;
              if (canvas && video.videoWidth > 0 && video.videoHeight > 0) {
                canvas.width = video.videoWidth;
                canvas.height = video.videoHeight;
                const ctx = canvas.getContext('2d', { willReadFrequently: true });
                if (ctx) {
                  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
                  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
                  const decoded = jsQR(imageData.data, imageData.width, imageData.height, {
                    inversionAttempts: 'dontInvert',
                  });
                  if (decoded?.data) {
                    handleRawCode(decoded.data);
                    return;
                  }
                }
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };

        rafRef.current = requestAnimationFrame(scanFrame);
      } catch (err) {
        if (cancelled) return;
        const name = err instanceof DOMException ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setCameraStatus('denied');
          setCameraError(
            'Permissão de câmera negada. Libere o acesso à câmera nas configurações do navegador ou use a câmera nativa do seu celular diretamente no QR Code do evento.',
          );
        } else {
          setCameraStatus('unavailable');
          setCameraError(
            'Não foi possível iniciar a câmera neste dispositivo. Você também pode ler o QR Code com a câmera nativa do celular ou colar o link oficial abaixo.',
          );
        }
      }
    };

    void startScanner();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [handleRawCode, stopCamera]);

  const handleManualSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setManualError('');
    const parsed = parseChacaraPassQrPayload(manualInput);
    if (!parsed) {
      setManualError(
        'Link ou código de check-in inválido. Escaneie o QR Code oficial disponibilizado no local do evento.',
      );
      return;
    }
    stopCamera();
    onDetected(parsed);
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Escanear QR Code do Chácara Pass"
    >
      <div className="bg-[#FAF8F2] rounded-3xl max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-[#143D30]/20">
        <div className="bg-[#143D30] text-[#F5F2E9] px-5 py-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-[#C8AD77]/20 text-[#C8AD77] flex items-center justify-center shrink-0">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <h2 className="font-editorial text-lg font-semibold leading-tight">
                Escanear QR Code do Evento
              </h2>
              <p className="text-[11px] text-[#C8AD77]">
                Chácara Pass Digital · Validação Oficial Online
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              onClose();
            }}
            className="min-w-[44px] min-h-[44px] rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20 cursor-pointer"
            aria-label="Fechar scanner"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {isOffline && (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 text-red-900 flex items-start gap-2.5">
              <WifiOff className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              <span>
                <strong>Sem conexão com a internet:</strong> o check-in exige validação online no servidor e não pode ser confirmado offline. Conecte-se antes de escanear.
              </span>
            </div>
          )}

          {/* Visor da Câmera */}
          <div className="relative rounded-2xl overflow-hidden bg-[#0D2920] aspect-square max-h-[340px] w-full flex items-center justify-center border-2 border-[#143D30]/20">
            <video
              ref={videoRef}
              muted
              playsInline
              className={`w-full h-full object-cover ${cameraStatus === 'active' ? 'block' : 'hidden'}`}
            />
            <canvas ref={canvasRef} className="hidden" />

            {cameraStatus === 'active' && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center p-6">
                <div className="w-52 h-52 rounded-2xl border-2 border-[#C8AD77] shadow-[0_0_0_9999px_rgba(13,41,32,0.45)]" />
                <span className="mt-4 px-3 py-1 rounded-lg bg-[#143D30]/90 text-[#F5F2E9] text-[11px] font-medium">
                  Centralize o QR Code oficial do evento
                </span>
              </div>
            )}

            {cameraStatus === 'starting' && (
              <div className="text-center text-[#F5F2E9] p-6 space-y-2">
                <Loader2 className="w-7 h-7 animate-spin text-[#C8AD77] mx-auto" />
                <p className="font-medium">Iniciando câmera...</p>
                <p className="text-[11px] text-[#F5F2E9]/70">
                  Autorize o acesso à câmera quando solicitado pelo celular.
                </p>
              </div>
            )}

            {(cameraStatus === 'denied' || cameraStatus === 'unavailable') && (
              <div className="text-center text-[#F5F2E9] p-6 space-y-3 max-w-sm">
                <CameraOff className="w-9 h-9 text-[#C8AD77] mx-auto" />
                <p className="font-editorial text-base font-semibold">
                  {cameraStatus === 'denied'
                    ? 'Permissão de câmera bloqueada'
                    : 'Câmera indisponível neste navegador'}
                </p>
                <p className="text-[11px] text-[#F5F2E9]/80 leading-relaxed">
                  {cameraError}
                </p>
              </div>
            )}

            {busy && (
              <div className="absolute inset-0 bg-[#143D30]/85 flex flex-col items-center justify-center text-[#F5F2E9] gap-2.5">
                <Loader2 className="w-7 h-7 animate-spin text-[#C8AD77]" />
                <span className="font-semibold">Validando check-in no servidor...</span>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 text-[11px] text-[#242424]/70">
            <Camera className="w-3.5 h-3.5 text-[#39775B] shrink-0" />
            <span>
              Dica: você também pode apontar a <strong>câmera nativa do seu celular</strong> para o QR Code no evento — ela abrirá o check-in diretamente no Chácara Conecta.
            </span>
          </div>

          {/* Entrada manual de link oficial (útil em desktop ou quando câmera não disponível) */}
          <form
            onSubmit={handleManualSubmit}
            className="rounded-2xl bg-white border border-[#143D30]/12 p-4 space-y-2.5"
          >
            <label className="flex items-center gap-1.5 font-semibold text-[#143D30]">
              <Link2 className="w-3.5 h-3.5 text-[#39775B]" />
              <span>Alternativa: colar link oficial de check-in</span>
            </label>
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={manualInput}
                onChange={(e) => {
                  setManualInput(e.target.value);
                  setManualError('');
                }}
                placeholder="https://.../checkin?t=...&e=...&k=..."
                className="flex-1 min-h-[44px] rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2 font-mono text-[11px] text-[#242424]"
              />
              <button
                type="submit"
                disabled={busy || isOffline || !manualInput.trim()}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] disabled:opacity-45 cursor-pointer shrink-0"
              >
                Validar
              </button>
            </div>
            {manualError && (
              <div className="text-[11px] text-red-700 flex items-start gap-1.5">
                <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{manualError}</span>
              </div>
            )}
          </form>
        </div>
      </div>
    </div>
  );
};
