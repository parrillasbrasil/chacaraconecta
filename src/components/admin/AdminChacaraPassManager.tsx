/**
 * CHÁCARA CONECTA — PAINEL ADMINISTRATIVO DO CHÁCARA PASS DIGITAL (CICLO C14)
 * Desenvolvido por MODTRAX | Versão 0.2.0
 *
 * Exclusivo para o Gestor Geral (canManageChacaraPass).
 * Contém ZERO indicadores financeiros — estritamente participação em eventos:
 * 1. Indicadores de Participação (8 KPIs oficiais)
 * 2. QR Codes & Check-ins por Evento (com auditoria e correções justificadas)
 * 3. Edição Anual, Eventos Oficiais Auditados & Rascunhos 2027
 * 4. Recompensa Final (Coleção Completa), Moradores Elegíveis, Entrega & CSV
 * 5. Trilha de Auditoria Imutável
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Compass,
  Download,
  Edit3,
  Gift,
  History,
  Loader2,
  Lock,
  Plus,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  Users,
  UserX,
  X,
} from 'lucide-react';
import {
  buildEligibleResidentsCsv,
  canManageChacaraPass,
  CommunityEvent,
  computePassParticipationMetrics,
  EDITION_2027_OFFICIAL_TEMPLATES,
  EVENT_STATUS_LABELS,
  getOfficialEventsForEdition,
  listFullCollectionEligibleResidents,
  PASS_AUDIT_ACTION_LABELS,
  PASS_CHECKIN_SOURCE_LABELS,
  PASS_REDEMPTION_STATUS_LABELS,
  PassAuditLog,
  PassCheckin,
  PassEdition,
  PassEditionStatus,
  PassReward,
  PassRewardRedemption,
  PassRewardStatus,
  ROLE_LABELS,
} from '../../domain/models';
import {
  compressStampOrRewardImage,
  confirmOrCancelPassRedemptionInFirestore,
  DEFAULT_EDITION_2027_REGULATION,
  deletePassRewardFromFirestore,
  initializeEdition2027DraftsInFirestore,
  listAllTenantPassCheckinsFromFirestore,
  listAllTenantPassRedemptionsFromFirestore,
  listPassAuditLogsFromFirestore,
  listPassEditionsFromFirestore,
  listPassRewardsFromFirestore,
  recordFinalRewardDeliveryByAdminInFirestore,
  savePassEditionInFirestore,
  savePassRewardInFirestore,
  updateEditionOfficialEventsInFirestore,
  updatePassCheckinStatusInFirestore,
} from '../../services/chacaraPassService';
import {
  DEMO_PASS_2027_EVENTS,
  DEMO_PASS_CHECKINS,
  DEMO_PASS_EDITIONS,
  DEMO_PASS_REWARDS,
} from '../../data/demoData';
import { isDemoDataEnabled } from '../../services/firebaseConfig';
import { useTenant } from '../../context/TenantContext';
import { ImageUploadSpecBadge, ResilientImage } from '../ui/DesignSystem';
import { EventQrCodeModal } from './EventQrCodeModal';

type PassAdminSubTab = 'metrics' | 'qr_checkins' | 'edition' | 'rewards' | 'audit';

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

export const AdminChacaraPassManager: React.FC = () => {
  const {
    activeTenant,
    activeRole,
    firebaseUser,
    events,
    sponsors,
    refreshEvents,
  } = useTenant();

  const canManage = canManageChacaraPass(activeRole);
  const isLiveSession = Boolean(firebaseUser && firebaseUser.emailVerified);
  const actorName = firebaseUser?.displayName || 'Gestor Geral';

  const [subTab, setSubTab] = useState<PassAdminSubTab>('metrics');
  const [selectedYear, setSelectedYear] = useState<number>(2027);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  // Estado dos dados do Chácara Pass
  const allowDemo = isDemoDataEnabled();
  const [editions, setEditions] = useState<PassEdition[]>(() =>
    allowDemo ? DEMO_PASS_EDITIONS : [],
  );
  const [checkins, setCheckins] = useState<PassCheckin[]>(() =>
    allowDemo ? DEMO_PASS_CHECKINS : [],
  );
  const [rewards, setRewards] = useState<PassReward[]>(() =>
    allowDemo ? DEMO_PASS_REWARDS : [],
  );
  const [redemptions, setRedemptions] = useState<PassRewardRedemption[]>([]);
  const [auditLogs, setAuditLogs] = useState<PassAuditLog[]>([]);

  // Modal de QR Code do evento
  const [qrModalEvent, setQrModalEvent] = useState<CommunityEvent | null>(null);

  // Filtros e correção na lista de check-ins
  const [checkinSearch, setCheckinSearch] = useState('');
  const [checkinEventFilter, setCheckinEventFilter] = useState<string>('all');
  const [correctingCheckin, setCorrectingCheckin] = useState<PassCheckin | null>(null);
  const [correctionReason, setCorrectionReason] = useState('');

  // Formulário da Edição Anual & Eventos Oficiais Auditados (C14.3)
  const [edTitle, setEdTitle] = useState(DEMO_PASS_EDITIONS[0].title);
  const [edSubtitle, setEdSubtitle] = useState(DEMO_PASS_EDITIONS[0].coverSubtitle || '');
  const [edFinalHighlight, setEdFinalHighlight] = useState(
    DEMO_PASS_EDITIONS[0].finalRewardHighlight || '',
  );
  const [edRegulation, setEdRegulation] = useState(DEFAULT_EDITION_2027_REGULATION);
  const [edStatus, setEdStatus] = useState<PassEditionStatus>('active');
  const [selectedOfficialIds, setSelectedOfficialIds] = useState<string[]>([]);
  const [officialChangeReason, setOfficialChangeReason] = useState('');

  // Editor da Recompensa Final (Regra Única: Coleção Completa — C14.3)
  const [rewardModalOpen, setRewardModalOpen] = useState(false);
  const [editingRewardId, setEditingRewardId] = useState<string | null>(null);
  const [rwName, setRwName] = useState('');
  const [rwDescription, setRwDescription] = useState('');
  const [rwImageUrl, setRwImageUrl] = useState('');
  const [rwSponsorId, setRwSponsorId] = useState('');
  const [rwTotalQuantity, setRwTotalQuantity] = useState(0);
  const [rwValidUntil, setRwValidUntil] = useState('2027-12-18');
  const [rwCriteria, setRwCriteria] = useState('');
  const [rwStatus, setRwStatus] = useState<PassRewardStatus>('active');
  const [redemptionSearch, setRedemptionSearch] = useState('');
  const [deliveringUserId, setDeliveringUserId] = useState<string | null>(null);

  const loadAllPassAdminData = useCallback(async () => {
    setLoading(true);
    try {
      if (isLiveSession && canManage) {
        const [edList, ckList, rwList, rdList, logList] = await Promise.all([
          listPassEditionsFromFirestore(activeTenant.tenantId).catch(() => []),
          listAllTenantPassCheckinsFromFirestore(activeTenant.tenantId).catch(() => []),
          listPassRewardsFromFirestore(activeTenant.tenantId).catch(() => []),
          listAllTenantPassRedemptionsFromFirestore(activeTenant.tenantId).catch(() => []),
          listPassAuditLogsFromFirestore(activeTenant.tenantId).catch(() => []),
        ]);
        const effectiveEditions =
          edList.length > 0 ? edList : allowDemo ? DEMO_PASS_EDITIONS : [];
        setEditions(effectiveEditions);
        setCheckins(ckList);
        setRewards(rwList);
        setRedemptions(rdList);
        setAuditLogs(logList);

        const activeEd =
          effectiveEditions.find((e) => e.editionYear === selectedYear) || effectiveEditions[0];
        if (activeEd) {
          setEdTitle(activeEd.title);
          setEdSubtitle(activeEd.coverSubtitle || '');
          setEdFinalHighlight(activeEd.finalRewardHighlight || '');
          setEdRegulation(activeEd.regulationText || DEFAULT_EDITION_2027_REGULATION);
          setEdStatus(activeEd.status);
        }
      } else {
        setEditions(allowDemo ? DEMO_PASS_EDITIONS : []);
        setCheckins(allowDemo ? DEMO_PASS_CHECKINS : []);
        setRewards(allowDemo ? DEMO_PASS_REWARDS : []);
        setRedemptions([]);
        setAuditLogs([]);
      }
    } finally {
      setLoading(false);
    }
  }, [activeTenant.tenantId, allowDemo, canManage, isLiveSession, selectedYear]);

  useEffect(() => {
    void loadAllPassAdminData();
  }, [loadAllPassAdminData]);

  const activeEdition = useMemo(
    () => editions.find((e) => e.editionYear === selectedYear),
    [editions, selectedYear],
  );

  // Eventos da edição selecionada (usa eventos reais do tenant; se vazio em demo, usa templates 2027)
  const editionEvents = useMemo(() => {
    const matched = events.filter(
      (evt) => (evt.passEditionYear ?? Number(evt.startDate.slice(0, 4)) ?? 2027) === selectedYear,
    );
    if (matched.length > 0) {
      return [...matched].sort((a, b) => a.startDate.localeCompare(b.startDate));
    }
    return isLiveSession || !allowDemo ? [] : DEMO_PASS_2027_EVENTS;
  }, [allowDemo, events, isLiveSession, selectedYear]);

  const officialEvents = useMemo(
    () =>
      getOfficialEventsForEdition(editionEvents, selectedYear, activeEdition?.officialEventIds),
    [activeEdition?.officialEventIds, editionEvents, selectedYear],
  );

  // Sincroniza checkboxes de eventos oficiais quando edição/eventos mudam
  useEffect(() => {
    setSelectedOfficialIds(officialEvents.map((e) => e.eventId));
  }, [officialEvents]);

  const hasCheckinsInEdition = useMemo(
    () => checkins.some((c) => c.editionYear === selectedYear && c.status === 'valid'),
    [checkins, selectedYear],
  );

  const editionRewards = useMemo(
    () => rewards.filter((r) => r.editionYear === selectedYear),
    [rewards, selectedYear],
  );

  const primaryFinalReward = useMemo(
    () =>
      editionRewards.find((r) => r.status === 'active') ||
      editionRewards[0] ||
      undefined,
    [editionRewards],
  );

  const rawEligibleResidents = useMemo(
    () =>
      listFullCollectionEligibleResidents({
        events: editionEvents,
        checkins,
        editionYear: selectedYear,
        configuredOfficialEventIds: activeEdition?.officialEventIds,
      }),
    [activeEdition?.officialEventIds, checkins, editionEvents, selectedYear],
  );

  const eligibleResidents = useMemo(
    () =>
      rawEligibleResidents.map((item) => {
        const delivery = redemptions.find(
          (r) =>
            r.userId === item.userId &&
            r.editionYear === selectedYear &&
            r.status !== 'cancelled' &&
            (!primaryFinalReward || r.rewardId === primaryFinalReward.rewardId),
        );
        return {
          ...item,
          rewardDelivered: delivery?.status === 'redeemed',
          redemptionCode: delivery?.redemptionCode,
          deliveredAtIso: delivery?.redeemedAtIso,
        };
      }),
    [primaryFinalReward, rawEligibleResidents, redemptions, selectedYear],
  );

  const metrics = useMemo(
    () =>
      computePassParticipationMetrics({
        events: editionEvents,
        checkins,
        rewards,
        redemptions,
        editionYear: selectedYear,
        configuredOfficialEventIds: activeEdition?.officialEventIds,
      }),
    [activeEdition?.officialEventIds, checkins, editionEvents, redemptions, rewards, selectedYear],
  );

  const eventTitleMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const evt of [...DEMO_PASS_2027_EVENTS, ...events]) {
      map.set(evt.eventId, evt.title);
    }
    return map;
  }, [events]);

  const filteredCheckins = useMemo(() => {
    const term = checkinSearch.trim().toLowerCase();
    return checkins.filter((c) => {
      if (checkinEventFilter !== 'all' && c.eventId !== checkinEventFilter) return false;
      if (!term) return true;
      const evTitle = (eventTitleMap.get(c.eventId) || c.eventId).toLowerCase();
      return (
        c.residentDisplayName.toLowerCase().includes(term) ||
        evTitle.includes(term) ||
        c.userId.toLowerCase().includes(term)
      );
    });
  }, [checkinEventFilter, checkinSearch, checkins, eventTitleMap]);

  const handleInitialize2027Drafts = async () => {
    if (!canManage) return;
    setFeedback(null);
    if (!isLiveSession) {
      setFeedback({
        type: 'error',
        message:
          'Entre com sua conta verificada de Gestor Geral para gerar e persistir os 6 rascunhos oficiais da Edição 2027 no Cloud Firestore.',
      });
      return;
    }
    setBusy(true);
    try {
      const { createdEvents, skippedCount } = await initializeEdition2027DraftsInFirestore({
        tenantId: activeTenant.tenantId,
        existingEvents: events,
        actorDisplayName: actorName,
      });
      await refreshEvents();
      await loadAllPassAdminData();
      setFeedback({
        type: 'success',
        message:
          createdEvents.length > 0
            ? `${createdEvents.length} evento(s) oficiais da Edição 2027 criados como Rascunho (com carimbo ilustrado e QR Code exclusivo). ${skippedCount} já existiam e foram preservados.`
            : 'Todos os 6 eventos oficiais da Edição 2027 já existem neste tenant e foram preservados intactos.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível gerar os rascunhos da Edição 2027.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveEdition = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setFeedback(null);
    setBusy(true);
    try {
      const isExistingInFirestore = editions.some(
        (ed) => ed.editionYear === selectedYear && !ed.isDemoData,
      );
      if (isLiveSession) {
        const saved = await savePassEditionInFirestore({
          tenantId: activeTenant.tenantId,
          editionYear: selectedYear,
          title: edTitle,
          coverSubtitle: edSubtitle,
          regulationText: edRegulation,
          finalRewardHighlight: edFinalHighlight,
          officialEventIds: activeEdition?.officialEventIds,
          status: edStatus,
          isExisting: isExistingInFirestore,
          actorDisplayName: actorName,
        });
        setEditions((prev) => [
          saved,
          ...prev.filter((item) => item.editionId !== saved.editionId),
        ]);
        await loadAllPassAdminData();
        setFeedback({
          type: 'success',
          message: `Edição ${selectedYear} do Chácara Pass salva no Cloud Firestore.`,
        });
      } else {
        setFeedback({
          type: 'error',
          message: 'Faça login como Gestor Geral verificado para salvar alterações da edição no Firestore.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao salvar edição.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveOfficialEvents = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setFeedback(null);
    if (!isLiveSession) {
      setFeedback({
        type: 'error',
        message: 'Faça login como Gestor Geral verificado para alterar os eventos oficiais da edição.',
      });
      return;
    }
    if (selectedOfficialIds.length === 0) {
      setFeedback({
        type: 'error',
        message: 'Selecione ao menos 1 evento oficial obrigatório para a edição.',
      });
      return;
    }
    setBusy(true);
    try {
      const savedEdition = await updateEditionOfficialEventsInFirestore({
        tenantId: activeTenant.tenantId,
        edition: activeEdition || {
          ...DEMO_PASS_EDITIONS[0],
          editionId: String(selectedYear),
          tenantId: activeTenant.tenantId,
          editionYear: selectedYear,
          title: edTitle,
          coverSubtitle: edSubtitle || undefined,
          regulationText: edRegulation,
          finalRewardHighlight: edFinalHighlight || undefined,
          status: edStatus,
        },
        officialEventIds: selectedOfficialIds,
        editionEvents,
        reason: officialChangeReason,
        actorDisplayName: actorName,
        isExistingEditionDoc: Boolean(activeEdition && !activeEdition.isDemoData),
      });
      setEditions((prev) => [
        savedEdition,
        ...prev.filter((item) => item.editionId !== savedEdition.editionId),
      ]);
      setOfficialChangeReason('');
      await refreshEvents();
      await loadAllPassAdminData();
      setFeedback({
        type: 'success',
        message: `Eventos oficiais da Edição ${selectedYear} atualizados (${selectedOfficialIds.length} obrigatórios) e registrados na trilha imutável de auditoria. Todos os check-ins já conquistados foram preservados.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao atualizar eventos oficiais da edição.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleExportEligibleCsv = () => {
    const csv = buildEligibleResidentsCsv(selectedYear, rawEligibleResidents, redemptions);
    const blob = new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `chacara-pass-${selectedYear}-elegiveis-colecao-completa.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setFeedback({
      type: 'success',
      message: `Lista de ${eligibleResidents.length} morador(es) elegível(is) exportada em CSV (sem dados sensíveis).`,
    });
  };

  const handleDeliverFinalReward = async (resident: {
    userId: string;
    residentDisplayName: string;
  }) => {
    if (!canManage || !isLiveSession) {
      setFeedback({
        type: 'error',
        message: 'Faça login como Gestor Geral verificado para registrar a entrega oficial da recompensa.',
      });
      return;
    }
    if (!primaryFinalReward) {
      setFeedback({
        type: 'error',
        message: 'Cadastre primeiro a Recompensa Final da edição antes de registrar a entrega.',
      });
      return;
    }
    setDeliveringUserId(resident.userId);
    setFeedback(null);
    try {
      const delivered = await recordFinalRewardDeliveryByAdminInFirestore({
        tenantId: activeTenant.tenantId,
        editionYear: selectedYear,
        reward: primaryFinalReward,
        targetUserId: resident.userId,
        residentDisplayName: resident.residentDisplayName,
        actorDisplayName: actorName,
      });
      setRedemptions((prev) => [
        delivered,
        ...prev.filter((r) => r.redemptionId !== delivered.redemptionId),
      ]);
      await loadAllPassAdminData();
      setFeedback({
        type: 'success',
        message: `Entrega da recompensa "${primaryFinalReward.name}" registrada para ${resident.residentDisplayName} (Código ${delivered.redemptionCode}). Entregas duplicadas estão bloqueadas.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao registrar entrega da recompensa.',
      });
    } finally {
      setDeliveringUserId(null);
    }
  };

  const openCreateRewardModal = () => {
    setEditingRewardId(null);
    setRwName('');
    setRwDescription('');
    setRwImageUrl('');
    setRwSponsorId('');
    setRwTotalQuantity(0);
    setRwValidUntil(`${selectedYear}-12-18`);
    setRwCriteria('Apresentar identificação ou código digital de resgate no posto da organização durante o evento de encerramento.');
    setRwStatus('active');
    setRewardModalOpen(true);
  };

  const openEditRewardModal = (rw: PassReward) => {
    setEditingRewardId(rw.rewardId);
    setRwName(rw.name);
    setRwDescription(rw.description);
    setRwImageUrl(rw.imageUrl || '');
    setRwSponsorId(rw.sponsorId || '');
    setRwTotalQuantity(rw.totalQuantity);
    setRwValidUntil(rw.validUntil || '');
    setRwCriteria(rw.redemptionCriteria || '');
    setRwStatus(rw.status);
    setRewardModalOpen(true);
  };

  const handleRewardImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressStampOrRewardImage(file);
      setRwImageUrl(compressed);
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao processar imagem da recompensa.',
      });
    }
  };

  const handleSaveReward = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setFeedback(null);
    if (!isLiveSession) {
      setFeedback({
        type: 'error',
        message: 'Faça login como Gestor Geral verificado para cadastrar a recompensa final no Firestore.',
      });
      return;
    }
    setBusy(true);
    try {
      const rewardId =
        editingRewardId ||
        `rw-${selectedYear}-final-${Date.now().toString(36)}`;
      const linkedSponsor = sponsors.find((s) => s.sponsorId === rwSponsorId);
      const existing = rewards.find((r) => r.rewardId === rewardId && !r.isDemoData);
      const fullOfficialCount = Math.max(1, officialEvents.length);

      const saved = await savePassRewardInFirestore(
        {
          rewardId,
          tenantId: activeTenant.tenantId,
          editionYear: selectedYear,
          name: rwName,
          description: rwDescription,
          imageUrl: rwImageUrl || undefined,
          sponsorId: linkedSponsor?.sponsorId,
          sponsorName: linkedSponsor?.companyName,
          // C14.3: SEMPRE exige coleção completa (todos os eventos oficiais da edição)
          requiredStamps: fullOfficialCount,
          eligibleEventIds: [],
          isFinalEventBenefit: true,
          totalQuantity: Number(rwTotalQuantity) || 0,
          redeemedCount: existing?.redeemedCount ?? 0,
          validUntil: rwValidUntil || undefined,
          redemptionCriteria: rwCriteria || undefined,
          status: rwStatus,
        },
        Boolean(existing),
      );
      setRewards((prev) => [
        ...prev.filter((r) => r.rewardId !== saved.rewardId),
        saved,
      ]);
      setRewardModalOpen(false);
      setFeedback({
        type: 'success',
        message: `Recompensa final "${saved.name}" salva para a Edição ${selectedYear} (elegibilidade exclusiva para quem completar todos os ${fullOfficialCount} eventos oficiais).`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Falha ao salvar recompensa final.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteReward = async (rw: PassReward) => {
    if (!canManage || !isLiveSession) return;
    setBusy(true);
    setFeedback(null);
    try {
      await deletePassRewardFromFirestore(activeTenant.tenantId, rw.rewardId);
      setRewards((prev) => prev.filter((item) => item.rewardId !== rw.rewardId));
      setFeedback({
        type: 'success',
        message: `Recompensa "${rw.name}" removida.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao remover recompensa.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleRedemptionStatusChange = async (
    redemption: PassRewardRedemption,
    nextStatus: 'redeemed' | 'cancelled',
  ) => {
    if (!canManage || !isLiveSession) return;
    setBusy(true);
    setFeedback(null);
    try {
      const reward = rewards.find((r) => r.rewardId === redemption.rewardId);
      const updated = await confirmOrCancelPassRedemptionInFirestore({
        tenantId: activeTenant.tenantId,
        redemption,
        reward,
        nextStatus,
        actorDisplayName: actorName,
      });
      setRedemptions((prev) =>
        prev.map((r) => (r.redemptionId === updated.redemptionId ? updated : r)),
      );
      await loadAllPassAdminData();
      setFeedback({
        type: 'success',
        message:
          nextStatus === 'redeemed'
            ? `Resgate ${redemption.redemptionCode} confirmado e auditado.`
            : `Resgate ${redemption.redemptionCode} cancelado.`,
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao atualizar resgate.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmCheckinCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!correctingCheckin || !canManage || !isLiveSession) return;
    const nextStatus =
      correctingCheckin.status === 'valid' ? 'revoked_by_admin' : 'valid';
    setBusy(true);
    setFeedback(null);
    try {
      const updated = await updatePassCheckinStatusInFirestore({
        tenantId: activeTenant.tenantId,
        checkin: correctingCheckin,
        nextStatus,
        reason: correctionReason,
        actorDisplayName: actorName,
      });
      setCheckins((prev) =>
        prev.map((c) => (c.checkinId === updated.checkinId ? updated : c)),
      );
      setCorrectingCheckin(null);
      setCorrectionReason('');
      await loadAllPassAdminData();
      setFeedback({
        type: 'success',
        message: 'Registro corrigido e gravado na trilha imutável de auditoria.',
      });
    } catch (err) {
      setFeedback({
        type: 'error',
        message: err instanceof Error ? err.message : 'Erro ao corrigir check-in.',
      });
    } finally {
      setBusy(false);
    }
  };

  const filteredRedemptions = useMemo(() => {
    const term = redemptionSearch.trim().toLowerCase();
    if (!term) return redemptions;
    return redemptions.filter(
      (r) =>
        r.redemptionCode.toLowerCase().includes(term) ||
        r.residentDisplayName.toLowerCase().includes(term),
    );
  }, [redemptionSearch, redemptions]);

  if (!canManage) {
    return (
      <div className="rounded-3xl bg-amber-50 border border-amber-200 p-6 text-xs text-amber-950 flex items-start gap-3">
        <Lock className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <div className="font-semibold text-sm">
            Módulo Restrito ao Gestor geral
          </div>
          <p className="leading-relaxed">
            O perfil ativo (<strong>{ROLE_LABELS[activeRole]}</strong>) não possui permissão para administrar o Chácara Pass Digital, gerar/revogar QR Codes ou gerenciar benefícios e auditoria.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho e Sub-navegação */}
      <div className="rounded-3xl bg-[#143D30] text-[#F5F2E9] p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs font-medium text-[#C8AD77] flex items-center gap-1.5">
            <Compass className="w-4 h-4" />
            <span>Chácara Pass Digital · Painel Exclusivo de Participação (Zero Financeiro)</span>
          </div>
          <h2 className="font-editorial text-2xl font-semibold">
            Edição {selectedYear} · {activeTenant.name}
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedYear}
            onChange={(e) => setSelectedYear(Number(e.target.value))}
            className="rounded-xl bg-[#0D2920] border border-[#C8AD77]/35 px-3 py-2 text-xs font-mono text-[#F5F2E9]"
          >
            <option value={2027}>Edição 2027</option>
            <option value={2026}>Edição 2026</option>
            <option value={2028}>Edição 2028</option>
          </select>
          <button
            type="button"
            onClick={() => void loadAllPassAdminData()}
            className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#C8AD77] ${loading ? 'animate-spin' : ''}`} />
            <span>Sincronizar</span>
          </button>
        </div>
      </div>

      {/* Sub-abas */}
      <div className="flex flex-wrap items-center gap-1.5 bg-white border border-[#143D30]/10 p-1.5 rounded-2xl">
        {(
          [
            { id: 'metrics', label: 'Indicadores (8 KPIs)', icon: BarChart3 },
            { id: 'qr_checkins', label: 'QR Codes & Check-ins', icon: QrCode },
            { id: 'edition', label: 'Edição 2027 & Rascunhos', icon: BookOpen },
            { id: 'rewards', label: 'Recompensas & Resgates', icon: Gift },
            { id: 'audit', label: `Auditoria (${auditLogs.length})`, icon: History },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                subTab === tab.id
                  ? 'bg-[#143D30] text-[#F5F2E9]'
                  : 'text-[#242424]/75 hover:bg-[#F5F2E9] hover:text-[#143D30]'
              }`}
            >
              <Icon className={`w-3.5 h-3.5 ${subTab === tab.id ? 'text-[#C8AD77]' : 'text-[#39775B]'}`} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {feedback && (
        <div
          className={`rounded-2xl p-4 text-xs flex items-start gap-2.5 border ${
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

      {/* =====================================================================
          SUB-ABA 1: PAINEL DE ORGANIZAÇÃO — 8 INDICADORES DE PARTICIPAÇÃO
          ===================================================================== */}
      {subTab === 'metrics' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-1">
              <div className="text-xs text-[#242424]/65">Participantes Únicos</div>
              <div className="font-mono text-2xl font-bold text-[#143D30] tabular-nums">
                {metrics.uniqueParticipants}
              </div>
              <div className="text-[11px] text-[#39775B]">
                Moradores com ao menos 1 check-in válido
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-1">
              <div className="text-xs text-[#242424]/65">Passaportes Ativos</div>
              <div className="font-mono text-2xl font-bold text-[#143D30] tabular-nums">
                {metrics.activePassports}
              </div>
              <div className="text-[11px] text-[#39775B]">
                Edição {selectedYear} em andamento
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-1">
              <div className="text-xs text-[#242424]/65">Carimbos Distribuídos</div>
              <div className="font-mono text-2xl font-bold text-[#143D30] tabular-nums">
                {metrics.totalStampsDistributed}
              </div>
              <div className="text-[11px] text-[#39775B]">
                Somente check-ins validados (sem RSVP)
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-1">
              <div className="text-xs text-[#242424]/65">Participação Recorrente</div>
              <div className="font-mono text-2xl font-bold text-[#39775B] tabular-nums">
                {metrics.recurringParticipants}
              </div>
              <div className="text-[11px] text-[#242424]/65">
                Moradores em 2 ou mais eventos
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-1">
              <div className="text-xs text-[#242424]/65">Todos os Eventos Oficiais</div>
              <div className="font-mono text-2xl font-bold text-[#143D30] tabular-nums">
                {metrics.allOfficialEventsParticipants}
              </div>
              <div className="text-[11px] text-[#39775B] font-mono tabular-nums">
                Meta atual: {metrics.officialEventsTotal} eventos oficiais
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-1">
              <div className="text-xs text-[#242424]/65">Elegíveis (Coleção Completa)</div>
              <div className="font-mono text-2xl font-bold text-[#143D30] tabular-nums">
                {metrics.rewardsUnlockedCount}
              </div>
              <div className="text-[11px] text-[#39775B]">
                Completaram 100% dos eventos oficiais
              </div>
            </div>

            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-1">
              <div className="text-xs text-[#242424]/65">Recompensas Resgatadas</div>
              <div className="font-mono text-2xl font-bold text-[#39775B] tabular-nums">
                {metrics.rewardsRedeemedCount}
              </div>
              <div className="text-[11px] text-[#242424]/65">
                Confirmadas pelo Gestor Geral
              </div>
            </div>

            <div className="rounded-2xl bg-[#FAF8F2] border border-[#C8AD77]/60 p-5 space-y-1">
              <div className="text-xs text-[#143D30] font-semibold">Escopo Operacional</div>
              <div className="font-editorial text-lg font-semibold text-[#143D30]">
                100% Participação
              </div>
              <div className="text-[11px] text-[#242424]/70">
                Sem receitas, despesas ou dados financeiros
              </div>
            </div>
          </div>

          {/* 8º Indicador: Check-ins por Evento */}
          <div className="rounded-3xl bg-white border border-[#143D30]/10 overflow-hidden">
            <div className="px-6 py-4 border-b border-[#143D30]/10 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
                  Check-ins Validados por Evento · Edição {selectedYear}
                </h3>
                <p className="text-xs text-[#242424]/65">
                  Acompanhe a presença real registrada via QR Code em cada evento da comunidade
                </p>
              </div>
            </div>

            {metrics.checkinsByEvent.length === 0 ? (
              <div className="p-8 text-center text-xs text-[#242424]/65 space-y-3">
                <p>Nenhum evento cadastrado para a Edição {selectedYear} ainda.</p>
                <button
                  type="button"
                  onClick={() => setSubTab('edition')}
                  className="px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold cursor-pointer"
                >
                  Ir para Edição 2027 & Gerar 6 Rascunhos
                </button>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-[#F5F2E9]/70 border-b border-[#143D30]/10 text-[#242424]/65">
                      <th className="py-3 px-5 font-semibold">Evento</th>
                      <th className="py-3 px-5 font-semibold">Elegibilidade</th>
                      <th className="py-3 px-5 font-semibold">Proporção</th>
                      <th className="py-3 px-5 font-semibold text-right">Check-ins Válidos</th>
                      <th className="py-3 px-5 font-semibold text-right">Anulados</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#143D30]/10">
                    {(() => {
                      const maxVal = Math.max(
                        1,
                        ...metrics.checkinsByEvent.map((row) => row.validCount),
                      );
                      return metrics.checkinsByEvent.map((row) => (
                        <tr key={row.eventId} className="hover:bg-[#F5F2E9]/40">
                          <td className="py-3.5 px-5 font-semibold text-[#143D30]">
                            {row.title}
                          </td>
                          <td className="py-3.5 px-5 text-[#242424]/75">
                            {row.countsForEdition ? 'Oficial (conta p/ meta)' : 'Evento extra'}
                          </td>
                          <td className="py-3.5 px-5 w-48">
                            <div className="w-full h-2 rounded-full bg-[#ECE7DA] overflow-hidden">
                              <div
                                className="h-full rounded-full bg-[#39775B]"
                                style={{
                                  width: `${Math.round((row.validCount / maxVal) * 100)}%`,
                                }}
                              />
                            </div>
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono font-semibold text-[#143D30] tabular-nums">
                            {row.validCount}
                          </td>
                          <td className="py-3.5 px-5 text-right font-mono text-[#242424]/60 tabular-nums">
                            {row.revokedCount}
                          </td>
                        </tr>
                      ));
                    })()}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-ABA 2: QR CODES POR EVENTO & CONSULTA/CORREÇÃO DE CHECK-INS
          ===================================================================== */}
      {subTab === 'qr_checkins' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {editionEvents.map((evt) => {
              const validCount = checkins.filter(
                (c) => c.eventId === evt.eventId && c.status === 'valid',
              ).length;
              return (
                <div
                  key={evt.eventId}
                  className="rounded-2xl bg-white border border-[#143D30]/12 p-4 flex flex-col justify-between gap-4"
                >
                  <div className="flex items-start gap-3">
                    <div className="w-14 h-14 rounded-full overflow-hidden border-2 border-[#C8AD77] shrink-0 bg-[#FAF8F2]">
                      {evt.passStampImageUrl ? (
                        <ResilientImage
                          src={evt.passStampImageUrl}
                          alt={evt.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <QrCode className="w-5 h-5 text-[#143D30]" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="text-[11px] font-mono tabular-nums text-[#39775B]">
                        {evt.startDate} · {EVENT_STATUS_LABELS[evt.status]}
                      </div>
                      <div className="font-editorial text-base font-semibold text-[#143D30] truncate">
                        {evt.title}
                      </div>
                      <div className="text-[11px] text-[#242424]/65 font-mono tabular-nums">
                        {validCount} check-ins ·{' '}
                        {evt.passCheckinEnabled ? 'Check-in ativo' : 'Check-in pausado'}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQrModalEvent(evt)}
                    className="w-full min-h-[40px] px-3.5 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <QrCode className="w-4 h-4 text-[#C8AD77]" />
                    <span>QR Code, Exportar & Participantes</span>
                  </button>
                </div>
              );
            })}
          </div>

          {/* Tabela Geral de Check-ins com Correção Auditada */}
          <div className="rounded-3xl bg-white border border-[#143D30]/10 overflow-hidden space-y-4 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
                Registros de Check-in ({filteredCheckins.length})
              </h3>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#242424]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={checkinSearch}
                    onChange={(e) => setCheckinSearch(e.target.value)}
                    placeholder="Buscar morador ou evento..."
                    className="pl-8 pr-3 py-2 rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 text-[#242424]"
                  />
                </div>
                <select
                  value={checkinEventFilter}
                  onChange={(e) => setCheckinEventFilter(e.target.value)}
                  className="rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3 py-2 text-[#143D30]"
                >
                  <option value="all">Todos os eventos</option>
                  {editionEvents.map((evt) => (
                    <option key={evt.eventId} value={evt.eventId}>
                      {evt.title}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {correctingCheckin && (
              <form
                onSubmit={handleConfirmCheckinCorrection}
                className="rounded-2xl bg-amber-50 border border-amber-300 p-4 text-xs space-y-2.5"
              >
                <div className="font-semibold text-amber-950">
                  {correctingCheckin.status === 'valid'
                    ? `Anular check-in de ${correctingCheckin.residentDisplayName}`
                    : `Restaurar check-in de ${correctingCheckin.residentDisplayName}`}
                </div>
                <input
                  type="text"
                  required
                  minLength={5}
                  maxLength={300}
                  value={correctionReason}
                  onChange={(e) => setCorrectionReason(e.target.value)}
                  placeholder="Informe a justificativa obrigatória para auditoria..."
                  className="w-full rounded-xl border border-amber-300 bg-white px-3 py-2 text-[#242424]"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={busy || correctionReason.trim().length < 5}
                    className="px-4 py-2 rounded-xl bg-amber-800 text-white font-semibold disabled:opacity-45 cursor-pointer"
                  >
                    Confirmar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCorrectingCheckin(null);
                      setCorrectionReason('');
                    }}
                    className="px-4 py-2 rounded-xl bg-white border border-amber-300 text-amber-950 font-semibold cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#143D30]/10 text-[#242424]/65 bg-[#FAF8F2]">
                    <th className="py-2.5 px-3 font-semibold">Morador</th>
                    <th className="py-2.5 px-3 font-semibold">Evento</th>
                    <th className="py-2.5 px-3 font-semibold">Origem</th>
                    <th className="py-2.5 px-3 font-semibold">Data / Hora</th>
                    <th className="py-2.5 px-3 font-semibold">Status</th>
                    <th className="py-2.5 px-3 font-semibold text-right">Ação</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#143D30]/10">
                  {filteredCheckins.map((c) => (
                    <tr key={c.checkinId} className="hover:bg-[#F5F2E9]/40">
                      <td className="py-3 px-3">
                        <div className="font-semibold text-[#143D30]">{c.residentDisplayName}</div>
                        {c.manualAdjustmentReason && (
                          <div className="text-[11px] text-[#242424]/65">
                            Justificativa: {c.manualAdjustmentReason}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-[#242424]/85">
                        {eventTitleMap.get(c.eventId) || c.eventId}
                      </td>
                      <td className="py-3 px-3 text-[#242424]/75">
                        {PASS_CHECKIN_SOURCE_LABELS[c.source]}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-[#242424]/75">
                        {formatDateTimeBr(c.checkedInAtIso)}
                      </td>
                      <td className="py-3 px-3 font-semibold">
                        <span className={c.status === 'valid' ? 'text-[#39775B]' : 'text-red-700'}>
                          {c.status === 'valid' ? 'Válido' : 'Anulado'}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-right">
                        <button
                          type="button"
                          disabled={!isLiveSession}
                          onClick={() => {
                            setCorrectingCheckin(c);
                            setCorrectionReason('');
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#F5F2E9] border border-[#143D30]/15 text-[#143D30] font-semibold inline-flex items-center gap-1 disabled:opacity-45 cursor-pointer"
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
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-ABA 3: EDIÇÃO 2027 & 6 RASCUNHOS OFICIAIS PRONTOS PARA ATIVAR
          ===================================================================== */}
      {subTab === 'edition' && (
        <div className="space-y-6">
          {/* Card dos 6 Eventos Oficiais da Edição 2027 */}
          <div className="rounded-3xl bg-[#FAF8F2] border border-[#C8AD77]/65 p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1 max-w-2xl">
                <div className="text-xs font-semibold text-[#39775B] flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4 text-[#C8AD77]" />
                  <span>Inicialização Não Destrutiva · Edição 2027</span>
                </div>
                <h3 className="font-editorial text-xl font-semibold text-[#143D30]">
                  6 Grandes Eventos Oficiais (Rascunhos Prontos para Ativar)
                </h3>
                <p className="text-xs text-[#242424]/75 leading-relaxed">
                  Gera automaticamente os seis eventos oficiais de 2027 no módulo de Eventos como <strong>Rascunho</strong>, cada um com seu carimbo ilustrado personalizado e QR Code exclusivo. Eventos já existentes não são sobrescritos; você pode adicionar eventos extras a qualquer momento.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleInitialize2027Drafts()}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] disabled:opacity-45 inline-flex items-center gap-2 shrink-0 cursor-pointer"
              >
                {busy ? (
                  <Loader2 className="w-4 h-4 animate-spin text-[#C8AD77]" />
                ) : (
                  <Plus className="w-4 h-4 text-[#C8AD77]" />
                )}
                <span>Gerar 6 Rascunhos Oficiais 2027</span>
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
              {EDITION_2027_OFFICIAL_TEMPLATES.map((tpl) => {
                const exists = events.some((e) => e.eventId === tpl.eventId && !e.isDemoData);
                return (
                  <div
                    key={tpl.eventId}
                    className="rounded-2xl bg-white border border-[#143D30]/12 p-3 text-center space-y-2"
                  >
                    <img
                      src={tpl.stampImageUrl}
                      alt={tpl.title}
                      className="w-16 h-16 rounded-full object-cover mx-auto border-2 border-[#C8AD77]"
                    />
                    <div className="font-editorial text-xs font-semibold text-[#143D30] leading-snug">
                      {tpl.title}
                    </div>
                    <div className="text-[10px] font-mono tabular-nums text-[#242424]/60">
                      {tpl.startDate}
                    </div>
                    <div
                      className={`text-[10px] font-semibold ${
                        exists ? 'text-[#39775B]' : 'text-amber-700'
                      }`}
                    >
                      {exists ? 'Criado no Firestore' : 'Pronto p/ gerar'}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Formulário da Capa e Regulamento da Edição */}
          <form
            onSubmit={handleSaveEdition}
            className="rounded-3xl bg-white border border-[#143D30]/10 p-6 space-y-4 text-xs"
          >
            <h3 className="font-editorial text-xl font-semibold text-[#143D30]">
              Capa, Benefício de Encerramento e Regulamento da Edição {selectedYear}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-[#143D30] mb-1">
                  Título da Capa do Passaporte *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={edTitle}
                  onChange={(e) => setEdTitle(e.target.value)}
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-[#242424]"
                />
              </div>
              <div>
                <label className="block font-semibold text-[#143D30] mb-1">Status da Edição</label>
                <select
                  value={edStatus}
                  onChange={(e) => setEdStatus(e.target.value as PassEditionStatus)}
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-[#242424]"
                >
                  <option value="active">Ativa no App</option>
                  <option value="draft">Rascunho</option>
                  <option value="archived">Encerrada / Arquivada</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block font-semibold text-[#143D30] mb-1">
                Subtítulo da Capa
              </label>
              <input
                type="text"
                maxLength={200}
                value={edSubtitle}
                onChange={(e) => setEdSubtitle(e.target.value)}
                className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-[#242424]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#143D30] mb-1">
                Destaque do Benefício no Último Evento
              </label>
              <input
                type="text"
                maxLength={300}
                value={edFinalHighlight}
                onChange={(e) => setEdFinalHighlight(e.target.value)}
                placeholder="Descreva o benefício especial entregue no evento de encerramento..."
                className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-[#242424]"
              />
            </div>

            <div>
              <label className="block font-semibold text-[#143D30] mb-1">
                Regulamento Oficial da Edição *
              </label>
              <textarea
                rows={6}
                required
                minLength={10}
                maxLength={4000}
                value={edRegulation}
                onChange={(e) => setEdRegulation(e.target.value)}
                className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 p-3.5 text-[#242424] leading-relaxed"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy}
                className="min-h-[42px] px-5 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] disabled:opacity-45 inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4 text-[#C8AD77]" />
                <span>Salvar Configurações da Edição</span>
              </button>
            </div>
          </form>

          {/* Configuração Auditada dos Eventos Oficiais da Edição (C14.3) */}
          <form
            onSubmit={handleSaveOfficialEvents}
            className="rounded-3xl bg-white border border-[#143D30]/10 p-6 space-y-4 text-xs"
          >
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-[#39775B] flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#C8AD77]" />
                <span>Regra Única da Coleção Completa · Alterações Auditadas</span>
              </div>
              <h3 className="font-editorial text-xl font-semibold text-[#143D30]">
                Eventos Oficiais Obrigatórios · Edição {selectedYear} ({selectedOfficialIds.length} selecionados)
              </h3>
              <p className="text-[#242424]/75 leading-relaxed">
                Somente os eventos marcados abaixo compõem a coleção oficial exigida para a recompensa final. Eventos desmarcados continuam com QR Code e carimbo comemorativo como <strong>Evento Extra</strong>, sem alterar a meta oficial.
              </p>
            </div>

            {hasCheckinsInEdition && (
              <div className="rounded-2xl bg-amber-50 border border-amber-300 p-3.5 text-amber-950 flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                <span>
                  <strong>Atenção — Edição em andamento:</strong> Já existem check-ins validados na Edição {selectedYear}. Qualquer alteração no conjunto de eventos oficiais será gravada na trilha imutável de auditoria e <strong>nunca apagará</strong> carimbos já conquistados pelos moradores.
                </span>
              </div>
            )}

            {editionEvents.length === 0 ? (
              <div className="rounded-2xl bg-[#F5F2E9] p-4 text-[#242424]/70">
                Nenhum evento cadastrado para a Edição {selectedYear}. Utilize o botão acima para gerar os 6 rascunhos oficiais de 2027 ou crie eventos no módulo Eventos.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {editionEvents.map((evt) => {
                  const checked = selectedOfficialIds.includes(evt.eventId);
                  return (
                    <label
                      key={evt.eventId}
                      className={`rounded-2xl p-3 border flex items-start gap-2.5 cursor-pointer transition-colors ${
                        checked
                          ? 'bg-[#FAF8F2] border-[#C8AD77]'
                          : 'bg-white border-[#143D30]/12 opacity-80'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() =>
                          setSelectedOfficialIds((prev) =>
                            prev.includes(evt.eventId)
                              ? prev.filter((id) => id !== evt.eventId)
                              : [...prev, evt.eventId],
                          )
                        }
                        className="mt-0.5 accent-[#143D30]"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-[#143D30] truncate">{evt.title}</div>
                        <div className="text-[11px] font-mono text-[#242424]/60 tabular-nums">
                          {evt.startDate} · {checked ? 'Oficial' : 'Extra'}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </div>
            )}

            <div>
              <label className="block font-semibold text-[#143D30] mb-1">
                Justificativa Obrigatória para Auditoria *
              </label>
              <input
                type="text"
                required
                minLength={5}
                maxLength={300}
                value={officialChangeReason}
                onChange={(e) => setOfficialChangeReason(e.target.value)}
                placeholder="Ex: Definição oficial dos 6 eventos do calendário anual 2027..."
                className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-[#242424]"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={busy || editionEvents.length === 0 || officialChangeReason.trim().length < 5}
                className="min-h-[42px] px-5 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] disabled:opacity-45 inline-flex items-center gap-2 cursor-pointer"
              >
                <ShieldCheck className="w-4 h-4 text-[#C8AD77]" />
                <span>Salvar Eventos Oficiais (Com Auditoria)</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          SUB-ABA 4: RECOMPENSAS & RESGATES (CLUBE DE BENEFÍCIOS)
          ===================================================================== */}
      {subTab === 'rewards' && (
        <div className="space-y-6">
          <div className="rounded-3xl bg-[#FAF8F2] border border-[#C8AD77]/65 p-5 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-editorial text-xl font-semibold text-[#143D30]">
                  Recompensa Final · Coleção Completa ({officialEvents.length} eventos oficiais)
                </h3>
                <p className="text-[#242424]/75 leading-relaxed">
                  Regra única do Chácara Pass: somente moradores que participarem de <strong>todos os eventos oficiais</strong> da edição são elegíveis à recompensa final. Sem metas parciais, sem pontos e sem ranking. Não é obrigatório cadastrar a recompensa para iniciar a edição.
                </p>
              </div>
              <button
                type="button"
                onClick={openCreateRewardModal}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] inline-flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Plus className="w-4 h-4 text-[#C8AD77]" />
                <span>Cadastrar Recompensa Final</span>
              </button>
            </div>
          </div>

          {editionRewards.length === 0 ? (
            <div className="rounded-2xl bg-white border border-[#143D30]/10 p-6 text-center text-xs text-[#242424]/70 space-y-1.5">
              <Gift className="w-7 h-7 text-[#C8AD77] mx-auto" />
              <p className="font-semibold text-[#143D30]">
                Nenhuma recompensa final cadastrada para a Edição {selectedYear} ainda.
              </p>
              <p>
                A edição funciona normalmente sem recompensa definida. Cadastre a recompensa final quando a organização oficializar o benefício.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {editionRewards.map((rw) => (
                <div
                  key={rw.rewardId}
                  className="rounded-2xl bg-white border border-[#C8AD77] p-5 flex flex-col justify-between gap-4 text-xs"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="text-[11px] font-semibold text-[#39775B]">
                          Recompensa Final · Coleção Completa ({officialEvents.length} eventos oficiais)
                          {rw.sponsorName ? ` · ${rw.sponsorName}` : ''}
                        </div>
                        <h4 className="font-editorial text-lg font-semibold text-[#143D30]">
                          {rw.name}
                        </h4>
                      </div>
                      <span className="font-mono text-[10px] uppercase font-semibold text-[#143D30]">
                        {rw.status}
                      </span>
                    </div>
                    <p className="text-[#242424]/75 leading-relaxed">{rw.description}</p>
                    <div className="font-mono text-[11px] text-[#242424]/65 tabular-nums">
                      Entregas: {rw.redeemedCount} /{' '}
                      {rw.totalQuantity === 0 ? 'Ilimitado' : rw.totalQuantity}
                      {rw.validUntil ? ` · Validade: ${rw.validUntil}` : ''}
                    </div>
                  </div>

                  <div className="pt-3 border-t border-[#143D30]/10 flex items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => openEditRewardModal(rw)}
                      className="px-3 py-1.5 rounded-xl bg-[#F5F2E9] text-[#143D30] font-semibold hover:bg-[#ECE7DA] inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      <span>Editar</span>
                    </button>
                    {isLiveSession && !rw.isDemoData && (
                      <button
                        type="button"
                        onClick={() => void handleDeleteReward(rw)}
                        className="p-1.5 rounded-xl text-red-700 hover:bg-red-50 cursor-pointer"
                        aria-label={`Remover recompensa ${rw.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Lista de Moradores Elegíveis (Completaram 100% dos Eventos Oficiais) + Entrega + CSV */}
          <div className="rounded-3xl bg-white border border-[#143D30]/10 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-[#39775B]" />
                <div>
                  <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
                    Moradores Elegíveis — Coleção Completa ({eligibleResidents.length})
                  </h3>
                  <p className="text-xs text-[#242424]/65">
                    Moradores que concluíram todos os {officialEvents.length} eventos oficiais da Edição {selectedYear}. Entregas duplicadas são bloqueadas automaticamente.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleExportEligibleCsv}
                disabled={eligibleResidents.length === 0}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#F5F2E9] border border-[#143D30]/20 text-[#143D30] text-xs font-semibold hover:bg-[#ECE7DA] disabled:opacity-45 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4 text-[#39775B]" />
                <span>Exportar Elegíveis (CSV)</span>
              </button>
            </div>

            {eligibleResidents.length === 0 ? (
              <div className="rounded-2xl bg-[#F5F2E9] p-6 text-center text-xs text-[#242424]/70">
                Nenhum morador completou ainda todos os {officialEvents.length} eventos oficiais da Edição {selectedYear}.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#143D30]/10 text-[#242424]/65 bg-[#FAF8F2]">
                      <th className="py-2.5 px-3 font-semibold">Morador</th>
                      <th className="py-2.5 px-3 font-semibold">Coleção</th>
                      <th className="py-2.5 px-3 font-semibold">Concluído em</th>
                      <th className="py-2.5 px-3 font-semibold">Status Entrega</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Ação</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#143D30]/10">
                    {eligibleResidents.map((elig) => (
                      <tr key={elig.userId} className="hover:bg-[#F5F2E9]/40">
                        <td className="py-3 px-3 font-semibold text-[#143D30]">
                          {elig.residentDisplayName}
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-[#39775B] font-semibold">
                          {elig.earnedOfficialCount} / {elig.totalOfficialCount} oficiais
                        </td>
                        <td className="py-3 px-3 font-mono tabular-nums text-[#242424]/75">
                          {elig.completedAtIso ? formatDateTimeBr(elig.completedAtIso) : '—'}
                        </td>
                        <td className="py-3 px-3">
                          {elig.rewardDelivered ? (
                            <span className="font-semibold text-[#39775B]">
                              Entregue {elig.redemptionCode ? `(${elig.redemptionCode})` : ''}
                            </span>
                          ) : (
                            <span className="font-semibold text-amber-800">
                              Aguardando entrega
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-3 text-right">
                          {elig.rewardDelivered ? (
                            <span className="text-[11px] font-mono text-[#242424]/55">
                              {elig.deliveredAtIso ? formatDateTimeBr(elig.deliveredAtIso) : 'Concluída'}
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={
                                !isLiveSession ||
                                !primaryFinalReward ||
                                deliveringUserId === elig.userId
                              }
                              onClick={() => void handleDeliverFinalReward(elig)}
                              className="px-3 py-1.5 rounded-lg bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] disabled:opacity-45 cursor-pointer"
                            >
                              {deliveringUserId === elig.userId
                                ? 'Registrando...'
                                : 'Registrar Entrega'}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Validação de Códigos de Resgate */}
          <div className="rounded-3xl bg-white border border-[#143D30]/10 p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-[#39775B]" />
                <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
                  Validação de Resgates no Evento ({filteredRedemptions.length})
                </h3>
              </div>
              <div className="relative text-xs">
                <Search className="w-3.5 h-3.5 text-[#242424]/45 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={redemptionSearch}
                  onChange={(e) => setRedemptionSearch(e.target.value)}
                  placeholder="Buscar código CP27-... ou morador"
                  className="pl-8 pr-3 py-2 rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60"
                />
              </div>
            </div>

            {filteredRedemptions.length === 0 ? (
              <div className="rounded-2xl bg-[#F5F2E9] p-6 text-center text-xs text-[#242424]/70">
                Nenhum código de resgate solicitado pelos moradores até o momento.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-[#143D30]/10 text-[#242424]/65 bg-[#FAF8F2]">
                      <th className="py-2.5 px-3 font-semibold">Código</th>
                      <th className="py-2.5 px-3 font-semibold">Morador</th>
                      <th className="py-2.5 px-3 font-semibold">Benefício</th>
                      <th className="py-2.5 px-3 font-semibold">Status</th>
                      <th className="py-2.5 px-3 font-semibold text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#143D30]/10">
                    {filteredRedemptions.map((rd) => {
                      const rw = rewards.find((item) => item.rewardId === rd.rewardId);
                      return (
                        <tr key={rd.redemptionId} className="hover:bg-[#F5F2E9]/40">
                          <td className="py-3 px-3 font-mono font-bold text-[#143D30] tabular-nums">
                            {rd.redemptionCode}
                          </td>
                          <td className="py-3 px-3 font-semibold text-[#143D30]">
                            {rd.residentDisplayName}
                          </td>
                          <td className="py-3 px-3 text-[#242424]/80">
                            {rw?.name || rd.rewardId}
                          </td>
                          <td className="py-3 px-3 font-semibold text-[#39775B]">
                            {PASS_REDEMPTION_STATUS_LABELS[rd.status]}
                          </td>
                          <td className="py-3 px-3 text-right">
                            {rd.status === 'unlocked_requested' && (
                              <div className="inline-flex items-center gap-1.5">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleRedemptionStatusChange(rd, 'redeemed')
                                  }
                                  className="px-3 py-1.5 rounded-lg bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] cursor-pointer"
                                >
                                  Confirmar Entrega
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() =>
                                    void handleRedemptionStatusChange(rd, 'cancelled')
                                  }
                                  className="px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-800 font-semibold cursor-pointer"
                                >
                                  Cancelar
                                </button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          SUB-ABA 5: AUDITORIA IMUTÁVEL
          ===================================================================== */}
      {subTab === 'audit' && (
        <div className="rounded-3xl bg-white border border-[#143D30]/10 overflow-hidden">
          <div className="px-6 py-4 border-b border-[#143D30]/10 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#39775B]" />
              <div>
                <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
                  Trilha de Auditoria Imutável (Somente Leitura)
                </h3>
                <p className="text-xs text-[#242424]/65">
                  Registra gerações, revogações/regenerações de QR Code, alterações de janela, correções manuais e confirmações de resgate.
                </p>
              </div>
            </div>
          </div>

          {auditLogs.length === 0 ? (
            <div className="p-8 text-center text-xs text-[#242424]/65">
              Nenhum registro de auditoria persistido ainda nesta comunidade.
            </div>
          ) : (
            <div className="divide-y divide-[#143D30]/10 text-xs">
              {auditLogs.map((log) => (
                <div key={log.logId} className="p-4 flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="font-semibold text-[#143D30]">
                      {PASS_AUDIT_ACTION_LABELS[log.action] || log.action}
                      {log.eventId ? ` · ${eventTitleMap.get(log.eventId) || log.eventId}` : ''}
                    </div>
                    <p className="text-[#242424]/80">{log.reason}</p>
                    <div className="text-[11px] text-[#242424]/60">
                      Responsável: <strong>{log.actorDisplayName}</strong>
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-[#242424]/60 tabular-nums shrink-0">
                    {formatDateTimeBr(log.createdAtIso)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* MODAL: CRIAR / EDITAR RECOMPENSA DO CLUBE DE BENEFÍCIOS */}
      {rewardModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="bg-[#F5F2E9] rounded-3xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-[#143D30]/15">
            <div className="sticky top-0 z-10 bg-[#143D30] text-[#F5F2E9] px-6 py-4 flex items-center justify-between">
              <h2 className="font-editorial text-xl font-semibold">
                {editingRewardId ? 'Editar Recompensa' : 'Nova Recompensa do Chácara Pass'}
              </h2>
              <button
                type="button"
                onClick={() => setRewardModalOpen(false)}
                className="w-9 h-9 rounded-full bg-white/10 text-white flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveReward} className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Nome da Recompensa / Benefício *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={rwName}
                    onChange={(e) => setRwName(e.target.value)}
                    placeholder="Ex: Benefício Especial do Evento de Encerramento"
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2.5"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#143D30] mb-1">Descrição *</label>
                  <textarea
                    rows={3}
                    required
                    minLength={5}
                    maxLength={800}
                    value={rwDescription}
                    onChange={(e) => setRwDescription(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white p-3"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Critério de Elegibilidade (Regra Única C14.3)
                  </label>
                  <div className="w-full rounded-xl border border-[#C8AD77] bg-[#FAF8F2] px-3 py-2 font-mono text-[#143D30] font-semibold">
                    Coleção Completa: {Math.max(1, officialEvents.length)} de {Math.max(1, officialEvents.length)} eventos oficiais
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Quantidade Disponível (0 = Para todos os elegíveis)
                  </label>
                  <input
                    type="number"
                    required
                    min={0}
                    max={5000}
                    value={rwTotalQuantity}
                    onChange={(e) => setRwTotalQuantity(Number(e.target.value))}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3 py-2 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Patrocinador Responsável (Opcional)
                  </label>
                  <select
                    value={rwSponsorId}
                    onChange={(e) => setRwSponsorId(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3 py-2"
                  >
                    <option value="">Organização / Comunidade (sem patrocinador específico)</option>
                    {sponsors.map((sp) => (
                      <option key={sp.sponsorId} value={sp.sponsorId}>
                        {sp.companyName}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">Validade</label>
                  <input
                    type="date"
                    value={rwValidUntil}
                    onChange={(e) => setRwValidUntil(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3 py-2 font-mono"
                  />
                </div>

                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">Status</label>
                  <select
                    value={rwStatus}
                    onChange={(e) => setRwStatus(e.target.value as PassRewardStatus)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3 py-2"
                  >
                    <option value="active">Ativo</option>
                    <option value="paused">Pausado</option>
                    <option value="ended">Encerrado</option>
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Imagem da Recompensa (Opcional)
                  </label>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="px-3.5 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold inline-flex items-center gap-1.5 cursor-pointer">
                      <Upload className="w-3.5 h-3.5 text-[#C8AD77]" />
                      <span>Enviar Imagem</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => void handleRewardImageUpload(e)}
                        className="hidden"
                      />
                    </label>
                    {rwImageUrl && (
                      <img
                        src={rwImageUrl}
                        alt="Prévia da recompensa"
                        className="w-12 h-12 rounded-xl object-cover border border-[#143D30]/15"
                      />
                    )}
                  </div>
                  <ImageUploadSpecBadge specKey="chacaraPassReward" className="mt-2" />
                </div>

                <div className="sm:col-span-2">
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Critérios de Entrega
                  </label>
                  <textarea
                    rows={2}
                    maxLength={600}
                    value={rwCriteria}
                    onChange={(e) => setRwCriteria(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-white p-3"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-[#143D30]/10">
                <button
                  type="button"
                  onClick={() => setRewardModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-white border border-[#143D30]/15 font-semibold text-[#143D30] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="px-5 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Save className="w-4 h-4 text-[#C8AD77]" />
                  <span>Salvar Recompensa</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL DE QR CODE DO EVENTO */}
      {qrModalEvent && (
        <EventQrCodeModal
          event={qrModalEvent}
          onClose={() => setQrModalEvent(null)}
          onConfigUpdated={() => void loadAllPassAdminData()}
        />
      )}
    </div>
  );
};
