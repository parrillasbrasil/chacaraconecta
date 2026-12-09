/**
 * CHÁCARA CONECTA — GESTÃO DE SORTEIOS E ENQUETES COMUNITÁRIAS (CICLO C10)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Restrito ao Gestor Geral / Super Admin (`canManagePollsAndRaffles`).
 * - Sorteios comunitários gratuitos (zero financeiro) com sorteio criptográfico auditável
 * - Enquetes comunitárias com voto único anônimo e contagem agregada em tempo real
 */

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Award,
  BarChart3,
  CheckCircle2,
  Gift,
  Lock,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  Vote,
} from 'lucide-react';
import {
  canManagePollsAndRaffles,
  CommunityPoll,
  CommunityRaffle,
  RAFFLE_STATUS_LABELS,
  RaffleEligibilityMode,
  RaffleEntryRecord,
  RaffleStatus,
} from '../../domain/models';
import {
  deletePollFromFirestore,
  deleteRaffleFromFirestore,
  executeAuditableRaffleDrawInFirestore,
  listRaffleEntriesFromFirestore,
  listTenantPollsFromFirestore,
  listTenantRafflesFromFirestore,
  savePollInFirestore,
  saveRaffleInFirestore,
} from '../../services/communityEngageService';
import { DEMO_POLLS, DEMO_RAFFLES } from '../../data/demoData';
import { isDemoDataEnabled } from '../../services/firebaseConfig';
import { useTenant } from '../../context/TenantContext';

type ManagerTab = 'raffles' | 'polls';

