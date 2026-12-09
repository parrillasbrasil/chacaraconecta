/**
 * CHÁCARA CONECTA — AMBIENTE B: PAINEL ADMINISTRATIVO (CICLO C00 + C01)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Contempla as 13 seções do menu lateral (Seção 19), estados de carregamento,
 * ausência de registros, erro e sucesso, aprovação de moradores e gestão RBAC (Ciclo C01),
 * e separação de responsabilidades RBAC entre Administração Oficial e Comissão de Eventos (Seção 20).
 */

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  BarChart3,
  Calendar,
  Camera,
  CheckCircle2,
  Compass,
  Dumbbell,
  FileSpreadsheet,
  Gift,
  BellRing,
  HeartHandshake,
  LayoutDashboard,
  Lock,
  Megaphone,
  PawPrint,
  RefreshCw,
  Save,
  Settings,
  ShieldCheck,
  Store,
  Truck,
  UserCheck,
  Users,
  UserX,
} from 'lucide-react';
import { DemoDataNotice, ModtraxFooter } from '../components/ui/DesignSystem';
import { AdminEventsManager } from '../components/admin/AdminEventsManager';
import { AdminChacaraPassManager } from '../components/admin/AdminChacaraPassManager';
import { AdminCommunicationManager } from '../components/admin/AdminCommunicationManager';
import { AdminGastronomyManager } from '../components/admin/AdminGastronomyManager';
import { AdminSponsorsManager } from '../components/admin/AdminSponsorsManager';
import { AdminCommercialGuideManager } from '../components/admin/AdminCommercialGuideManager';
import { AdminBenefitClubManager } from '../components/admin/AdminBenefitClubManager';
import { AdminNoticeCenter } from '../components/admin/AdminNoticeCenter';
import { AdminMemoriesManager } from '../components/admin/AdminMemoriesManager';
import { AdminGymManager } from '../components/admin/AdminGymManager';
import { AdminParticipationManager } from '../components/admin/AdminParticipationManager';
import { AdminGiveawaysPollsManager } from '../components/admin/AdminGiveawaysPollsManager';
import { AdminReportsAuditManager } from '../components/admin/AdminReportsAuditManager';
import { PetChacaraBoard } from '../components/community/PetChacaraBoard';
import {
  APPROVAL_STATUS_LABELS,
  ApprovalStatus,
  canApproveResidents,
  EVENT_STATUS_LABELS,
  REGISTRATION_ROLES,
  ResidentDirectoryItem,
  ROLE_LABELS,
  UserRole,
} from '../domain/models';
import { useTenant } from '../context/TenantContext';
import { isBootstrappedSuperAdminEmail } from '../services/residentService';

type AdminSectionId =
  | 'dashboard'
  | 'events'
  | 'chacara_pass'
  | 'pets'
  | 'gastronomy'
  | 'sponsors'
  | 'commercial_guide'
  | 'benefits'
  | 'memories'
  | 'gym'
  | 'notices'
  | 'communication'
  | 'participation'
  | 'giveaways'
  | 'reports'
  | 'settings';

type ViewDataState = 'populated' | 'loading' | 'empty' | 'error';

const ADMIN_MENU_ITEMS: Array<{
  id: AdminSectionId;
  label: string;
  cycle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', cycle: 'C00', icon: LayoutDashboard },
  { id: 'events', label: 'Eventos', cycle: 'C02/C09', icon: Calendar },
  { id: 'chacara_pass', label: 'Chácara Pass', cycle: 'C09', icon: Compass },
  { id: 'pets', label: 'Pet do Chácara', cycle: 'C08', icon: PawPrint },
  { id: 'gastronomy', label: 'Calendário Trucks', cycle: 'C06/C08', icon: Truck },
  { id: 'sponsors', label: 'Patrocinadores', cycle: 'C15', icon: Award },
  { id: 'commercial_guide', label: 'Guia Comercial', cycle: 'C16', icon: Store },
  { id: 'benefits', label: 'Clube de Benefícios', cycle: 'v1', icon: Gift },
  { id: 'memories', label: 'Mural de Memórias', cycle: 'C17', icon: Camera },
  { id: 'gym', label: 'Academia Conecta', cycle: 'C22', icon: Dumbbell },
  { id: 'notices', label: 'Central de Avisos', cycle: 'v1', icon: BellRing },
  { id: 'communication', label: 'Mural de Comunicados', cycle: 'C05', icon: Megaphone },
  { id: 'participation', label: 'Participação', cycle: 'C08', icon: HeartHandshake },
  { id: 'giveaways', label: 'Sorteios', cycle: 'C10', icon: Gift },
  { id: 'reports', label: 'Relatórios', cycle: 'C11', icon: BarChart3 },
  { id: 'settings', label: 'Configurações', cycle: 'C01', icon: Settings },
];

const ALLOWED_ROLES: UserRole[] = [...REGISTRATION_ROLES];

