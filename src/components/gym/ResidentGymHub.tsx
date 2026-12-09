/**
 * CHÁCARA CONECTA — ACADEMIA CONECTA (APP DOS MORADORES — CICLO C22)
 * Desenvolvido por MODTRAX | Versão 1.1.0
 *
 * Contempla:
 * - Home da aba Academia Conecta (Seção 4) com acessos rápidos e transparência de ciclos C22–C25
 * - Catálogo completo de equipamentos publicados (C22.3) com busca por nome,
 *   filtro por categoria, filtro por grupo muscular e favoritos privados por morador
 * - Página completa de cada equipamento com vídeo demonstrativo seguro (C22.4)
 * - Seção dedicada de Orientações, Independência Institucional e Segurança
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  ClipboardList,
  Dumbbell,
  Heart,
  Info,
  Play,
  Search,
  ShieldCheck,
  TrendingUp,
  UserCheck,
  Users,
  Video,
} from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import {
  GYM_DEMO_VIDEO_DISCLAIMER,
  GymEquipment,
  GymLiabilityAcceptance,
  GymProfessionalAgendaItem,
  GymWorkoutMessage,
  GymWorkoutPlan,
  GymWorkoutSession,
  isGymProfessionalActiveAndVerified,
} from '../../domain/models';
import {
  listResidentNotifiedAgendaFromFirestore,
  listResidentWorkoutMessagesFromFirestore,
  listResidentWorkoutPlansFromFirestore,
  listResidentWorkoutSessionsFromFirestore,
  listUserGymLiabilityAcceptancesFromFirestore,
} from '../../services/gymWorkoutService';
import { listUserGymNotificationsFromFirestore } from '../../services/gymEvolutionService';
import { ResilientImage } from '../ui/DesignSystem';
import { GymEquipmentDetailView } from './GymEquipmentDetailView';
import { ResidentGymProfessionals } from './ResidentGymProfessionals';
import { ResidentGymAccompaniment } from './ResidentGymAccompaniment';
import { ResidentGymWorkouts } from './ResidentGymWorkouts';
import { ResidentGymExecution } from './ResidentGymExecution';
import { ResidentGymEvolution } from './ResidentGymEvolution';

type GymResidentView =
  | 'catalog'
  | 'workouts'
  | 'execution'
  | 'evolution'
  | 'professionals'
  | 'accompaniment'
  | 'safety';

interface ResidentGymHubProps {
  initialEquipmentId?: string;
}

export const ResidentGymHub: React.FC<ResidentGymHubProps> = ({ initialEquipmentId }) => {
  const {
    activeTenant,
    firebaseUser,
    residentMembership,
    residentPrivateProfile,
    gymSettings,
    gymCategories,
    gymMuscleGroups,
    gymEquipment,
    favoriteGymEquipmentIds,
    gymLoading,
    toggleFavoriteGymEquipment,
    gymProfessionals,
    ownGymProfessional,
    ownGymResidentProfile,
    residentGymLinks,
  } = useTenant();

  const isVerifiedPersonal = isGymProfessionalActiveAndVerified(ownGymProfessional);
  const pendingInvitesCount = useMemo(
    () => residentGymLinks.filter((l) => l.status === 'awaiting_acceptance').length,
    [residentGymLinks],
  );
  const activeLinks = useMemo(
    () =>
      residentGymLinks.filter(
        (l) => l.status === 'active' && l.residentAuthorizedDataShare && l.professionalAccepted,
      ),
    [residentGymLinks],
  );
  const activeLinksCount = activeLinks.length;

  const [view, setView] = useState<GymResidentView>('catalog');
  const [selectedEquipmentId, setSelectedEquipmentId] = useState<string | null>(
    initialEquipmentId || null,
  );
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('all');
  const [selectedMuscleGroupId, setSelectedMuscleGroupId] = useState<string>('all');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [roadmapHint, setRoadmapHint] = useState<string | null>(null);

  // Estado Ciclo C24 (Meus Treinos, Execução Guiada, Agenda Notificada, Comunicação e Termos)
  const [workoutPlans, setWorkoutPlans] = useState<GymWorkoutPlan[]>([]);
  const [workoutSessions, setWorkoutSessions] = useState<GymWorkoutSession[]>([]);
  const [workoutMessages, setWorkoutMessages] = useState<GymWorkoutMessage[]>([]);
  const [notifiedAgenda, setNotifiedAgenda] = useState<GymProfessionalAgendaItem[]>([]);
  const [liabilityAcceptances, setLiabilityAcceptances] = useState<GymLiabilityAcceptance[]>([]);
  const [c24Loading, setC24Loading] = useState(false);
  const [selectedExecutionPlan, setSelectedExecutionPlan] = useState<GymWorkoutPlan | null>(null);
  const [unreadGymNotificationsCount, setUnreadGymNotificationsCount] = useState(0);

  const loadResidentC24Data = useCallback(async () => {
    if (!firebaseUser) return;
    setC24Loading(true);
    try {
      const [
        loadedPlans,
        loadedSessions,
        loadedMessages,
        loadedAgenda,
        loadedAcceptances,
        loadedNotifications,
      ] = await Promise.all([
        listResidentWorkoutPlansFromFirestore(activeTenant.tenantId, firebaseUser.uid),
        listResidentWorkoutSessionsFromFirestore(activeTenant.tenantId, firebaseUser.uid),
        listResidentWorkoutMessagesFromFirestore(activeTenant.tenantId, firebaseUser.uid),
        listResidentNotifiedAgendaFromFirestore(activeTenant.tenantId, firebaseUser.uid),
        listUserGymLiabilityAcceptancesFromFirestore(activeTenant.tenantId, firebaseUser.uid),
        listUserGymNotificationsFromFirestore(activeTenant.tenantId, firebaseUser.uid).catch(
          () => [],
        ),
      ]);
      setWorkoutPlans(loadedPlans);
      setWorkoutSessions(loadedSessions);
      setWorkoutMessages(loadedMessages);
      setNotifiedAgenda(loadedAgenda);
      setLiabilityAcceptances(loadedAcceptances);
      setUnreadGymNotificationsCount(loadedNotifications.filter((n) => !n.readAtIso).length);
    } catch {
      // Erros individuais já reportados
    } finally {
      setC24Loading(false);
    }
  }, [activeTenant.tenantId, firebaseUser]);

  useEffect(() => {
    void loadResidentC24Data();
  }, [loadResidentC24Data]);

  useEffect(() => {
    if (initialEquipmentId) {
      setSelectedEquipmentId(initialEquipmentId);
    }
  }, [initialEquipmentId]);

  const selectedEquipment: GymEquipment | null = useMemo(() => {
    if (!selectedEquipmentId) return null;
    return gymEquipment.find((eq) => eq.equipmentId === selectedEquipmentId) || null;
  }, [gymEquipment, selectedEquipmentId]);

  const filteredEquipment = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return gymEquipment.filter((eq) => {
      if (selectedCategoryId !== 'all' && eq.categoryId !== selectedCategoryId) return false;
      if (
        selectedMuscleGroupId !== 'all' &&
        !eq.muscleGroupIds.includes(selectedMuscleGroupId)
      ) {
        return false;
      }
      if (onlyFavorites && !favoriteGymEquipmentIds.includes(eq.equipmentId)) return false;
      if (!q) return true;
      const hay = `${eq.name} ${eq.categoryName} ${eq.manufacturer || ''} ${eq.model || ''} ${eq.muscleGroupNames.join(' ')} ${eq.description}`.toLowerCase();
      return hay.includes(q);
    });
  }, [
    favoriteGymEquipmentIds,
    gymEquipment,
    onlyFavorites,
    searchTerm,
    selectedCategoryId,
    selectedMuscleGroupId,
  ]);

  if (!gymSettings.enabled) {
    return (
      <div className="bg-white rounded-3xl border border-[#143D30]/12 p-8 text-center space-y-3">
        <Dumbbell className="w-10 h-10 text-[#143D30]/40 mx-auto" />
        <h2 className="text-lg font-extrabold text-[#143D30]">
          Academia Conecta temporariamente pausada
        </h2>
        <p className="text-sm text-[#143D30]/75 max-w-md mx-auto">
          O módulo está em manutenção de conteúdo pelo Gestor Master da comunidade. Assim que
          reativado, todos os equipamentos e vídeos demonstrativos voltarão a aparecer aqui.
        </p>
      </div>
    );
  }

  if (selectedEquipment) {
    return (
      <GymEquipmentDetailView
        equipment={selectedEquipment}
        gymSettings={gymSettings}
        isFavorite={favoriteGymEquipmentIds.includes(selectedEquipment.equipmentId)}
        onToggleFavorite={() => void toggleFavoriteGymEquipment(selectedEquipment.equipmentId)}
        onBack={() => setSelectedEquipmentId(null)}
        backLabel="Voltar para Academia Conecta"
      />
    );
  }

  return (
    <div className="space-y-6">
      {/* Cabeçalho Institucional da Academia Conecta */}
      <section className="rounded-3xl bg-[#143D30] text-[#F5F2E9] p-6 sm:p-7 shadow-md relative overflow-hidden">
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-[#C8AD77]">
              <Dumbbell className="w-4 h-4" />
              <span>Academia Conecta</span>
            </div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-bold leading-tight">
              Guia de equipamentos e treinos da comunidade
            </h1>
            <p className="text-xs sm:text-sm text-[#F5F2E9]/85 leading-relaxed">
              Conheça os aparelhos disponíveis na academia do bairro, consulte regulagens, vídeos
              demonstrativos verificados e salve seus equipamentos favoritos.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setView('catalog')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                view === 'catalog'
                  ? 'bg-[#C8AD77] text-[#143D30]'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              Equipamentos ({gymEquipment.length})
            </button>
            <button
              type="button"
              onClick={() => setView('workouts')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                view === 'workouts'
                  ? 'bg-[#C8AD77] text-[#143D30]'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              Meus Treinos ({workoutPlans.filter((p) => p.status === 'active').length})
            </button>
            <button
              type="button"
              onClick={() => setView('execution')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                view === 'execution'
                  ? 'bg-[#C8AD77] text-[#143D30]'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              Iniciar Treino
            </button>
            <button
              type="button"
              onClick={() => setView('professionals')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                view === 'professionals'
                  ? 'bg-[#C8AD77] text-[#143D30]'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              Personais ({gymProfessionals.length})
            </button>
            <button
              type="button"
              onClick={() => setView('accompaniment')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                view === 'accompaniment'
                  ? 'bg-[#C8AD77] text-[#143D30]'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              Acompanhamento{pendingInvitesCount > 0 ? ` (${pendingInvitesCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setView('evolution')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                view === 'evolution'
                  ? 'bg-[#C8AD77] text-[#143D30]'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              Minha Evolução
              {unreadGymNotificationsCount > 0 ? ` (${unreadGymNotificationsCount})` : ''}
            </button>
            <button
              type="button"
              onClick={() => setView('safety')}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition ${
                view === 'safety'
                  ? 'bg-[#C8AD77] text-[#143D30]'
                  : 'bg-white/10 text-white hover:bg-white/20'
              }`}
            >
              Segurança
            </button>
            {isVerifiedPersonal && (
              <Link
                to="/academia/personal"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white text-[#143D30] text-xs font-extrabold hover:bg-[#F5F2E9] transition"
              >
                <span>Portal Personal</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </div>
        </div>
      </section>

      {/* Aviso de independência institucional (obrigatório) */}
      <div className="rounded-2xl bg-[#F5F2E9] border border-[#C8AD77]/50 px-4 py-3 text-xs text-[#143D30] flex items-start gap-2.5">
        <Info className="w-4 h-4 text-[#8C6E36] shrink-0 mt-0.5" />
        <p>{gymSettings.institutionalNotice}</p>
      </div>

      {/* Acessos Rápidos da Home da Academia (Seção 4 — Mobile-First) */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => {
            setView('catalog');
            setRoadmapHint(null);
          }}
          className={`text-left p-4 rounded-2xl border transition ${
            view === 'catalog'
              ? 'bg-white border-[#143D30] shadow-xs'
              : 'bg-white border-[#143D30]/12 hover:border-[#39775B]'
          }`}
        >
          <Dumbbell className="w-5 h-5 text-[#39775B] mb-2" />
          <p className="text-xs font-extrabold text-[#143D30]">Equipamentos da academia</p>
          <p className="text-[11px] text-[#143D30]/65 mt-0.5">
            {gymEquipment.length} publicados · Vídeos & QR
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setView('safety');
            setRoadmapHint(null);
          }}
          className={`text-left p-4 rounded-2xl border transition ${
            view === 'safety'
              ? 'bg-white border-[#143D30] shadow-xs'
              : 'bg-white border-[#143D30]/12 hover:border-[#39775B]'
          }`}
        >
          <ShieldCheck className="w-5 h-5 text-[#39775B] mb-2" />
          <p className="text-xs font-extrabold text-[#143D30]">Orientações e segurança</p>
          <p className="text-[11px] text-[#143D30]/65 mt-0.5">Boas práticas e aviso demonstrativo</p>
        </button>

        <button
          type="button"
          onClick={() => {
            setView('workouts');
            setRoadmapHint(null);
          }}
          className={`text-left p-4 rounded-2xl border transition ${
            view === 'workouts'
              ? 'bg-white border-[#143D30] shadow-xs'
              : 'bg-white border-[#143D30]/12 hover:border-[#39775B]'
          }`}
        >
          <ClipboardList className="w-5 h-5 text-[#39775B] mb-2" />
          <p className="text-xs font-extrabold text-[#143D30]">Meus treinos</p>
          <p className="text-[11px] text-[#143D30]/65 mt-0.5">
            {workoutPlans.filter((p) => p.status === 'active').length} ficha(s) vigente(s) · C24
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setView('execution');
            setRoadmapHint(null);
          }}
          className={`text-left p-4 rounded-2xl border transition ${
            view === 'execution'
              ? 'bg-white border-[#143D30] shadow-xs'
              : 'bg-white border-[#143D30]/12 hover:border-[#39775B]'
          }`}
        >
          <Play className="w-5 h-5 text-[#39775B] mb-2" />
          <p className="text-xs font-extrabold text-[#143D30]">Iniciar treino</p>
          <p className="text-[11px] text-[#143D30]/65 mt-0.5">
            Execução guiada & descanso · C24
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setView('professionals');
            setRoadmapHint(null);
          }}
          className={`text-left p-4 rounded-2xl border transition ${
            view === 'professionals'
              ? 'bg-white border-[#143D30] shadow-xs'
              : 'bg-white border-[#143D30]/12 hover:border-[#39775B]'
          }`}
        >
          <Users className="w-5 h-5 text-[#39775B] mb-2" />
          <p className="text-xs font-extrabold text-[#143D30]">Personal trainers</p>
          <p className="text-[11px] text-[#143D30]/65 mt-0.5">
            {gymProfessionals.length} verificados · Portal CREF
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setView('accompaniment');
            setRoadmapHint(null);
          }}
          className={`text-left p-4 rounded-2xl border transition ${
            view === 'accompaniment'
              ? 'bg-white border-[#143D30] shadow-xs'
              : 'bg-white border-[#143D30]/12 hover:border-[#39775B]'
          }`}
        >
          <UserCheck className="w-5 h-5 text-[#39775B] mb-2" />
          <p className="text-xs font-extrabold text-[#143D30]">Meu acompanhamento</p>
          <p className="text-[11px] text-[#143D30]/65 mt-0.5">
            {activeLinksCount > 0
              ? `${activeLinksCount} vínculo ativo`
              : pendingInvitesCount > 0
                ? `${pendingInvitesCount} convite pendente`
                : 'Modalidades A, B e C'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => {
            setView('evolution');
            setRoadmapHint(null);
          }}
          className={`text-left p-4 rounded-2xl border transition ${
            view === 'evolution'
              ? 'bg-white border-[#143D30] shadow-xs'
              : 'bg-white border-[#143D30]/12 hover:border-[#39775B]'
          }`}
        >
          <TrendingUp className="w-5 h-5 text-[#39775B] mb-2" />
          <p className="text-xs font-extrabold text-[#143D30]">Minha evolução</p>
          <p className="text-[11px] text-[#143D30]/65 mt-0.5">
            {workoutSessions.filter((s) => s.status === 'completed' || s.status === 'interrupted').length}{' '}
            sessão(ões) ·{' '}
            {unreadGymNotificationsCount > 0
              ? `${unreadGymNotificationsCount} alerta(s)`
              : 'LGPD & histórico'}
          </p>
        </button>
      </section>

      {roadmapHint && (
        <div className="rounded-xl bg-white border border-[#39775B]/30 px-4 py-3 text-xs text-[#143D30] flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-[#39775B] shrink-0" />
            {roadmapHint}
          </span>
          <button
            type="button"
            onClick={() => setRoadmapHint(null)}
            className="text-[11px] font-bold text-[#39775B] hover:underline shrink-0"
          >
            Entendi
          </button>
        </div>
      )}

      {/* VIEW: ORIENTAÇÕES E SEGURANÇA */}
      {view === 'safety' && (
        <section className="bg-white rounded-3xl border border-[#143D30]/12 p-6 space-y-5 shadow-xs">
          <div>
            <h2 className="text-lg font-extrabold text-[#143D30] flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-[#39775B]" />
              Orientações de Uso e Segurança
            </h2>
            <p className="text-xs text-[#143D30]/70 mt-1">
              Leia com atenção antes de utilizar os equipamentos e conteúdos demonstrativos.
            </p>
          </div>

          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <strong className="font-bold block mb-1">Caráter exclusivamente demonstrativo</strong>
              <p>{GYM_DEMO_VIDEO_DISCLAIMER}</p>
            </div>
          </div>

          <div className="rounded-2xl bg-[#F5F2E9]/70 border border-[#143D30]/10 p-5 text-sm text-[#143D30]/85 whitespace-pre-line leading-relaxed">
            {gymSettings.safetyGuidelines}
          </div>

          <div className="rounded-2xl border border-[#143D30]/12 p-4 text-xs text-[#143D30]/80 space-y-1.5">
            <p className="font-bold text-[#143D30]">Independência institucional</p>
            <p>{gymSettings.institutionalNotice}</p>
          </div>
        </section>
      )}

      {/* VIEW: GUIA DE PERSONAL TRAINERS MORADORES (C23.1 & C23.3) */}
      {view === 'professionals' && (
        <ResidentGymProfessionals onOpenAccompaniment={() => setView('accompaniment')} />
      )}

      {/* VIEW: MEU ACOMPANHAMENTO & MODALIDADES A, B, C (C23.4 & C23.5) */}
      {view === 'accompaniment' && (
        <ResidentGymAccompaniment onOpenProfessionalsGuide={() => setView('professionals')} />
      )}

      {/* VIEW: MEUS TREINOS, PRESCRIÇÕES VERSIONADAS, COMUNICAÇÃO E TERMOS (CICLO C24.1, C24.2, C24.5) */}
      {view === 'workouts' && firebaseUser && (
        <ResidentGymWorkouts
          tenantId={activeTenant.tenantId}
          residentUserId={firebaseUser.uid}
          residentName={
            residentPrivateProfile?.fullName ||
            residentMembership?.displayName ||
            firebaseUser.displayName ||
            'Morador'
          }
          residentUnitLabel={
            residentPrivateProfile
              ? `${residentPrivateProfile.street}, ${residentPrivateProfile.houseNumber}`
              : undefined
          }
          gymSettings={gymSettings}
          gymEquipment={gymEquipment}
          activeLinks={activeLinks}
          plans={workoutPlans}
          messages={workoutMessages}
          notifiedAgenda={notifiedAgenda}
          acceptances={liabilityAcceptances}
          loading={c24Loading}
          onRefreshData={loadResidentC24Data}
          onStartExecution={(plan) => {
            setSelectedExecutionPlan(plan);
            setView('execution');
          }}
          onOpenEquipmentDetail={(equipmentId) => setSelectedEquipmentId(equipmentId)}
        />
      )}

      {/* VIEW: EXECUÇÃO GUIADA DO TREINO (CICLO C24.3) */}
      {view === 'execution' && firebaseUser && (
        <ResidentGymExecution
          tenantId={activeTenant.tenantId}
          residentUserId={firebaseUser.uid}
          residentName={
            residentPrivateProfile?.fullName ||
            residentMembership?.displayName ||
            firebaseUser.displayName ||
            'Morador'
          }
          plans={workoutPlans}
          sessions={workoutSessions}
          activeLinks={activeLinks}
          initialPlan={selectedExecutionPlan}
          onClearInitialPlan={() => setSelectedExecutionPlan(null)}
          onSessionsChanged={loadResidentC24Data}
          onOpenEquipmentDetail={(equipmentId) => setSelectedEquipmentId(equipmentId)}
        />
      )}

      {/* VIEW: MINHA EVOLUÇÃO, HISTÓRICO, NOTIFICAÇÕES E CONTROLES LGPD (CICLO C25) */}
      {view === 'evolution' && firebaseUser && (
        <ResidentGymEvolution
          tenantId={activeTenant.tenantId}
          residentUserId={firebaseUser.uid}
          residentName={
            residentPrivateProfile?.fullName ||
            residentMembership?.displayName ||
            firebaseUser.displayName ||
            'Morador'
          }
          residentProfile={ownGymResidentProfile}
          links={residentGymLinks}
          plans={workoutPlans}
          sessions={workoutSessions}
          acceptances={liabilityAcceptances}
          onRefreshData={loadResidentC24Data}
          onUnreadCountChange={setUnreadGymNotificationsCount}
        />
      )}

      {/* VIEW: CATÁLOGO DE EQUIPAMENTOS (C22.3) */}
      {view === 'catalog' && (
        <section className="space-y-4">
          {/* Filtros mobile-first */}
          <div className="bg-white rounded-2xl border border-[#143D30]/12 p-4 space-y-3 shadow-xs">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="relative md:col-span-5">
                <Search className="w-4 h-4 text-[#143D30]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  placeholder="Buscar equipamento por nome ou músculo..."
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#143D30]/15 text-sm focus:outline-none focus:ring-2 focus:ring-[#39775B]/30"
                />
              </div>

              <select
                value={selectedCategoryId}
                onChange={(e) => setSelectedCategoryId(e.target.value)}
                aria-label="Filtrar por categoria"
                className="md:col-span-3 px-3 py-2.5 rounded-xl border border-[#143D30]/15 text-sm bg-white text-[#143D30]"
              >
                <option value="all">Todas as categorias</option>
                {gymCategories
                  .filter((c) => c.active)
                  .map((c) => (
                    <option key={c.categoryId} value={c.categoryId}>
                      {c.name}
                    </option>
                  ))}
              </select>

              <select
                value={selectedMuscleGroupId}
                onChange={(e) => setSelectedMuscleGroupId(e.target.value)}
                aria-label="Filtrar por grupo muscular"
                className="md:col-span-3 px-3 py-2.5 rounded-xl border border-[#143D30]/15 text-sm bg-white text-[#143D30]"
              >
                <option value="all">Todos os grupos musculares</option>
                {gymMuscleGroups
                  .filter((m) => m.active)
                  .map((m) => (
                    <option key={m.muscleGroupId} value={m.muscleGroupId}>
                      {m.name}
                    </option>
                  ))}
              </select>

              {gymSettings.allowResidentFavorites && (
                <button
                  type="button"
                  onClick={() => setOnlyFavorites((prev) => !prev)}
                  className={`md:col-span-1 px-3 py-2.5 rounded-xl border text-xs font-bold transition flex items-center justify-center gap-1.5 ${
                    onlyFavorites
                      ? 'bg-rose-50 border-rose-300 text-rose-700'
                      : 'bg-white border-[#143D30]/15 text-[#143D30] hover:bg-[#F5F2E9]'
                  }`}
                  title="Mostrar apenas meus favoritos"
                >
                  <Heart className={`w-4 h-4 ${onlyFavorites ? 'fill-rose-600' : ''}`} />
                  <span className="md:hidden">Apenas favoritos</span>
                </button>
              )}
            </div>
          </div>

          {gymLoading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-64 rounded-2xl bg-white border border-[#143D30]/10 animate-pulse"
                />
              ))}
            </div>
          ) : filteredEquipment.length === 0 ? (
            <div className="bg-white rounded-3xl border border-dashed border-[#143D30]/20 p-10 text-center space-y-2">
              <Dumbbell className="w-10 h-10 text-[#143D30]/35 mx-auto" />
              <h3 className="text-base font-extrabold text-[#143D30]">
                {gymEquipment.length === 0
                  ? 'Catálogo de equipamentos em preparação'
                  : 'Nenhum equipamento encontrado para este filtro'}
              </h3>
              <p className="text-xs text-[#143D30]/70 max-w-md mx-auto">
                {gymEquipment.length === 0
                  ? 'Assim que o Gestor Master cadastrar os equipamentos reais da academia do bairro com fotos e vídeos demonstrativos verificados, eles aparecerão aqui.'
                  : 'Tente limpar a busca ou selecionar outra categoria ou grupo muscular.'}
              </p>
              {(searchTerm ||
                selectedCategoryId !== 'all' ||
                selectedMuscleGroupId !== 'all' ||
                onlyFavorites) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setSelectedCategoryId('all');
                    setSelectedMuscleGroupId('all');
                    setOnlyFavorites(false);
                  }}
                  className="mt-2 px-4 py-2 rounded-xl bg-[#143D30] text-white text-xs font-bold"
                >
                  Limpar filtros
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredEquipment.map((eq) => {
                const isFav = favoriteGymEquipmentIds.includes(eq.equipmentId);
                const hasVideo = eq.videoSourceType !== 'none' && Boolean(eq.videoUrl);
                return (
                  <article
                    key={eq.equipmentId}
                    className="bg-white rounded-2xl border border-[#143D30]/12 overflow-hidden shadow-xs hover:shadow-md transition flex flex-col"
                  >
                    <div
                      onClick={() => setSelectedEquipmentId(eq.equipmentId)}
                      className="relative aspect-16/10 bg-[#F5F2E9] cursor-pointer overflow-hidden flex items-center justify-center"
                    >
                      {eq.primaryPhotoUrl ? (
                        <ResilientImage
                          src={eq.primaryPhotoUrl}
                          alt={eq.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <Dumbbell className="w-10 h-10 text-[#143D30]/25" />
                      )}

                      {hasVideo && (
                        <span className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-lg bg-[#143D30]/90 text-[#F5F2E9] text-[11px] font-bold flex items-center gap-1">
                          <Video className="w-3.5 h-3.5 text-[#C8AD77]" />
                          Vídeo demonstrativo
                        </span>
                      )}

                      {gymSettings.allowResidentFavorites && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            void toggleFavoriteGymEquipment(eq.equipmentId);
                          }}
                          aria-label={isFav ? 'Remover dos favoritos' : 'Favoritar equipamento'}
                          className="absolute top-2.5 right-2.5 w-9 h-9 rounded-xl bg-white/90 hover:bg-white shadow-xs flex items-center justify-center text-[#143D30]"
                        >
                          <Heart
                            className={`w-4 h-4 ${
                              isFav ? 'fill-rose-600 text-rose-600' : 'text-[#143D30]/70'
                            }`}
                          />
                        </button>
                      )}
                    </div>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className="font-bold uppercase tracking-wider text-[#39775B]">
                            {eq.categoryName}
                          </span>
                          <span className="text-[#143D30]/55">
                            {eq.quantity} {eq.quantity === 1 ? 'un.' : 'uns.'}
                          </span>
                        </div>
                        <h3
                          onClick={() => setSelectedEquipmentId(eq.equipmentId)}
                          className="font-extrabold text-base text-[#143D30] mt-0.5 cursor-pointer hover:text-[#39775B] transition"
                        >
                          {eq.name}
                        </h3>
                        <p className="text-xs text-[#143D30]/75 mt-1 line-clamp-2">
                          {eq.description}
                        </p>
                        <p className="text-[11px] text-[#143D30]/60 mt-2">
                          <strong>Músculos:</strong> {eq.muscleGroupNames.slice(0, 3).join(', ')}
                          {eq.muscleGroupNames.length > 3
                            ? ` +${eq.muscleGroupNames.length - 3}`
                            : ''}
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSelectedEquipmentId(eq.equipmentId)}
                        className="w-full py-2.5 rounded-xl bg-[#F5F2E9] hover:bg-[#143D30] text-[#143D30] hover:text-white text-xs font-bold transition"
                      >
                        Ver instruções e vídeo
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