export const AdminGiveawaysPollsManager: React.FC = () => {
  const { activeTenant, activeRole, events, sponsors, firebaseUser } = useTenant();
  const canManage = canManagePollsAndRaffles(activeRole);
  const isLive = Boolean(firebaseUser && firebaseUser.emailVerified);

  const [tab, setTab] = useState<ManagerTab>('raffles');
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const [raffles, setRaffles] = useState<CommunityRaffle[]>([]);
  const [polls, setPolls] = useState<CommunityPoll[]>([]);

  // Entries & Draw state
  const [selectedRaffleForDraw, setSelectedRaffleForDraw] = useState<CommunityRaffle | null>(null);
  const [raffleEntries, setRaffleEntries] = useState<RaffleEntryRecord[]>([]);
  const [loadingEntries, setLoadingEntries] = useState(false);
  const [confirmingDrawId, setConfirmingDrawId] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // Raffle form state
  const [showRaffleForm, setShowRaffleForm] = useState(false);
  const [editingRaffleId, setEditingRaffleId] = useState<string | null>(null);
  const [raffleTitle, setRaffleTitle] = useState('');
  const [raffleDesc, setRaffleDesc] = useState('');
  const [rafflePrize, setRafflePrize] = useState('');
  const [raffleSponsor, setRaffleSponsor] = useState('');
  const [raffleLinkedEventId, setRaffleLinkedEventId] = useState('');
  const [raffleEligibility, setRaffleEligibility] =
    useState<RaffleEligibilityMode>('all_approved_residents');
  const [raffleWinnersCount, setRaffleWinnersCount] = useState(1);
  const [raffleDrawDate, setRaffleDrawDate] = useState('2027-02-15');
  const [raffleStatus, setRaffleStatus] = useState<RaffleStatus>('open');

  // Poll form state
  const [showPollForm, setShowPollForm] = useState(false);
  const [editingPollId, setEditingPollId] = useState<string | null>(null);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollDesc, setPollDesc] = useState('');
  const [pollCategory, setPollCategory] = useState('Curadoria de Eventos');
  const [pollClosesAt, setPollClosesAt] = useState('2027-01-31');
  const [pollStatus, setPollStatus] = useState<'open' | 'closed'>('open');
  const [pollOptionLabels, setPollOptionLabels] = useState<string[]>(['', '', '']);

  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const allowDemo = isDemoDataEnabled();
      if (isLive) {
        const [liveRaffles, livePolls] = await Promise.all([
          listTenantRafflesFromFirestore(activeTenant.tenantId).catch(() => []),
          listTenantPollsFromFirestore(activeTenant.tenantId).catch(() => []),
        ]);
        setRaffles(liveRaffles.length > 0 || !allowDemo ? liveRaffles : DEMO_RAFFLES);
        setPolls(livePolls.length > 0 || !allowDemo ? livePolls : DEMO_POLLS);
      } else {
        setRaffles(allowDemo ? DEMO_RAFFLES : []);
        setPolls(allowDemo ? DEMO_POLLS : []);
      }
    } finally {
      setLoading(false);
    }
  }, [activeTenant.tenantId, isLive]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const openRaffleEntries = async (raffle: CommunityRaffle) => {
    setSelectedRaffleForDraw(raffle);
    setConfirmingDrawId(null);
    setLoadingEntries(true);
    try {
      if (isLive && !raffle.isDemoData) {
        const list = await listRaffleEntriesFromFirestore(activeTenant.tenantId, raffle.raffleId);
        setRaffleEntries(list);
      } else {
        setRaffleEntries([
          {
            entryId: 'demo-u1',
            tenantId: activeTenant.tenantId,
            raffleId: raffle.raffleId,
            userId: 'demo-u1',
            residentDisplayName: 'Família Fernanda Lemos',
            ticketCode: 'SRT-A4K92P',
            isDemoData: true,
          },
          {
            entryId: 'demo-u2',
            tenantId: activeTenant.tenantId,
            raffleId: raffle.raffleId,
            userId: 'demo-u2',
            residentDisplayName: 'Família Ricardo Almeida',
            ticketCode: 'SRT-M7Q31X',
            isDemoData: true,
          },
          {
            entryId: 'demo-u3',
            tenantId: activeTenant.tenantId,
            raffleId: raffle.raffleId,
            userId: 'demo-u3',
            residentDisplayName: 'Família Camila Duarte',
            ticketCode: 'SRT-Z8N54V',
            isDemoData: true,
          },
        ]);
      }
    } finally {
      setLoadingEntries(false);
    }
  };

  const handleSaveRaffle = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    if (!isLive) {
      setBanner({
        type: 'error',
        message: 'Entre com uma conta verificada de Gestor Geral para gravar sorteios no Cloud Firestore.',
      });
      return;
    }
    setBusyAction(true);
    try {
      const linkedEvt = events.find((ev) => ev.eventId === raffleLinkedEventId);
      const raffleId =
        editingRaffleId || `raffle-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const res = await saveRaffleInFirestore(
        {
          raffleId,
          tenantId: activeTenant.tenantId,
          title: raffleTitle,
          description: raffleDesc,
          prizeDescription: rafflePrize,
          sponsorName: raffleSponsor || undefined,
          linkedEventId: linkedEvt?.eventId,
          linkedEventTitle: linkedEvt?.title,
          eligibilityMode: raffleEligibility,
          winnersCount: Number(raffleWinnersCount) || 1,
          drawDate: raffleDrawDate,
          status: raffleStatus,
        },
        Boolean(editingRaffleId),
      );
      setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) {
        setShowRaffleForm(false);
        setEditingRaffleId(null);
        await loadAll();
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleExecuteDraw = async (raffle: CommunityRaffle) => {
    if (!isLive || raffle.isDemoData) {
      setBanner({
        type: 'error',
        message: 'Crie um sorteio real no Firestore para executar e selar o sorteio criptográfico oficial.',
      });
      return;
    }
    setBusyAction(true);
    setBanner(null);
    try {
      const res = await executeAuditableRaffleDrawInFirestore(
        activeTenant.tenantId,
        raffle,
        raffleEntries,
      );
      setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) {
        setConfirmingDrawId(null);
        setSelectedRaffleForDraw(null);
        await loadAll();
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleSavePoll = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    if (!isLive) {
      setBanner({
        type: 'error',
        message: 'Entre com uma conta verificada de Gestor Geral para gravar enquetes no Cloud Firestore.',
      });
      return;
    }
    const cleanOptions = pollOptionLabels
      .map((lbl, idx) => ({
        optionId: `opt-${idx + 1}`,
        label: lbl.trim(),
        votes: 0,
      }))
      .filter((o) => o.label.length > 0);
    if (cleanOptions.length < 2) {
      setBanner({ type: 'error', message: 'Informe pelo menos 2 opções de resposta.' });
      return;
    }
    setBusyAction(true);
    try {
      const existing = editingPollId ? polls.find((p) => p.pollId === editingPollId) : undefined;
      const pollId =
        editingPollId || `poll-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
      const mergedOptions = cleanOptions.map((o, idx) => ({
        optionId: existing?.options[idx]?.optionId || o.optionId,
        label: o.label,
        votes: existing?.options[idx]?.votes || 0,
      }));
      const res = await savePollInFirestore(
        {
          pollId,
          tenantId: activeTenant.tenantId,
          question: pollQuestion,
          description: pollDesc || undefined,
          category: pollCategory,
          closesAt: pollClosesAt,
          status: pollStatus,
          options: mergedOptions,
        },
        Boolean(editingPollId),
      );
      setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) {
        setShowPollForm(false);
        setEditingPollId(null);
        await loadAll();
      }
    } finally {
      setBusyAction(false);
    }
  };

  if (!canManage) {
    return (
      <div className="rounded-3xl bg-white border border-[#143D30]/10 p-8 text-center space-y-3">
        <Lock className="w-8 h-8 text-[#C8AD77] mx-auto" />
        <h2 className="font-editorial text-xl font-semibold text-[#143D30]">
          Acesso restrito ao Gestor Geral
        </h2>
        <p className="text-xs text-[#242424]/70 max-w-md mx-auto">
          A criação de sorteios comunitários e enquetes oficiais é exclusiva do perfil Gestor Geral.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-white border border-[#143D30]/10 p-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-[#39775B]">
            Ciclo C10 · Engajamento Transparente (Zero Escopo Financeiro)
          </div>
          <h2 className="font-editorial text-2xl font-semibold text-[#143D30]">
            Sorteios & Enquetes Comunitárias
          </h2>
          <p className="text-xs text-[#242424]/70 mt-1">
            Sorteios gratuitos com auditoria criptográfica e enquetes com voto único anônimo por morador aprovado.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void loadAll()}
            disabled={loading}
            className="px-3.5 py-2 rounded-xl border border-[#143D30]/20 text-xs font-semibold text-[#143D30] hover:bg-[#F5F2E9] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>
          <button
            type="button"
            onClick={() => {
              if (tab === 'raffles') {
                setEditingRaffleId(null);
                setRaffleTitle('');
                setRaffleDesc('');
                setRafflePrize('');
                setRaffleSponsor('');
                setRaffleLinkedEventId('');
                setRaffleEligibility('all_approved_residents');
                setRaffleWinnersCount(1);
                setRaffleStatus('open');
                setShowRaffleForm(true);
              } else {
                setEditingPollId(null);
                setPollQuestion('');
                setPollDesc('');
                setPollCategory('Curadoria de Eventos');
                setPollStatus('open');
                setPollOptionLabels(['', '', '']);
                setShowPollForm(true);
              }
            }}
            className="px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Plus className="w-4 h-4 text-[#C8AD77]" />
            <span>{tab === 'raffles' ? 'Novo Sorteio' : 'Nova Enquete'}</span>
          </button>
        </div>
      </div>

      {banner && (
        <div
          className={`rounded-2xl p-4 text-xs border flex items-start gap-2.5 ${
            banner.type === 'success'
              ? 'bg-[#143D30]/10 border-[#143D30]/25 text-[#143D30]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#39775B]" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      {/* Sub-abas */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('raffles')}
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
            tab === 'raffles'
              ? 'bg-[#143D30] text-[#F5F2E9]'
              : 'bg-white border border-[#143D30]/15 text-[#143D30] hover:bg-[#F5F2E9]'
          }`}
        >
          <Gift className="w-4 h-4 text-[#C8AD77]" />
          <span>Sorteios Comunitários ({raffles.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setTab('polls')}
          className={`px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer ${
            tab === 'polls'
              ? 'bg-[#143D30] text-[#F5F2E9]'
              : 'bg-white border border-[#143D30]/15 text-[#143D30] hover:bg-[#F5F2E9]'
          }`}
        >
          <Vote className="w-4 h-4 text-[#C8AD77]" />
          <span>Enquetes Comunitárias ({polls.length})</span>
        </button>
      </div>

      {/* ABA SORTEIOS */}
      {tab === 'raffles' && (
        <div className="space-y-6">
          {showRaffleForm && (
            <form
              onSubmit={handleSaveRaffle}
              className="rounded-3xl bg-white border border-[#143D30]/15 p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
                  {editingRaffleId ? 'Editar Sorteio' : 'Criar Sorteio Comunitário Gratuito'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowRaffleForm(false)}
                  className="text-xs text-[#242424]/60 hover:text-[#143D30] cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">Título do Sorteio</label>
                  <input
                    required
                    maxLength={140}
                    value={raffleTitle}
                    onChange={(e) => setRaffleTitle(e.target.value)}
                    placeholder="Ex: Sorteio Cesta Gourmet — Festa Junina"
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">Prêmio / Brinde</label>
                  <input
                    required
                    maxLength={300}
                    value={rafflePrize}
                    onChange={(e) => setRafflePrize(e.target.value)}
                    placeholder="Ex: Kit churrasco artesanal + vale experiência"
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Descrição & Regulamento
                  </label>
                  <textarea
                    required
                    rows={3}
                    maxLength={800}
                    value={raffleDesc}
                    onChange={(e) => setRaffleDesc(e.target.value)}
                    placeholder="Descreva como participar, local e momento da entrega do brinde..."
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Patrocinador / Apoiador (opcional)
                  </label>
                  <input
                    list="sponsors-list-raffle"
                    maxLength={120}
                    value={raffleSponsor}
                    onChange={(e) => setRaffleSponsor(e.target.value)}
                    placeholder="Selecione ou digite o apoiador"
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5"
                  />
                  <datalist id="sponsors-list-raffle">
                    {sponsors.map((sp) => (
                      <option key={sp.sponsorId} value={sp.companyName} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Critério de Elegibilidade
                  </label>
                  <select
                    value={raffleEligibility}
                    onChange={(e) => setRaffleEligibility(e.target.value as RaffleEligibilityMode)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5"
                  >
                    <option value="all_approved_residents">Todos os moradores aprovados</option>
                    <option value="event_checked_in">
                      Apenas moradores com check-in Chácara Pass no evento vinculado
                    </option>
                  </select>
                </div>
                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Evento Vinculado (opcional)
                  </label>
                  <select
                    value={raffleLinkedEventId}
                    onChange={(e) => setRaffleLinkedEventId(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5"
                  >
                    <option value="">Sem evento específico</option>
                    {events.map((ev) => (
                      <option key={ev.eventId} value={ev.eventId}>
                        {ev.title} ({ev.startDate})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  <div>
                    <label className="block font-semibold text-[#143D30] mb-1">Ganhadores</label>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={raffleWinnersCount}
                      onChange={(e) => setRaffleWinnersCount(Number(e.target.value))}
                      className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3 py-2.5"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#143D30] mb-1">Data Sorteio</label>
                    <input
                      type="date"
                      required
                      value={raffleDrawDate}
                      onChange={(e) => setRaffleDrawDate(e.target.value)}
                      className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3 py-2.5"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#143D30] mb-1">Status</label>
                    <select
                      value={raffleStatus}
                      onChange={(e) => setRaffleStatus(e.target.value as RaffleStatus)}
                      className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3 py-2.5"
                    >
                      <option value="open">Aberto</option>
                      <option value="closed">Encerrado</option>
                    </select>
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-5 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] disabled:opacity-50 cursor-pointer"
                >
                  {busyAction ? 'Salvando...' : 'Salvar Sorteio'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {raffles.map((raffle) => (
              <div
                key={raffle.raffleId}
                className="rounded-3xl bg-white border border-[#143D30]/10 p-6 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-semibold text-[#39775B] flex items-center gap-2">
                      <span>{RAFFLE_STATUS_LABELS[raffle.status]}</span>
                      <span>·</span>
                      <span className="font-mono">Data: {raffle.drawDate}</span>
                      {raffle.isDemoData && <span className="text-amber-700">· Demo</span>}
                    </div>
                    <h3 className="font-editorial text-lg font-semibold text-[#143D30] mt-0.5">
                      {raffle.title}
                    </h3>
                  </div>
                  <div className="text-right font-mono text-xs text-[#143D30] shrink-0">
                    <div className="text-xl font-semibold">{raffle.entriesCount}</div>
                    <div className="text-[10px] text-[#242424]/60">inscritos</div>
                  </div>
                </div>

                <p className="text-xs text-[#242424]/75 leading-relaxed">{raffle.description}</p>

                <div className="rounded-2xl bg-[#F5F2E9] p-3.5 text-xs space-y-1">
                  <div className="font-semibold text-[#143D30] flex items-center gap-1.5">
                    <Award className="w-4 h-4 text-[#C8AD77]" />
                    <span>Prêmio: {raffle.prizeDescription}</span>
                  </div>
                  {raffle.sponsorName && (
                    <div className="text-[#242424]/70">Apoio: {raffle.sponsorName}</div>
                  )}
                  <div className="text-[#242424]/70">
                    Elegibilidade:{' '}
                    {raffle.eligibilityMode === 'event_checked_in'
                      ? `Check-in Chácara Pass (${raffle.linkedEventTitle || 'evento vinculado'})`
                      : 'Todos os moradores aprovados'}{' '}
                    · {raffle.winnersCount} ganhador(es)
                  </div>
                </div>

                {raffle.status === 'drawn' && raffle.winners.length > 0 && (
                  <div className="rounded-2xl bg-[#143D30] text-[#F5F2E9] p-4 space-y-2 text-xs">
                    <div className="font-semibold text-[#C8AD77] flex items-center gap-1.5">
                      <Sparkles className="w-4 h-4" />
                      <span>Ganhadores Oficiais (Sorteio Selado)</span>
                    </div>
                    {raffle.winners.map((w) => (
                      <div key={w.userId} className="flex items-center justify-between">
                        <span>
                          #{w.position} · {w.residentDisplayName}
                        </span>
                        <span className="font-mono text-[#C8AD77]">{w.ticketCode}</span>
                      </div>
                    ))}
                    {raffle.drawSeedHash && (
                      <div className="pt-1.5 border-t border-white/15 font-mono text-[10px] text-[#F5F2E9]/70 flex items-center gap-1.5">
                        <ShieldCheck className="w-3.5 h-3.5 text-[#C8AD77]" />
                        <span>Auditoria: {raffle.drawSeedHash}</span>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#143D30]/10">
                  <button
                    type="button"
                    onClick={() => void openRaffleEntries(raffle)}
                    className="px-3.5 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5 text-[#C8AD77]" />
                    <span>
                      {raffle.status === 'drawn' ? 'Ver Inscritos' : 'Inscritos & Sortear'}
                    </span>
                  </button>

                  {!raffle.isDemoData && raffle.status !== 'drawn' && (
                    <div className="flex items-center gap-2">
                      {pendingDeleteId === raffle.raffleId ? (
                        <>
                          <button
                            type="button"
                            onClick={async () => {
                              await deleteRaffleFromFirestore(activeTenant.tenantId, raffle.raffleId);
                              setPendingDeleteId(null);
                              await loadAll();
                            }}
                            className="px-3 py-1.5 rounded-xl bg-red-700 text-white text-xs font-semibold cursor-pointer"
                          >
                            Confirmar exclusão
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(null)}
                            className="text-xs text-[#242424]/60 cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(raffle.raffleId)}
                          className="p-2 rounded-xl text-red-700 hover:bg-red-50 cursor-pointer"
                          title="Excluir sorteio"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>

          {/* Drawer / Painel de Inscritos & Execução de Sorteio Auditável */}
          {selectedRaffleForDraw && (
            <div className="rounded-3xl bg-white border-2 border-[#143D30]/25 p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#143D30]/10 pb-3">
                <div>
                  <div className="text-xs text-[#39775B] font-semibold">
                    Auditoria de Inscritos & Sorteio Criptográfico
                  </div>
                  <h3 className="font-editorial text-xl font-semibold text-[#143D30]">
                    {selectedRaffleForDraw.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedRaffleForDraw(null)}
                  className="px-3 py-1.5 rounded-xl border border-[#143D30]/20 text-xs font-semibold text-[#143D30] cursor-pointer"
                >
                  Fechar
                </button>
              </div>

              {loadingEntries ? (
                <div className="py-6 text-center text-xs text-[#242424]/60">
                  Carregando inscritos verificados...
                </div>
              ) : raffleEntries.length === 0 ? (
                <div className="py-6 text-center text-xs text-[#242424]/60">
                  Nenhum morador inscrito ainda neste sorteio.
                </div>
              ) : (
                <div className="max-h-56 overflow-y-auto divide-y divide-[#143D30]/10 border border-[#143D30]/10 rounded-2xl">
                  {raffleEntries.map((entry) => (
                    <div
                      key={entry.entryId}
                      className="px-4 py-2.5 flex items-center justify-between text-xs"
                    >
                      <span className="font-medium text-[#143D30]">
                        {entry.residentDisplayName}
                      </span>
                      <span className="font-mono text-[#39775B] font-semibold">
                        {entry.ticketCode}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {selectedRaffleForDraw.status !== 'drawn' && raffleEntries.length > 0 && (
                <div className="rounded-2xl bg-[#F5F2E9] p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="text-xs text-[#242424]/80 max-w-xl">
                    O sorteio utiliza embaralhamento criptográfico (<code className="font-mono">crypto.getRandomValues</code>), seleciona{' '}
                    <strong>{selectedRaffleForDraw.winnersCount}</strong> ganhador(es) sem repetição, sela o resultado no Firestore e grava um log imutável na auditoria.
                  </div>
                  {confirmingDrawId === selectedRaffleForDraw.raffleId ? (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => void handleExecuteDraw(selectedRaffleForDraw)}
                        className="px-4 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] disabled:opacity-50 cursor-pointer"
                      >
                        {busyAction ? 'Sorteando...' : 'Confirmar e Selar Sorteio Agora'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmingDrawId(null)}
                        className="px-3 py-2 text-xs text-[#242424]/70 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmingDrawId(selectedRaffleForDraw.raffleId)}
                      className="px-4 py-2.5 rounded-xl bg-[#C8AD77] text-[#143D30] text-xs font-semibold hover:bg-[#d4bc89] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>Executar Sorteio Auditável</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ABA ENQUETES */}
      {tab === 'polls' && (
        <div className="space-y-6">
          {showPollForm && (
            <form
              onSubmit={handleSavePoll}
              className="rounded-3xl bg-white border border-[#143D30]/15 p-6 space-y-4"
            >
              <div className="flex items-center justify-between">
                <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
                  {editingPollId ? 'Editar Enquete' : 'Nova Enquete Comunitária (Voto Único Anônimo)'}
                </h3>
                <button
                  type="button"
                  onClick={() => setShowPollForm(false)}
                  className="text-xs text-[#242424]/60 hover:text-[#143D30] cursor-pointer"
                >
                  Cancelar
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="md:col-span-2">
                  <label className="block font-semibold text-[#143D30] mb-1">Pergunta</label>
                  <input
                    required
                    maxLength={240}
                    value={pollQuestion}
                    onChange={(e) => setPollQuestion(e.target.value)}
                    placeholder="Ex: Qual estilo musical você prefere para o próximo Sunset?"
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block font-semibold text-[#143D30] mb-1">
                    Contexto opcional
                  </label>
                  <input
                    maxLength={600}
                    value={pollDesc}
                    onChange={(e) => setPollDesc(e.target.value)}
                    placeholder="Informações rápidas sobre a escolha comunitária..."
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5"
                  />
                </div>
                <div>
                  <label className="block font-semibold text-[#143D30] mb-1">Categoria</label>
                  <input
                    required
                    maxLength={60}
                    value={pollCategory}
                    onChange={(e) => setPollCategory(e.target.value)}
                    className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2.5"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-semibold text-[#143D30] mb-1">Encerra em</label>
                    <input
                      type="date"
                      required
                      value={pollClosesAt}
                      onChange={(e) => setPollClosesAt(e.target.value)}
                      className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3 py-2.5"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#143D30] mb-1">Status</label>
                    <select
                      value={pollStatus}
                      onChange={(e) => setPollStatus(e.target.value as 'open' | 'closed')}
                      className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3 py-2.5"
                    >
                      <option value="open">Aberta</option>
                      <option value="closed">Encerrada</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <label className="font-semibold text-[#143D30]">Opções de Voto (2 a 8)</label>
                  {pollOptionLabels.length < 8 && (
                    <button
                      type="button"
                      onClick={() => setPollOptionLabels((prev) => [...prev, ''])}
                      className="text-[#39775B] font-semibold hover:underline cursor-pointer"
                    >
                      + Adicionar opção
                    </button>
                  )}
                </div>
                {pollOptionLabels.map((lbl, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <input
                      maxLength={160}
                      value={lbl}
                      onChange={(e) =>
                        setPollOptionLabels((prev) =>
                          prev.map((item, i) => (i === idx ? e.target.value : item)),
                        )
                      }
                      placeholder={`Opção ${idx + 1}`}
                      className="flex-1 rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/50 px-3.5 py-2"
                    />
                    {pollOptionLabels.length > 2 && (
                      <button
                        type="button"
                        onClick={() =>
                          setPollOptionLabels((prev) => prev.filter((_, i) => i !== idx))
                        }
                        className="p-2 text-red-700 hover:bg-red-50 rounded-lg cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                ))}
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={busyAction}
                  className="px-5 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] disabled:opacity-50 cursor-pointer"
                >
                  {busyAction ? 'Salvando...' : 'Publicar Enquete'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {polls.map((poll) => (
              <div
                key={poll.pollId}
                className="rounded-3xl bg-white border border-[#143D30]/10 p-6 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-[11px] font-semibold text-[#39775B]">
                      {poll.category} · {(poll.status || 'open') === 'open' ? 'Aberta' : 'Encerrada'} · Até{' '}
                      {poll.closesAt}
                    </div>
                    <h3 className="font-editorial text-lg font-semibold text-[#143D30] mt-0.5">
                      {poll.question}
                    </h3>
                  </div>
                  <div className="font-mono text-xs text-right text-[#143D30] shrink-0">
                    <div className="text-xl font-semibold">{poll.totalVotes}</div>
                    <div className="text-[10px] text-[#242424]/60">votos</div>
                  </div>
                </div>

                <div className="space-y-2">
                  {poll.options.map((opt) => {
                    const pct =
                      poll.totalVotes > 0 ? Math.round((opt.votes / poll.totalVotes) * 100) : 0;
                    return (
                      <div key={opt.optionId} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between text-[#143D30] font-medium">
                          <span>{opt.label}</span>
                          <span className="font-mono tabular-nums">
                            {pct}% ({opt.votes})
                          </span>
                        </div>
                        <div className="w-full h-2 rounded-full bg-[#ECE7DA] overflow-hidden">
                          <div className="h-full bg-[#39775B]" style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-[#143D30]/10 text-xs">
                  <span className="text-[#242424]/60 inline-flex items-center gap-1">
                    <BarChart3 className="w-3.5 h-3.5 text-[#39775B]" />
                    <span>Voto único anônimo</span>
                  </span>
                  {!poll.isDemoData && (
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await savePollInFirestore(
                            {
                              pollId: poll.pollId,
                              tenantId: activeTenant.tenantId,
                              question: poll.question,
                              description: poll.description,
                              category: poll.category,
                              closesAt: poll.closesAt,
                              status: (poll.status || 'open') === 'open' ? 'closed' : 'open',
                              options: poll.options,
                            },
                            true,
                          );
                          await loadAll();
                        }}
                        className="px-3 py-1.5 rounded-xl border border-[#143D30]/20 text-[#143D30] font-semibold hover:bg-[#F5F2E9] cursor-pointer"
                      >
                        {(poll.status || 'open') === 'open' ? 'Encerrar' : 'Reabrir'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await deletePollFromFirestore(activeTenant.tenantId, poll.pollId);
                          await loadAll();
                        }}
                        className="p-2 rounded-xl text-red-700 hover:bg-red-50 cursor-pointer"
                        title="Excluir enquete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
