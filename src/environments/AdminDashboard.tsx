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
  Handshake,
  BarChart3,
  Calendar,
  Camera,
  CheckCircle2,
  Compass,
  Dumbbell,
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
  Mail,
} from 'lucide-react';
import { BrandSymbol, ModtraxFooter } from '../components/ui/DesignSystem';
import { AdminEventsManager } from '../components/admin/AdminEventsManager';
import { AdminChacaraPassManager } from '../components/admin/AdminChacaraPassManager';
import { AdminCommunicationManager } from '../components/admin/AdminCommunicationManager';
import { AdminGastronomyManager } from '../components/admin/AdminGastronomyManager';
import { AdminOrganicFairCard } from '../components/admin/AdminOrganicFairCard';
import { AdminSponsorsManager } from '../components/admin/AdminSponsorsManager';
import { SponsorshipModule } from '../components/admin/sponsorship/SponsorshipModule';
import { AdminCommercialGuideManager } from '../components/admin/AdminCommercialGuideManager';
import { AdminBenefitClubManager } from '../components/admin/AdminBenefitClubManager';
import { AdminNoticeCenter } from '../components/admin/AdminNoticeCenter';
import { AdminMemoriesManager } from '../components/admin/AdminMemoriesManager';
import { AdminGymManager } from '../components/admin/AdminGymManager';
import { AdminParticipationManager } from '../components/admin/AdminParticipationManager';
import { AdminGiveawaysPollsManager } from '../components/admin/AdminGiveawaysPollsManager';
import { AdminReportsAuditManager } from '../components/admin/AdminReportsAuditManager';
import { CommunicationManagersCard } from '../components/admin/CommunicationManagersCard';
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
import {
  AdminPendingApprovalsCard,
  PendingSectionId,
  useAdminPendingCounts,
} from '../components/admin/AdminPendingApprovals';
import { defaultAdminSection, visibleAdminSectionIds } from '../domain/adminAccess';
import { isBootstrappedSuperAdminEmail } from '../services/residentService';
import { notifyResidentApproved } from '../services/approvalNoticeService';
import { buildApprovalWhatsappLink } from '../../shared/approvalNotice';

type AdminSectionId =
  | 'dashboard'
  | 'events'
  | 'chacara_pass'
  | 'pets'
  | 'gastronomy'
  | 'sponsors'
  | 'sponsorship'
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


