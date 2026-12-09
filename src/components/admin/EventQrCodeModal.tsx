/**
 * CHÁCARA CONECTA — GESTÃO DE QR CODE E CHECK-IN DO EVENTO (CICLO C09)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Permite ao Gestor Geral:
 * - Visualizar QR Code exclusivo do evento (sem PII de moradores)
 * - Exportar PNG de alta resolução (cartaz pronto para impressão/totem)
 * - Exportar SVG vetorial para gráfica/impressão
 * - Imprimir cartaz diretamente (compatível com iFrame, sem window.open)
 * - Compartilhar link oficial de check-in
 * - Ativar/desativar check-in e configurar janela de validação (início/término)
 * - Preparar modo estático ou dinâmico opcional (qrMode)
 * - Revogar ou regenerar token em caso de compartilhamento indevido
 * - Consultar lista de participantes, incluir manualmente ou corrigir com justificativa e auditoria
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import QRCode from 'qrcode';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  FileCode2,
  Loader2,
  Lock,
  Printer,
  QrCode,
  RefreshCw,
  RotateCcw,
  Share2,
  ShieldAlert,
  ShieldCheck,
  ToggleLeft,
  ToggleRight,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';
import {
  ApprovalStatus,
  buildChacaraPassQrUrl,
  canManageChacaraPass,
  CommunityEvent,
  EventPassQrConfig,
  PASS_CHECKIN_SOURCE_LABELS,
  PassCheckin,
  PassQrMode,
} from '../../domain/models';
import {
  addManualPassCheckinInFirestore,
  ensureEventPassQrConfigInFirestore,
  generateSecurePassToken,
  listAllTenantPassCheckinsFromFirestore,
  updateEventPassQrConfigInFirestore,
  updatePassCheckinStatusInFirestore,
} from '../../services/chacaraPassService';
import { DEMO_PASS_CHECKINS } from '../../data/demoData';
import { isDemoDataEnabled } from '../../services/firebaseConfig';
import { useTenant } from '../../context/TenantContext';
import { ResilientImage } from '../ui/DesignSystem';

interface EventQrCodeModalProps {
  event: CommunityEvent;
  onClose: () => void;
  onConfigUpdated?: () => void;
}

function isoToLocalDateTimeInput(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(dt.getHours())}:${pad(dt.getMinutes())}`;
}

function localDateTimeInputToIso(value: string): string {
  if (!value) return new Date().toISOString();
  const dt = new Date(value);
  if (Number.isNaN(dt.getTime())) return new Date().toISOString();
  return dt.toISOString();
}

function formatDateTimeBr(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export const EventQrCodeModal: React.FC<EventQrCodeModalProps> = ({
  event,
  onClose,
  onConfigUpdated,
}) => {
  const {
    activeTenant,
    activeRole,
    firebaseUser,
    residentDirectory,
    refreshEvents,
  } = useTenant();

  const canManage = canManageChacaraPass(activeRole);
  const isLiveSession = Boolean(firebaseUser && firebaseUser.emailVerified && !event.isDemoData);
  const actorName = firebaseUser?.displayName || 'Gestor Geral';

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [config, setConfig] = useState<EventPassQrConfig | null>(null);
  const [checkins, setCheckins] = useState<PassCheckin[]>([]);
  const [qrPreviewDataUrl, setQrPreviewDataUrl] = useState<string>('');
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  // Campos de janela e segurança
  const [windowStartInput, setWindowStartInput] = useState('');
  const [windowEndInput, setWindowEndInput] = useState('');
  const [qrMode, setQrMode] = useState<PassQrMode>('static');
  const [rotationSeconds, setRotationSeconds] = useState(60);

  // Confirmação inline de regeneração/revogação (sem window.confirm)
  const [confirmRegenerate, setConfirmRegenerate] = useState(false);
  const [regenerateReason, setRegenerateReason] = useState('');

  // Ajuste manual de check-in com justificativa e auditoria
  const [activePanel, setActivePanel] = useState<'qr' | 'participants'>('qr');
  const [manualUserId, setManualUserId] = useState('');
  const [manualReason, setManualReason] = useState('');
  const [adjustingCheckin, setAdjustingCheckin] = useState<PassCheckin | null>(null);
  const [adjustReason, setAdjustReason] = useState('');

  const approvedResidents = useMemo(
    () =>
      residentDirectory.filter(
        (r) => r.membership.status === ApprovalStatus.APPROVED,
      ),
    [residentDirectory],
  );

  const loadModalData = useCallback(async () => {
    setLoading(true);
    setFeedback(null);
    try {
      if (isLiveSession) {
        const [qrCfg, allCheckins] = await Promise.all([
          ensureEventPassQrConfigInFirestore({
            tenantId: activeTenant.tenantId,
            event,
            actorDisplayName: actorName,
          }),
          listAllTenantPassCheckinsFromFirestore(activeTenant.tenantId),
        ]);
        setConfig(qrCfg);
        setWindowStartInput(isoToLocalDateTimeInput(qrCfg.windowStartIso));
        setWindowEndInput(isoToLocalDateTimeInput(qrCfg.windowEndIso));
        setQrMode(qrCfg.qrMode);
        setRotationSeconds(qrCfg.rotationIntervalSeconds || 60);
        setCheckins(allCheckins.filter((c) => c.eventId === event.eventId));
      } else {
        const startIso = `${event.startDate}T08:00:00.000Z`;
        const endIso = `${event.endDate}T23:59:00.000Z`;
        const demoCfg: EventPassQrConfig = {
          configId: 'qr',
          tenantId: activeTenant.tenantId,
          eventId: event.eventId,
          activeToken: generateSecurePassToken(),
          tokenVersion: 1,
          checkinEnabled: Boolean(event.passCheckinEnabled ?? true),
          revoked: false,
          windowStartIso: startIso,
          windowEndIso: endIso,
          qrMode: 'static',
          rotationIntervalSeconds: 0,
          updatedBy: 'demo-admin',
          updatedAtIso: new Date().toISOString(),
          isDemoData: true,
        };
        setConfig(demoCfg);
        setWindowStartInput(isoToLocalDateTimeInput(startIso));
        setWindowEndInput(isoToLocalDateTimeInput(endIso));
        setQrMode('static');
        setRotationSeconds(60);
        setCheckins(
          isDemoDataEnabled() ? DEMO_PASS_CHECKINS.filter((c) => c.eventId === event.eventId) : [],
        );
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível carregar o QR Code do evento.',
      });
    } finally {
      setLoading(false);
    }
  }, [activeTenant.tenantId, actorName, event, isLiveSession]);

  useEffect(() => {
    void loadModalData();
  }, [loadModalData]);

  const qrUrl = useMemo(() => {
    if (!config) return '';
    const origin =
      typeof window !== 'undefined' && window.location?.origin
        ? window.location.origin
        : 'https://chacaraconecta.app';
    return buildChacaraPassQrUrl(origin, {
      tenantId: activeTenant.tenantId,
      eventId: event.eventId,
      token: config.activeToken,
      tokenVersion: config.tokenVersion,
    });
  }, [activeTenant.tenantId, config, event.eventId]);

  useEffect(() => {
    if (!qrUrl) return;
    let active = true;
    void QRCode.toDataURL(qrUrl, {
      width: 640,
      margin: 2,
      errorCorrectionLevel: 'H',
      color: {
        dark: '#143D30',
        light: '#FAF8F2',
      },
    })
      .then((url) => {
        if (active) setQrPreviewDataUrl(url);
      })
      .catch(() => {
        if (active) setQrPreviewDataUrl('');
      });
    return () => {
      active = false;
    };
  }, [qrUrl]);

  const handleDownloadHighResPng = async () => {
    if (!qrUrl || !config) return;
    try {
      const qrDataUrl = await QRCode.toDataURL(qrUrl, {
        width: 1400,
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#143D30', light: '#FFFFFF' },
      });
      const canvas = document.createElement('canvas');
      canvas.width = 1800;
      canvas.height = 2400;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      // Fundo editorial de cartaz pronto para impressão
      ctx.fillStyle = '#F5F2E9';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Moldura verde floresta + filete dourado
      ctx.fillStyle = '#143D30';
      ctx.fillRect(0, 0, canvas.width, 380);
      ctx.fillStyle = '#C8AD77';
      ctx.fillRect(0, 380, canvas.width, 14);

      // Cabeçalho
      ctx.fillStyle = '#C8AD77';
      ctx.font = '600 42px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        `${activeTenant.name.toUpperCase()} · CHÁCARA PASS ${event.passEditionYear || 2027}`,
        canvas.width / 2,
        130,
      );
      ctx.fillStyle = '#F5F2E9';
      ctx.font = '700 68px Georgia, serif';
      ctx.fillText(event.title.slice(0, 36), canvas.width / 2, 240);
      ctx.fillStyle = '#F5F2E9';
      ctx.font = '500 36px sans-serif';
      ctx.fillText(`${event.startDate} · ${event.timeRange}`, canvas.width / 2, 320);

      // Caixa branca do QR Code
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(200, 480, 1400, 1400);
      ctx.strokeStyle = '#143D30';
      ctx.lineWidth = 6;
      ctx.strokeRect(200, 480, 1400, 1400);

      const qrImg = new Image();
      qrImg.onload = () => {
        ctx.drawImage(qrImg, 250, 530, 1300, 1300);

        // Instruções de check-in
        ctx.fillStyle = '#143D30';
        ctx.font = '700 54px Georgia, serif';
        ctx.fillText('Escaneie para garantir seu carimbo!', canvas.width / 2, 2005);

        ctx.fillStyle = '#242424';
        ctx.font = '400 34px sans-serif';
        ctx.fillText(
          'Aponte a câmera do celular ou use o scanner no Chácara Conecta.',
          canvas.width / 2,
          2080,
        );
        ctx.fillStyle = '#39775B';
        ctx.font = '600 30px monospace';
        ctx.fillText(
          `Versão QR v${config.tokenVersion} · Uso exclusivo no local do evento · Sem dados pessoais`,
          canvas.width / 2,
          2175,
        );
        ctx.fillStyle = '#6B6B6B';
        ctx.font = '500 26px sans-serif';
        ctx.fillText('Chácara Conecta · Desenvolvido por MODTRAX', canvas.width / 2, 2310);

        const pngUrl = canvas.toDataURL('image/png');
        const link = document.createElement('a');
        link.href = pngUrl;
        link.download = `chacara-pass-qr-${event.eventId}-v${config.tokenVersion}.png`;
        link.click();
        setFeedback({
          type: 'success',
          message: 'Cartaz PNG de alta resolução (1800×2400px) baixado com sucesso.',
        });
      };
      qrImg.src = qrDataUrl;
    } catch {
      setFeedback({ type: 'error', message: 'Erro ao gerar arquivo PNG de alta resolução.' });
    }
  };

  const handleDownloadSvg = async () => {
    if (!qrUrl || !config) return;
    try {
      const svgString = await QRCode.toString(qrUrl, {
        type: 'svg',
        margin: 2,
        errorCorrectionLevel: 'H',
        color: { dark: '#143D30', light: '#FFFFFF' },
      });
      const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = `chacara-pass-qr-${event.eventId}-v${config.tokenVersion}.svg`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
      setFeedback({
        type: 'success',
        message: 'Arquivo vetorial SVG para gráfica baixado com sucesso.',
      });
    } catch {
      setFeedback({ type: 'error', message: 'Erro ao exportar arquivo SVG.' });
    }
  };

  const handlePrint = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  const handleShareOrCopy = async () => {
    if (!qrUrl) return;
    const shareText = `Check-in oficial Chácara Pass — ${event.title} (${activeTenant.name}): ${qrUrl}`;
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `QR Check-in · ${event.title}`,
          text: `Check-in oficial do Chácara Pass para ${event.title}`,
          url: qrUrl,
        });
        setFeedback({ type: 'success', message: 'Link de check-in compartilhado.' });
        return;
      } catch {
        // Fallback para cópia
      }
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(shareText);
      setFeedback({
        type: 'success',
        message: 'Link oficial de check-in copiado para a área de transferência.',
      });
    }
  };

  const handleSaveSettings = async (overrides?: {
    checkinEnabled?: boolean;
    revoked?: boolean;
    regenerateToken?: boolean;
    auditAction: 'qr_toggled' | 'window_updated' | 'qr_revoked' | 'qr_regenerated';
    auditReason: string;
  }) => {
    if (!config || !canManage) return;
    setSaving(true);
    setFeedback(null);
    const nextEnabled = overrides?.checkinEnabled ?? config.checkinEnabled;
    const nextRevoked = overrides?.revoked ?? config.revoked;
    const nextStartIso = localDateTimeInputToIso(windowStartInput);
    const nextEndIso = localDateTimeInputToIso(windowEndInput);
    const nextRotation = qrMode === 'dynamic_totp' ? Math.max(15, rotationSeconds) : 0;

    try {
      if (isLiveSession) {
        const updated = await updateEventPassQrConfigInFirestore({
          tenantId: activeTenant.tenantId,
          eventId: event.eventId,
          current: config,
          checkinEnabled: nextEnabled,
          revoked: nextRevoked,
          windowStartIso: nextStartIso,
          windowEndIso: nextEndIso,
          qrMode,
          rotationIntervalSeconds: nextRotation,
          regenerateToken: overrides?.regenerateToken,
          auditAction: overrides?.auditAction || 'window_updated',
          auditReason: overrides?.auditReason || 'Janela e configurações de check-in atualizadas.',
          actorDisplayName: actorName,
        });
        setConfig(updated);
        await refreshEvents();
        onConfigUpdated?.();
      } else {
        setConfig({
          ...config,
          activeToken: overrides?.regenerateToken ? generateSecurePassToken() : config.activeToken,
          tokenVersion: overrides?.regenerateToken ? config.tokenVersion + 1 : config.tokenVersion,
          checkinEnabled: nextEnabled,
          revoked: nextRevoked,
          windowStartIso: nextStartIso,
          windowEndIso: nextEndIso,
          qrMode,
          rotationIntervalSeconds: nextRotation,
          updatedAtIso: new Date().toISOString(),
        });
      }
      setConfirmRegenerate(false);
      setRegenerateReason('');
      setFeedback({
        type: 'success',
        message: overrides?.regenerateToken
          ? 'Novo QR Code gerado com sucesso! O código anterior foi invalidado imediatamente.'
          : overrides?.revoked
            ? 'QR Code revogado com segurança. Nenhum check-in será aceito com este código.'
            : 'Configurações de check-in e janela de validação atualizadas e registradas em auditoria.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Falha ao atualizar configuração do QR Code.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAddManualCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !manualUserId) return;
    const target = approvedResidents.find((r) => r.membership.userId === manualUserId);
    if (!target) return;
    setSaving(true);
    setFeedback(null);
    const displayName = target.privateInfo?.fullName || target.membership.displayName;
    try {
      if (isLiveSession) {
        const added = await addManualPassCheckinInFirestore({
          tenantId: activeTenant.tenantId,
          event,
          targetUserId: target.membership.userId,
          targetDisplayName: displayName,
          reason: manualReason,
          actorDisplayName: actorName,
        });
        setCheckins((prev) => [
          added,
          ...prev.filter((c) => c.checkinId !== added.checkinId),
        ]);
      } else {
        const localCheckin: PassCheckin = {
          checkinId: `${event.eventId}_${target.membership.userId}`,
          tenantId: activeTenant.tenantId,
          eventId: event.eventId,
          editionYear: event.passEditionYear ?? 2027,
          userId: target.membership.userId,
          residentDisplayName: displayName,
          countsForEdition: event.passCountsForEdition !== false,
          status: 'valid',
          source: 'manual_admin',
          qrTokenVersion: 0,
          manualAdjustmentReason: manualReason.trim(),
          adjustedByAdminId: 'demo-admin',
          checkedInAtIso: new Date().toISOString(),
          isDemoData: true,
        };
        setCheckins((prev) => [
          localCheckin,
          ...prev.filter((c) => c.checkinId !== localCheckin.checkinId),
        ]);
      }
      setManualUserId('');
      setManualReason('');
      setFeedback({
        type: 'success',
        message: `Check-in manual registrado para ${displayName} com justificativa auditada.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Falha ao registrar check-in manual.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmCheckinCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adjustingCheckin || !canManage) return;
    const nextStatus =
      adjustingCheckin.status === 'valid' ? 'revoked_by_admin' : 'valid';
    setSaving(true);
    setFeedback(null);
    try {
      if (isLiveSession) {
        const updated = await updatePassCheckinStatusInFirestore({
          tenantId: activeTenant.tenantId,
          checkin: adjustingCheckin,
          nextStatus,
          reason: adjustReason,
          actorDisplayName: actorName,
        });
        setCheckins((prev) =>
          prev.map((c) => (c.checkinId === updated.checkinId ? updated : c)),
        );
      } else {
        setCheckins((prev) =>
          prev.map((c) =>
            c.checkinId === adjustingCheckin.checkinId
              ? {
                  ...c,
                  status: nextStatus,
                  manualAdjustmentReason: adjustReason.trim(),
                }
              : c,
          ),
        );
      }
      setAdjustingCheckin(null);
      setAdjustReason('');
      setFeedback({
        type: 'success',
        message:
          nextStatus === 'revoked_by_admin'
            ? 'Participação anulada mediante justificativa registrada na auditoria.'
            : 'Participação restaurada mediante justificativa registrada na auditoria.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao corrigir registro.',
      });
    } finally {
      setSaving(false);
    }
  };

  const validCheckinsCount = checkins.filter((c) => c.status === 'valid').length;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={`QR Code e Check-in — ${event.title}`}
    >
      <div className="bg-[#F5F2E9] rounded-3xl max-w-4xl w-full max-h-[92vh] overflow-y-auto shadow-2xl border border-[#143D30]/15">
        {/* Header */}
        <div className="sticky top-0 z-10 bg-[#143D30] text-[#F5F2E9] px-6 py-4 flex items-center justify-between gap-4 print:hidden">
          <div className="min-w-0">
            <div className="text-[11px] font-medium text-[#C8AD77]">
              Chácara Pass {event.passEditionYear || 2027} · QR Code Exclusivo do Evento
            </div>
            <h2 className="font-editorial text-xl font-semibold truncate">{event.title}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full bg-white/10 text-white flex items-center justify-center hover:bg-white/20 cursor-pointer shrink-0"
            aria-label="Fechar modal de QR Code"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sub-navegação */}
        <div className="px-6 pt-4 flex flex-wrap items-center justify-between gap-3 border-b border-[#143D30]/10 pb-3 print:hidden">
          <div className="inline-flex items-center gap-1 bg-white border border-[#143D30]/10 p-1 rounded-xl">
            <button
              type="button"
              onClick={() => setActivePanel('qr')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                activePanel === 'qr'
                  ? 'bg-[#143D30] text-[#F5F2E9]'
                  : 'text-[#242424]/75 hover:text-[#143D30]'
              }`}
            >
              <QrCode className="w-3.5 h-3.5 text-[#C8AD77]" />
              <span>QR Code, Janela & Segurança</span>
            </button>
            <button
              type="button"
              onClick={() => setActivePanel('participants')}
              className={`px-3.5 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                activePanel === 'participants'
                  ? 'bg-[#143D30] text-[#F5F2E9]'
                  : 'text-[#242424]/75 hover:text-[#143D30]'
              }`}
            >
              <UserCheck className="w-3.5 h-3.5 text-[#C8AD77]" />
              <span>
                Check-ins Validados ({validCheckinsCount})
              </span>
            </button>
          </div>

          <div className="text-[11px] font-mono tabular-nums text-[#242424]/70">
            {event.passCountsForEdition === false
              ? 'Evento extra (não contabiliza na meta anual)'
              : `Contabiliza para Edição ${event.passEditionYear || 2027}`}
          </div>
        </div>

        <div className="p-6 space-y-5 text-xs">
          {!isLiveSession && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-amber-950 flex items-start gap-2.5 print:hidden">
              <AlertCircle className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
              <span>
                <strong>Modo Demonstrativo:</strong> Faça login como Gestor Geral verificado e salve o evento no Firestore para persistir o token secreto em{' '}
                <code className="font-mono">/passConfig/qr</code> e registrar auditoria real.
              </span>
            </div>
          )}

          {!canManage && (
            <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-amber-950 flex items-start gap-2.5 print:hidden">
              <Lock className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
              <span>
                Somente o <strong>Gestor geral</strong> pode alterar janela, revogar/regenerar o QR Code ou realizar correções manuais de check-in.
              </span>
            </div>
          )}

          {feedback && (
            <div
              className={`rounded-2xl p-3.5 flex items-start gap-2.5 border print:hidden ${
                feedback.type === 'success'
                  ? 'bg-[#143D30]/10 border-[#143D30]/25 text-[#143D30]'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {feedback.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 text-[#39775B] shrink-0 mt-0.5" />
              ) : (
                <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
              )}
              <span>{feedback.message}</span>
            </div>
          )}

          {loading || !config ? (
            <div className="py-12 flex flex-col items-center justify-center gap-3 text-[#143D30]">
              <Loader2 className="w-6 h-6 animate-spin text-[#39775B]" />
              <span>Carregando QR Code exclusivo do evento...</span>
            </div>
          ) : activePanel === 'qr' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Coluna Esquerda: Visualização & Impressão do QR Code */}
              <div className="lg:col-span-5 rounded-3xl bg-white border border-[#143D30]/15 p-5 space-y-4 text-center">
                <div className="space-y-1">
                  <div className="text-[11px] font-semibold text-[#39775B] uppercase tracking-wider">
                    {activeTenant.name} · Chácara Pass {event.passEditionYear || 2027}
                  </div>
                  <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
                    {event.title}
                  </h3>
                  <p className="text-[11px] font-mono tabular-nums text-[#242424]/70">
                    {event.startDate} · {event.timeRange}
                  </p>
                </div>

                {/* Carimbo + QR */}
                <div className="relative mx-auto w-56 h-56 rounded-2xl border-2 border-[#143D30]/20 bg-[#FAF8F2] p-2.5 flex items-center justify-center">
                  {qrPreviewDataUrl ? (
                    <img
                      src={qrPreviewDataUrl}
                      alt={`QR Code exclusivo do evento ${event.title}`}
                      className={`w-full h-full object-contain ${config.revoked ? 'opacity-25 grayscale' : ''}`}
                    />
                  ) : (
                    <Loader2 className="w-6 h-6 animate-spin text-[#39775B]" />
                  )}
                  {config.revoked && (
                    <div className="absolute inset-0 flex items-center justify-center">
                      <span className="px-3 py-1.5 rounded-xl bg-red-700 text-white font-mono text-xs font-bold uppercase">
                        QR Revogado
                      </span>
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-center gap-3 text-[11px] font-mono tabular-nums text-[#242424]/75">
                  <span>Versão v{config.tokenVersion}</span>
                  <span>·</span>
                  <span
                    className={
                      config.revoked
                        ? 'text-red-700 font-semibold'
                        : config.checkinEnabled
                          ? 'text-[#39775B] font-semibold'
                          : 'text-amber-700 font-semibold'
                    }
                  >
                    {config.revoked
                      ? 'Revogado'
                      : config.checkinEnabled
                        ? 'Check-in Ativo'
                        : 'Check-in Pausado'}
                  </span>
                </div>

                {event.passStampImageUrl && (
                  <div className="pt-2 border-t border-[#143D30]/10 flex items-center justify-center gap-3 text-left">
                    <div className="w-12 h-12 rounded-full overflow-hidden border-2 border-[#C8AD77] shrink-0 bg-[#FAF8F2]">
                      <ResilientImage
                        src={event.passStampImageUrl}
                        alt={`Carimbo ${event.title}`}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="font-semibold text-[#143D30] text-xs">
                        Carimbo Digital Associado
                      </div>
                      <div className="text-[11px] text-[#242424]/65 truncate">
                        {event.passStampSubtitle || event.title}
                      </div>
                    </div>
                  </div>
                )}

                {/* Botões de Exportação e Impressão */}
                <div className="grid grid-cols-2 gap-2 pt-2 print:hidden">
                  <button
                    type="button"
                    onClick={() => void handleDownloadHighResPng()}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-[#C8AD77]" />
                    <span>PNG Alta Res.</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDownloadSvg()}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-[#F5F2E9] border border-[#143D30]/15 text-[#143D30] font-semibold hover:bg-[#ECE7DA] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <FileCode2 className="w-3.5 h-3.5 text-[#39775B]" />
                    <span>SVG Impressão</span>
                  </button>
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-[#F5F2E9] border border-[#143D30]/15 text-[#143D30] font-semibold hover:bg-[#ECE7DA] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Printer className="w-3.5 h-3.5 text-[#39775B]" />
                    <span>Imprimir</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleShareOrCopy()}
                    className="min-h-[40px] px-3 py-2 rounded-xl bg-[#F5F2E9] border border-[#143D30]/15 text-[#143D30] font-semibold hover:bg-[#ECE7DA] inline-flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <Share2 className="w-3.5 h-3.5 text-[#39775B]" />
                    <span>Compartilhar</span>
                  </button>
                </div>

                <div className="pt-2 border-t border-[#143D30]/10 text-[10px] text-[#242424]/60 text-left space-y-1 print:hidden">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#143D30]">
                      Link de Check-in (Zero PII de Moradores)
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleShareOrCopy()}
                      className="text-[#39775B] hover:text-[#143D30] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Copy className="w-3 h-3" />
                      <span>Copiar</span>
                    </button>
                  </div>
                  <div className="font-mono break-all bg-[#F5F2E9] p-2 rounded-lg text-[10px] text-[#242424]/75">
                    {qrUrl}
                  </div>
                </div>
              </div>

              {/* Coluna Direita: Controles de Ativação, Janela e Antifraude */}
              <div className="lg:col-span-7 space-y-4 print:hidden">
                {/* Ativação rápida do check-in */}
                <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <div className="font-semibold text-[#143D30] text-sm">
                      Status do Check-in no Local
                    </div>
                    <p className="text-[11px] text-[#242424]/70 mt-0.5">
                      O mesmo QR Code atende todos os moradores durante a janela ativa. Cada morador recebe no máximo 1 carimbo.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!canManage || saving || config.revoked}
                    onClick={() =>
                      void handleSaveSettings({
                        checkinEnabled: !config.checkinEnabled,
                        auditAction: 'qr_toggled',
                        auditReason: !config.checkinEnabled
                          ? `Check-in ativado para o evento "${event.title}".`
                          : `Check-in desativado para o evento "${event.title}".`,
                      })
                    }
                    className={`min-h-[40px] px-4 py-2 rounded-xl font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer disabled:opacity-45 ${
                      config.checkinEnabled && !config.revoked
                        ? 'bg-[#39775B] text-white hover:bg-[#2d6149]'
                        : 'bg-[#F5F2E9] border border-[#143D30]/20 text-[#143D30] hover:bg-[#ECE7DA]'
                    }`}
                  >
                    {config.checkinEnabled && !config.revoked ? (
                      <>
                        <ToggleRight className="w-4 h-4" />
                        <span>Check-in Ativado</span>
                      </>
                    ) : (
                      <>
                        <ToggleLeft className="w-4 h-4" />
                        <span>Ativar Check-in</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Janela Temporal Oficial (Servidor) + Modo QR */}
                <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-4">
                  <div className="flex items-center gap-2 font-semibold text-[#143D30] text-sm">
                    <Clock className="w-4 h-4 text-[#39775B]" />
                    <span>Janela de Validação Oficial (Relógio do Servidor)</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-[#143D30] mb-1">
                        Início da Validação *
                      </label>
                      <input
                        type="datetime-local"
                        disabled={!canManage || saving}
                        value={windowStartInput}
                        onChange={(e) => setWindowStartInput(e.target.value)}
                        className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2 font-mono text-[#242424]"
                      />
                    </div>
                    <div>
                      <label className="block font-semibold text-[#143D30] mb-1">
                        Término da Validação *
                      </label>
                      <input
                        type="datetime-local"
                        disabled={!canManage || saving}
                        value={windowEndInput}
                        onChange={(e) => setWindowEndInput(e.target.value)}
                        className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2 font-mono text-[#242424]"
                      />
                    </div>
                  </div>

                  {/* Preparação opcional para QR Dinâmico */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#143D30]/10">
                    <div>
                      <label className="block font-semibold text-[#143D30] mb-1">
                        Modo de Emissão do QR Code
                      </label>
                      <select
                        disabled={!canManage || saving}
                        value={qrMode}
                        onChange={(e) => setQrMode(e.target.value as PassQrMode)}
                        className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2 text-[#242424]"
                      >
                        <option value="static">QR Estático Impresso (Padrão)</option>
                        <option value="dynamic_totp">
                          Preparado para QR Dinâmico em Tela (Opcional)
                        </option>
                      </select>
                    </div>
                    {qrMode === 'dynamic_totp' && (
                      <div>
                        <label className="block font-semibold text-[#143D30] mb-1">
                          Intervalo de Rotação (seg.)
                        </label>
                        <input
                          type="number"
                          min={15}
                          max={3600}
                          disabled={!canManage || saving}
                          value={rotationSeconds}
                          onChange={(e) => setRotationSeconds(Number(e.target.value))}
                          className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2 font-mono text-[#242424]"
                        />
                      </div>
                    )}
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={!canManage || saving}
                      onClick={() =>
                        void handleSaveSettings({
                          auditAction: 'window_updated',
                          auditReason: `Janela atualizada (${formatDateTimeBr(localDateTimeInputToIso(windowStartInput))} a ${formatDateTimeBr(localDateTimeInputToIso(windowEndInput))}).`,
                        })
                      }
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] disabled:opacity-45 inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <ShieldCheck className="w-4 h-4 text-[#C8AD77]" />
                      <span>{saving ? 'Salvando...' : 'Salvar Janela & Modo'}</span>
                    </button>
                  </div>
                </div>

                {/* Segurança & Antifraude: Revogar ou Regenerar Token */}
                <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-3">
                  <div className="flex items-center gap-2 font-semibold text-[#143D30] text-sm">
                    <ShieldAlert className="w-4 h-4 text-amber-700" />
                    <span>Prevenção de Fraudes · Revogação & Regeneração</span>
                  </div>
                  <p className="text-[11px] text-[#242424]/70 leading-relaxed">
                    Em caso de fotografia e compartilhamento indevido do QR Code impresso fora do evento, regenere o código instantaneamente ou revogue o check-in. Esta primeira versão não exige geolocalização obrigatória; todas as alterações ficam registradas na auditoria.
                  </p>

                  {!confirmRegenerate ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        disabled={!canManage || saving}
                        onClick={() => setConfirmRegenerate(true)}
                        className="px-3.5 py-2 rounded-xl bg-amber-50 border border-amber-200 text-amber-950 font-semibold hover:bg-amber-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Regenerar Novo QR Code</span>
                      </button>

                      {!config.revoked ? (
                        <button
                          type="button"
                          disabled={!canManage || saving}
                          onClick={() =>
                            void handleSaveSettings({
                              checkinEnabled: false,
                              revoked: true,
                              auditAction: 'qr_revoked',
                              auditReason: `QR Code v${config.tokenVersion} revogado preventivamente pelo Gestor Geral.`,
                            })
                          }
                          className="px-3.5 py-2 rounded-xl bg-red-50 border border-red-200 text-red-800 font-semibold hover:bg-red-100 inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                        >
                          <ShieldAlert className="w-3.5 h-3.5" />
                          <span>Revogar QR Atual</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!canManage || saving}
                          onClick={() =>
                            void handleSaveSettings({
                              checkinEnabled: true,
                              revoked: false,
                              regenerateToken: true,
                              auditAction: 'qr_regenerated',
                              auditReason: `QR Code reativado com novo token v${config.tokenVersion + 1}.`,
                            })
                          }
                          className="px-3.5 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45"
                        >
                          <RotateCcw className="w-3.5 h-3.5 text-[#C8AD77]" />
                          <span>Emitir Novo QR & Reativar</span>
                        </button>
                      )}
                    </div>
                  ) : (
                    <div className="rounded-xl bg-amber-50 border border-amber-300 p-3.5 space-y-2.5">
                      <div className="font-semibold text-amber-950">
                        Confirmar regeneração do QR Code (invalida imediatamente a v{config.tokenVersion})
                      </div>
                      <input
                        type="text"
                        value={regenerateReason}
                        onChange={(e) => setRegenerateReason(e.target.value)}
                        placeholder="Motivo para auditoria (ex: QR compartilhado em grupo externo)"
                        className="w-full rounded-lg border border-amber-300 bg-white px-3 py-2 text-[#242424]"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={saving || regenerateReason.trim().length < 5}
                          onClick={() =>
                            void handleSaveSettings({
                              revoked: false,
                              regenerateToken: true,
                              auditAction: 'qr_regenerated',
                              auditReason: regenerateReason.trim(),
                            })
                          }
                          className="px-3.5 py-2 rounded-lg bg-amber-800 text-white font-semibold hover:bg-amber-900 disabled:opacity-45 cursor-pointer"
                        >
                          Confirmar Regeneração
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmRegenerate(false);
                            setRegenerateReason('');
                          }}
                          className="px-3.5 py-2 rounded-lg bg-white border border-amber-300 text-amber-950 font-semibold cursor-pointer"
                        >
                          Cancelar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            /* ABA DE PARTICIPANTES & CORREÇÕES AUDITADAS */
            <div className="space-y-5 print:hidden">
              {/* Inclusão Manual com Justificativa */}
              {canManage && (
                <form
                  onSubmit={handleAddManualCheckin}
                  className="rounded-2xl bg-white border border-[#143D30]/15 p-4 space-y-3"
                >
                  <div className="flex items-center gap-2 font-semibold text-[#143D30] text-sm">
                    <UserPlus className="w-4 h-4 text-[#39775B]" />
                    <span>Registrar Check-in Manual (com Justificativa e Auditoria)</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-5">
                      <select
                        required
                        value={manualUserId}
                        onChange={(e) => setManualUserId(e.target.value)}
                        className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2 text-[#242424]"
                      >
                        <option value="">Selecione um morador aprovado...</option>
                        {approvedResidents.map((r) => (
                          <option key={r.membership.userId} value={r.membership.userId}>
                            {r.privateInfo?.fullName || r.membership.displayName}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="sm:col-span-5">
                      <input
                        type="text"
                        required
                        minLength={5}
                        maxLength={300}
                        value={manualReason}
                        onChange={(e) => setManualReason(e.target.value)}
                        placeholder="Justificativa obrigatória (ex: celular sem bateria no local)"
                        className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2 text-[#242424]"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <button
                        type="submit"
                        disabled={saving || !manualUserId || manualReason.trim().length < 5}
                        className="w-full min-h-[38px] px-3 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] disabled:opacity-45 cursor-pointer"
                      >
                        Registrar
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* Formulário inline de correção/anulação */}
              {adjustingCheckin && (
                <form
                  onSubmit={handleConfirmCheckinCorrection}
                  className="rounded-2xl bg-amber-50 border border-amber-300 p-4 space-y-3"
                >
                  <div className="font-semibold text-amber-950">
                    {adjustingCheckin.status === 'valid'
                      ? `Anular check-in de ${adjustingCheckin.residentDisplayName}`
                      : `Restaurar check-in de ${adjustingCheckin.residentDisplayName}`}
                  </div>
                  <input
                    type="text"
                    required
                    minLength={5}
                    maxLength={300}
                    value={adjustReason}
                    onChange={(e) => setAdjustReason(e.target.value)}
                    placeholder="Informe a justificativa obrigatória para a auditoria..."
                    className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-[#242424]"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={saving || adjustReason.trim().length < 5}
                      className="px-4 py-2 rounded-xl bg-amber-800 text-white font-semibold hover:bg-amber-900 disabled:opacity-45 cursor-pointer"
                    >
                      Confirmar Alteração
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAdjustingCheckin(null);
                        setAdjustReason('');
                      }}
                      className="px-4 py-2 rounded-xl bg-white border border-amber-300 text-amber-950 font-semibold cursor-pointer"
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              )}

              {/* Lista de Participações */}
              <div className="rounded-2xl bg-white border border-[#143D30]/10 overflow-hidden">
                <div className="px-4 py-3 bg-[#F5F2E9]/70 border-b border-[#143D30]/10 flex items-center justify-between">
                  <span className="font-semibold text-[#143D30]">
                    Moradores com Check-in neste Evento ({checkins.length} registros ·{' '}
                    {validCheckinsCount} válidos)
                  </span>
                  <button
                    type="button"
                    onClick={() => void loadModalData()}
                    className="text-[#39775B] hover:text-[#143D30] inline-flex items-center gap-1 font-semibold cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Atualizar</span>
                  </button>
                </div>

                {checkins.length === 0 ? (
                  <div className="p-8 text-center text-[#242424]/65">
                    Nenhum morador realizou check-in neste evento até o momento.
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-[#143D30]/10 text-[#242424]/65 bg-[#FAF8F2]">
                          <th className="py-2.5 px-4 font-semibold">Morador</th>
                          <th className="py-2.5 px-4 font-semibold">Origem</th>
                          <th className="py-2.5 px-4 font-semibold">Data / Hora</th>
                          <th className="py-2.5 px-4 font-semibold">Status</th>
                          {canManage && (
                            <th className="py-2.5 px-4 font-semibold text-right">Correção</th>
                          )}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#143D30]/10">
                        {checkins.map((c) => (
                          <tr key={c.checkinId} className="hover:bg-[#F5F2E9]/40">
                            <td className="py-3 px-4">
                              <div className="font-semibold text-[#143D30]">
                                {c.residentDisplayName}
                              </div>
                              {c.manualAdjustmentReason && (
                                <div className="text-[11px] text-[#242424]/65 mt-0.5">
                                  Justificativa: {c.manualAdjustmentReason}
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-4 text-[#242424]/80">
                              {PASS_CHECKIN_SOURCE_LABELS[c.source]}
                            </td>
                            <td className="py-3 px-4 font-mono tabular-nums text-[#242424]/80">
                              {formatDateTimeBr(c.checkedInAtIso)}
                            </td>
                            <td className="py-3 px-4">
                              <span
                                className={
                                  c.status === 'valid'
                                    ? 'font-semibold text-[#39775B]'
                                    : 'font-semibold text-red-700'
                                }
                              >
                                {c.status === 'valid' ? 'Carimbo válido' : 'Anulado (Auditado)'}
                              </span>
                            </td>
                            {canManage && (
                              <td className="py-3 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setAdjustingCheckin(c);
                                    setAdjustReason('');
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-[#F5F2E9] border border-[#143D30]/15 text-[#143D30] hover:bg-[#ECE7DA] font-semibold inline-flex items-center gap-1 cursor-pointer"
                                >
                                  {c.status === 'valid' ? (
                                    <>
                                      <UserX className="w-3.5 h-3.5 text-red-700" />
                                      <span>Anular</span>
                                    </>
                                  ) : (
                                    <>
                                      <RotateCcw className="w-3.5 h-3.5 text-[#39775B]" />
                                      <span>Restaurar</span>
                                    </>
                                  )}
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