export const AdminDashboard: React.FC = () => {
  const {
    activeTenant,
    firebaseUser,
    activeRole,
    setActiveRole,
    events,
    foodSchedules,
    pets,
    sponsors,
    announcements,
    polls,
    residentDirectory,
    refreshResidentDirectory,
    updateResidentStatusAndRole,
    correctResidentLot,
    saveTenantConfig,
  } = useTenant();

  const [activeSection, setActiveSection] = useState<AdminSectionId>('dashboard');
  const [settingsSubTab, setSettingsSubTab] = useState<'identity' | 'accounts'>('accounts');
  const [dataState, setDataState] = useState<ViewDataState>('populated');

  // C01: Filtros e ações da Fila de Cadastros (3 Tipos)
  const [statusFilter, setStatusFilter] = useState<'all' | ApprovalStatus>('all');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);
  // Correção de lote (exclusiva da administração — o morador não altera após o cadastro)
  const [lotEdit, setLotEdit] = useState<{ userId: string; value: string } | null>(null);
  const [lotFeedback, setLotFeedback] = useState<{
    userId: string;
    ok: boolean;
    message: string;
  } | null>(null);
  const [savingLot, setSavingLot] = useState(false);

  const handleSaveLot = async () => {
    if (!lotEdit) return;
    setSavingLot(true);
    const res = await correctResidentLot(lotEdit.userId, lotEdit.value);
    setLotFeedback({ userId: lotEdit.userId, ...res });
    setSavingLot(false);
    if (res.ok) setLotEdit(null);
  };
  const [syncingDirectory, setSyncingDirectory] = useState(false);
  const [adminActionBanner, setAdminActionBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  // C01: Formulário de Configurações do Tenant
  const [tenantNameInput, setTenantNameInput] = useState(activeTenant.name);
  const [tenantSloganInput, setTenantSloganInput] = useState(activeTenant.slogan);
  const [primaryColorInput, setPrimaryColorInput] = useState(activeTenant.primaryColor);
  const [secondaryColorInput, setSecondaryColorInput] = useState(activeTenant.secondaryColor);
  const [accentColorInput, setAccentColorInput] = useState(activeTenant.accentColor);
  const [savingTenantSettings, setSavingTenantSettings] = useState(false);

  useEffect(() => {
    setTenantNameInput(activeTenant.name);
    setTenantSloganInput(activeTenant.slogan);
    setPrimaryColorInput(activeTenant.primaryColor);
    setSecondaryColorInput(activeTenant.secondaryColor);
    setAccentColorInput(activeTenant.accentColor);
  }, [activeTenant]);

  const totalConfirmed = events.reduce(
    (sum, evt) => sum + evt.confirmedAdults + evt.confirmedChildren + evt.confirmedGuests,
    0,
  );
  const totalEstimated = events.reduce((sum, evt) => sum + evt.estimatedAudience, 0);

  const pendingResidentsCount = residentDirectory.filter(
    (r) => r.membership.status === ApprovalStatus.PENDING_APPROVAL,
  ).length;
  const approvedResidentsCount = residentDirectory.filter(
    (r) => r.membership.status === ApprovalStatus.APPROVED,
  ).length;
  const rejectedOrSuspendedCount = residentDirectory.filter(
    (r) =>
      r.membership.status === ApprovalStatus.REJECTED ||
      r.membership.status === ApprovalStatus.SUSPENDED,
  ).length;

  const filteredResidents =
    statusFilter === 'all'
      ? residentDirectory
      : residentDirectory.filter((r) => r.membership.status === statusFilter);

  const canManageResidents = canApproveResidents(activeRole);

  const activeMenuMeta =
    ADMIN_MENU_ITEMS.find((item) => item.id === activeSection) || ADMIN_MENU_ITEMS[0];

  const handleSyncDirectory = async () => {
    setSyncingDirectory(true);
    try {
      await refreshResidentDirectory();
    } finally {
      setSyncingDirectory(false);
    }
  };

  const handleResidentUpdate = async (
    item: ResidentDirectoryItem,
    nextStatus: ApprovalStatus,
    nextRole: UserRole,
  ) => {
    setAdminActionBanner(null);
    const targetUserId = item.membership.userId;
    const displayName = item.privateInfo?.fullName || item.membership.displayName;
    setUpdatingUserId(targetUserId);
    try {
      await updateResidentStatusAndRole({
        targetUserId,
        status: nextStatus,
        role: nextRole,
        displayName,
        isDemoRecord: Boolean(item.membership.isDemoData),
      });
      setAdminActionBanner({
        type: 'success',
        message: `Vínculo de "${displayName}" (${targetUserId}) atualizado para "${APPROVAL_STATUS_LABELS[nextStatus]}" com perfil "${ROLE_LABELS[nextRole]}".`,
      });
    } catch (err) {
      setAdminActionBanner({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível atualizar o status do morador no Cloud Firestore.',
      });
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleSaveTenantSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminActionBanner(null);
    setSavingTenantSettings(true);
    try {
      await saveTenantConfig({
        tenantId: activeTenant.tenantId,
        slug: activeTenant.slug,
        name: tenantNameInput.trim() || activeTenant.name,
        slogan: tenantSloganInput.trim() || activeTenant.slogan,
        primaryColor: primaryColorInput,
        secondaryColor: secondaryColorInput,
        accentColor: accentColorInput,
        status: activeTenant.status,
      });
      setAdminActionBanner({
        type: 'success',
        message: `Configurações e identidade visual do tenant "${tenantNameInput}" salvas com sucesso.`,
      });
    } catch (err) {
      setAdminActionBanner({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Falha ao salvar configurações do tenant.',
      });
    } finally {
      setSavingTenantSettings(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F2E9] text-[#242424]">
      {/* Top Bar Contract (SaaS Dashboard Reference: Breadcrumb left, primary actions right) */}
      <header className="sticky top-0 z-30 h-16 bg-[#143D30] text-[#F5F2E9] border-b border-white/10 px-6 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 text-sm whitespace-nowrap shrink-0">
          <span className="font-editorial text-lg font-semibold text-white">
            Chácara Conecta
          </span>
          <span aria-hidden="true" className="text-[#C8AD77]">
            /
          </span>
          <span className="text-[#F5F2E9]/80">{activeTenant.name}</span>
          <span aria-hidden="true" className="text-[#C8AD77]">
            /
          </span>
          <span className="text-[#C8AD77] font-medium">{activeMenuMeta.label}</span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/"
            className="px-3.5 py-2 rounded-xl bg-[#C8AD77] text-[#143D30] text-xs font-semibold hover:bg-[#d4bc89] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>App dos Moradores</span>
          </Link>
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row">
        {/* MENU LATERAL PROFISSIONAL (260px — 13 Módulos Seção 19) */}
        <aside className="w-full lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-[#143D30]/10 p-4 flex flex-col justify-between shrink-0">
          <div className="space-y-1">
            <div className="px-3 py-2 text-[11px] font-medium text-[#242424]/55">
              Gestão Comunitária
            </div>
            <nav className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1">
              {ADMIN_MENU_ITEMS.map((item) => {
                const IconComp = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      setAdminActionBanner(null);
                    }}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-[#143D30] text-[#F5F2E9]'
                        : 'text-[#242424]/80 hover:bg-[#F5F2E9] hover:text-[#143D30]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <IconComp
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[#C8AD77]' : 'text-[#39775B]'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    <span
                      className={`font-mono text-[10px] tabular-nums ml-2 ${
                        isActive ? 'text-[#C8AD77]' : 'text-[#242424]/45'
                      }`}
                    >
                      {item.cycle}
                    </span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Exibição do Perfil Ativo (Seletor restrito ao Super Admin) */}
          <div className="mt-6 pt-4 border-t border-[#143D30]/10 space-y-2">
            <div className="text-[11px] font-semibold text-[#143D30]">
              Perfil Ativo (3 Tipos Oficiais):
            </div>
            {isBootstrappedSuperAdminEmail(firebaseUser?.email) ? (
              <select
                value={ALLOWED_ROLES.includes(activeRole) ? activeRole : UserRole.COMMUNITY_ADMIN}
                onChange={(e) => setActiveRole(e.target.value as UserRole)}
                className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9] px-2.5 py-2 text-xs text-[#143D30] font-medium"
              >
                {ALLOWED_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
            ) : (
              <div className="w-full rounded-xl border border-[#143D30]/15 bg-[#F5F2E9] px-3 py-2 text-xs text-[#143D30] font-semibold">
                {ROLE_LABELS[activeRole]}
              </div>
            )}
            <p className="text-[11px] text-[#242424]/60 leading-snug">
              Tipos oficiais: Morador, Gestor geral e Gestor agenda trucks.
            </p>
          </div>
        </aside>

        {/* VIEWPORT PRINCIPAL DO PAINEL ADMINISTRATIVO */}
        <main className="flex-1 p-6 sm:p-8 space-y-6 max-w-6xl">
          <DemoDataNotice tenantName={activeTenant.name} />

          {/* Barra de Controle de Estados da Interface (Seção 19: Carregamento, Ausência, Erro e Sucesso) */}
          <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-editorial text-2xl font-semibold text-[#143D30]">
                {activeMenuMeta.label} · {activeTenant.name}
              </h1>
              <p className="text-xs text-[#242424]/70">
                Perfil ativo: <strong>{ROLE_LABELS[activeRole]}</strong> · Ciclo do módulo:{' '}
                <strong className="font-mono">{activeMenuMeta.cycle}</strong>
              </p>
            </div>

            <div className="flex items-center gap-1.5 bg-[#F5F2E9] p-1 rounded-xl">
              {(
                [
                  { id: 'populated', label: 'Populado (C00/C01)' },
                  { id: 'loading', label: 'Carregando' },
                  { id: 'empty', label: 'Sem Registros' },
                  { id: 'error', label: 'Estado de Erro' },
                ] as const
              ).map((st) => (
                <button
                  key={st.id}
                  type="button"
                  onClick={() => setDataState(st.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    dataState === st.id
                      ? 'bg-[#143D30] text-[#F5F2E9]'
                      : 'text-[#242424]/70 hover:text-[#143D30]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          </div>

          {adminActionBanner && (
            <div
              className={`rounded-2xl p-4 text-xs flex items-start gap-2.5 border ${
                adminActionBanner.type === 'success'
                  ? 'bg-[#143D30]/10 border-[#143D30]/25 text-[#143D30]'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {adminActionBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#39775B]" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              )}
              <span>{adminActionBanner.message}</span>
            </div>
          )}

          {/* TRATAMENTO DOS 4 ESTADOS OBRIGATÓRIOS (Seção 19) */}
          {dataState === 'loading' && (
            <div className="space-y-4" aria-live="polite">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((n) => (
                  <div
                    key={n}
                    className="h-28 rounded-2xl bg-white border border-[#143D30]/10 p-5 animate-pulse flex flex-col justify-between"
                  >
                    <div className="h-3 w-28 bg-[#ECE7DA] rounded" />
                    <div className="h-7 w-16 bg-[#ECE7DA] rounded" />
                  </div>
                ))}
              </div>
              <div className="h-64 rounded-2xl bg-white border border-[#143D30]/10 p-6 animate-pulse space-y-4">
                <div className="h-4 w-48 bg-[#ECE7DA] rounded" />
                <div className="h-10 w-full bg-[#ECE7DA] rounded" />
                <div className="h-10 w-full bg-[#ECE7DA] rounded" />
                <div className="h-10 w-full bg-[#ECE7DA] rounded" />
              </div>
            </div>
          )}

          {dataState === 'empty' && (
            <div className="rounded-3xl bg-white border border-[#143D30]/10 p-12 text-center space-y-4">
              <FileSpreadsheet className="w-10 h-10 text-[#39775B] mx-auto" />
              <h2 className="font-editorial text-xl font-semibold text-[#143D30]">
                Nenhum registro encontrado em {activeMenuMeta.label}
              </h2>
              <p className="text-xs text-[#242424]/70 max-w-md mx-auto leading-relaxed">
                Quando novos documentos forem cadastrados na coleção do tenant{' '}
                <code className="font-mono">{activeTenant.tenantId}</code>, eles serão listados aqui respeitando as regras Zero-Trust do Cloud Firestore.
              </p>
              <button
                type="button"
                onClick={() => setDataState('populated')}
                className="px-5 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] cursor-pointer"
              >
                Restaurar Registros
              </button>
            </div>
          )}

          {dataState === 'error' && (
            <div className="rounded-3xl bg-white border border-red-200 p-8 space-y-4">
              <div className="flex items-center gap-3 text-red-800">
                <AlertCircle className="w-6 h-6 shrink-0" />
                <h2 className="font-editorial text-xl font-semibold">
                  Falha ao sincronizar registros do módulo {activeMenuMeta.label}
                </h2>
              </div>
              <p className="text-xs text-[#242424]/80 leading-relaxed">
                Não foi possível concluir a consulta autenticada no Cloud Firestore ou o perfil atual não possui permissão RBAC para esta operação. Todas as falhas são registradas via <code className="font-mono">handleFirestoreError</code>.
              </p>
              <button
                type="button"
                onClick={() => setDataState('populated')}
                className="px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Tentar Novamente</span>
              </button>
            </div>
          )}

          {dataState === 'populated' && (
            <div className="space-y-8">
              {/* =============================================================
                  1. INDICADORES DO DASHBOARD (Seção 19)
                  ============================================================= */}
              {activeSection === 'dashboard' && (
                <>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-1">
                      <div className="text-xs text-[#242424]/65">
                        Pet do Chácara · Cadastros Pendentes
                      </div>
                      <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
                        {pets.length} pets · {pendingResidentsCount} pend.
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveSection('pets')}
                        className="text-[11px] font-semibold text-[#39775B] hover:text-[#143D30] cursor-pointer"
                      >
                        Abrir Pet do Chácara →
                      </button>
                    </div>

                    <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-1">
                      <div className="text-xs text-[#242424]/65">
                        Próximos eventos · Confirmações
                      </div>
                      <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
                        {events.length} eventos · {totalConfirmed} RSVPs
                      </div>
                      <div className="text-[11px] text-[#39775B] font-mono tabular-nums">
                        Estimativa acumulada: {totalEstimated} pessoas
                      </div>
                    </div>

                    <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-1">
                      <div className="text-xs text-[#242424]/65">
                        Calendário Trucks · Patrocinadores
                      </div>
                      <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
                        {foodSchedules.filter((s) => s.status === 'confirmed').length} datas · {sponsors.length} cotas
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveSection('gastronomy')}
                        className="text-[11px] font-semibold text-[#39775B] hover:text-[#143D30] cursor-pointer"
                      >
                        Abrir Calendário de Food Trucks →
                      </button>
                    </div>

                    <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-1">
                      <div className="text-xs text-[#242424]/65">
                        Comunicados & Enquetes Ativas
                      </div>
                      <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
                        {announcements.length} avisos · {polls.length} enquete
                      </div>
                      <div className="text-[11px] text-[#39775B]">
                        Centralização digital de avisos da comunidade
                      </div>
                    </div>
                  </div>

                  {/* Tabelas de Alta Densidade (Eventos, Comunicados e Agenda de Food Trucks) */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-7 rounded-2xl bg-white border border-[#143D30]/10 overflow-hidden">
                      <div className="px-5 py-4 border-b border-[#143D30]/10 flex items-center justify-between">
                        <h2 className="font-editorial text-base font-semibold text-[#143D30]">
                          Próximos Eventos & Estimativa de Público
                        </h2>
                        <span className="text-[11px] text-[#242424]/60">
                          Ciclo C08
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-[#143D30]/10 text-[#242424]/60 bg-[#F5F2E9]/60">
                              <th className="py-3 px-4 font-medium">Evento</th>
                              <th className="py-3 px-4 font-medium">Data</th>
                              <th className="py-3 px-4 font-medium">Status</th>
                              <th className="py-3 px-4 font-medium text-right">Confirmados / Previsto</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#143D30]/10">
                            {events.map((evt) => {
                              const confirmed =
                                evt.confirmedAdults + evt.confirmedChildren + evt.confirmedGuests;
                              return (
                                <tr key={evt.eventId} className="hover:bg-[#F5F2E9]/40">
                                  <td className="py-3 px-4 font-semibold text-[#143D30]">
                                    {evt.title}
                                  </td>
                                  <td className="py-3 px-4 font-mono tabular-nums text-[#242424]/80">
                                    {evt.startDate}
                                  </td>
                                  <td className="py-3 px-4 text-[#39775B] font-medium">
                                    {EVENT_STATUS_LABELS[evt.status]}
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#143D30]">
                                    {confirmed} / {evt.estimatedAudience}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Últimos Comunicados + Próximos Food Trucks */}
                    <div className="lg:col-span-5 space-y-6">
                      <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-3">
                        <div className="flex items-center justify-between">
                          <h2 className="font-editorial text-base font-semibold text-[#143D30]">
                            Últimos Comunicados Oficiais
                          </h2>
                          <button
                            type="button"
                            onClick={() => setActiveSection('communication')}
                            className="text-xs font-semibold text-[#39775B] hover:text-[#143D30] cursor-pointer"
                          >
                            Ver todos
                          </button>
                        </div>
                        <div className="space-y-2.5">
                          {announcements.slice(0, 2).map((ann) => (
                            <div
                              key={ann.announcementId}
                              className="rounded-xl bg-[#F5F2E9] p-3 text-xs space-y-1"
                            >
                              <div className="font-semibold text-[#143D30]">{ann.title}</div>
                              <div className="text-[11px] text-[#242424]/65">
                                {ann.category} · Publicado em {ann.publishedAt}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-2xl bg-white border border-[#143D30]/10 p-5 space-y-3">
                        <div className="flex items-center justify-between">
                          <h2 className="font-editorial text-base font-semibold text-[#143D30]">
                            Próximos Food Trucks no Bairro
                          </h2>
                          <button
                            type="button"
                            onClick={() => setActiveSection('gastronomy')}
                            className="text-xs font-semibold text-[#39775B] hover:text-[#143D30] cursor-pointer"
                          >
                            Ver calendário
                          </button>
                        </div>
                        <div className="space-y-2">
                          {foodSchedules
                            .filter((s) => s.status === 'confirmed')
                            .slice(0, 3)
                            .map((s) => (
                              <div
                                key={s.scheduleId}
                                className="rounded-xl bg-[#F5F2E9] p-3 text-xs flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-[#143D30] truncate">
                                    {s.partnerName}
                                  </div>
                                  <div className="text-[11px] text-[#242424]/65 truncate">
                                    {s.location} · {s.timeRange}
                                  </div>
                                </div>
                                <span className="font-mono text-[11px] font-semibold text-[#39775B] shrink-0">
                                  {s.date}
                                </span>
                              </div>
                            ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {/* =============================================================
                  2. PET DO CHÁCARA (Substitui seção de Moradores no menu principal)
                  ============================================================= */}
              {activeSection === 'pets' && <PetChacaraBoard isAdminView />}

              {/* =============================================================
                  3. CONFIGURAÇÕES: IDENTIDADE DO BAIRRO + CADASTROS (3 TIPOS)
                  ============================================================= */}
              {activeSection === 'settings' && (
                <div className="space-y-6">
                  <div className="inline-flex items-center gap-1.5 bg-white border border-[#143D30]/10 p-1.5 rounded-2xl">
                    <button
                      type="button"
                      onClick={() => setSettingsSubTab('accounts')}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                        settingsSubTab === 'accounts'
                          ? 'bg-[#143D30] text-[#F5F2E9]'
                          : 'text-[#242424]/75 hover:text-[#143D30]'
                      }`}
                    >
                      <Users className="w-4 h-4" />
                      <span>Cadastros & Perfis (3 Tipos)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSettingsSubTab('identity')}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                        settingsSubTab === 'identity'
                          ? 'bg-[#143D30] text-[#F5F2E9]'
                          : 'text-[#242424]/75 hover:text-[#143D30]'
                      }`}
                    >
                      <Settings className="w-4 h-4" />
                      <span>Identidade do Bairro</span>
                    </button>
                  </div>

                  {settingsSubTab === 'accounts' && (
                <div className="space-y-6">
                  {/* Indicadores Rápidos do Diretório de Moradores */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
                      <span className="text-xs text-[#242424]/65">
                        Aguardando Aprovação (Fila C01)
                      </span>
                      <div className="font-mono text-2xl font-semibold text-amber-800 tabular-nums">
                        {pendingResidentsCount} cadastros
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
                      <span className="text-xs text-[#242424]/65">
                        Moradores & Gestores Aprovados
                      </span>
                      <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
                        {approvedResidentsCount} ativos
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
                      <span className="text-xs text-[#242424]/65">
                        Rejeitados ou Suspensos
                      </span>
                      <div className="font-mono text-2xl font-semibold text-red-800 tabular-nums">
                        {rejectedOrSuspendedCount} bloqueados
                      </div>
                    </div>
                  </div>

                  {/* Aviso de Governança RBAC & LGPD (Seção 20 e 22) */}
                  {!canManageResidents ? (
                    <div className="rounded-2xl bg-amber-50 border border-amber-200 p-5 text-xs text-amber-950 flex items-start gap-3">
                      <Lock className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
                      <div className="space-y-1">
                        <div className="font-semibold text-sm">
                          Permissão Restrita ao Gestor geral
                        </div>
                        <p className="leading-relaxed">
                          O perfil selecionado (<strong>{ROLE_LABELS[activeRole]}</strong>) não possui permissão para aprovar cadastros ou alterar tipos de perfil. Apenas o <strong>Gestor geral</strong> possui acesso a esses controles.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-2xl bg-[#143D30]/5 border border-[#143D30]/15 p-4 text-xs text-[#143D30] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <ShieldCheck className="w-4 h-4 text-[#39775B] shrink-0" />
                        <span>
                          <strong>Gestão de Cadastros (3 Tipos):</strong> Aprove ou suspenda contas e atribua exclusivamente um dos 3 perfis: <strong>Morador</strong>, <strong>Gestor geral</strong> ou <strong>Gestor agenda trucks</strong>.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleSyncDirectory()}
                        className="px-3 py-1.5 rounded-xl bg-white border border-[#143D30]/15 text-xs font-semibold text-[#143D30] hover:bg-[#F5F2E9] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${syncingDirectory ? 'animate-spin' : ''}`}
                        />
                        <span>Sincronizar Firestore</span>
                      </button>
                    </div>
                  )}

                  {/* Barra de Filtro por Status de Aprovação (Seção 8) */}
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {(
                        [
                          { id: 'all', label: `Todos (${residentDirectory.length})` },
                          {
                            id: ApprovalStatus.PENDING_APPROVAL,
                            label: `Aguardando aprovação (${pendingResidentsCount})`,
                          },
                          {
                            id: ApprovalStatus.APPROVED,
                            label: `Aprovado (${approvedResidentsCount})`,
                          },
                          {
                            id: ApprovalStatus.REJECTED,
                            label: 'Rejeitado',
                          },
                          {
                            id: ApprovalStatus.SUSPENDED,
                            label: 'Suspenso',
                          },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.id}
                          type="button"
                          onClick={() => setStatusFilter(tab.id)}
                          className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                            statusFilter === tab.id
                              ? 'bg-[#143D30] text-[#F5F2E9]'
                              : 'bg-white border border-[#143D30]/10 text-[#242424]/75 hover:text-[#143D30]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Tabela/Lista de Moradores e Vínculos Multi-Tenant */}
                  <div className="rounded-3xl bg-white border border-[#143D30]/10 overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#143D30]/10 bg-[#F5F2E9]/70 text-[#242424]/70">
                            <th className="py-3.5 px-4 font-semibold">Morador / Origem</th>
                            <th className="py-3.5 px-4 font-semibold">
                              Endereço & Contato (Isolado LGPD)
                            </th>
                            <th className="py-3.5 px-4 font-semibold">Status de Aprovação</th>
                            <th className="py-3.5 px-4 font-semibold">Tipo de Cadastro (3 Perfis)</th>
                            <th className="py-3.5 px-4 font-semibold text-right">
                              Ações Administrativas
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#143D30]/10">
                          {filteredResidents.map((item) => {
                            const { membership, privateInfo } = item;
                            const isBusy = updatingUserId === membership.userId;
                            return (
                              <tr key={membership.userId} className="hover:bg-[#F5F2E9]/35 align-top">
                                <td className="py-4 px-4 space-y-1">
                                  <div className="font-semibold text-sm text-[#143D30]">
                                    {privateInfo?.fullName || membership.displayName}
                                  </div>
                                  <div className="font-mono text-[11px] text-[#242424]/60">
                                    UID: {membership.userId}
                                  </div>
                                  <div className="text-[11px] text-[#39775B] font-medium">
                                    {membership.isDemoData
                                      ? 'Registro Demonstrativo C00/C01'
                                      : 'Registro Real Cloud Firestore'}
                                  </div>
                                </td>

                                <td className="py-4 px-4 space-y-1">
                                  {canManageResidents && privateInfo ? (
                                    <>
                                      {lotEdit?.userId === membership.userId ? (
                                        <div className="flex flex-wrap items-center gap-1.5">
                                          <input
                                            type="text"
                                            maxLength={18}
                                            autoComplete="off"
                                            autoCorrect="off"
                                            autoCapitalize="characters"
                                            spellCheck={false}
                                            aria-label="Novo lote"
                                            value={lotEdit.value}
                                            onChange={(e) =>
                                              setLotEdit({ userId: membership.userId, value: e.target.value })
                                            }
                                            placeholder="Ex: G7"
                                            className="w-24 min-h-[34px] rounded-lg border border-[#143D30]/20 bg-[#F5F2E9] px-2 py-1 text-xs"
                                          />
                                          <button
                                            type="button"
                                            disabled={savingLot}
                                            onClick={() => void handleSaveLot()}
                                            className="min-h-[34px] px-2.5 rounded-lg bg-[#143D30] text-[#F5F2E9] text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                                          >
                                            {savingLot ? 'Salvando...' : 'Salvar'}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setLotEdit(null)}
                                            className="min-h-[34px] px-2.5 rounded-lg border border-[#143D30]/20 text-[#143D30] text-[11px] font-semibold cursor-pointer"
                                          >
                                            Cancelar
                                          </button>
                                        </div>
                                      ) : (
                                        <div className="flex items-center gap-2">
                                          <span className="font-medium text-[#143D30]">
                                            {privateInfo.houseNumber}
                                          </span>
                                          {!membership.isDemoData && (
                                            <button
                                              type="button"
                                              onClick={() => {
                                                setLotFeedback(null);
                                                setLotEdit({
                                                  userId: membership.userId,
                                                  value: privateInfo.houseNumber.replace(/^lote\s+/i, ''),
                                                });
                                              }}
                                              className="text-[11px] font-semibold text-[#39775B] underline underline-offset-2 hover:text-[#143D30] cursor-pointer"
                                            >
                                              Corrigir lote
                                            </button>
                                          )}
                                        </div>
                                      )}
                                      {lotFeedback?.userId === membership.userId && (
                                        <div
                                          className={`text-[11px] ${lotFeedback.ok ? 'text-[#39775B]' : 'text-red-700'}`}
                                        >
                                          {lotFeedback.message}
                                        </div>
                                      )}
                                      <div className="text-[#242424]/75 font-mono text-[11px]">
                                        {privateInfo.email} · {privateInfo.phone}
                                      </div>
                                    </>
                                  ) : (
                                    <div className="text-[11px] text-amber-900 bg-amber-50 border border-amber-200 rounded-xl p-2.5">
                                      PII Protegido (LGPD): Lote, celular e e-mail visíveis apenas para Administração Oficial.
                                    </div>
                                  )}
                                </td>

                                <td className="py-4 px-4">
                                  <span
                                    className={`font-semibold ${
                                      membership.status === ApprovalStatus.APPROVED
                                        ? 'text-[#39775B]'
                                        : membership.status === ApprovalStatus.PENDING_APPROVAL
                                        ? 'text-amber-700'
                                        : 'text-red-700'
                                    }`}
                                  >
                                    {APPROVAL_STATUS_LABELS[membership.status]}
                                  </span>
                                  <div className="text-[11px] text-[#242424]/55 font-mono mt-0.5">
                                    Tenant: {membership.tenantId}
                                  </div>
                                </td>

                                <td className="py-4 px-4">
                                  <select
                                    disabled={!canManageResidents || isBusy}
                                    value={
                                      ALLOWED_ROLES.includes(membership.role)
                                        ? membership.role
                                        : UserRole.RESIDENT
                                    }
                                    onChange={(e) =>
                                      void handleResidentUpdate(
                                        item,
                                        membership.status,
                                        e.target.value as UserRole,
                                      )
                                    }
                                    className="rounded-xl border border-[#143D30]/20 bg-[#F5F2E9] px-2.5 py-1.5 text-xs text-[#143D30] font-medium disabled:opacity-50"
                                  >
                                    {ALLOWED_ROLES.map((r) => (
                                      <option key={r} value={r}>
                                        {ROLE_LABELS[r]}
                                      </option>
                                    ))}
                                  </select>
                                </td>

                                <td className="py-4 px-4 text-right">
                                  <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                                    <button
                                      type="button"
                                      disabled={
                                        !canManageResidents ||
                                        isBusy ||
                                        membership.status === ApprovalStatus.APPROVED
                                      }
                                      onClick={() =>
                                        void handleResidentUpdate(
                                          item,
                                          ApprovalStatus.APPROVED,
                                          membership.role,
                                        )
                                      }
                                      className="px-2.5 py-1.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-[11px] font-semibold hover:bg-[#1C5240] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <UserCheck className="w-3.5 h-3.5 text-[#C8AD77]" />
                                      <span>Aprovar</span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={
                                        !canManageResidents ||
                                        isBusy ||
                                        membership.status === ApprovalStatus.REJECTED
                                      }
                                      onClick={() =>
                                        void handleResidentUpdate(
                                          item,
                                          ApprovalStatus.REJECTED,
                                          membership.role,
                                        )
                                      }
                                      className="px-2.5 py-1.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-[11px] font-semibold hover:bg-red-100 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <UserX className="w-3.5 h-3.5" />
                                      <span>Rejeitar</span>
                                    </button>

                                    <button
                                      type="button"
                                      disabled={
                                        !canManageResidents ||
                                        isBusy ||
                                        membership.status === ApprovalStatus.SUSPENDED
                                      }
                                      onClick={() =>
                                        void handleResidentUpdate(
                                          item,
                                          ApprovalStatus.SUSPENDED,
                                          membership.role,
                                        )
                                      }
                                      className="px-2.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-semibold hover:bg-amber-100 disabled:opacity-40 cursor-pointer"
                                    >
                                      Suspender
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
                  )}

                  {settingsSubTab === 'identity' && (
                <form
                  onSubmit={handleSaveTenantSettings}
                  className="rounded-3xl bg-white border border-[#143D30]/10 p-6 sm:p-8 space-y-6"
                >
                  <div className="border-b border-[#143D30]/10 pb-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-semibold text-[#39775B]">
                        Arquitetura Multi-Tenant (Ciclo C01)
                      </div>
                      <h2 className="font-editorial text-2xl font-semibold text-[#143D30]">
                        Identidade Visual & Parâmetros da Comunidade
                      </h2>
                    </div>
                    <span className="font-mono text-xs text-[#242424]/60">
                      tenantId: {activeTenant.tenantId}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#143D30] mb-1">
                        Nome da Comunidade
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={120}
                        value={tenantNameInput}
                        onChange={(e) => setTenantNameInput(e.target.value)}
                        className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-xs text-[#242424]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#143D30] mb-1">
                        Slogan Institucional
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={200}
                        value={tenantSloganInput}
                        onChange={(e) => setTenantSloganInput(e.target.value)}
                        className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-xs text-[#242424]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#143D30] mb-1">
                        Cor Primária (Hex)
                      </label>
                      <input
                        type="text"
                        value={primaryColorInput}
                        onChange={(e) => setPrimaryColorInput(e.target.value)}
                        className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-xs font-mono text-[#242424]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#143D30] mb-1">
                        Cor Secundária (Hex)
                      </label>
                      <input
                        type="text"
                        value={secondaryColorInput}
                        onChange={(e) => setSecondaryColorInput(e.target.value)}
                        className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-xs font-mono text-[#242424]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#143D30] mb-1">
                        Cor de Destaque / Dourado (Hex)
                      </label>
                      <input
                        type="text"
                        value={accentColorInput}
                        onChange={(e) => setAccentColorInput(e.target.value)}
                        className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-xs font-mono text-[#242424]"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingTenantSettings || !canManageResidents}
                      className="px-5 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Save className="w-4 h-4 text-[#C8AD77]" />
                      <span>
                        {savingTenantSettings
                          ? 'Salvando no Cloud Firestore...'
                          : 'Salvar Configurações do Tenant'}
                      </span>
                    </button>
                  </div>
                </form>
                  )}
                </div>
              )}

              {/* =============================================================
                  1B. CICLO C02/C09: GESTÃO DE EVENTOS, CARIMBOS E QR CODE
                  ============================================================= */}
              {activeSection === 'events' && <AdminEventsManager />}

              {/* =============================================================
                  1B2. CICLO C09: CHÁCARA PASS DIGITAL (PARTICIPAÇÃO E BENEFÍCIOS)
                  ============================================================= */}
              {activeSection === 'chacara_pass' && <AdminChacaraPassManager />}

              {/* =============================================================
                  1C. CICLO C05: COMUNICAÇÃO OFICIAL E NOTIFICAÇÕES PUSH/FCM
                  ============================================================= */}
              {activeSection === 'communication' && <AdminCommunicationManager />}

              {/* Central de Avisos (v1): notificações internas + Web Push com agendamento no backend */}
              {activeSection === 'notices' && <AdminNoticeCenter />}

              {/* =============================================================
                  1D. CICLO C06/C08: CALENDÁRIO DE FOOD TRUCKS & CARDÁPIOS
                  ============================================================= */}
              {activeSection === 'gastronomy' && <AdminGastronomyManager />}

              {/* =============================================================
                  1E. CICLO C15: PATROCINADORES OFICIAIS & DIVULGAÇÃO DE MARCAS
                  ============================================================= */}
              {activeSection === 'sponsors' && <AdminSponsorsManager />}

              {/* =============================================================
                  1E2. CICLO C16: GUIA COMERCIAL EXTERNO
                  ============================================================= */}
              {activeSection === 'commercial_guide' && <AdminCommercialGuideManager />}

              {/* Clube de Benefícios (v1): empresas parceiras cadastradas pelo Master */}
              {activeSection === 'benefits' && <AdminBenefitClubManager />}

              {/* =============================================================
                  1E3. CICLO C17: MURAL DE MEMÓRIAS & MODERAÇÃO
                  ============================================================= */}
              {activeSection === 'memories' && <AdminMemoriesManager />}

              {/* =============================================================
                  1E4. CICLO C22: ACADEMIA CONECTA (EQUIPAMENTOS, VÍDEOS & QR)
                  ============================================================= */}
              {activeSection === 'gym' && <AdminGymManager />}

              {/* =============================================================
                  1F. CICLO C08: PARTICIPAÇÃO, RSVP & OUVIDORIA
                  ============================================================= */}
              {activeSection === 'participation' && <AdminParticipationManager />}

              {/* =============================================================
                  1G. CICLO C10: SORTEIOS E ENQUETES COMUNITÁRIAS
                  ============================================================= */}
              {activeSection === 'giveaways' && <AdminGiveawaysPollsManager />}

              {/* =============================================================
                  1H. CICLO C11: INDICADORES OPERACIONAIS, AUDITORIA E SEGURANÇA
                  ============================================================= */}
              {activeSection === 'reports' && <AdminReportsAuditManager />}
            </div>
          )}
        </main>
      </div>

      <ModtraxFooter />
    </div>
  );
};