const ADMIN_MENU_ITEMS: Array<{
  id: AdminSectionId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'events', label: 'Eventos', icon: Calendar },
  { id: 'chacara_pass', label: 'Chácara Pass', icon: Compass },
  { id: 'pets', label: 'Pet do Chácara', icon: PawPrint },
  { id: 'gastronomy', label: 'Calendário Trucks', icon: Truck },
  { id: 'sponsorship', label: 'Patrocínios', icon: Handshake },
  { id: 'sponsors', label: 'Patrocinadores', icon: Award },
  { id: 'commercial_guide', label: 'Guia Comercial', icon: Store },
  { id: 'benefits', label: 'Clube de Benefícios', icon: Gift },
  { id: 'memories', label: 'Mural de Memórias', icon: Camera },
  { id: 'gym', label: 'Academia Conecta', icon: Dumbbell },
  { id: 'notices', label: 'Central de Avisos', icon: BellRing },
  { id: 'communication', label: 'Mural de Comunicados', icon: Megaphone },
  { id: 'participation', label: 'Participação', icon: HeartHandshake },
  { id: 'giveaways', label: 'Sorteios', icon: Gift },
  { id: 'reports', label: 'Relatórios', icon: BarChart3 },
  { id: 'settings', label: 'Configurações', icon: Settings },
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
    refreshSponsors,
    announcements,
    polls,
    residentDirectory,
    refreshResidentDirectory,
    updateResidentStatusAndRole,
    correctResidentLot,
    saveTenantConfig,
  } = useTenant();

  const [activeSection, setActiveSection] = useState<AdminSectionId>(
    () => defaultAdminSection(activeRole) as AdminSectionId,
  );
  // Gestor de comunicados: só o Mural de Comunicados (o papel pode chegar depois do primeiro render).
  const visibleSections = visibleAdminSectionIds(activeRole);
  // Patrocínios (gestão comercial e dados privados): somente o super admin. O servidor também confere.
  const isSuperAdminUser =
    activeRole === UserRole.SUPER_ADMIN_MODTRAX || isBootstrappedSuperAdminEmail(firebaseUser?.email);
  const visibleMenuItems = (
    visibleSections === 'all'
      ? ADMIN_MENU_ITEMS
      : ADMIN_MENU_ITEMS.filter((item) => visibleSections.includes(item.id))
  ).filter((item) => item.id !== 'sponsorship' || isSuperAdminUser);
  const isCommunicationOnly = visibleSections !== 'all';
  useEffect(() => {
    if (visibleSections !== 'all' && !visibleSections.includes(activeSection)) {
      setActiveSection(defaultAdminSection(activeRole) as AdminSectionId);
    }
  }, [activeRole, activeSection, visibleSections]);
  const [settingsSubTab, setSettingsSubTab] = useState<'identity' | 'accounts'>('accounts');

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

  // Pendências de aprovação: aparecem na entrada do painel e como contador no menu.
  const pending = useAdminPendingCounts({
    tenantId: activeTenant.tenantId,
    canSeeResidents: canManageResidents,
    canSeeAdminQueues: !isCommunicationOnly,
    isSuperAdmin: isSuperAdminUser,
  });
  const refreshPending = pending.refresh;
  useEffect(() => {
    // Ao voltar para a entrada, confere de novo as filas lidas do servidor.
    if (activeSection === 'dashboard') void refreshPending();
  }, [activeSection, refreshPending]);
  const openPendingSection = (section: PendingSectionId) => {
    setAdminActionBanner(null);
    if (section === 'settings') {
      setSettingsSubTab('accounts');
      setStatusFilter(ApprovalStatus.PENDING_APPROVAL);
    }
    setActiveSection(section);
  };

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

  const [approvalWhatsapp, setApprovalWhatsapp] = useState<{ name: string; link: string } | null>(null);

  const handleResidentUpdate = async (
    item: ResidentDirectoryItem,
    nextStatus: ApprovalStatus,
    nextRole: UserRole,
  ) => {
    setAdminActionBanner(null);
    setApprovalWhatsapp(null);
    const targetUserId = item.membership.userId;
    const wasApproved = item.membership.status === ApprovalStatus.APPROVED;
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
      let message = `Vínculo de "${displayName}" (${targetUserId}) atualizado para "${APPROVAL_STATUS_LABELS[nextStatus]}" com perfil "${ROLE_LABELS[nextRole]}".`;
      // Morador recém-aprovado: avisa por e-mail e oferece o WhatsApp com mensagem pronta
      if (nextStatus === ApprovalStatus.APPROVED && !wasApproved && !item.membership.isDemoData) {
        const notice = await notifyResidentApproved(activeTenant.tenantId, targetUserId);
        message = `${message} ${notice.message}`;
        const link = buildApprovalWhatsappLink(item.privateInfo?.phone || '', displayName, window.location.origin);
        if (link) setApprovalWhatsapp({ name: displayName, link });
      }
      setAdminActionBanner({ type: 'success', message });
    } catch (err) {
      setAdminActionBanner({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível atualizar o status do morador.',
      });
    } finally {
      setUpdatingUserId(null);
    }
  };

  // Reenvio do e-mail "Cadastro aprovado!" (ex.: o envio falhou na hora da aprovação).
  // O servidor envia uma única vez por morador; se já foi, só avisa.
  const handleResendApprovalEmail = async (item: ResidentDirectoryItem) => {
    setAdminActionBanner(null);
    setApprovalWhatsapp(null);
    const targetUserId = item.membership.userId;
    const displayName = item.privateInfo?.fullName || item.membership.displayName;
    setUpdatingUserId(targetUserId);
    try {
      const notice = await notifyResidentApproved(activeTenant.tenantId, targetUserId);
      setAdminActionBanner({ type: notice.sent ? 'success' : 'error', message: `${displayName}: ${notice.message}` });
      const link = buildApprovalWhatsappLink(item.privateInfo?.phone || '', displayName, window.location.origin);
      if (!notice.sent && link) setApprovalWhatsapp({ name: displayName, link });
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
        message: `Configurações e identidade visual da comunidade "${tenantNameInput}" salvas com sucesso.`,
      });
    } catch (err) {
      setAdminActionBanner({
        type: 'error',
        message:
          err instanceof Error
            ? err.message
            : 'Não foi possível salvar as configurações da comunidade.',
      });
    } finally {
      setSavingTenantSettings(false);
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F1F6F6] text-[#16232D]">
      {/* Top Bar Contract (SaaS Dashboard Reference: Breadcrumb left, primary actions right) */}
      <header className="sticky top-0 z-30 h-16 bg-[#0B3B5A] text-[#F1F6F6] border-b border-white/10 px-6 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 text-sm whitespace-nowrap shrink-0">
          <BrandSymbol size={38} onDark />
          <span className="font-editorial text-lg font-semibold text-white">
            Chácara Conecta
          </span>
          <span aria-hidden="true" className="text-[#8BC34A]">
            /
          </span>
          <span className="text-[#F1F6F6]/80">{activeTenant.name}</span>
          <span aria-hidden="true" className="text-[#8BC34A]">
            /
          </span>
          <span className="text-[#8BC34A] font-medium">{activeMenuMeta.label}</span>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          {!isCommunicationOnly && (
          <Link
            to="/"
            className="px-3.5 py-2 rounded-xl bg-[#8BC34A] text-[#0B3B5A] text-xs font-semibold hover:bg-[#9DD05E] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>App dos Moradores</span>
          </Link>
          )}
        </div>
      </header>

      <div className="flex-1 flex flex-col lg:flex-row">
        {/* MENU LATERAL PROFISSIONAL (260px — 13 Módulos Seção 19) */}
        <aside className="w-full lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-[#0B3B5A]/10 p-4 flex flex-col justify-between shrink-0">
          <div className="space-y-1">
            <div className="px-3 py-2 text-[11px] font-medium text-[#16232D]/55">
              Gestão Comunitária
            </div>
            <nav className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-1 gap-1">
              {visibleMenuItems.map((item) => {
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
                        ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                        : 'text-[#16232D]/80 hover:bg-[#F1F6F6] hover:text-[#0B3B5A]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 truncate">
                      <IconComp
                        className={`w-4 h-4 shrink-0 ${
                          isActive ? 'text-[#8BC34A]' : 'text-[#2F7D24]'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {(pending.countBySection[item.id as PendingSectionId] ?? 0) > 0 && (
                      <span
                        className="ml-1 min-w-[20px] h-5 px-1.5 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center tabular-nums shrink-0"
                        aria-label={`${pending.countBySection[item.id as PendingSectionId]} aguardando aprovação`}
                      >
                        {pending.countBySection[item.id as PendingSectionId]}
                      </span>
                    )}
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Exibição do Perfil Ativo (Seletor restrito ao Super Admin) */}
          <div className="mt-6 pt-4 border-t border-[#0B3B5A]/10 space-y-2">
            <div className="text-[11px] font-semibold text-[#0B3B5A]">
              Perfil Ativo (3 Tipos Oficiais):
            </div>
            {isBootstrappedSuperAdminEmail(firebaseUser?.email) ? (
              <select
                value={ALLOWED_ROLES.includes(activeRole) ? activeRole : UserRole.COMMUNITY_ADMIN}
                onChange={(e) => setActiveRole(e.target.value as UserRole)}
                className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6] px-2.5 py-2 text-xs text-[#0B3B5A] font-medium"
              >
                {ALLOWED_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
            ) : (
              <div className="w-full rounded-xl border border-[#0B3B5A]/15 bg-[#F1F6F6] px-3 py-2 text-xs text-[#0B3B5A] font-semibold">
                {ROLE_LABELS[activeRole]}
              </div>
            )}
            <p className="text-[11px] text-[#16232D]/60 leading-snug">
              Tipos oficiais: Morador, Gestor geral e Gestor agenda trucks.
            </p>
          </div>
        </aside>

        {/* VIEWPORT PRINCIPAL DO PAINEL ADMINISTRATIVO */}
        <main className="flex-1 p-6 sm:p-8 space-y-6 max-w-6xl">

          {/* Cabeçalho do módulo */}
          <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                {activeMenuMeta.label} · {activeTenant.name}
              </h1>
              <p className="text-xs text-[#16232D]/70">
                Perfil ativo: <strong>{ROLE_LABELS[activeRole]}</strong>
              </p>
            </div>

          </div>

          {adminActionBanner && (
            <div
              className={`rounded-2xl p-4 text-xs flex items-start gap-2.5 border ${
                adminActionBanner.type === 'success'
                  ? 'bg-[#0B3B5A]/10 border-[#0B3B5A]/25 text-[#0B3B5A]'
                  : 'bg-red-50 border-red-200 text-red-900'
              }`}
            >
              {adminActionBanner.type === 'success' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-[#2F7D24]" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-700" />
              )}
              <span>{adminActionBanner.message}</span>
            </div>
          )}

          {approvalWhatsapp && (
            <a
              href={approvalWhatsapp.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-4 py-2.5"
            >
              Avisar {approvalWhatsapp.name} no WhatsApp
            </a>
          )}

          {(
            <div className="space-y-8">
              {/* =============================================================
                  1. INDICADORES DO DASHBOARD (Seção 19)
                  ============================================================= */}
              {activeSection === 'dashboard' && (
                <>
                  <AdminPendingApprovalsCard
                    queues={pending.queues}
                    total={pending.total}
                    loading={pending.loading}
                    onRefresh={() => void pending.refresh()}
                    onOpen={openPendingSection}
                  />
                  <AdminOrganicFairCard tenantId={activeTenant.tenantId} />
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-5 space-y-1">
                      <div className="text-xs text-[#16232D]/65">
                        Pet do Chácara · Cadastro livre
                      </div>
                      <div className="font-mono text-2xl font-semibold text-[#0B3B5A] tabular-nums">
                        {pets.length} pets cadastrados
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveSection('pets')}
                        className="text-[11px] font-semibold text-[#2F7D24] hover:text-[#0B3B5A] cursor-pointer"
                      >
                        Abrir Pet do Chácara →
                      </button>
                    </div>

                    <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-5 space-y-1">
                      <div className="text-xs text-[#16232D]/65">
                        Próximos eventos · Confirmações
                      </div>
                      <div className="font-mono text-2xl font-semibold text-[#0B3B5A] tabular-nums">
                        {events.length} eventos · {totalConfirmed} RSVPs
                      </div>
                      <div className="text-[11px] text-[#2F7D24] font-mono tabular-nums">
                        Estimativa acumulada: {totalEstimated} pessoas
                      </div>
                    </div>

                    <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-5 space-y-1">
                      <div className="text-xs text-[#16232D]/65">
                        Calendário Trucks · Patrocinadores
                      </div>
                      <div className="font-mono text-2xl font-semibold text-[#0B3B5A] tabular-nums">
                        {foodSchedules.filter((s) => s.status === 'confirmed').length} datas · {sponsors.length} cotas
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveSection('gastronomy')}
                        className="text-[11px] font-semibold text-[#2F7D24] hover:text-[#0B3B5A] cursor-pointer"
                      >
                        Abrir Calendário de Food Trucks →
                      </button>
                    </div>

                    <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-5 space-y-1">
                      <div className="text-xs text-[#16232D]/65">
                        Comunicados & Enquetes Ativas
                      </div>
                      <div className="font-mono text-2xl font-semibold text-[#0B3B5A] tabular-nums">
                        {announcements.length} avisos · {polls.length} enquete
                      </div>
                      <div className="text-[11px] text-[#2F7D24]">
                        Centralização digital de avisos da comunidade
                      </div>
                    </div>
                  </div>

                  {/* Tabelas de Alta Densidade (Eventos, Comunicados e Agenda de Food Trucks) */}
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                    <div className="lg:col-span-7 rounded-2xl bg-white border border-[#0B3B5A]/10 overflow-hidden">
                      <div className="px-5 py-4 border-b border-[#0B3B5A]/10 flex items-center justify-between">
                        <h2 className="font-editorial text-base font-semibold text-[#0B3B5A]">
                          Próximos Eventos & Estimativa de Público
                        </h2>
                        <span className="text-[11px] text-[#16232D]/60">
                          Participação
                        </span>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="border-b border-[#0B3B5A]/10 text-[#16232D]/60 bg-[#F1F6F6]/60">
                              <th className="py-3 px-4 font-medium">Evento</th>
                              <th className="py-3 px-4 font-medium">Data</th>
                              <th className="py-3 px-4 font-medium">Status</th>
                              <th className="py-3 px-4 font-medium text-right">Confirmados / Previsto</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#0B3B5A]/10">
                            {events.map((evt) => {
                              const confirmed =
                                evt.confirmedAdults + evt.confirmedChildren + evt.confirmedGuests;
                              return (
                                <tr key={evt.eventId} className="hover:bg-[#F1F6F6]/40">
                                  <td className="py-3 px-4 font-semibold text-[#0B3B5A]">
                                    {evt.title}
                                  </td>
                                  <td className="py-3 px-4 font-mono tabular-nums text-[#16232D]/80">
                                    {evt.startDate}
                                  </td>
                                  <td className="py-3 px-4 text-[#2F7D24] font-medium">
                                    {EVENT_STATUS_LABELS[evt.status]}
                                  </td>
                                  <td className="py-3 px-4 text-right font-mono tabular-nums font-semibold text-[#0B3B5A]">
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
                      <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-5 space-y-3">
                        <div className="flex items-center justify-between">
                          <h2 className="font-editorial text-base font-semibold text-[#0B3B5A]">
                            Últimos Comunicados Oficiais
                          </h2>
                          <button
                            type="button"
                            onClick={() => setActiveSection('communication')}
                            className="text-xs font-semibold text-[#2F7D24] hover:text-[#0B3B5A] cursor-pointer"
                          >
                            Ver todos
                          </button>
                        </div>
                        <div className="space-y-2.5">
                          {announcements.slice(0, 2).map((ann) => (
                            <div
                              key={ann.announcementId}
                              className="rounded-xl bg-[#F1F6F6] p-3 text-xs space-y-1"
                            >
                              <div className="font-semibold text-[#0B3B5A]">{ann.title}</div>
                              <div className="text-[11px] text-[#16232D]/65">
                                {ann.category} · Publicado em {ann.publishedAt}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>

                      <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-5 space-y-3">
                        <div className="flex items-center justify-between">
                          <h2 className="font-editorial text-base font-semibold text-[#0B3B5A]">
                            Próximos Food Trucks no Bairro
                          </h2>
                          <button
                            type="button"
                            onClick={() => setActiveSection('gastronomy')}
                            className="text-xs font-semibold text-[#2F7D24] hover:text-[#0B3B5A] cursor-pointer"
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
                                className="rounded-xl bg-[#F1F6F6] p-3 text-xs flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="font-semibold text-[#0B3B5A] truncate">
                                    {s.partnerName}
                                  </div>
                                  <div className="text-[11px] text-[#16232D]/65 truncate">
                                    {s.location} · {s.timeRange}
                                  </div>
                                </div>
                                <span className="font-mono text-[11px] font-semibold text-[#2F7D24] shrink-0">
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
                  <div className="inline-flex items-center gap-1.5 bg-white border border-[#0B3B5A]/10 p-1.5 rounded-2xl">
                    <button
                      type="button"
                      onClick={() => setSettingsSubTab('accounts')}
                      className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                        settingsSubTab === 'accounts'
                          ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                          : 'text-[#16232D]/75 hover:text-[#0B3B5A]'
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
                          ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                          : 'text-[#16232D]/75 hover:text-[#0B3B5A]'
                      }`}
                    >
                      <Settings className="w-4 h-4" />
                      <span>Identidade do Bairro</span>
                    </button>
                  </div>

                  {settingsSubTab === 'accounts' && (
                <div className="space-y-6">
                  {canManageResidents && <CommunicationManagersCard tenantId={activeTenant.tenantId} />}
                  {/* Indicadores Rápidos do Diretório de Moradores */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 space-y-1">
                      <span className="text-xs text-[#16232D]/65">
                        Aguardando Aprovação
                      </span>
                      <div className="font-mono text-2xl font-semibold text-amber-800 tabular-nums">
                        {pendingResidentsCount} cadastros
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 space-y-1">
                      <span className="text-xs text-[#16232D]/65">
                        Moradores & Gestores Aprovados
                      </span>
                      <div className="font-mono text-2xl font-semibold text-[#0B3B5A] tabular-nums">
                        {approvedResidentsCount} ativos
                      </div>
                    </div>
                    <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 space-y-1">
                      <span className="text-xs text-[#16232D]/65">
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
                    <div className="rounded-2xl bg-[#0B3B5A]/5 border border-[#0B3B5A]/15 p-4 text-xs text-[#0B3B5A] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <ShieldCheck className="w-4 h-4 text-[#2F7D24] shrink-0" />
                        <span>
                          <strong>Gestão de Cadastros (3 Tipos):</strong> Aprove ou suspenda contas e atribua exclusivamente um dos 3 perfis: <strong>Morador</strong>, <strong>Gestor geral</strong> ou <strong>Gestor agenda trucks</strong>.
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleSyncDirectory()}
                        className="px-3 py-1.5 rounded-xl bg-white border border-[#0B3B5A]/15 text-xs font-semibold text-[#0B3B5A] hover:bg-[#F1F6F6] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RefreshCw
                          className={`w-3.5 h-3.5 ${syncingDirectory ? 'animate-spin' : ''}`}
                        />
                        <span>Atualizar lista</span>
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
                              ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                              : 'bg-white border border-[#0B3B5A]/10 text-[#16232D]/75 hover:text-[#0B3B5A]'
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Tabela/Lista de Moradores e Vínculos Multi-Tenant */}
                  <div className="rounded-3xl bg-white border border-[#0B3B5A]/10 overflow-hidden">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#0B3B5A]/10 bg-[#F1F6F6]/70 text-[#16232D]/70">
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
                        <tbody className="divide-y divide-[#0B3B5A]/10">
                          {filteredResidents.map((item) => {
                            const { membership, privateInfo } = item;
                            const isBusy = updatingUserId === membership.userId;
                            return (
                              <tr key={membership.userId} className="hover:bg-[#F1F6F6]/35 align-top">
                                <td className="py-4 px-4 space-y-1">
                                  <div className="font-semibold text-sm text-[#0B3B5A]">
                                    {privateInfo?.fullName || membership.displayName}
                                  </div>
                                  <div className="font-mono text-[11px] text-[#16232D]/60">
                                    UID: {membership.userId}
                                  </div>
                                  <div className="text-[11px] text-[#2F7D24] font-medium">
                                    {membership.isDemoData
                                      ? 'Exemplo'
                                      : 'Cadastro real'}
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
                                            className="w-24 min-h-[34px] rounded-lg border border-[#0B3B5A]/20 bg-[#F1F6F6] px-2 py-1 text-xs"
                                          />
                                          <button
                                            type="button"
                                            disabled={savingLot}
                                            onClick={() => void handleSaveLot()}
                                            className="min-h-[34px] px-2.5 rounded-lg bg-[#0B3B5A] text-[#F1F6F6] text-[11px] font-semibold disabled:opacity-50 cursor-pointer"
                                          >
                                            {savingLot ? 'Salvando...' : 'Salvar'}
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => setLotEdit(null)}
                                            className="min-h-[34px] px-2.5 rounded-lg border border-[#0B3B5A]/20 text-[#0B3B5A] text-[11px] font-semibold cursor-pointer"
                                          >
                                            Cancelar
                                          </button>
                                        </div>
                                      ) : (
                                        <div className="flex items-center gap-2">
                                          <span className="font-medium text-[#0B3B5A]">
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
                                              className="text-[11px] font-semibold text-[#2F7D24] underline underline-offset-2 hover:text-[#0B3B5A] cursor-pointer"
                                            >
                                              Corrigir lote
                                            </button>
                                          )}
                                        </div>
                                      )}
                                      {lotFeedback?.userId === membership.userId && (
                                        <div
                                          className={`text-[11px] ${lotFeedback.ok ? 'text-[#2F7D24]' : 'text-red-700'}`}
                                        >
                                          {lotFeedback.message}
                                        </div>
                                      )}
                                      <div className="text-[#16232D]/75 font-mono text-[11px]">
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
                                        ? 'text-[#2F7D24]'
                                        : membership.status === ApprovalStatus.PENDING_APPROVAL
                                        ? 'text-amber-700'
                                        : 'text-red-700'
                                    }`}
                                  >
                                    {APPROVAL_STATUS_LABELS[membership.status]}
                                  </span>
                                  <div className="text-[11px] text-[#16232D]/55 font-mono mt-0.5">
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
                                    className="rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6] px-2.5 py-1.5 text-xs text-[#0B3B5A] font-medium disabled:opacity-50"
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
                                      className="px-2.5 py-1.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-[11px] font-semibold hover:bg-[#134E73] disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                                    >
                                      <UserCheck className="w-3.5 h-3.5 text-[#8BC34A]" />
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

                                    {membership.status === ApprovalStatus.APPROVED && !membership.isDemoData && (
                                      <button
                                        type="button"
                                        disabled={!canManageResidents || isBusy}
                                        onClick={() => void handleResendApprovalEmail(item)}
                                        className="px-2.5 py-1.5 rounded-xl border border-[#2F7D24]/40 text-[#2F7D24] text-[11px] font-semibold hover:bg-[#2F7D24]/10 disabled:opacity-40 inline-flex items-center gap-1 cursor-pointer"
                                      >
                                        <Mail className="w-3.5 h-3.5" />
                                        <span>Reenviar e-mail de aprovação</span>
                                      </button>
                                    )}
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
                  className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-6 sm:p-8 space-y-6"
                >
                  <div className="border-b border-[#0B3B5A]/10 pb-4 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-xs font-semibold text-[#2F7D24]">
                        Comunidade
                      </div>
                      <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                        Identidade Visual & Parâmetros da Comunidade
                      </h2>
                    </div>
                    <span className="font-mono text-xs text-[#16232D]/60">
                      tenantId: {activeTenant.tenantId}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                        Nome da Comunidade
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={120}
                        value={tenantNameInput}
                        onChange={(e) => setTenantNameInput(e.target.value)}
                        className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 text-xs text-[#16232D]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                        Slogan Institucional
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={200}
                        value={tenantSloganInput}
                        onChange={(e) => setTenantSloganInput(e.target.value)}
                        className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 text-xs text-[#16232D]"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                        Cor Primária (Hex)
                      </label>
                      <input
                        type="text"
                        value={primaryColorInput}
                        onChange={(e) => setPrimaryColorInput(e.target.value)}
                        className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 text-xs font-mono text-[#16232D]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                        Cor Secundária (Hex)
                      </label>
                      <input
                        type="text"
                        value={secondaryColorInput}
                        onChange={(e) => setSecondaryColorInput(e.target.value)}
                        className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 text-xs font-mono text-[#16232D]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                        Cor de Destaque / Dourado (Hex)
                      </label>
                      <input
                        type="text"
                        value={accentColorInput}
                        onChange={(e) => setAccentColorInput(e.target.value)}
                        className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 text-xs font-mono text-[#16232D]"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingTenantSettings || !canManageResidents}
                      className="px-5 py-2.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
                    >
                      <Save className="w-4 h-4 text-[#8BC34A]" />
                      <span>
                        {savingTenantSettings
                          ? 'Salvando...'
                          : 'Salvar Configurações da Comunidade'}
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
              {activeSection === 'sponsorship' && isSuperAdminUser && (
                <SponsorshipModule tenantId={activeTenant.tenantId} onPublicChange={() => void refreshSponsors()} />
              )}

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
