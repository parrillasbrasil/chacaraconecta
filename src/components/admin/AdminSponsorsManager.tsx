/**
 * CHÁCARA CONECTA — MÓDULO ADMINISTRATIVO DE DIVULGAÇÃO DOS PATROCINADORES (CICLO C15)
 * Desenvolvido por MODTRAX | Versão 0.3.0
 *
 * Objetivo exclusivo (C15): divulgar institucionalmente as marcas que apoiam os eventos
 * do Chácara das Nascentes no Programa Anual 2027 (1 Patrocinador Master + 6 Patrocinadores Oficiais).
 *
 * Sem gestão de contratos, valores financeiros, contrapartidas ou entregas publicitárias.
 * O Clube de Benefícios permanece preservado como funcionalidade independente e opcional.
 */

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowUpDown,
  Award,
  Calendar,
  CheckCircle2,
  Crown,
  Edit3,
  Gift,
  Globe,
  Image as ImageIcon,
  Instagram,
  Lock,
  Megaphone,
  MessageCircle,
  PauseCircle,
  Phone,
  PlayCircle,
  Plus,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { ImageUploadSpecBadge } from '../ui/DesignSystem';
import {
  canApproveResidents,
  canManageSponsors,
  getPublicSponsorTierLabel,
  isMasterSponsor,
  ROLE_LABELS,
  sortSponsorsForDisplay,
  SPONSOR_CAMPAIGN_PLACEMENT_LABELS,
  SPONSOR_CAMPAIGN_STATUS_LABELS,
  SPONSOR_COMMERCIAL_CATEGORIES,
  SPONSOR_STATUS_LABELS,
  Sponsor,
  SponsorCampaign,
  SponsorCampaignPlacement,
  SponsorCampaignStatus,
  SponsorStatus,
  SponsorTier,
  UserRole,
} from '../../domain/models';
import { useTenant } from '../../context/TenantContext';
import { uploadManagedImage } from '../../services/imageUpload';

const PLACEMENT_OPTIONS: SponsorCampaignPlacement[] = [
  'resident_home',
  'event_highlight',
  'benefits_club',
];
const CAMPAIGN_STATUS_OPTIONS: SponsorCampaignStatus[] = ['active', 'paused', 'ended'];

interface SponsorFormState {
  sponsorId: string;
  companyName: string;
  tier: 'master' | 'official';
  status: 'active' | 'inactive';
  category: string;
  description: string;
  logoUrl: string;
  promotionalImageUrl: string;
  websiteUrl: string;
  instagram: string;
  whatsapp: string;
  contactPhone: string;
  validFrom: string;
  validUntil: string;
  displayOrder: number;
  residentBenefit: string;
  eventIds: string[];
}

interface CampaignFormState {
  campaignId: string;
  title: string;
  benefitHeadline: string;
  benefitDetails: string;
  validFrom: string;
  validUntil: string;
  placement: SponsorCampaignPlacement;
  impressionsCount: number;
  appClicksCount: number;
  status: SponsorCampaignStatus;
}

function buildEmptySponsorForm(nextOrder = 1): SponsorFormState {
  return {
    sponsorId: `sp-${Date.now()}`,
    companyName: '',
    tier: 'official',
    status: 'active',
    category: 'Serviços & Comércio Local',
    description: '',
    logoUrl: '',
    promotionalImageUrl: '',
    websiteUrl: '',
    instagram: '',
    whatsapp: '',
    contactPhone: '',
    validFrom: '2027-01-01',
    validUntil: '2027-12-31',
    displayOrder: nextOrder,
    residentBenefit: '',
    eventIds: [],
  };
}

function sponsorToForm(sponsor: Sponsor): SponsorFormState {
  return {
    sponsorId: sponsor.sponsorId,
    companyName: sponsor.companyName,
    tier: isMasterSponsor(sponsor.tier) ? 'master' : 'official',
    status: sponsor.status === 'active' ? 'active' : 'inactive',
    category: sponsor.category || '',
    description: sponsor.description,
    logoUrl: sponsor.logoUrl || '',
    promotionalImageUrl: sponsor.promotionalImageUrl || '',
    websiteUrl: sponsor.websiteUrl || '',
    instagram: sponsor.instagram || '',
    whatsapp: sponsor.whatsapp || '',
    contactPhone: sponsor.contactPhone || '',
    validFrom: sponsor.validFrom || '2027-01-01',
    validUntil: sponsor.validUntil || '2027-12-31',
    displayOrder: Number.isFinite(sponsor.displayOrder)
      ? sponsor.displayOrder
      : isMasterSponsor(sponsor.tier)
        ? 0
        : 1,
    residentBenefit: sponsor.residentBenefit || '',
    eventIds: sponsor.eventIds || [],
  };
}

function buildEmptyCampaignForm(defaultValidUntil?: string): CampaignFormState {
  return {
    campaignId: `camp-${Date.now()}`,
    title: '',
    benefitHeadline: '',
    benefitDetails: '',
    validFrom: '2027-01-01',
    validUntil: defaultValidUntil || '2027-12-31',
    placement: 'benefits_club',
    impressionsCount: 0,
    appClicksCount: 0,
    status: 'active',
  };
}

