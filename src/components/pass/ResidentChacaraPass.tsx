/**
 * CHÁCARA CONECTA — PASSAPORTE DIGITAL ILUSTRADO DO MORADOR (CICLO C14)
 * Desenvolvido por MODTRAX | Versão 0.2.0
 *
 * Interface inspirada em um passaporte clássico ilustrado de viagem:
 * - Capa verde floresta (#0B3B5A) com brasão dourado (#8BC34A), seletor de edições anuais e identificação do morador
 * - Páginas internas em papel pergaminho (#F8FBFB / #F1F6F6) com carimbos em escala de cinza (Pendente)
 *   e carimbo colorido com estética de tinta carimbada após check-in validado no servidor
 * - Regra única de elegibilidade C14.3: coleção completa de TODOS os eventos oficiais da edição
 *   (sem premiações intermediárias, pontos, rankings ou níveis)
 * - Mensagem oficial de conclusão e suporte a histórico de edições anteriores
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  BookOpen,
  Calendar,
  CheckCircle2,
  Compass,
  Gift,
  History,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Stamp,
  Trophy,
} from 'lucide-react';
import {
  ApprovalStatus,
  buildPassCompletionMessage,
  CommunityEvent,
  evaluateResidentFullCollection,
  EventStatus,
  getOfficialEventsForEdition,
  ParsedPassQrPayload,
  PASS_CHECKIN_SOURCE_LABELS,
  PASS_REDEMPTION_STATUS_LABELS,
  PassCheckin,
  PassEdition,
  PassReward,
  PassRewardRedemption,
} from '../../domain/models';
import {
  DEFAULT_EDITION_2027_REGULATION,
  executeResidentQrCheckin,
  listMyPassCheckinsFromFirestore,
  listMyPassRedemptionsFromFirestore,
  listPassEditionsFromFirestore,
  listPassRewardsFromFirestore,
  requestPassRewardRedemptionInFirestore,
} from '../../services/chacaraPassService';
import {
  DEMO_PASS_2027_EVENTS,
  DEMO_PASS_CHECKINS,
  DEMO_PASS_EDITIONS,
} from '../../data/demoData';
import { isDemoDataEnabled } from '../../services/firebaseConfig';
import { useTenant } from '../../context/TenantContext';
import { ResilientImage } from '../ui/DesignSystem';
import { QrScannerModal } from './QrScannerModal';
import { StampConquestOverlay } from './StampConquestOverlay';

type PassportPageTab = 'stamps' | 'rewards' | 'history';

function formatCheckinDate(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export const ResidentChacaraPass: React.FC = () => {
  const {
    activeTenant,
    firebaseUser,
    approvalStatus,
    events,
  } = useTenant();

  const isLiveSession = Boolean(firebaseUser && firebaseUser.emailVerified);
  const isApproved = approvalStatus === ApprovalStatus.APPROVED;
  const residentName = firebaseUser?.displayName || 'Família Moradora';

  const allowDemo = isDemoDataEnabled();
  const [activeSubTab, setActiveSubTab] = useState<PassportPageTab>('stamps');
  const [loading, setLoading] = useState(true);
  const [editions, setEditions] = useState<PassEdition[]>(() =>
    allowDemo ? DEMO_PASS_EDITIONS : [],
  );
  const [selectedEditionYear, setSelectedEditionYear] = useState<number>(2027);
  const [checkins, setCheckins] = useState<PassCheckin[]>([]);
  const [rewards, setRewards] = useState<PassReward[]>([]);
  const [redemptions, setRedemptions] = useState<PassRewardRedemption[]>([]);

  const [scannerOpen, setScannerOpen] = useState(false);
  const [validatingQr, setValidatingQr] = useState(false);
  const [requestingRewardId, setRequestingRewardId] = useState<string | null>(null);
  const [statusFeedback, setStatusFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [conquestModal, setConquestModal] = useState<{
    eventTitle: string;
    stampImageUrl?: string;
    checkedInAtIso?: string;
    message: string;
    editionCompleted: boolean;
    completionMessage?: string;
  } | null>(null);

  const loadPassportData = useCallback(async () => {
    setLoading(true);
    try {
      if (isLiveSession && firebaseUser) {
        const [editionsList, myCheckins, rewardsList, myRedemptions] = await Promise.all([
          listPassEditionsFromFirestore(activeTenant.tenantId).catch(() => []),
          listMyPassCheckinsFromFirestore(activeTenant.tenantId, firebaseUser.uid).catch(() => []),
          listPassRewardsFromFirestore(activeTenant.tenantId).catch(() => []),
          listMyPassRedemptionsFromFirestore(activeTenant.tenantId, firebaseUser.uid).catch(() => []),
        ]);

        const effectiveEditions =
          editionsList.length > 0 ? editionsList : allowDemo ? DEMO_PASS_EDITIONS : [];
        setEditions(effectiveEditions);
        setSelectedEditionYear((prev) =>
          effectiveEditions.length === 0
            ? 2027
            : effectiveEditions.some((e) => e.editionYear === prev)
              ? prev
              : (effectiveEditions.find((e) => e.editionYear === 2027)?.editionYear ??
                effectiveEditions.find((e) => e.status === 'active')?.editionYear ??
                effectiveEditions[0].editionYear),
        );
        setCheckins(myCheckins);
        setRewards(rewardsList);
        setRedemptions(myRedemptions);
      } else {
        setEditions(allowDemo ? DEMO_PASS_EDITIONS : []);
        setSelectedEditionYear(2027);
        setCheckins(
          allowDemo ? DEMO_PASS_CHECKINS.filter((c) => c.userId === 'morador-demo-01') : [],
        );
        setRewards([]);
        setRedemptions([]);
      }
    } finally {
      setLoading(false);
    }
  }, [activeTenant.tenantId, allowDemo, firebaseUser, isLiveSession]);

  useEffect(() => {
    void loadPassportData();
  }, [loadPassportData]);

  // Todas as edições disponíveis (incluindo anos com check-ins históricos)
  const availableEditionYears = useMemo(() => {
    const years = new Set<number>();
    for (const ed of editions) years.add(ed.editionYear);
    for (const ck of checkins) {
      if (ck.editionYear) years.add(ck.editionYear);
    }
    if (years.size === 0) years.add(2027);
    return Array.from(years).sort((a, b) => b - a);
  }, [checkins, editions]);

  const edition = useMemo<PassEdition>(() => {
    const found = editions.find((e) => e.editionYear === selectedEditionYear);
    if (found) return found;
    // Sem edição cadastrada: usa os textos padrão, mas SEM a lista de IDs da demonstração —
    // assim todos os eventos publicados do ano contam (mesma regra do painel administrativo).
    return {
      ...DEMO_PASS_EDITIONS[0],
      editionId: `edition-${selectedEditionYear}`,
      tenantId: activeTenant.tenantId,
      editionYear: selectedEditionYear,
      title: `Chácara Pass ${selectedEditionYear}`,
      status: selectedEditionYear < 2027 ? 'archived' : 'active',
      officialEventIds: undefined,
    };
  }, [activeTenant.tenantId, editions, selectedEditionYear]);

  const editionYear = edition.editionYear || 2027;

  // Integração direta com o módulo de Eventos existente (sem sistema paralelo)
  const passportEvents = useMemo<CommunityEvent[]>(() => {
    const tenantEventsForEdition = events.filter(
      (evt) =>
        (evt.passEditionYear ?? Number(evt.startDate.slice(0, 4)) ?? 2027) === editionYear &&
        evt.status !== EventStatus.CANCELLED &&
        evt.status !== EventStatus.DRAFT,
    );
    if (tenantEventsForEdition.length > 0) {
      return [...tenantEventsForEdition].sort((a, b) => a.startDate.localeCompare(b.startDate));
    }
    if (editionYear === 2027 && allowDemo) {
      return DEMO_PASS_2027_EVENTS;
    }
    return [];
  }, [allowDemo, editionYear, events]);

  const officialCountingEvents = useMemo(
    () =>
      getOfficialEventsForEdition(passportEvents, editionYear, edition.officialEventIds),
    [edition.officialEventIds, editionYear, passportEvents],
  );

  const officialEventIdSet = useMemo(
    () => new Set(officialCountingEvents.map((e) => e.eventId)),
    [officialCountingEvents],
  );

  const extraNonCountingEvents = useMemo(
    () => passportEvents.filter((evt) => !officialEventIdSet.has(evt.eventId)),
    [officialEventIdSet, passportEvents],
  );

  const validCheckinByEventId = useMemo(() => {
    const map = new Map<string, PassCheckin>();
    for (const c of checkins) {
      if (c.status === 'valid' && c.editionYear === editionYear) {
        map.set(c.eventId, c);
      }
    }
    return map;
  }, [checkins, editionYear]);

  const activeResidentUid = firebaseUser?.uid || 'morador-demo-01';

  // C14.3 — Regra Única: elegibilidade somente ao completar TODOS os eventos oficiais da edição
  const collectionEval = useMemo(
    () =>
      evaluateResidentFullCollection({
        events: passportEvents,
        checkins,
        editionYear,
        userId: activeResidentUid,
        configuredOfficialEventIds: edition.officialEventIds,
      }),
    [activeResidentUid, checkins, edition.officialEventIds, editionYear, passportEvents],
  );

  const earnedOfficialCount = collectionEval.earnedOfficialCount;
  const totalOfficialCount = collectionEval.totalOfficialCount;
  const progressPercent =
    totalOfficialCount > 0
      ? Math.min(100, Math.round((earnedOfficialCount / totalOfficialCount) * 100))
      : 0;
  const isCollectionComplete = collectionEval.isComplete;

  const validCheckinsChronological = useMemo(
    () =>
      checkins
        .filter((c) => c.status === 'valid')
        .sort((a, b) => b.checkedInAtIso.localeCompare(a.checkedInAtIso)),
    [checkins],
  );

  const activeFinalRewards = useMemo(
    () =>
      rewards.filter(
        (r) => r.editionYear === editionYear && r.status === 'active',
      ),
    [editionYear, rewards],
  );

  const handleQrDetected = async (payload: ParsedPassQrPayload) => {
    setValidatingQr(true);
    setStatusFeedback(null);
    try {
      if (!isLiveSession) {
        setScannerOpen(false);
        setStatusFeedback({
          type: 'error',
          message:
            'Faça login com sua conta de morador verificada na aba Perfil para validar o QR Code no servidor e receber o carimbo oficial.',
        });
        return;
      }

      const result = await executeResidentQrCheckin({
        payload,
        activeTenantId: activeTenant.tenantId,
        residentDisplayName: residentName,
        isApprovedInTenant: isApproved,
        source: 'qr_app',
      });

      setScannerOpen(false);

      if (result.ok && result.checkin) {
        const nextCheckins = [
          result.checkin,
          ...checkins.filter((c) => c.checkinId !== result.checkin!.checkinId),
        ];
        setCheckins(nextCheckins);

        const nextEval = evaluateResidentFullCollection({
          events: passportEvents,
          checkins: nextCheckins,
          editionYear: result.checkin.editionYear,
          userId: firebaseUser?.uid || result.checkin.userId,
          configuredOfficialEventIds:
            result.checkin.editionYear === editionYear ? edition.officialEventIds : undefined,
        });

        setConquestModal({
          eventTitle: result.eventTitle || 'Evento da Comunidade',
          stampImageUrl: result.stampImageUrl,
          checkedInAtIso: result.checkin.checkedInAtIso,
          message: result.message,
          editionCompleted: nextEval.isComplete,
          completionMessage: nextEval.isComplete
            ? buildPassCompletionMessage(result.checkin.editionYear)
            : undefined,
        });
      } else {
        setStatusFeedback({
          type: 'error',
          message: result.message,
        });
      }
    } finally {
      setValidatingQr(false);
    }
  };

  const handleRequestRedemption = async (reward: PassReward) => {
    setStatusFeedback(null);
    if (!isLiveSession) {
      setStatusFeedback({
        type: 'error',
        message: 'Entre com sua conta de morador verificada para gerar seu código digital de resgate.',
      });
      return;
    }
    setRequestingRewardId(reward.rewardId);
    try {
      const created = await requestPassRewardRedemptionInFirestore({
        tenantId: activeTenant.tenantId,
        reward,
        residentDisplayName: residentName,
        editionEvents: passportEvents,
        userCheckins: checkins,
        configuredOfficialEventIds: edition.officialEventIds,
      });
      setRedemptions((prev) => [
        created,
        ...prev.filter((r) => r.redemptionId !== created.redemptionId),
      ]);
      setStatusFeedback({
        type: 'success',
        message: `Código de resgate ${created.redemptionCode} gerado! Apresente este código ao Gestor Geral para confirmar a entrega da recompensa final.`,
      });
    } catch (err) {
      setStatusFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível gerar o código de resgate agora.',
      });
    } finally {
      setRequestingRewardId(null);
    }
  };

  const eventTitleLookup = useMemo(() => {
    const map = new Map<string, CommunityEvent>();
    for (const evt of [...DEMO_PASS_2027_EVENTS, ...events]) {
      map.set(evt.eventId, evt);
    }
    return map;
  }, [events]);

  return (
    <div className="space-y-8">
      {/* =====================================================================
          LIVRO ABERTO DO PASSAPORTE CLÁSSICO ILUSTRADO (2 colunas em desktop)
          ===================================================================== */}
      <section
        aria-label="Capa do Passaporte Digital Chácara Pass"
        className="rounded-3xl overflow-hidden shadow-md border border-[#0B3B5A]/20 grid grid-cols-1 lg:grid-cols-12"
      >
        {/* PÁGINA ESQUERDA: CAPA VERDE FLORESTA COSTURADA COM BRASÃO DOURADO */}
        <div className="lg:col-span-5 bg-[#0B3B5A] text-[#F1F6F6] p-6 sm:p-8 flex flex-col justify-between relative">
          {/* Moldura costurada de passaporte clássico */}
          <div className="pointer-events-none absolute inset-3 rounded-2xl border border-dashed border-[#8BC34A]/45" />

          <div className="relative space-y-5">
            <div className="flex items-center justify-between gap-2 text-[11px] font-mono uppercase tracking-widest text-[#8BC34A]">
              <span>Passaporte Comunitário</span>
              {availableEditionYears.length > 1 ? (
                <select
                  aria-label="Selecionar edição anual do Chácara Pass"
                  value={editionYear}
                  onChange={(e) => setSelectedEditionYear(Number(e.target.value))}
                  className="rounded-lg bg-[#072B42] border border-[#8BC34A]/45 px-2 py-0.5 text-[11px] font-mono text-[#8BC34A] cursor-pointer"
                >
                  {availableEditionYears.map((yr) => (
                    <option key={yr} value={yr}>
                      Edição {yr}
                    </option>
                  ))}
                </select>
              ) : (
                <span className="tabular-nums">Edição {editionYear}</span>
              )}
            </div>

            {/* Brasão dourado */}
            <div className="py-3 flex flex-col items-center text-center space-y-3">
              <div className="w-20 h-20 rounded-full border-2 border-[#8BC34A] bg-[#072B42]/70 flex items-center justify-center shadow-inner">
                <Compass className="w-10 h-10 text-[#8BC34A]" />
              </div>
              <div className="space-y-1">
                <div className="text-[11px] tracking-[0.22em] uppercase text-[#8BC34A]/90 font-medium">
                  {activeTenant.name}
                </div>
                <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#F1F6F6] leading-tight">
                  {edition.title}
                </h1>
                {edition.coverSubtitle && (
                  <p className="text-xs text-[#F1F6F6]/75 max-w-xs mx-auto leading-relaxed">
                    {edition.coverSubtitle}
                  </p>
                )}
              </div>
            </div>

            {/* Identificação do Morador */}
            <div className="rounded-2xl bg-[#072B42]/75 border border-[#8BC34A]/25 p-4 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] uppercase tracking-wider text-[#8BC34A]">
                  Titular do Passaporte
                </span>
                <span className="text-[10px] font-mono text-[#F1F6F6]/75">
                  {isLiveSession ? 'Conta Verificada' : 'Prévia'}
                </span>
              </div>
              <div className="font-editorial text-lg font-semibold text-white">
                {residentName}
              </div>
              <div className="text-[11px] text-[#F1F6F6]/75 flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-[#8BC34A] shrink-0" />
                <span>Carimbos validados apenas via check-in presencial (RSVP não carimba)</span>
              </div>
            </div>
          </div>

          {/* CTA Principal no alcance do polegar: Escanear QR Code */}
          <div className="relative pt-6 space-y-2.5">
            <button
              type="button"
              onClick={() => {
                setStatusFeedback(null);
                setScannerOpen(true);
              }}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-[#8BC34A] text-[#0B3B5A] text-sm font-semibold hover:bg-[#9DD05E] transition-colors inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <QrCode className="w-5 h-5" />
              <span>Escanear QR Code no Evento</span>
            </button>
            <p className="text-[11px] text-center text-[#F1F6F6]/70">
              Ou aponte a câmera nativa do celular diretamente para o QR Code no local
            </p>
          </div>
        </div>

        {/* PÁGINA DIREITA: PERGAMINHO COM PROGRESSO OFICIAL & REGRA DA COLEÇÃO COMPLETA */}
        <div className="lg:col-span-7 bg-[#F8FBFB] p-6 sm:p-8 flex flex-col justify-between gap-6 border-t lg:border-t-0 lg:border-l border-[#0B3B5A]/10">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="text-xs font-semibold text-[#2F7D24]">
                  Progresso Oficial · Edição {editionYear}
                </div>
                <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                  Sua Jornada nos Eventos do Bairro
                </h2>
              </div>
              <button
                type="button"
                onClick={() => void loadPassportData()}
                className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-[#0B3B5A]/15 text-xs font-semibold text-[#0B3B5A] hover:bg-[#F1F6F6] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Atualizar</span>
              </button>
            </div>

            {/* Barra de Progresso Visual (0 de 6 ... 6 de 6 eventos) */}
            <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 space-y-3">
              <div className="flex items-end justify-between gap-3">
                <div>
                  <div className="text-xs text-[#16232D]/70">Coleção oficial da edição</div>
                  <div className="font-mono text-2xl font-bold text-[#0B3B5A] tabular-nums">
                    {earnedOfficialCount} de {totalOfficialCount} eventos
                  </div>
                </div>
                <div className="font-mono text-lg font-bold text-[#2F7D24] tabular-nums">
                  {progressPercent}%
                </div>
              </div>
              <div
                className="w-full h-3 rounded-full bg-[#E1ECEC] overflow-hidden"
                role="progressbar"
                aria-valuenow={progressPercent}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#0B3B5A] via-[#2F7D24] to-[#8BC34A] transition-all duration-500 motion-reduce:transition-none"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {/* Marcadores visuais passo-a-passo de cada evento oficial */}
              {totalOfficialCount > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 pt-1">
                  {officialCountingEvents.map((evt, index) => {
                    const done = validCheckinByEventId.has(evt.eventId);
                    return (
                      <div
                        key={evt.eventId}
                        title={evt.title}
                        className={`rounded-lg px-2 py-1 text-center text-[10px] font-mono tabular-nums border ${
                          done
                            ? 'bg-[#0B3B5A] text-[#F1F6F6] border-[#0B3B5A]'
                            : 'bg-[#F1F6F6] text-[#16232D]/60 border-[#0B3B5A]/10'
                        }`}
                      >
                        {done ? `✓ ${index + 1}/${totalOfficialCount}` : `${index + 1}/${totalOfficialCount}`}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#16232D]/65 font-mono tabular-nums">
                <span>Conquistados: {earnedOfficialCount}</span>
                <span>Pendentes: {Math.max(0, totalOfficialCount - earnedOfficialCount)}</span>
                <span>
                  {isCollectionComplete
                    ? 'Coleção oficial completa'
                    : `Complete todos os ${totalOfficialCount} eventos oficiais`}
                </span>
              </div>
            </div>

            {/* Banner Oficial de Conclusão (C14.3 — Mensagem Exata) */}
            {isCollectionComplete ? (
              <div className="rounded-2xl bg-[#0B3B5A] text-[#F1F6F6] border-2 border-[#8BC34A] p-5 flex items-start gap-3.5 shadow-sm">
                <div className="w-11 h-11 rounded-2xl bg-[#8BC34A] text-[#0B3B5A] flex items-center justify-center shrink-0">
                  <Trophy className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[#8BC34A]">
                    Elegível à Recompensa Final · Edição {editionYear}
                  </div>
                  <p className="font-editorial text-lg font-semibold leading-snug text-white">
                    {buildPassCompletionMessage(editionYear)}
                  </p>
                  <p className="text-xs text-[#F1F6F6]/80 leading-relaxed">
                    Consulte a aba <strong>Recompensa Final</strong> para acompanhar os detalhes e a entrega oficial pela organização.
                  </p>
                </div>
              </div>
            ) : (
              <div className="rounded-2xl bg-[#F1F6F6] border border-[#8BC34A]/70 p-4 flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-[#0B3B5A] text-[#8BC34A] flex items-center justify-center shrink-0">
                  <Gift className="w-5 h-5" />
                </div>
                <div className="space-y-1">
                  <div className="text-xs font-semibold text-[#0B3B5A]">
                    Recompensa Final por Coleção Completa
                  </div>
                  <p className="text-xs text-[#16232D]/80 leading-relaxed">
                    {edition.finalRewardHighlight ||
                      `Participe de todos os ${totalOfficialCount} eventos oficiais da Edição ${editionYear} para completar seu passaporte e garantir elegibilidade à recompensa final definida pela organização.`}
                  </p>
                </div>
              </div>
            )}
          </div>

          {/* Navegação das Páginas Internas do Passaporte */}
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-[#0B3B5A]/10">
            {(
              [
                { id: 'stamps', label: `Páginas de Carimbos (${passportEvents.length})`, icon: Stamp },
                { id: 'rewards', label: 'Recompensa Final', icon: Gift },
                { id: 'history', label: 'Histórico & Regulamento', icon: BookOpen },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveSubTab(tab.id)}
                  className={`min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                    activeSubTab === tab.id
                      ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                      : 'bg-white border border-[#0B3B5A]/12 text-[#0B3B5A] hover:bg-[#F1F6F6]'
                  }`}
                >
                  <Icon className={`w-3.5 h-3.5 ${activeSubTab === tab.id ? 'text-[#8BC34A]' : 'text-[#2F7D24]'}`} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Feedback de Validação / Resgate */}
      {statusFeedback && (
        <div
          className={`rounded-2xl p-4 text-xs flex items-start gap-2.5 border ${
            statusFeedback.type === 'success'
              ? 'bg-[#0B3B5A]/10 border-[#0B3B5A]/25 text-[#0B3B5A]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {statusFeedback.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{statusFeedback.message}</span>
        </div>
      )}

      {/* =====================================================================
          PÁGINA 1: CARIMBOS CONQUISTADOS & PENDENTES (IDENTIDADE DE PASSAPORTE)
          ===================================================================== */}
      {activeSubTab === 'stamps' && (
        <section className="space-y-6">
          <div className="rounded-3xl bg-[#F8FBFB] border border-[#0B3B5A]/15 p-5 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-3 border-b border-[#0B3B5A]/10 pb-4">
              <div>
                <div className="text-xs font-semibold text-[#2F7D24]">
                  Página Oficial de Carimbos · Edição {editionYear}
                </div>
                <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                  Eventos Oficiais da Comunidade
                </h2>
              </div>
              <span className="text-xs text-[#16232D]/65 font-mono tabular-nums">
                {earnedOfficialCount} de {totalOfficialCount} conquistados ·{' '}
                {Math.max(0, totalOfficialCount - earnedOfficialCount)} pendentes
              </span>
            </div>

            {officialCountingEvents.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-6 text-center text-xs text-[#16232D]/70">
                Nenhum evento oficial registrado para a Edição {editionYear}.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                {officialCountingEvents.map((evt, idx) => {
                  const earned = validCheckinByEventId.get(evt.eventId);
                  const tiltClass =
                    idx % 3 === 0 ? '-rotate-3' : idx % 3 === 1 ? 'rotate-2' : '-rotate-2';

                  return (
                    <article
                      key={evt.eventId}
                      className={`rounded-2xl p-5 flex flex-col items-center text-center justify-between gap-4 border transition-colors ${
                        earned
                          ? 'bg-white border-[#8BC34A] shadow-xs'
                          : 'bg-[#F1F6F6]/70 border-dashed border-[#0B3B5A]/25'
                      }`}
                    >
                      <div className="w-full flex items-center justify-between text-[11px] font-mono tabular-nums text-[#16232D]/65">
                        <span>{evt.startDate}</span>
                        <span
                          className={
                            earned
                              ? 'font-semibold text-[#2F7D24]'
                              : 'font-semibold text-amber-800'
                          }
                        >
                          {earned ? 'Carimbado' : 'Pendente'}
                        </span>
                      </div>

                      {/* Espaço circular do carimbo com estética de tinta carimbada */}
                      <div
                        className={`relative w-36 h-36 rounded-full p-2 flex items-center justify-center ${
                          earned
                            ? `border-2 border-dashed border-[#0B3B5A]/45 bg-[#F8FBFB] shadow-sm ${tiltClass}`
                            : 'border-2 border-dashed border-[#0B3B5A]/20 bg-[#E1ECEC]/60'
                        }`}
                      >
                        <div
                          className={`w-full h-full rounded-full p-1 flex items-center justify-center ${
                            earned
                              ? 'border-2 border-[#8BC34A] bg-white'
                              : 'border border-[#0B3B5A]/15 bg-[#F1F6F6]'
                          }`}
                        >
                          {evt.passStampImageUrl ? (
                            <div className="w-full h-full rounded-full overflow-hidden">
                              <ResilientImage
                                src={evt.passStampImageUrl}
                                alt={`Carimbo ${evt.title}`}
                                className={`w-full h-full object-cover transition-all duration-500 motion-reduce:transition-none ${
                                  earned ? 'contrast-105' : 'grayscale opacity-35'
                                }`}
                              />
                            </div>
                          ) : (
                            <Stamp
                              className={`w-10 h-10 ${
                                earned ? 'text-[#0B3B5A]' : 'text-[#0B3B5A]/25'
                              }`}
                            />
                          )}
                        </div>

                        {earned && (
                          <div className="absolute -bottom-1 -right-1 w-8 h-8 rounded-full bg-[#0B3B5A] text-[#8BC34A] border-2 border-white flex items-center justify-center shadow-xs">
                            <CheckCircle2 className="w-4 h-4" />
                          </div>
                        )}
                      </div>

                      <div className="space-y-1">
                        <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A] leading-tight">
                          {evt.title}
                        </h3>
                        <p className="text-[11px] text-[#16232D]/70">
                          {evt.passStampSubtitle || evt.location}
                        </p>
                        {earned ? (
                          <p className="text-[11px] font-mono tabular-nums text-[#2F7D24] pt-1">
                            Validado em {formatCheckinDate(earned.checkedInAtIso)}
                          </p>
                        ) : (
                          <p className="text-[11px] text-[#16232D]/55 pt-1">
                            {evt.status === EventStatus.DRAFT
                              ? 'Evento oficial em preparação · Pendente'
                              : 'Escaneie o QR Code no local do evento'}
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}

            {/* Eventos Extras do Ano (QR ativo, mas não alteram requisitos da coleção oficial) */}
            {extraNonCountingEvents.length > 0 && (
              <div className="pt-6 border-t border-[#0B3B5A]/10 space-y-4">
                <div>
                  <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A]">
                    Eventos Extras & Especiais ({extraNonCountingEvents.length})
                  </h3>
                  <p className="text-xs text-[#16232D]/65">
                    Registre sua participação com carimbo comemorativo — eventos extras possuem QR Code próprio e não alteram os requisitos da coleção oficial.
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {extraNonCountingEvents.map((evt) => {
                    const earned = validCheckinByEventId.get(evt.eventId);
                    return (
                      <div
                        key={evt.eventId}
                        className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 flex items-center gap-3.5"
                      >
                        <div className="w-16 h-16 rounded-full overflow-hidden border-2 border-dashed border-[#0B3B5A]/25 shrink-0 bg-[#F8FBFB] flex items-center justify-center p-0.5">
                          {evt.passStampImageUrl ? (
                            <ResilientImage
                              src={evt.passStampImageUrl}
                              alt={evt.title}
                              className={`w-full h-full rounded-full object-cover ${earned ? '' : 'grayscale opacity-35'}`}
                            />
                          ) : (
                            <Sparkles className="w-6 h-6 text-[#2F7D24]" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] text-[#2F7D24] font-medium">
                            Evento Extra · {evt.startDate}
                          </div>
                          <div className="font-editorial text-base font-semibold text-[#0B3B5A] truncate">
                            {evt.title}
                          </div>
                          <div className="text-[11px] text-[#16232D]/65">
                            {earned ? 'Carimbo conquistado' : 'Pendente'}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* =====================================================================
          PÁGINA 2: RECOMPENSA FINAL (REGRA ÚNICA — COLEÇÃO COMPLETA)
          ===================================================================== */}
      {activeSubTab === 'rewards' && (
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                Recompensa Final · Chácara Pass {editionYear}
              </h2>
              <p className="text-xs text-[#16232D]/70">
                Regra única da edição: a elegibilidade é liberada exclusivamente ao completar todos os {totalOfficialCount} eventos oficiais.
              </p>
            </div>
          </div>

          {activeFinalRewards.length === 0 ? (
            <div className="rounded-3xl bg-white border border-[#8BC34A]/65 p-8 text-center text-xs text-[#16232D]/75 space-y-3">
              <Gift className="w-9 h-9 text-[#8BC34A] mx-auto" />
              <p className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                Recompensa final será definida pela organização
              </p>
              <p className="max-w-lg mx-auto leading-relaxed">
                A Edição {editionYear} já está em andamento. Assim que a organização cadastrar a recompensa final no painel oficial, ela aparecerá aqui automaticamente para todos os moradores que completarem a coleção ({earnedOfficialCount} de {totalOfficialCount} eventos oficiais).
              </p>
              {isCollectionComplete && (
                <div className="inline-block rounded-2xl bg-[#0B3B5A] text-[#F1F6F6] px-4 py-2.5 font-semibold">
                  {buildPassCompletionMessage(editionYear)}
                </div>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {activeFinalRewards.map((reward) => {
                const myRedemption = redemptions.find((r) => r.rewardId === reward.rewardId);
                const outOfStock =
                  reward.totalQuantity > 0 && reward.redeemedCount >= reward.totalQuantity;
                const remaining = Math.max(0, totalOfficialCount - earnedOfficialCount);

                return (
                  <article
                    key={reward.rewardId}
                    className="rounded-3xl bg-white border border-[#8BC34A] shadow-sm overflow-hidden flex flex-col justify-between"
                  >
                    <div className="p-5 sm:p-6 space-y-4">
                      <div className="flex items-start gap-4">
                        <div className="w-20 h-20 rounded-2xl overflow-hidden border border-[#0B3B5A]/15 bg-[#F8FBFB] shrink-0 flex items-center justify-center">
                          {reward.imageUrl ? (
                            <ResilientImage
                              src={reward.imageUrl}
                              alt={reward.name}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <Gift className="w-8 h-8 text-[#2F7D24]" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="text-[11px] font-semibold text-[#2F7D24]">
                            Recompensa Final · Coleção Completa
                            {reward.sponsorName ? ` · ${reward.sponsorName}` : ''}
                          </div>
                          <h3 className="font-editorial text-xl font-semibold text-[#0B3B5A] leading-snug">
                            {reward.name}
                          </h3>
                          <p className="text-xs text-[#16232D]/75 leading-relaxed">
                            {reward.description}
                          </p>
                        </div>
                      </div>

                      {/* Elegibilidade: Coleção Completa */}
                      <div className="rounded-xl bg-[#F1F6F6] p-3.5 space-y-2 text-xs">
                        <div className="flex items-center justify-between font-mono tabular-nums">
                          <span className="text-[#0B3B5A] font-semibold">
                            Progresso: {earnedOfficialCount} de {totalOfficialCount} eventos
                          </span>
                          <span className={isCollectionComplete ? 'text-[#2F7D24] font-semibold' : 'text-[#16232D]/65'}>
                            {isCollectionComplete
                              ? 'Elegível'
                              : `Faltam ${remaining} ${remaining === 1 ? 'evento' : 'eventos'}`}
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-white overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#0B3B5A]"
                            style={{ width: `${progressPercent}%` }}
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#16232D]/65">
                          <span>
                            Disponibilidade:{' '}
                            {reward.totalQuantity === 0
                              ? 'Para todos os elegíveis'
                              : `${Math.max(0, reward.totalQuantity - reward.redeemedCount)} de ${reward.totalQuantity}`}
                          </span>
                          {reward.validUntil && <span>Validade: {reward.validUntil}</span>}
                        </div>
                      </div>

                      {reward.redemptionCriteria && (
                        <p className="text-[11px] text-[#16232D]/70 leading-relaxed">
                          <strong className="text-[#0B3B5A]">Critérios de entrega:</strong>{' '}
                          {reward.redemptionCriteria}
                        </p>
                      )}
                    </div>

                    <div className="px-5 sm:px-6 pb-5 pt-3 border-t border-[#0B3B5A]/10">
                      {myRedemption ? (
                        <div className="rounded-2xl bg-[#0B3B5A] text-[#F1F6F6] p-3.5 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="text-[10px] uppercase tracking-wider text-[#8BC34A]">
                              Código Digital de Resgate
                            </div>
                            <div className="font-mono text-lg font-bold tracking-wider tabular-nums">
                              {myRedemption.redemptionCode}
                            </div>
                          </div>
                          <span className="text-xs font-semibold text-[#8BC34A]">
                            {PASS_REDEMPTION_STATUS_LABELS[myRedemption.status]}
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={
                            !isCollectionComplete || outOfStock || requestingRewardId === reward.rewardId
                          }
                          onClick={() => void handleRequestRedemption(reward)}
                          className="w-full min-h-[44px] px-4 py-2.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] disabled:opacity-45 inline-flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <Award className="w-4 h-4 text-[#8BC34A]" />
                          <span>
                            {outOfStock
                              ? 'Quantidade esgotada'
                              : !isCollectionComplete
                                ? `Complete todos os ${totalOfficialCount} eventos oficiais para liberar`
                                : requestingRewardId === reward.rewardId
                                  ? 'Gerando código...'
                                  : 'Gerar Código de Resgate'}
                          </span>
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* =====================================================================
          PÁGINA 3: HISTÓRICO DE PARTICIPAÇÃO (TODAS AS EDIÇÕES) & REGULAMENTO
          ===================================================================== */}
      {activeSubTab === 'history' && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Histórico */}
          <div className="lg:col-span-7 rounded-3xl bg-white border border-[#0B3B5A]/10 p-6 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <History className="w-5 h-5 text-[#2F7D24]" />
                <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                  Histórico de Carimbos Validados
                </h2>
              </div>
              <span className="text-xs font-mono text-[#16232D]/60 tabular-nums">
                {validCheckinsChronological.length} total
              </span>
            </div>

            {validCheckinsChronological.length === 0 ? (
              <div className="rounded-2xl bg-[#F1F6F6] p-6 text-center text-xs text-[#16232D]/70">
                Você ainda não possui check-ins validados. Escaneie o QR Code no próximo evento da comunidade para inaugurar seu passaporte!
              </div>
            ) : (
              <div className="divide-y divide-[#0B3B5A]/10">
                {validCheckinsChronological.map((c) => {
                  const ev = eventTitleLookup.get(c.eventId);
                  return (
                    <div key={c.checkinId} className="py-3.5 flex items-center gap-3.5">
                      <div className="w-12 h-12 rounded-full overflow-hidden border border-[#8BC34A] bg-[#F8FBFB] shrink-0 flex items-center justify-center">
                        {ev?.passStampImageUrl ? (
                          <ResilientImage
                            src={ev.passStampImageUrl}
                            alt={ev.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Calendar className="w-5 h-5 text-[#0B3B5A]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-semibold text-sm text-[#0B3B5A] truncate">
                          {ev?.title || c.eventId}
                        </div>
                        <div className="text-[11px] text-[#16232D]/65 font-mono tabular-nums">
                          Edição {c.editionYear} · {formatCheckinDate(c.checkedInAtIso)} ·{' '}
                          {PASS_CHECKIN_SOURCE_LABELS[c.source]}
                        </div>
                      </div>
                      <span className="text-[11px] font-semibold text-[#2F7D24] shrink-0">
                        {c.countsForEdition ? 'Oficial' : 'Extra'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Regulamento Oficial */}
          <div className="lg:col-span-5 rounded-3xl bg-[#F8FBFB] border border-[#0B3B5A]/15 p-6 space-y-3">
            <div className="flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-[#2F7D24]" />
              <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
                Regulamento · Edição {editionYear}
              </h2>
            </div>
            <div className="text-xs text-[#16232D]/80 leading-relaxed whitespace-pre-line">
              {edition.regulationText || DEFAULT_EDITION_2027_REGULATION}
            </div>
          </div>
        </section>
      )}

      {/* Modal Scanner de QR Code */}
      {scannerOpen && (
        <QrScannerModal
          busy={validatingQr}
          onDetected={(payload) => void handleQrDetected(payload)}
          onClose={() => setScannerOpen(false)}
        />
      )}

      {/* Overlay de Animação de Conquista do Carimbo */}
      {conquestModal && (
        <StampConquestOverlay
          eventTitle={conquestModal.eventTitle}
          stampImageUrl={conquestModal.stampImageUrl}
          checkedInAtIso={conquestModal.checkedInAtIso}
          message={conquestModal.message}
          editionCompleted={conquestModal.editionCompleted}
          completionMessage={conquestModal.completionMessage}
          onClose={() => setConquestModal(null)}
        />
      )}
    </div>
  );
};