function getCompanyInitials(companyName: string): string {
  const words = companyName.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'CC';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export const AdminSponsorsManager: React.FC = () => {
  const {
    activeTenant,
    activeRole,
    events,
    adminSponsors,
    refreshSponsors,
    saveSponsor,
    removeSponsor,
    campaignsBySponsorId,
    loadSponsorCampaigns,
    saveSponsorCampaign,
    removeSponsorCampaign,
  } = useTenant();

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [tierFilter, setTierFilter] = useState<'all' | 'master' | 'official'>('all');

  const [syncing, setSyncing] = useState(false);
  const [savingSponsor, setSavingSponsor] = useState(false);
  const [uploadingImage, setUploadingImage] = useState<'logo' | 'banner' | null>(null);
  const [busySponsorId, setBusySponsorId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Modal 1: Criar / Editar Patrocinador (C15)
  const [sponsorModalOpen, setSponsorModalOpen] = useState(false);
  const [editingExisting, setEditingExisting] = useState(false);
  const [sponsorForm, setSponsorForm] = useState<SponsorFormState>(() => buildEmptySponsorForm(1));

  // Modal 2: Clube de Benefícios Independente (/campaigns opcional)
  const [campaignSponsor, setCampaignSponsor] = useState<Sponsor | null>(null);
  const [campaignForm, setCampaignForm] = useState<CampaignFormState>(() =>
    buildEmptyCampaignForm(),
  );
  const [editingCampaignId, setEditingCampaignId] = useState<string | null>(null);
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [campaignFeedback, setCampaignFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const canManage = canManageSponsors(activeRole);
  const canDelete = canApproveResidents(activeRole);
  const isSuperAdmin = activeRole === UserRole.SUPER_ADMIN_MODTRAX;

  useEffect(() => {
    if (campaignSponsor) {
      void loadSponsorCampaigns(campaignSponsor.sponsorId, campaignSponsor.isDemoData);
    }
  }, [campaignSponsor, loadSponsorCampaigns]);

  const sortedSponsors = sortSponsorsForDisplay(adminSponsors);
  const activeSponsors = sortedSponsors.filter((s) => s.status === 'active');
  const inactiveSponsors = sortedSponsors.filter((s) => s.status !== 'active');
  const activeMasterSponsors = activeSponsors.filter((s) => isMasterSponsor(s.tier));
  const activeOfficialSponsors = activeSponsors.filter((s) => !isMasterSponsor(s.tier));
  const sponsorsWithBannersCount = activeSponsors.filter((s) =>
    Boolean(s.promotionalImageUrl?.trim()),
  ).length;

  const filteredSponsors = sortedSponsors.filter((sp) => {
    if (statusFilter === 'active' && sp.status !== 'active') return false;
    if (statusFilter === 'inactive' && sp.status === 'active') return false;
    if (tierFilter === 'master' && !isMasterSponsor(sp.tier)) return false;
    if (tierFilter === 'official' && isMasterSponsor(sp.tier)) return false;
    return true;
  });

  const handleSync = async () => {
    setSyncing(true);
    setBanner(null);
    try {
      await refreshSponsors();
      setBanner({
        type: 'success',
        message: 'Divulgação de patrocinadores sincronizada com o Cloud Firestore.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const openCreateSponsor = () => {
    setEditingExisting(false);
    const nextOrder = activeOfficialSponsors.length + 1;
    setSponsorForm(buildEmptySponsorForm(nextOrder));
    setSponsorModalOpen(true);
    setBanner(null);
  };

  const openEditSponsor = (sponsor: Sponsor) => {
    if (sponsor.status === 'expired' && !isSuperAdmin) {
      setBanner({
        type: 'error',
        message:
          'Registros históricos encerrados só podem ser alterados pelo Super Admin MODTRAX.',
      });
      return;
    }
    setEditingExisting(true);
    setSponsorForm(sponsorToForm(sponsor));
    setSponsorModalOpen(true);
    setBanner(null);
  };

  const toggleEventLink = (eventId: string) => {
    setSponsorForm((prev) => {
      const exists = prev.eventIds.includes(eventId);
      const next = exists
        ? prev.eventIds.filter((id) => id !== eventId)
        : [...prev.eventIds, eventId].slice(0, 20);
      return { ...prev, eventIds: next };
    });
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    mode: 'logo' | 'banner',
  ) => {
    const input = e.target;
    const file = input.files?.[0];
    input.value = ''; // permite escolher o mesmo arquivo novamente
    if (!file) return;
    setUploadingImage(mode);
    setBanner(null);
    try {
      // Imagem salva no servidor (volume persistente); no Firestore fica só a URL curta
      const url = await uploadManagedImage(
        mode === 'logo' ? 'sponsorLogo' : 'sponsorBanner',
        activeTenant.tenantId,
        file,
      );
      setSponsorForm((prev) =>
        mode === 'logo' ? { ...prev, logoUrl: url } : { ...prev, promotionalImageUrl: url },
      );
      setBanner({
        type: 'success',
        message:
          mode === 'logo'
            ? 'Logotipo enviado. Clique em salvar o patrocinador para publicar.'
            : 'Imagem promocional enviada. Clique em salvar o patrocinador para publicar.',
      });
    } catch (err) {
      setBanner({
        type: 'error',
        message: err instanceof Error ? err.message : 'Não foi possível enviar a imagem.',
      });
    } finally {
      setUploadingImage(null);
    }
  };

  const handleSubmitSponsor = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSponsor(true);
    setBanner(null);
    try {
      const res = await saveSponsor({
        tenantId: activeTenant.tenantId,
        ...sponsorForm,
      });
      setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) {
        setSponsorModalOpen(false);
      }
    } finally {
      setSavingSponsor(false);
    }
  };

  const handleQuickStatusToggle = async (sponsor: Sponsor) => {
    if (sponsor.status === 'expired' && !isSuperAdmin) {
      setBanner({
        type: 'error',
        message: 'Registros históricos encerrados só podem ser alterados pelo Super Admin MODTRAX.',
      });
      return;
    }
    const nextStatus: SponsorStatus = sponsor.status === 'active' ? 'inactive' : 'active';
    setBusySponsorId(sponsor.sponsorId);
    setBanner(null);
    try {
      const form = sponsorToForm(sponsor);
      const res = await saveSponsor({
        tenantId: activeTenant.tenantId,
        ...form,
        status: nextStatus,
      });
      setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
    } finally {
      setBusySponsorId(null);
    }
  };

  const handleDeleteSponsor = async (sponsor: Sponsor) => {
    setBusySponsorId(sponsor.sponsorId);
    setBanner(null);
    try {
      const res = await removeSponsor(sponsor.sponsorId, sponsor.isDemoData);
      setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
      setConfirmDeleteId(null);
    } finally {
      setBusySponsorId(null);
    }
  };

  const openCampaignsModal = (sponsor: Sponsor) => {
    setCampaignSponsor(sponsor);
    setCampaignForm(buildEmptyCampaignForm(sponsor.validUntil));
    setEditingCampaignId(null);
    setCampaignFeedback(null);
  };

  const startEditCampaign = (campaign: SponsorCampaign) => {
    setEditingCampaignId(campaign.campaignId);
    setCampaignForm({
      campaignId: campaign.campaignId,
      title: campaign.title,
      benefitHeadline: campaign.benefitHeadline,
      benefitDetails: campaign.benefitDetails || '',
      validFrom: campaign.validFrom || '',
      validUntil: campaign.validUntil || '',
      placement: campaign.placement,
      impressionsCount: campaign.impressionsCount,
      appClicksCount: campaign.appClicksCount,
      status: campaign.status,
    });
    setCampaignFeedback(null);
  };

  const handleSaveCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!campaignSponsor) return;
    setSavingCampaign(true);
    setCampaignFeedback(null);
    try {
      const res = await saveSponsorCampaign(
        {
          tenantId: activeTenant.tenantId,
          sponsorId: campaignSponsor.sponsorId,
          ...campaignForm,
        },
        !campaignSponsor.isDemoData,
      );
      setCampaignFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) {
        setCampaignForm(buildEmptyCampaignForm(campaignSponsor.validUntil));
        setEditingCampaignId(null);
      }
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleToggleCampaignStatus = async (sponsor: Sponsor, campaign: SponsorCampaign) => {
    setCampaignFeedback(null);
    const nextStatus: SponsorCampaignStatus = campaign.status === 'active' ? 'paused' : 'active';
    const res = await saveSponsorCampaign(
      {
        tenantId: activeTenant.tenantId,
        sponsorId: sponsor.sponsorId,
        campaignId: campaign.campaignId,
        title: campaign.title,
        benefitHeadline: campaign.benefitHeadline,
        benefitDetails: campaign.benefitDetails || '',
        validFrom: campaign.validFrom || '',
        validUntil: campaign.validUntil || '',
        placement: campaign.placement,
        impressionsCount: campaign.impressionsCount,
        appClicksCount: campaign.appClicksCount,
        status: nextStatus,
      },
      !sponsor.isDemoData,
    );
    setCampaignFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
  };

  const handleRemoveCampaign = async (sponsor: Sponsor, campaign: SponsorCampaign) => {
    setCampaignFeedback(null);
    const res = await removeSponsorCampaign(
      sponsor.sponsorId,
      campaign.campaignId,
      campaign.isDemoData,
    );
    setCampaignFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
  };

  const activeCampaigns = campaignSponsor
    ? campaignsBySponsorId[campaignSponsor.sponsorId] || []
    : [];

  return (
    <div className="space-y-6">
      {/* Resumo do Programa Anual de Patrocinadores 2027 (C15) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white border border-[#C8AD77]/45 p-4 space-y-1">
          <div className="text-xs text-[#242424]/65 inline-flex items-center gap-1.5">
            <Crown className="w-3.5 h-3.5 text-[#8A6D2F]" />
            <span>Patrocinador Master (2027)</span>
          </div>
          <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
            {activeMasterSponsors.length} / 1 vaga
          </div>
          <div className="text-[11px] text-[#8A6D2F] font-medium">
            Maior destaque visual na Home e nos eventos
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <div className="text-xs text-[#242424]/65 inline-flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-[#39775B]" />
            <span>Patrocinadores Oficiais (2027)</span>
          </div>
          <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
            {activeOfficialSponsors.length} / 6 vagas
          </div>
          <div className="text-[11px] text-[#39775B]">
            Destaque visual equivalente entre si
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <div className="text-xs text-[#242424]/65">Marcas em Divulgação Ativa</div>
          <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
            {activeSponsors.length} ativas
          </div>
          <div className="text-[11px] text-[#242424]/60">
            {inactiveSponsors.length} inativa(s) no catálogo
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-1">
          <div className="text-xs text-[#242424]/65">Banners Promocionais Ativos</div>
          <div className="font-mono text-2xl font-semibold text-[#39775B] tabular-nums">
            {sponsorsWithBannersCount} banners
          </div>
          <div className="text-[11px] text-[#242424]/60">
            Exibidos na Home, Eventos e Nossos Patrocinadores
          </div>
        </div>
      </div>

      {/* Governança RBAC & Diretriz C15 */}
      {!canManage ? (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 flex items-start gap-3">
          <Lock className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold text-sm">
              Modo Somente Leitura — Divulgação dos Patrocinadores
            </div>
            <p>
              O perfil selecionado (<strong>{ROLE_LABELS[activeRole]}</strong>) não possui permissão
              para cadastrar ou editar patrocinadores. Utilize o perfil de{' '}
              <strong>Gestor Geral</strong>.
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#143D30]/5 border border-[#143D30]/15 p-4 text-xs text-[#143D30] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 max-w-3xl">
            <ShieldCheck className="w-4 h-4 text-[#39775B] shrink-0 mt-0.5" />
            <span>
              <strong>Diretriz C15 — Divulgação Institucional:</strong> Este módulo destina-se
              exclusivamente a divulgar as marcas que apoiam os eventos do Chácara (1 Patrocinador
              Master com maior destaque visual e 6 Patrocinadores Oficiais com destaque equivalente
              entre si). Logotipos oficiais são preservados com <code className="font-mono">object-contain</code>.
              O Clube de Benefícios permanece opcional e independente.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSync()}
              className="px-3 py-2 rounded-xl bg-white border border-[#143D30]/15 text-xs font-semibold text-[#143D30] hover:bg-[#F5F2E9] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>Sincronizar</span>
            </button>
            <button
              type="button"
              onClick={openCreateSponsor}
              className="px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#C8AD77]" />
              <span>Cadastrar Patrocinador</span>
            </button>
          </div>
        </div>
      )}

      {banner && (
        <div
          className={`rounded-2xl p-4 text-xs flex items-start gap-2.5 border ${
            banner.type === 'success'
              ? 'bg-[#143D30]/10 border-[#143D30]/25 text-[#143D30]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#39775B] shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      {/* Barra de Filtros C15 (Ativo/Inativo e Master/Oficial) */}
      <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `Todos (${sortedSponsors.length})` },
              { id: 'active', label: `Ativos (${activeSponsors.length})` },
              { id: 'inactive', label: `Inativos (${inactiveSponsors.length})` },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === st.id
                  ? 'bg-[#143D30] text-[#F5F2E9]'
                  : 'bg-[#F5F2E9] text-[#242424]/75 hover:text-[#143D30]'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={tierFilter}
            onChange={(e) => setTierFilter(e.target.value as 'all' | 'master' | 'official')}
            className="rounded-xl border border-[#143D30]/20 bg-[#F5F2E9] px-3 py-1.5 text-xs text-[#143D30] font-medium"
          >
            <option value="all">Todas as categorias (Master & Oficial)</option>
            <option value="master">Patrocinador Master (1 vaga)</option>
            <option value="official">Patrocinador Oficial (6 vagas)</option>
          </select>
        </div>
      </div>

      {/* Grade de Patrocinadores Ordenada por Categoria (Master primeiro) e Ordem de Exibição */}
      {filteredSponsors.length === 0 ? (
        <div className="rounded-3xl bg-white border border-[#143D30]/10 p-10 text-center space-y-3">
          <Award className="w-9 h-9 text-[#C8AD77] mx-auto" />
          <h3 className="font-editorial text-lg font-semibold text-[#143D30]">
            Nenhum patrocinador encontrado com os filtros selecionados
          </h3>
          <p className="text-xs text-[#242424]/70">
            Ajuste os filtros acima ou cadastre um novo patrocinador do programa anual.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredSponsors.map((sponsor) => {
            const isMaster = isMasterSponsor(sponsor.tier);
            const publicTierLabel = getPublicSponsorTierLabel(sponsor.tier);
            const isActive = sponsor.status === 'active';
            const isBusy = busySponsorId === sponsor.sponsorId;
            const campaignsCount = campaignsBySponsorId[sponsor.sponsorId]?.length ?? 0;

            return (
              <div
                key={sponsor.sponsorId}
                className={`rounded-3xl bg-white border overflow-hidden flex flex-col justify-between transition-all ${
                  isMaster
                    ? 'border-[#C8AD77] ring-2 ring-[#C8AD77]/25 md:col-span-2'
                    : 'border-[#143D30]/10'
                }`}
              >
                <div className="p-5 sm:p-6 space-y-4">
                  {/* Cabeçalho com Logotipo Oficial Preservado */}
                  <div className="flex flex-col sm:flex-row sm:items-start gap-4">
                    <div
                      className={`rounded-2xl bg-[#FAF8F2] border border-[#143D30]/12 flex items-center justify-center p-2.5 shrink-0 overflow-hidden ${
                        isMaster ? 'w-24 h-24' : 'w-20 h-20'
                      }`}
                    >
                      {sponsor.logoUrl ? (
                        <img
                          src={sponsor.logoUrl}
                          alt={`Logotipo oficial ${sponsor.companyName}`}
                          className="max-w-full max-h-full object-contain"
                        />
                      ) : (
                        <span className="font-editorial text-xl font-semibold text-[#143D30]">
                          {getCompanyInitials(sponsor.companyName)}
                        </span>
                      )}
                    </div>

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`px-2.5 py-0.5 rounded-lg inline-flex items-center gap-1 uppercase tracking-wider ${
                              isMaster
                                ? 'bg-[#143D30] text-[#C8AD77]'
                                : 'bg-[#39775B]/12 text-[#143D30]'
                            }`}
                          >
                            {isMaster ? (
                              <Crown className="w-3.5 h-3.5 text-[#C8AD77]" />
                            ) : (
                              <Award className="w-3.5 h-3.5 text-[#39775B]" />
                            )}
                            <span>{publicTierLabel}</span>
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-[#F5F2E9] text-[#143D30] font-mono inline-flex items-center gap-1">
                            <ArrowUpDown className="w-3 h-3 text-[#39775B]" />
                            <span>Ordem #{sponsor.displayOrder ?? 1}</span>
                          </span>
                        </div>

                        <span
                          className={`px-2.5 py-0.5 rounded-lg ${
                            isActive
                              ? 'bg-[#143D30]/10 text-[#143D30]'
                              : 'bg-stone-200 text-stone-700'
                          }`}
                        >
                          {isActive ? 'Ativo' : SPONSOR_STATUS_LABELS[sponsor.status]}
                        </span>
                      </div>

                      <h3
                        className={`font-editorial font-semibold text-[#143D30] leading-tight ${
                          isMaster ? 'text-xl sm:text-2xl' : 'text-lg'
                        }`}
                      >
                        {sponsor.companyName}
                      </h3>

                      <div className="text-[11px] text-[#242424]/65 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-medium text-[#143D30]">
                          {sponsor.category || 'Parceiro Oficial'}
                        </span>
                        <span>·</span>
                        <span className="font-mono">
                          Período: {sponsor.validFrom || '2027-01-01'} até{' '}
                          {sponsor.validUntil || '2027-12-31'}
                        </span>
                        <span>·</span>
                        <span>{(sponsor.eventIds || []).length} evento(s) apoiado(s)</span>
                      </div>
                    </div>
                  </div>

                  {/* Prévia da Imagem Promocional / Banner se configurada */}
                  {sponsor.promotionalImageUrl && (
                    <div className="rounded-2xl overflow-hidden border border-[#143D30]/10 bg-[#FAF8F2] relative h-36">
                      <img
                        src={sponsor.promotionalImageUrl}
                        alt={`Banner promocional ${sponsor.companyName}`}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute bottom-2 right-2 px-2.5 py-1 rounded-lg bg-[#143D30]/85 text-[#F5F2E9] text-[10px] font-semibold">
                        Banner Promocional Ativo
                      </div>
                    </div>
                  )}

                  <p className="text-xs text-[#242424]/80 leading-relaxed">{sponsor.description}</p>

                  {/* Contatos e Links Externos */}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#143D30] font-medium pt-1">
                    {sponsor.websiteUrl && (
                      <span className="inline-flex items-center gap-1 truncate max-w-[220px]">
                        <Globe className="w-3.5 h-3.5 text-[#39775B] shrink-0" />
                        <span className="truncate">{sponsor.websiteUrl}</span>
                      </span>
                    )}
                    {sponsor.instagram && (
                      <span className="inline-flex items-center gap-1">
                        <Instagram className="w-3.5 h-3.5 text-[#39775B]" />
                        <span>{sponsor.instagram}</span>
                      </span>
                    )}
                    {sponsor.whatsapp && (
                      <span className="inline-flex items-center gap-1 font-mono">
                        <MessageCircle className="w-3.5 h-3.5 text-[#39775B]" />
                        <span>{sponsor.whatsapp}</span>
                      </span>
                    )}
                    {sponsor.contactPhone && (
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Phone className="w-3.5 h-3.5 text-[#39775B]" />
                        <span>{sponsor.contactPhone}</span>
                      </span>
                    )}
                  </div>

                  {/* Benefício Opcional (Clube de Benefícios Independente) */}
                  {sponsor.residentBenefit && (
                    <div className="rounded-2xl bg-[#F5F2E9] border border-[#C8AD77]/35 p-3 text-xs space-y-0.5">
                      <div className="font-semibold text-[#143D30] inline-flex items-center gap-1.5 text-[11px]">
                        <Gift className="w-3.5 h-3.5 text-[#39775B]" />
                        <span>Participante do Clube de Benefícios (Independente)</span>
                      </div>
                      <p className="text-[#242424]/80 text-[11px] leading-relaxed">
                        {sponsor.residentBenefit}
                      </p>
                    </div>
                  )}
                </div>

                {/* Rodapé de Ações */}
                <div className="px-5 py-3.5 border-t border-[#143D30]/10 bg-[#F5F2E9]/50 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {canManage && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleQuickStatusToggle(sponsor)}
                        className="px-3 py-1.5 rounded-xl bg-white border border-[#143D30]/15 text-[11px] font-semibold text-[#143D30] hover:bg-[#F5F2E9] disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {isActive ? (
                          <>
                            <PauseCircle className="w-3.5 h-3.5 text-amber-700" />
                            <span>Inativar</span>
                          </>
                        ) : (
                          <>
                            <PlayCircle className="w-3.5 h-3.5 text-[#39775B]" />
                            <span>Ativar</span>
                          </>
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => openCampaignsModal(sponsor)}
                      className="px-3 py-1.5 rounded-xl bg-white border border-[#143D30]/15 text-[11px] font-semibold text-[#143D30] hover:bg-[#F5F2E9] inline-flex items-center gap-1.5 cursor-pointer"
                      title="Gerenciar cupons opcionais no Clube de Benefícios independente"
                    >
                      <Gift className="w-3.5 h-3.5 text-[#39775B]" />
                      <span>Clube de Benefícios ({campaignsCount})</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openEditSponsor(sponsor)}
                        className="px-3 py-1.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-[11px] font-semibold hover:bg-[#1C5240] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5 text-[#C8AD77]" />
                        <span>Editar Dados</span>
                      </button>
                    )}

                    {canDelete &&
                      (confirmDeleteId === sponsor.sponsorId ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeleteSponsor(sponsor)}
                            className="px-2.5 py-1.5 rounded-xl bg-red-700 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 rounded-xl bg-white border border-[#143D30]/15 text-[11px] cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(sponsor.sponsorId)}
                          className="p-1.5 rounded-xl bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 cursor-pointer"
                          title="Excluir patrocinador"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ))}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* =====================================================================
          MODAL 1: CADASTRO / EDIÇÃO DE PATROCINADOR (OS 12 CAMPOS DO CICLO C15)
          ===================================================================== */}
      {sponsorModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#143D30]/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitSponsor}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white border border-[#143D30]/15 p-6 sm:p-8 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#143D30]/10 pb-4">
              <div>
                <div className="text-xs font-semibold text-[#39775B]">
                  Ciclo C15 · Divulgação dos Patrocinadores (Programa Anual 2027)
                </div>
                <h2 className="font-editorial text-2xl font-semibold text-[#143D30]">
                  {editingExisting ? 'Editar Patrocinador' : 'Cadastrar Patrocinador'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSponsorModalOpen(false)}
                className="p-2 rounded-xl bg-[#F5F2E9] text-[#143D30] hover:bg-[#ECE7DA] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {/* 1. Nome da empresa */}
              <div className="sm:col-span-2">
                <label className="block font-semibold text-[#143D30] mb-1">
                  1. Nome da Empresa *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={120}
                  value={sponsorForm.companyName}
                  onChange={(e) =>
                    setSponsorForm({ ...sponsorForm, companyName: e.target.value })
                  }
                  placeholder="Ex.: VerdeSolar Engenharia & Energia Limpa"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-[#242424]"
                />
              </div>

              {/* 9. Categoria de patrocínio (Oficial | Master) */}
              <div>
                <label className="block font-semibold text-[#143D30] mb-1">
                  2. Categoria de Patrocínio *
                </label>
                <select
                  value={sponsorForm.tier}
                  onChange={(e) => {
                    const nextTier = e.target.value as 'master' | 'official';
                    setSponsorForm({
                      ...sponsorForm,
                      tier: nextTier,
                      displayOrder: nextTier === 'master' ? 0 : Math.max(1, sponsorForm.displayOrder),
                    });
                  }}
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-[#143D30] font-medium"
                >
                  {SPONSOR_COMMERCIAL_CATEGORIES.map((cat) => (
                    <option key={cat.value} value={cat.value}>
                      {cat.label}
                    </option>
                  ))}
                </select>
              </div>

              {/* 5. Segmento */}
              <div>
                <label className="block font-semibold text-[#143D30] mb-1">
                  3. Segmento de Atuação *
                </label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={80}
                  value={sponsorForm.category}
                  onChange={(e) => setSponsorForm({ ...sponsorForm, category: e.target.value })}
                  placeholder="Ex.: Arquitetura, Gastronomia, Saúde, Educação"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-[#242424]"
                />
              </div>

              {/* 11. Status ativo ou inativo */}
              <div>
                <label className="block font-semibold text-[#143D30] mb-1">
                  4. Status de Divulgação *
                </label>
                <select
                  value={sponsorForm.status}
                  onChange={(e) =>
                    setSponsorForm({
                      ...sponsorForm,
                      status: e.target.value as 'active' | 'inactive',
                    })
                  }
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-[#143D30] font-medium"
                >
                  <option value="active">Ativo (Visível no App dos Moradores)</option>
                  <option value="inactive">Inativo (Oculto da divulgação pública)</option>
                </select>
              </div>

              {/* 12. Ordem de exibição */}
              <div>
                <label className="block font-semibold text-[#143D30] mb-1">
                  5. Ordem de Exibição (0 a 999) *
                </label>
                <input
                  type="number"
                  required
                  min={0}
                  max={999}
                  value={sponsorForm.displayOrder}
                  onChange={(e) =>
                    setSponsorForm({
                      ...sponsorForm,
                      displayOrder: Math.max(
                        0,
                        Math.min(999, Number.parseInt(e.target.value || '0', 10) || 0),
                      ),
                    })
                  }
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 font-mono text-[#242424]"
                />
              </div>

              {/* 10. Período de divulgação (Início e Término) */}
              <div>
                <label className="block font-semibold text-[#143D30] mb-1">
                  6. Período de Divulgação — Início
                </label>
                <input
                  type="date"
                  value={sponsorForm.validFrom}
                  onChange={(e) => setSponsorForm({ ...sponsorForm, validFrom: e.target.value })}
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 font-mono text-[#242424]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#143D30] mb-1">
                  7. Período de Divulgação — Término
                </label>
                <input
                  type="date"
                  value={sponsorForm.validUntil}
                  onChange={(e) => setSponsorForm({ ...sponsorForm, validUntil: e.target.value })}
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 font-mono text-[#242424]"
                />
              </div>

              {/* 4. Descrição institucional */}
              <div className="sm:col-span-2">
                <label className="block font-semibold text-[#143D30] mb-1">
                  8. Descrição Institucional *
                </label>
                <textarea
                  required
                  rows={3}
                  minLength={5}
                  maxLength={800}
                  value={sponsorForm.description}
                  onChange={(e) =>
                    setSponsorForm({ ...sponsorForm, description: e.target.value })
                  }
                  placeholder="Apresentação institucional da marca e seus serviços para os moradores..."
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-[#242424]"
                />
              </div>

              {/* 6. Site, 7. Instagram, 8. WhatsApp, Telefone */}
              <div>
                <label className="block font-semibold text-[#143D30] mb-1">
                  9. Site Oficial
                </label>
                <input
                  type="url"
                  maxLength={300}
                  value={sponsorForm.websiteUrl}
                  onChange={(e) => setSponsorForm({ ...sponsorForm, websiteUrl: e.target.value })}
                  placeholder="https://www.empresa.com.br"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-[#242424]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#143D30] mb-1">
                  10. Instagram
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={sponsorForm.instagram}
                  onChange={(e) => setSponsorForm({ ...sponsorForm, instagram: e.target.value })}
                  placeholder="@empresaoficial"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 text-[#242424]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#143D30] mb-1">
                  11. WhatsApp (com DDD)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={sponsorForm.whatsapp}
                  onChange={(e) => setSponsorForm({ ...sponsorForm, whatsapp: e.target.value })}
                  placeholder="5551999990000"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 font-mono text-[#242424]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#143D30] mb-1">
                  Telefone Fixo / Comercial (Opcional)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={sponsorForm.contactPhone}
                  onChange={(e) =>
                    setSponsorForm({ ...sponsorForm, contactPhone: e.target.value })
                  }
                  placeholder="(51) 3300-0000"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-[#F5F2E9]/60 px-3.5 py-2.5 font-mono text-[#242424]"
                />
              </div>

              {/* 2. Logotipo Oficial (URL ou Upload) */}
              <div className="sm:col-span-2 rounded-2xl bg-[#F5F2E9]/80 border border-[#143D30]/12 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-[#143D30]">
                    <ImageIcon className="w-4 h-4 text-[#39775B]" />
                    <span>12. Logotipo Oficial da Empresa (Moldura Neutra · object-contain)</span>
                  </div>
                  <label className="px-3 py-1.5 rounded-xl bg-white border border-[#143D30]/20 text-[11px] font-semibold text-[#143D30] hover:bg-[#F5F2E9] inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[#39775B]" />
                    <span>
                      {uploadingImage === 'logo' ? 'Enviando...' : 'Enviar Arquivo de Logotipo'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/svg+xml"
                      disabled={uploadingImage !== null}
                      onChange={(e) => void handleImageUpload(e, 'logo')}
                      className="hidden"
                    />
                  </label>
                </div>
                <ImageUploadSpecBadge specKey="sponsorLogo" />
                <input
                  type="text"
                  value={sponsorForm.logoUrl}
                  onChange={(e) => setSponsorForm({ ...sponsorForm, logoUrl: e.target.value })}
                  placeholder="Cole a URL do logotipo (https://...) ou envie um arquivo PNG/SVG acima"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2 font-mono text-[11px] text-[#242424]"
                />
                <div className="flex items-center gap-4">
                  <div className="w-24 h-16 rounded-xl bg-white border border-[#143D30]/15 flex items-center justify-center p-2 shrink-0">
                    {sponsorForm.logoUrl.trim() ? (
                      <img
                        src={sponsorForm.logoUrl}
                        alt="Pré-visualização do logotipo"
                        className="max-w-full max-h-full object-contain"
                      />
                    ) : (
                      <span className="font-editorial text-sm font-semibold text-[#143D30]">
                        {getCompanyInitials(sponsorForm.companyName || 'Marca')}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-[#242424]/70 leading-relaxed">
                    O logotipo oficial é preservado integralmente sem cortes nem filtros de cor.
                  </p>
                </div>
              </div>

              {/* 3. Imagem Promocional / Banner (URL ou Upload) */}
              <div className="sm:col-span-2 rounded-2xl bg-[#F5F2E9]/80 border border-[#143D30]/12 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-semibold text-[#143D30]">
                    <Megaphone className="w-4 h-4 text-[#39775B]" />
                    <span>13. Imagem Promocional / Banner de Divulgação</span>
                  </div>
                  <label className="px-3 py-1.5 rounded-xl bg-white border border-[#143D30]/20 text-[11px] font-semibold text-[#143D30] hover:bg-[#F5F2E9] inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[#39775B]" />
                    <span>
                      {uploadingImage === 'banner'
                        ? 'Enviando...'
                        : 'Enviar Imagem Promocional'}
                    </span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      disabled={uploadingImage !== null}
                      onChange={(e) => void handleImageUpload(e, 'banner')}
                      className="hidden"
                    />
                  </label>
                </div>
                <ImageUploadSpecBadge specKey="sponsorPromoBanner" />
                <input
                  type="text"
                  value={sponsorForm.promotionalImageUrl}
                  onChange={(e) =>
                    setSponsorForm({ ...sponsorForm, promotionalImageUrl: e.target.value })
                  }
                  placeholder="Cole a URL do banner promocional ou envie uma imagem acima"
                  className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2 font-mono text-[11px] text-[#242424]"
                />
                {sponsorForm.promotionalImageUrl.trim() && (
                  <div className="rounded-xl overflow-hidden border border-[#143D30]/15 bg-white h-32">
                    <img
                      src={sponsorForm.promotionalImageUrl}
                      alt="Pré-visualização do banner promocional"
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}
              </div>

              {/* Vínculo com Eventos Comunitários */}
              <div className="sm:col-span-2 rounded-2xl border border-[#143D30]/15 p-4 space-y-2">
                <div className="font-semibold text-[#143D30] flex items-center justify-between">
                  <span>Eventos Comunitários Apoiados pela Marca</span>
                  <button
                    type="button"
                    onClick={() =>
                      setSponsorForm((prev) => ({
                        ...prev,
                        eventIds:
                          prev.eventIds.length === events.length
                            ? []
                            : events.map((e) => e.eventId).slice(0, 20),
                      }))
                    }
                    className="text-[11px] text-[#39775B] hover:underline cursor-pointer"
                  >
                    {sponsorForm.eventIds.length === events.length
                      ? 'Desmarcar todos'
                      : 'Selecionar todos os eventos'}
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {events.map((evt) => {
                    const checked = sponsorForm.eventIds.includes(evt.eventId);
                    return (
                      <label
                        key={evt.eventId}
                        className={`flex items-center gap-2 rounded-xl border p-2.5 cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[#143D30]/5 border-[#143D30]/35 text-[#143D30]'
                            : 'bg-white border-[#143D30]/10 text-[#242424]/75'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleEventLink(evt.eventId)}
                          className="rounded accent-[#143D30]"
                        />
                        <div className="truncate">
                          <div className="font-semibold truncate">{evt.title}</div>
                          <div className="text-[10px] font-mono opacity-75">{evt.startDate}</div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              {/* Benefício Opcional para o Clube de Benefícios Independente */}
              <div className="sm:col-span-2 rounded-2xl bg-[#FAF8F2] border border-[#C8AD77]/35 p-4 space-y-1.5">
                <label className="block font-semibold text-[#143D30]">
                  Benefício Opcional no Clube de Benefícios (Não obrigatório para patrocinadores)
                </label>
                <p className="text-[11px] text-[#242424]/70">
                  Deixe em branco caso a empresa atue apenas na divulgação institucional de
                  patrocínio. Se preenchido, também será listado na aba independente{' '}
                  <strong>Clube de Benefícios</strong>.
                </p>
                <textarea
                  rows={2}
                  maxLength={400}
                  value={sponsorForm.residentBenefit}
                  onChange={(e) =>
                    setSponsorForm({ ...sponsorForm, residentBenefit: e.target.value })
                  }
                  placeholder="Opcional — Ex.: 10% de desconto para moradores do Chácara das Nascentes."
                  className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3.5 py-2 text-[#242424]"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#143D30]/10">
              <button
                type="button"
                onClick={() => setSponsorModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-[#F5F2E9] text-[#143D30] text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingSponsor}
                className="px-5 py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4 text-[#C8AD77]" />
                <span>{savingSponsor ? 'Salvando...' : 'Salvar Patrocinador'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: CLUBE DE BENEFÍCIOS INDEPENDENTE (/campaigns SUBCOLLECTION)
          ===================================================================== */}
      {campaignSponsor && (
        <div
          className="fixed inset-0 z-50 bg-[#143D30]/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white border border-[#143D30]/15 p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#143D30]/10 pb-4">
              <div>
                <div className="text-xs font-semibold text-[#39775B]">
                  Clube de Benefícios Independente · {campaignSponsor.companyName}
                </div>
                <h2 className="font-editorial text-2xl font-semibold text-[#143D30]">
                  Benefícios Opcionais · {campaignSponsor.companyName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setCampaignSponsor(null)}
                className="p-2 rounded-xl bg-[#F5F2E9] text-[#143D30] hover:bg-[#ECE7DA] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {campaignFeedback && (
              <div
                className={`rounded-2xl p-3.5 text-xs flex items-start gap-2 border ${
                  campaignFeedback.type === 'success'
                    ? 'bg-[#143D30]/10 border-[#143D30]/25 text-[#143D30]'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {campaignFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#39775B] shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                )}
                <span>{campaignFeedback.message}</span>
              </div>
            )}

            <div className="space-y-3">
              <h3 className="text-xs font-semibold text-[#143D30]">
                Benefícios Cadastrados ({activeCampaigns.length})
              </h3>

              {activeCampaigns.length === 0 ? (
                <div className="rounded-2xl bg-[#F5F2E9] p-5 text-xs text-[#242424]/70 text-center">
                  Nenhum benefício opcional cadastrado para esta empresa no Clube de Benefícios.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeCampaigns.map((camp) => (
                    <div
                      key={camp.campaignId}
                      className="rounded-2xl border border-[#143D30]/12 bg-[#FAF8F2] p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-3 text-xs"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-[#143D30]">
                            {camp.title}
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold ${
                              camp.status === 'active'
                                ? 'bg-[#143D30]/10 text-[#143D30]'
                                : 'bg-stone-200 text-stone-700'
                            }`}
                          >
                            {SPONSOR_CAMPAIGN_STATUS_LABELS[camp.status]}
                          </span>
                        </div>
                        <div className="font-medium text-[#39775B]">{camp.benefitHeadline}</div>
                        {camp.benefitDetails && (
                          <p className="text-[#242424]/75 leading-relaxed">{camp.benefitDetails}</p>
                        )}
                      </div>

                      {canManage && (
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleToggleCampaignStatus(campaignSponsor, camp)}
                            className="px-2.5 py-1.5 rounded-xl bg-white border border-[#143D30]/15 text-[11px] font-semibold text-[#143D30] hover:bg-[#F5F2E9] cursor-pointer"
                          >
                            {camp.status === 'active' ? 'Pausar' : 'Ativar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditCampaign(camp)}
                            className="px-2.5 py-1.5 rounded-xl bg-white border border-[#143D30]/15 text-[11px] font-semibold text-[#143D30] hover:bg-[#F5F2E9] cursor-pointer"
                          >
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRemoveCampaign(campaignSponsor, camp)}
                            className="p-1.5 rounded-xl bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 cursor-pointer"
                            title="Remover benefício"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {canManage && (
              <form
                onSubmit={handleSaveCampaign}
                className="rounded-2xl bg-[#F5F2E9] border border-[#143D30]/12 p-5 space-y-4 text-xs"
              >
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-[#143D30] inline-flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#39775B]" />
                    <span>
                      {editingCampaignId ? 'Editar Benefício' : 'Adicionar Benefício Opcional'}
                    </span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-[#143D30] mb-1">
                      Título do Benefício *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={120}
                      value={campaignForm.title}
                      onChange={(e) => setCampaignForm({ ...campaignForm, title: e.target.value })}
                      placeholder="Ex.: Condição Especial Verão 2027"
                      className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3 py-2 text-[#242424]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-[#143D30] mb-1">
                      Chamada do Benefício *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={3}
                      maxLength={200}
                      value={campaignForm.benefitHeadline}
                      onChange={(e) =>
                        setCampaignForm({ ...campaignForm, benefitHeadline: e.target.value })
                      }
                      placeholder="Ex.: 15% de desconto apresentando o perfil aprovado"
                      className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3 py-2 text-[#242424]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-[#143D30] mb-1">
                      Instruções para o Morador
                    </label>
                    <textarea
                      rows={2}
                      maxLength={600}
                      value={campaignForm.benefitDetails}
                      onChange={(e) =>
                        setCampaignForm({ ...campaignForm, benefitDetails: e.target.value })
                      }
                      placeholder="Como o morador utiliza o benefício..."
                      className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3 py-2 text-[#242424]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-[#143D30] mb-1">
                      Local de Exibição *
                    </label>
                    <select
                      value={campaignForm.placement}
                      onChange={(e) =>
                        setCampaignForm({
                          ...campaignForm,
                          placement: e.target.value as SponsorCampaignPlacement,
                        })
                      }
                      className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3 py-2 text-[#143D30]"
                    >
                      {PLACEMENT_OPTIONS.map((pl) => (
                        <option key={pl} value={pl}>
                          {SPONSOR_CAMPAIGN_PLACEMENT_LABELS[pl]}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-semibold text-[#143D30] mb-1">Status *</label>
                    <select
                      value={campaignForm.status}
                      onChange={(e) =>
                        setCampaignForm({
                          ...campaignForm,
                          status: e.target.value as SponsorCampaignStatus,
                        })
                      }
                      className="w-full rounded-xl border border-[#143D30]/20 bg-white px-3 py-2 text-[#143D30]"
                    >
                      {CAMPAIGN_STATUS_OPTIONS.map((st) => (
                        <option key={st} value={st}>
                          {SPONSOR_CAMPAIGN_STATUS_LABELS[st]}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex justify-end">
                  <button
                    type="submit"
                    disabled={savingCampaign}
                    className="px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 text-[#C8AD77]" />
                    <span>
                      {savingCampaign
                        ? 'Salvando...'
                        : editingCampaignId
                          ? 'Atualizar Benefício'
                          : 'Adicionar Benefício'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
