/**
 * CHÁCARA CONECTA — MÓDULO ADMINISTRATIVO DE GASTRONOMIA E CARDÁPIOS (CICLO C06)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Gestão completa de estabelecimentos gastronômicos (`/tenants/{tenantId}/foodPartners`)
 * e subcoleção de cardápios (`/menuItems`), com filtros por categoria/status/atendimento hoje,
 * vínculo com eventos comunitários e aviso declarativo obrigatório de alergênicos (Seção 10).
 */

import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  Instagram,
  Leaf,
  Lock,
  Phone,
  Plus,
  RefreshCw,
  Save,
  ShieldAlert,
  ShieldCheck,
  Store,
  Trash2,
  Truck,
  Utensils,
  X,
  Upload,
} from 'lucide-react';
import {
  canApproveResidents,
  canManageGastronomy,
  FOOD_PARTNER_CATEGORY_LABELS,
  FOOD_PARTNER_DEFAULT_DISCLAIMER,
  FoodMenuItem,
  FoodPartner,
  FoodPartnerCategory,
  ROLE_LABELS,
  UserRole,
} from '../../domain/models';
import { uploadMenuPdfToServer } from '../../services/gastronomyService';
import { useTenant } from '../../context/TenantContext';
import { FoodTruckCalendarView } from '../community/FoodTruckCalendarView';
import { FoodTruckSubmissionsPanel } from './FoodTruckSubmissionsPanel';
import { FoodTruckLogo, ImageUploadSpecBadge } from '../ui/DesignSystem';
import { uploadManagedImage } from '../../services/imageUpload';
import { resolveFoodTruckLogo } from '../../domain/models';

const CATEGORY_OPTIONS = Object.keys(FOOD_PARTNER_CATEGORY_LABELS) as FoodPartnerCategory[];

interface PartnerFormState {
  partnerId: string;
  name: string;
  category: FoodPartnerCategory;
  description: string;
  coverImage: string;
  servingToday: boolean;
  scheduleSummary: string;
  hours: string;
  whatsapp: string;
  instagram: string;
  hasVegetarian: boolean;
  hasVegan: boolean;
  glutenInfo: string;
  lactoseInfo: string;
  allergenDisclaimer: string;
  menuPdfUrl: string;
  eventIds: string[];
  status: 'active' | 'inactive';
}

interface MenuItemFormState {
  itemId: string;
  name: string;
  category: string;
  description: string;
  priceLabel: string;
  isVegetarian: boolean;
  isVegan: boolean;
  allergenNote: string;
  available: boolean;
}

const DEFAULT_DISCLAIMER = FOOD_PARTNER_DEFAULT_DISCLAIMER;

function buildEmptyPartnerForm(): PartnerFormState {
  return {
    partnerId: `fp-${Date.now()}`,
    name: '',
    category: 'food_truck',
    description: '',
    coverImage: '',
    servingToday: true,
    scheduleSummary: 'Sextas e Sábados na Entrada do Chácara',
    hours: '18h00 às 22h30',
    whatsapp: '',
    instagram: '',
    hasVegetarian: false,
    hasVegan: false,
    glutenInfo: 'Consulte o responsável do estabelecimento sobre ingredientes com glúten.',
    lactoseInfo: 'Consulte o responsável do estabelecimento sobre derivados de leite.',
    allergenDisclaimer: DEFAULT_DISCLAIMER,
    menuPdfUrl: '',
    eventIds: [],
    status: 'active',
  };
}

function partnerToForm(partner: FoodPartner): PartnerFormState {
  return {
    partnerId: partner.partnerId,
    name: partner.name,
    category: partner.category,
    description: partner.description,
    // Fotos pré-selecionadas antigas não são logos: o formulário abre sem imagem
    coverImage: resolveFoodTruckLogo(partner.coverImage),
    servingToday: partner.servingToday,
    scheduleSummary: partner.scheduleSummary,
    hours: partner.hours,
    whatsapp: partner.whatsapp,
    instagram: partner.instagram,
    hasVegetarian: partner.dietaryFlags.hasVegetarian,
    hasVegan: partner.dietaryFlags.hasVegan,
    glutenInfo: partner.dietaryFlags.glutenInfo,
    lactoseInfo: partner.dietaryFlags.lactoseInfo,
    allergenDisclaimer: partner.allergenDisclaimer || DEFAULT_DISCLAIMER,
    menuPdfUrl: partner.menuPdfUrl || '',
    eventIds: partner.eventIds || [],
    status: partner.status,
  };
}

function buildEmptyMenuItemForm(): MenuItemFormState {
  return {
    itemId: `item-${Date.now()}`,
    name: '',
    category: 'Prato Principal',
    description: '',
    priceLabel: 'R$ 00,00',
    isVegetarian: false,
    isVegan: false,
    allergenNote: '',
    available: true,
  };
}

export const AdminGastronomyManager: React.FC = () => {
  const {
    activeTenant,
    activeRole,
    events,
    adminFoodPartners,
    refreshFoodPartners,
    saveFoodPartner,
    removeFoodPartner,
    menuItemsByPartnerId,
    loadPartnerMenuItems,
    saveFoodMenuItem,
    removeFoodMenuItem,
  } = useTenant();

  // Logo do food truck: salvo no servidor (volume persistente); no Firestore fica só a URL curta
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoMessage, setLogoMessage] = useState<{ ok: boolean; message: string } | null>(null);

  const [viewMode, setViewMode] = useState<'calendar' | 'partners'>('calendar');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | FoodPartnerCategory>('all');
  const [onlyServingToday, setOnlyServingToday] = useState(false);

  const [syncing, setSyncing] = useState(false);
  const [savingPartner, setSavingPartner] = useState(false);
  const [busyPartnerId, setBusyPartnerId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [banner, setBanner] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Modal de criação/edição de estabelecimento
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [editingExisting, setEditingExisting] = useState(false);
  const [partnerForm, setPartnerForm] = useState<PartnerFormState>(buildEmptyPartnerForm);

  const handleLogoFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    input.value = ''; // permite escolher o mesmo arquivo novamente
    if (!file) return;
    setUploadingLogo(true);
    setLogoMessage(null);
    try {
      const url = await uploadManagedImage('foodTruckLogo', activeTenant.tenantId, file);
      setPartnerForm((prev) => ({ ...prev, coverImage: url }));
      setLogoMessage({ ok: true, message: 'Logo enviado. Clique em salvar para publicar.' });
    } catch (err) {
      setLogoMessage({
        ok: false,
        message: err instanceof Error ? err.message : 'Não foi possível enviar o logo.',
      });
    } finally {
      setUploadingLogo(false);
    }
  };

  // Modal de cardápio (/menuItems)
  const [menuPartner, setMenuPartner] = useState<FoodPartner | null>(null);
  const [menuItemForm, setMenuItemForm] = useState<MenuItemFormState>(buildEmptyMenuItemForm);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [savingMenuItem, setSavingMenuItem] = useState(false);
  const [menuFeedback, setMenuFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const canManage = canManageGastronomy(activeRole);
  const canDelete = canApproveResidents(activeRole);

  useEffect(() => {
    if (menuPartner) {
      void loadPartnerMenuItems(menuPartner.partnerId, menuPartner.isDemoData);
    }
  }, [loadPartnerMenuItems, menuPartner]);

  const activeCount = adminFoodPartners.filter((p) => p.status === 'active').length;
  const servingTodayCount = adminFoodPartners.filter(
    (p) => p.status === 'active' && p.servingToday,
  ).length;
  const vegOptionsCount = adminFoodPartners.filter(
    (p) => p.dietaryFlags.hasVegetarian || p.dietaryFlags.hasVegan,
  ).length;
  const totalMenuItemsCount = adminFoodPartners.reduce(
    (sum, p) => sum + (menuItemsByPartnerId[p.partnerId]?.length ?? p.featuredItems.length),
    0,
  );

  const filteredPartners = adminFoodPartners.filter((p) => {
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
    if (onlyServingToday && !p.servingToday) return false;
    return true;
  });

  const handleSync = async () => {
    setSyncing(true);
    setBanner(null);
    try {
      await refreshFoodPartners();
      setBanner({
        type: 'success',
        message: 'Catálogo gastronômico atualizado.',
      });
    } finally {
      setSyncing(false);
    }
  };

  const openCreatePartner = () => {
    setEditingExisting(false);
    setPartnerForm(buildEmptyPartnerForm());
    setPartnerModalOpen(true);
    setBanner(null);
  };

  const openEditPartner = (partner: FoodPartner) => {
    setEditingExisting(true);
    setPartnerForm(partnerToForm(partner));
    setPartnerModalOpen(true);
    setBanner(null);
  };

  const toggleEventLink = (eventId: string) => {
    setPartnerForm((prev) => {
      const exists = prev.eventIds.includes(eventId);
      const next = exists
        ? prev.eventIds.filter((id) => id !== eventId)
        : [...prev.eventIds, eventId].slice(0, 20);
      return { ...prev, eventIds: next };
    });
  };

  const [uploadingMenuPdf, setUploadingMenuPdf] = useState(false);
  const [menuPdfError, setMenuPdfError] = useState<string | null>(null);

  const handleMenuPdfSelected = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = '';
    if (!file) return;
    setUploadingMenuPdf(true);
    setMenuPdfError(null);
    try {
      const url = await uploadMenuPdfToServer(activeTenant.tenantId, partnerForm.partnerId, file);
      setPartnerForm((prev) => ({ ...prev, menuPdfUrl: url }));
    } catch (err) {
      setMenuPdfError(err instanceof Error ? err.message : 'Falha ao enviar o PDF.');
    } finally {
      setUploadingMenuPdf(false);
    }
  };

  const handleSubmitPartner = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPartner(true);
    setBanner(null);
    try {
      const res = await saveFoodPartner({
        tenantId: activeTenant.tenantId,
        ...partnerForm,
      });
      setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) {
        setPartnerModalOpen(false);
      }
    } finally {
      setSavingPartner(false);
    }
  };

  const handleQuickToggle = async (
    partner: FoodPartner,
    patch: { servingToday?: boolean; status?: 'active' | 'inactive' },
  ) => {
    setBusyPartnerId(partner.partnerId);
    setBanner(null);
    try {
      const form = partnerToForm(partner);
      const res = await saveFoodPartner({
        tenantId: activeTenant.tenantId,
        ...form,
        servingToday: patch.servingToday ?? form.servingToday,
        status: patch.status ?? form.status,
      });
      setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
    } finally {
      setBusyPartnerId(null);
    }
  };

  const handleDeletePartner = async (partner: FoodPartner) => {
    setBusyPartnerId(partner.partnerId);
    setBanner(null);
    try {
      const res = await removeFoodPartner(partner.partnerId, partner.isDemoData);
      setBanner({ type: res.ok ? 'success' : 'error', message: res.message });
      setConfirmDeleteId(null);
    } finally {
      setBusyPartnerId(null);
    }
  };

  const openMenuModal = (partner: FoodPartner) => {
    setMenuPartner(partner);
    setMenuItemForm(buildEmptyMenuItemForm());
    setEditingItemId(null);
    setMenuFeedback(null);
  };

  const startEditMenuItem = (item: FoodMenuItem) => {
    setEditingItemId(item.itemId);
    setMenuItemForm({
      itemId: item.itemId,
      name: item.name,
      category: item.category,
      description: item.description,
      priceLabel: item.priceLabel,
      isVegetarian: item.isVegetarian,
      isVegan: item.isVegan,
      allergenNote: item.allergenNote || '',
      available: item.available,
    });
    setMenuFeedback(null);
  };

  const handleSaveMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!menuPartner) return;
    setSavingMenuItem(true);
    setMenuFeedback(null);
    try {
      const res = await saveFoodMenuItem(
        {
          tenantId: activeTenant.tenantId,
          partnerId: menuPartner.partnerId,
          ...menuItemForm,
        },
        !menuPartner.isDemoData,
      );
      setMenuFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) {
        setMenuItemForm(buildEmptyMenuItemForm());
        setEditingItemId(null);
      }
    } finally {
      setSavingMenuItem(false);
    }
  };

  const handleToggleItemAvailability = async (partner: FoodPartner, item: FoodMenuItem) => {
    setMenuFeedback(null);
    const res = await saveFoodMenuItem(
      {
        tenantId: activeTenant.tenantId,
        partnerId: partner.partnerId,
        itemId: item.itemId,
        name: item.name,
        category: item.category,
        description: item.description,
        priceLabel: item.priceLabel,
        isVegetarian: item.isVegetarian,
        isVegan: item.isVegan,
        allergenNote: item.allergenNote || '',
        available: !item.available,
      },
      !partner.isDemoData,
    );
    setMenuFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
  };

  const handleRemoveMenuItem = async (partner: FoodPartner, item: FoodMenuItem) => {
    setMenuFeedback(null);
    const res = await removeFoodMenuItem(partner.partnerId, item.itemId, item.isDemoData);
    setMenuFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
  };

  const activeMenuItems = menuPartner
    ? menuItemsByPartnerId[menuPartner.partnerId] || []
    : [];

  return (
    <div className="space-y-6">
      {/* Seletor Principal: Calendário de Food Trucks vs Catálogo de Food Trucks & Cardápios */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1.5 bg-white border border-[#0B3B5A]/10 p-1.5 rounded-2xl">
          <button
            type="button"
            onClick={() => setViewMode('calendar')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              viewMode === 'calendar'
                ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                : 'text-[#16232D]/75 hover:text-[#0B3B5A]'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>Calendário de Food Trucks</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('partners')}
            className={`px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              viewMode === 'partners'
                ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                : 'text-[#16232D]/75 hover:text-[#0B3B5A]'
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>Food Trucks & Cardápios ({adminFoodPartners.length})</span>
          </button>
        </div>
      </div>

      {(activeRole === UserRole.SUPER_ADMIN_MODTRAX || activeRole === UserRole.COMMUNITY_ADMIN) && (
        <FoodTruckSubmissionsPanel tenantId={activeTenant.tenantId} onApproved={refreshFoodPartners} />
      )}

      {viewMode === 'calendar' ? (
        <FoodTruckCalendarView
          editable={canManage}
          onSelectPartner={(partner) => openMenuModal(partner)}
        />
      ) : (
        <>
      {/* KPIs de Gastronomia */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 space-y-1">
          <div className="text-xs text-[#16232D]/65">Food Trucks Ativos</div>
          <div className="font-mono text-2xl font-semibold text-[#0B3B5A] tabular-nums">
            {activeCount} / {adminFoodPartners.length}
          </div>
          <div className="text-[11px] text-[#2F7D24]">
            Coleção /foodPartners ({activeTenant.tenantId})
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 space-y-1">
          <div className="text-xs text-[#16232D]/65">Atendendo Hoje no Bairro</div>
          <div className="font-mono text-2xl font-semibold text-[#2F7D24] tabular-nums">
            {servingTodayCount} operando
          </div>
          <div className="text-[11px] text-[#16232D]/60">
            Destaque imediato no App dos Moradores
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 space-y-1">
          <div className="text-xs text-[#16232D]/65">Opções Vegetarianas / Veganas</div>
          <div className="font-mono text-2xl font-semibold text-[#0B3B5A] tabular-nums">
            {vegOptionsCount} parceiros
          </div>
          <div className="text-[11px] text-[#16232D]/60">
            Informações declarativas
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 space-y-1">
          <div className="text-xs text-[#16232D]/65">Itens de Cardápio</div>
          <div className="font-mono text-2xl font-semibold text-[#0B3B5A] tabular-nums">
            {totalMenuItemsCount} itens
          </div>
          <div className="text-[11px] text-[#2F7D24]">
            Subcoleção escalável /menuItems
          </div>
        </div>
      </div>

      {/* Governança RBAC e Segurança Alimentar (Seção 10) */}
      {!canManage ? (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 flex items-start gap-3">
          <Lock className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-semibold text-sm">
              Modo Somente Leitura — Food Trucks
            </div>
            <p>
              O perfil selecionado (<strong>{ROLE_LABELS[activeRole]}</strong>) não pode cadastrar ou alterar food trucks e cardápios. Utilize o perfil de <strong>Gestor geral</strong> ou <strong>Gestor agenda trucks</strong>.
            </p>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#0B3B5A]/5 border border-[#0B3B5A]/15 p-4 text-xs text-[#0B3B5A] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 max-w-2xl">
            <ShieldCheck className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
            <span>
              <strong>Segurança Alimentar:</strong> Todos os avisos de glúten, lactose e alergênicos são estritamente declarativos pelo estabelecimento. O Chácara Conecta nunca infere nem garante ausência de contaminação cruzada.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void handleSync()}
              className="px-3 py-2 rounded-xl bg-white border border-[#0B3B5A]/15 text-xs font-semibold text-[#0B3B5A] hover:bg-[#F1F6F6] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              <span>Sincronizar</span>
            </button>
            <button
              type="button"
              onClick={openCreatePartner}
              className="px-4 py-2 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4 text-[#8BC34A]" />
              <span>Novo Estabelecimento</span>
            </button>
          </div>
        </div>
      )}

      {banner && (
        <div
          className={`rounded-2xl p-4 text-xs flex items-start gap-2.5 border ${
            banner.type === 'success'
              ? 'bg-[#0B3B5A]/10 border-[#0B3B5A]/25 text-[#0B3B5A]'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {banner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
          ) : (
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
          )}
          <span>{banner.message}</span>
        </div>
      )}

      {/* Barra de Filtros */}
      <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'all', label: `Todos (${adminFoodPartners.length})` },
              { id: 'active', label: `Ativos (${activeCount})` },
              {
                id: 'inactive',
                label: `Inativos (${adminFoodPartners.length - activeCount})`,
              },
            ] as const
          ).map((st) => (
            <button
              key={st.id}
              type="button"
              onClick={() => setStatusFilter(st.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === st.id
                  ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                  : 'bg-[#F1F6F6] text-[#16232D]/75 hover:text-[#0B3B5A]'
              }`}
            >
              {st.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value as 'all' | FoodPartnerCategory)}
            className="rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6] px-3 py-1.5 text-xs text-[#0B3B5A] font-medium"
          >
            <option value="all">Todas as categorias</option>
            {CATEGORY_OPTIONS.map((cat) => (
              <option key={cat} value={cat}>
                {FOOD_PARTNER_CATEGORY_LABELS[cat]}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => setOnlyServingToday((v) => !v)}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
              onlyServingToday
                ? 'bg-[#2F7D24] border-[#2F7D24] text-white'
                : 'bg-white border-[#0B3B5A]/15 text-[#0B3B5A] hover:bg-[#F1F6F6]'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Atendendo Hoje</span>
          </button>
        </div>
      </div>

      {/* Lista de Estabelecimentos */}
      {filteredPartners.length === 0 ? (
        <div className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-10 text-center space-y-3">
          <Utensils className="w-9 h-9 text-[#2F7D24] mx-auto" />
          <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A]">
            Nenhum estabelecimento encontrado com os filtros atuais
          </h3>
          <p className="text-xs text-[#16232D]/70">
            Ajuste os filtros acima ou cadastre um novo estabelecimento gastronômico para o bairro.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filteredPartners.map((partner) => {
            const itemsCount =
              menuItemsByPartnerId[partner.partnerId]?.length ?? partner.featuredItems.length;
            const isBusy = busyPartnerId === partner.partnerId;
            return (
              <div
                key={partner.partnerId}
                className="rounded-3xl bg-white border border-[#0B3B5A]/10 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="relative h-44 bg-white overflow-hidden border-b border-[#0B3B5A]/10">
                    <FoodTruckLogo
                      src={partner.coverImage}
                      name={partner.name}
                      className="w-full h-full p-8 pt-12"
                      initialsClassName="text-5xl"
                    />
                    <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 text-[11px] font-semibold">
                      <span className="px-2.5 py-1 rounded-lg bg-[#0B3B5A]/90 text-[#F1F6F6]">
                        {partner.categoryLabel}
                      </span>
                      <span
                        className={`px-2.5 py-1 rounded-lg ${
                          partner.status === 'active'
                            ? partner.servingToday
                              ? 'bg-[#2F7D24] text-white'
                              : 'bg-[#F1F6F6] text-[#0B3B5A]'
                            : 'bg-red-700 text-white'
                        }`}
                      >
                        {partner.status === 'inactive'
                          ? 'Inativo'
                          : partner.servingToday
                          ? 'Atendendo Hoje'
                          : 'Agendado'}
                      </span>
                    </div>
                    <div className="absolute bottom-3 left-4 right-4 text-white">
                      <div className="font-editorial text-lg font-semibold leading-tight">
                        {partner.name}
                      </div>
                      <div className="text-[11px] text-[#F1F6F6]/85 mt-0.5 flex items-center gap-2">
                        <span>{partner.hours}</span>
                        <span>·</span>
                        <span className="font-mono">
                          {partner.isDemoData ? 'Exemplo' : 'Publicado'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="p-5 space-y-3 text-xs">
                    <p className="text-[#16232D]/80 leading-relaxed">{partner.description}</p>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-[#16232D]/70">
                      <span className="inline-flex items-center gap-1">
                        <Store className="w-3.5 h-3.5 text-[#2F7D24]" />
                        {partner.scheduleSummary}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5 text-[#2F7D24]" />
                        {partner.eventIds.length} evento(s) vinculado(s)
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-[#0B3B5A] font-medium">
                      {partner.whatsapp && (
                        <span className="inline-flex items-center gap-1 font-mono">
                          <Phone className="w-3.5 h-3.5 text-[#2F7D24]" />
                          {partner.whatsapp}
                        </span>
                      )}
                      {partner.instagram && (
                        <span className="inline-flex items-center gap-1">
                          <Instagram className="w-3.5 h-3.5 text-[#2F7D24]" />
                          {partner.instagram}
                        </span>
                      )}
                      {(partner.dietaryFlags.hasVegetarian || partner.dietaryFlags.hasVegan) && (
                        <span className="inline-flex items-center gap-1 text-[#2F7D24]">
                          <Leaf className="w-3.5 h-3.5" />
                          {[
                            partner.dietaryFlags.hasVegetarian ? 'Vegetariano' : null,
                            partner.dietaryFlags.hasVegan ? 'Vegano' : null,
                          ]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      )}
                    </div>

                    <div className="rounded-xl bg-amber-50/80 border border-amber-200/80 p-3 text-[11px] text-amber-950 leading-relaxed">
                      <strong className="inline-flex items-center gap-1">
                        <ShieldAlert className="w-3.5 h-3.5 text-amber-700" />
                        Aviso de Alergênicos:
                      </strong>{' '}
                      {partner.allergenDisclaimer}
                    </div>
                  </div>
                </div>

                {/* Rodapé de Ações */}
                <div className="px-5 py-3.5 border-t border-[#0B3B5A]/10 bg-[#F1F6F6]/50 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openMenuModal(partner)}
                      className="px-3 py-1.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-[11px] font-semibold hover:bg-[#134E73] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <BookOpen className="w-3.5 h-3.5 text-[#8BC34A]" />
                      <span>Cardápio ({itemsCount})</span>
                    </button>

                    {canManage && (
                      <>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleQuickToggle(partner, {
                              servingToday: !partner.servingToday,
                            })
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-white border border-[#0B3B5A]/15 text-[11px] font-semibold text-[#0B3B5A] hover:bg-[#F1F6F6] disabled:opacity-50 cursor-pointer"
                        >
                          {partner.servingToday ? 'Pausar Hoje' : 'Marcar Hoje'}
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() =>
                            void handleQuickToggle(partner, {
                              status: partner.status === 'active' ? 'inactive' : 'active',
                            })
                          }
                          className="px-2.5 py-1.5 rounded-xl bg-white border border-[#0B3B5A]/15 text-[11px] font-semibold text-[#16232D]/80 hover:text-[#0B3B5A] disabled:opacity-50 cursor-pointer"
                        >
                          {partner.status === 'active' ? 'Inativar' : 'Ativar'}
                        </button>
                      </>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {canManage && (
                      <button
                        type="button"
                        onClick={() => openEditPartner(partner)}
                        className="px-2.5 py-1.5 rounded-xl bg-white border border-[#0B3B5A]/15 text-[11px] font-semibold text-[#0B3B5A] hover:bg-[#F1F6F6] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>
                    )}

                    {canDelete &&
                      (confirmDeleteId === partner.partnerId ? (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => void handleDeletePartner(partner)}
                            className="px-2.5 py-1.5 rounded-xl bg-red-700 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Confirmar
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 rounded-xl bg-white border border-[#0B3B5A]/15 text-[11px] cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(partner.partnerId)}
                          className="p-1.5 rounded-xl bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 cursor-pointer"
                          title="Excluir estabelecimento (Administração Oficial)"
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
        </>
      )}

      {/* =====================================================================
          MODAL 1: CRIAR / EDITAR ESTABELECIMENTO GASTRONÔMICO
          ===================================================================== */}
      {partnerModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#0B3B5A]/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitPartner}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white border border-[#0B3B5A]/15 p-6 sm:p-8 space-y-5 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-4 border-b border-[#0B3B5A]/10 pb-4">
              <div>
                <div className="text-xs font-semibold text-[#2F7D24]">
                  Gastronomia · {activeTenant.name}
                </div>
                <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                  {editingExisting ? 'Editar Estabelecimento' : 'Novo Estabelecimento Gastronômico'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setPartnerModalOpen(false)}
                className="p-2 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] hover:bg-[#E1ECEC] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-[#0B3B5A] mb-1">
                  Nome do Estabelecimento *
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  maxLength={120}
                  value={partnerForm.name}
                  onChange={(e) => setPartnerForm({ ...partnerForm, name: e.target.value })}
                  placeholder="Ex.: Brasa & Mata Parrilla Artesanal"
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 text-[#16232D]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#0B3B5A] mb-1">Categoria *</label>
                <select
                  value={partnerForm.category}
                  onChange={(e) =>
                    setPartnerForm({
                      ...partnerForm,
                      category: e.target.value as FoodPartnerCategory,
                    })
                  }
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 text-[#0B3B5A]"
                >
                  {CATEGORY_OPTIONS.map((cat) => (
                    <option key={cat} value={cat}>
                      {FOOD_PARTNER_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-semibold text-[#0B3B5A] mb-1">Status</label>
                <select
                  value={partnerForm.status}
                  onChange={(e) =>
                    setPartnerForm({
                      ...partnerForm,
                      status: e.target.value as 'active' | 'inactive',
                    })
                  }
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 text-[#0B3B5A]"
                >
                  <option value="active">Ativo (Visível no App dos Moradores)</option>
                  <option value="inactive">Inativo (Oculto para Moradores)</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="block font-semibold text-[#0B3B5A] mb-1">
                  Descrição Curta *
                </label>
                <textarea
                  required
                  rows={3}
                  minLength={10}
                  maxLength={1200}
                  value={partnerForm.description}
                  onChange={(e) =>
                    setPartnerForm({ ...partnerForm, description: e.target.value })
                  }
                  placeholder="Descreva especialidades, preparo artesanal e diferenciais..."
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 text-[#16232D]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#0B3B5A] mb-1">
                  Agenda de Atendimento no Bairro
                </label>
                <input
                  type="text"
                  maxLength={160}
                  value={partnerForm.scheduleSummary}
                  onChange={(e) =>
                    setPartnerForm({ ...partnerForm, scheduleSummary: e.target.value })
                  }
                  placeholder="Ex.: Sextas e Sábados na Praça do Coreto"
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 text-[#16232D]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#0B3B5A] mb-1">
                  Horário de Funcionamento
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={partnerForm.hours}
                  onChange={(e) => setPartnerForm({ ...partnerForm, hours: e.target.value })}
                  placeholder="Ex.: Hoje · 18h00 às 22h30"
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 text-[#16232D]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#0B3B5A] mb-1">
                  WhatsApp (Somente números ou DDD)
                </label>
                <input
                  type="text"
                  maxLength={40}
                  value={partnerForm.whatsapp}
                  onChange={(e) => setPartnerForm({ ...partnerForm, whatsapp: e.target.value })}
                  placeholder="5551999990000"
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 font-mono text-[#16232D]"
                />
              </div>

              <div>
                <label className="block font-semibold text-[#0B3B5A] mb-1">Instagram</label>
                <input
                  type="text"
                  maxLength={80}
                  value={partnerForm.instagram}
                  onChange={(e) => setPartnerForm({ ...partnerForm, instagram: e.target.value })}
                  placeholder="@estabelecimento"
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/60 px-3.5 py-2.5 text-[#16232D]"
                />
              </div>

              <div className="sm:col-span-2 space-y-2">
                <label className="block font-semibold text-[#0B3B5A]">
                  Logo do Food Truck / Estabelecimento
                </label>
                <div className="flex flex-wrap items-center gap-4">
                  <FoodTruckLogo
                    src={partnerForm.coverImage}
                    name={partnerForm.name || 'Novo'}
                    className="w-24 h-24 rounded-2xl ring-1 ring-[#0B3B5A]/15"
                    initialsClassName="text-2xl"
                  />
                  <div className="space-y-2">
                    <label
                      className={`px-3.5 py-2.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] font-semibold hover:bg-[#134E73] inline-flex items-center gap-1.5 ${
                        uploadingLogo ? 'opacity-60 pointer-events-none' : 'cursor-pointer'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5 text-[#8BC34A]" />
                      <span>{uploadingLogo ? 'Enviando logo...' : 'Enviar logo'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/svg+xml"
                        disabled={uploadingLogo}
                        onChange={(e) => void handleLogoFileChange(e)}
                        className="hidden"
                      />
                    </label>
                    {partnerForm.coverImage && (
                      <button
                        type="button"
                        onClick={() => setPartnerForm({ ...partnerForm, coverImage: '' })}
                        className="block text-[11px] font-semibold text-red-700 hover:underline cursor-pointer"
                      >
                        Remover logo
                      </button>
                    )}
                    <p className="text-[11px] text-[#16232D]/65">
                      PNG com fundo transparente, JPG, WebP ou SVG — até 15 MB.
                    </p>
                  </div>
                </div>
                {logoMessage && (
                  <div
                    className={`text-[11px] font-medium rounded-lg px-2.5 py-1.5 ${
                      logoMessage.ok
                        ? 'bg-emerald-900/10 text-[#0B3B5A]'
                        : 'bg-red-50 text-red-800 border border-red-200'
                    }`}
                  >
                    {logoMessage.message}
                  </div>
                )}
                <ImageUploadSpecBadge specKey="gastronomyCover" />
              </div>

              {/* Opções Alimentares e Status de Hoje */}
              <div className="sm:col-span-2 rounded-2xl bg-[#F1F6F6]/80 p-4 space-y-3">
                <div className="font-semibold text-[#0B3B5A]">
                  Operação & Declarações Alimentares
                </div>
                <div className="flex flex-wrap gap-4">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={partnerForm.servingToday}
                      onChange={(e) =>
                        setPartnerForm({ ...partnerForm, servingToday: e.target.checked })
                      }
                      className="rounded accent-[#0B3B5A]"
                    />
                    <span className="font-medium text-[#0B3B5A]">Atendendo Hoje no Bairro</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={partnerForm.hasVegetarian}
                      onChange={(e) =>
                        setPartnerForm({ ...partnerForm, hasVegetarian: e.target.checked })
                      }
                      className="rounded accent-[#2F7D24]"
                    />
                    <span>Possui opções Vegetarianas</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={partnerForm.hasVegan}
                      onChange={(e) =>
                        setPartnerForm({ ...partnerForm, hasVegan: e.target.checked })
                      }
                      className="rounded accent-[#2F7D24]"
                    />
                    <span>Possui opções Veganas</span>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0B3B5A] mb-1">
                      Informação Declarada sobre Glúten
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={partnerForm.glutenInfo}
                      onChange={(e) =>
                        setPartnerForm({ ...partnerForm, glutenInfo: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#0B3B5A]/15 bg-white px-3 py-2 text-[#16232D]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0B3B5A] mb-1">
                      Informação Declarada sobre Lactose
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={partnerForm.lactoseInfo}
                      onChange={(e) =>
                        setPartnerForm({ ...partnerForm, lactoseInfo: e.target.value })
                      }
                      className="w-full rounded-xl border border-[#0B3B5A]/15 bg-white px-3 py-2 text-[#16232D]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-amber-900 mb-1">
                    Aviso Obrigatório de Alergênicos e Segurança Alimentar *
                  </label>
                  <textarea
                    required
                    rows={2}
                    minLength={10}
                    maxLength={600}
                    value={partnerForm.allergenDisclaimer}
                    onChange={(e) =>
                      setPartnerForm({ ...partnerForm, allergenDisclaimer: e.target.value })
                    }
                    className="w-full rounded-xl border border-amber-300 bg-amber-50/70 px-3 py-2 text-[#16232D]"
                  />
                </div>
              </div>

              {/* Cardápio oficial em PDF (layout do próprio food truck) */}
              <div className="sm:col-span-2 rounded-2xl border border-[#0B3B5A]/15 p-4 space-y-2">
                <div className="font-semibold text-[#0B3B5A]">Cardápio em PDF</div>
                <p className="text-[11px] text-[#16232D]/65">
                  Envie o cardápio do próprio estabelecimento (PDF de até 10 MB). Ele aparece para os
                  moradores com o layout original. Salve o cadastro depois do envio.
                </p>
                <div className="flex flex-wrap items-center gap-3">
                  <label className="min-h-[40px] px-3.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold inline-flex items-center cursor-pointer">
                    {uploadingMenuPdf
                      ? 'Enviando…'
                      : partnerForm.menuPdfUrl
                        ? 'Trocar PDF'
                        : 'Selecionar PDF'}
                    <input
                      type="file"
                      accept="application/pdf"
                      className="sr-only"
                      disabled={uploadingMenuPdf}
                      onChange={handleMenuPdfSelected}
                    />
                  </label>
                  {partnerForm.menuPdfUrl && (
                    <>
                      <a
                        href={partnerForm.menuPdfUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-xs font-semibold text-[#2F7D24] underline"
                      >
                        Ver PDF atual
                      </a>
                      <button
                        type="button"
                        onClick={() => setPartnerForm({ ...partnerForm, menuPdfUrl: '' })}
                        className="text-xs text-red-700 underline cursor-pointer"
                      >
                        Remover
                      </button>
                    </>
                  )}
                </div>
                {menuPdfError && <p className="text-xs text-red-700">{menuPdfError}</p>}
              </div>

              {/* Vínculo com Eventos Comunitários */}
              <div className="sm:col-span-2 rounded-2xl border border-[#0B3B5A]/15 p-4 space-y-2">
                <div className="font-semibold text-[#0B3B5A]">
                  Vínculo com Eventos Comunitários (máx. 20)
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {events.map((evt) => {
                    const checked = partnerForm.eventIds.includes(evt.eventId);
                    return (
                      <label
                        key={evt.eventId}
                        className={`flex items-center gap-2 rounded-xl border p-2.5 cursor-pointer transition-colors ${
                          checked
                            ? 'bg-[#0B3B5A]/5 border-[#0B3B5A]/35 text-[#0B3B5A]'
                            : 'bg-white border-[#0B3B5A]/10 text-[#16232D]/75'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleEventLink(evt.eventId)}
                          className="rounded accent-[#0B3B5A]"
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
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#0B3B5A]/10">
              <button
                type="button"
                onClick={() => setPartnerModalOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingPartner}
                className="px-5 py-2.5 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold hover:bg-[#134E73] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
              >
                <Save className="w-4 h-4 text-[#8BC34A]" />
                <span>{savingPartner ? 'Salvando...' : 'Salvar Estabelecimento'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* =====================================================================
          MODAL 2: GESTÃO DO CARDÁPIO (/menuItems SUBCOLLECTION)
          ===================================================================== */}
      {menuPartner && (
        <div
          className="fixed inset-0 z-50 bg-[#0B3B5A]/60 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto rounded-3xl bg-white border border-[#0B3B5A]/15 p-6 sm:p-8 space-y-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-[#0B3B5A]/10 pb-4">
              <div>
                <div className="text-xs font-semibold text-[#2F7D24]">
                  Cardápio do estabelecimento
                </div>
                <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
                  Cardápio · {menuPartner.name}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setMenuPartner(null)}
                className="p-2 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] hover:bg-[#E1ECEC] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {menuFeedback && (
              <div
                className={`rounded-2xl p-3.5 text-xs flex items-start gap-2 border ${
                  menuFeedback.type === 'success'
                    ? 'bg-[#0B3B5A]/10 border-[#0B3B5A]/25 text-[#0B3B5A]'
                    : 'bg-red-50 border-red-200 text-red-900'
                }`}
              >
                {menuFeedback.type === 'success' ? (
                  <CheckCircle2 className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
                ) : (
                  <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                )}
                <span>{menuFeedback.message}</span>
              </div>
            )}

            {/* Formulário de Novo / Editar Item de Cardápio */}
            {canManage && (
              <form
                onSubmit={handleSaveMenuItem}
                className="rounded-2xl bg-[#F1F6F6] p-5 space-y-4 text-xs"
              >
                <div className="flex items-center justify-between">
                  <div className="font-semibold text-sm text-[#0B3B5A]">
                    {editingItemId ? 'Editar Item do Cardápio' : 'Adicionar Item ao Cardápio'}
                  </div>
                  {editingItemId && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingItemId(null);
                        setMenuItemForm(buildEmptyMenuItemForm());
                      }}
                      className="text-[11px] font-semibold text-[#2F7D24] hover:text-[#0B3B5A] cursor-pointer"
                    >
                      Cancelar edição
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-[#0B3B5A] mb-1">
                      Nome do Prato ou Bebida *
                    </label>
                    <input
                      type="text"
                      required
                      minLength={2}
                      maxLength={120}
                      value={menuItemForm.name}
                      onChange={(e) => setMenuItemForm({ ...menuItemForm, name: e.target.value })}
                      placeholder="Ex.: Ancho na Lenha com Chimichurri"
                      className="w-full rounded-xl border border-[#0B3B5A]/20 bg-white px-3 py-2 text-[#16232D]"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-[#0B3B5A] mb-1">Preço *</label>
                    <input
                      type="text"
                      required
                      maxLength={40}
                      value={menuItemForm.priceLabel}
                      onChange={(e) =>
                        setMenuItemForm({ ...menuItemForm, priceLabel: e.target.value })
                      }
                      placeholder="R$ 54,00"
                      className="w-full rounded-xl border border-[#0B3B5A]/20 bg-white px-3 py-2 font-mono text-[#16232D]"
                    />
                  </div>

                  <div>
                    <label className="block font-semibold text-[#0B3B5A] mb-1">Categoria *</label>
                    <input
                      type="text"
                      required
                      maxLength={60}
                      value={menuItemForm.category}
                      onChange={(e) =>
                        setMenuItemForm({ ...menuItemForm, category: e.target.value })
                      }
                      placeholder="Prato Principal, Bebida, Sobremesa..."
                      className="w-full rounded-xl border border-[#0B3B5A]/20 bg-white px-3 py-2 text-[#16232D]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block font-semibold text-[#0B3B5A] mb-1">
                      Nota de Alergênicos do Item (Opcional · Declarativa)
                    </label>
                    <input
                      type="text"
                      maxLength={300}
                      value={menuItemForm.allergenNote}
                      onChange={(e) =>
                        setMenuItemForm({ ...menuItemForm, allergenNote: e.target.value })
                      }
                      placeholder="Ex.: Contém glúten e derivados de leite"
                      className="w-full rounded-xl border border-[#0B3B5A]/20 bg-white px-3 py-2 text-[#16232D]"
                    />
                  </div>

                  <div className="sm:col-span-3">
                    <label className="block font-semibold text-[#0B3B5A] mb-1">
                      Descrição do Item *
                    </label>
                    <textarea
                      required
                      rows={2}
                      minLength={5}
                      maxLength={500}
                      value={menuItemForm.description}
                      onChange={(e) =>
                        setMenuItemForm({ ...menuItemForm, description: e.target.value })
                      }
                      placeholder="Ingredientes principais, porção e acompanhamentos..."
                      className="w-full rounded-xl border border-[#0B3B5A]/20 bg-white px-3 py-2 text-[#16232D]"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={menuItemForm.isVegetarian}
                        onChange={(e) =>
                          setMenuItemForm({ ...menuItemForm, isVegetarian: e.target.checked })
                        }
                        className="accent-[#2F7D24]"
                      />
                      <span>Vegetariano</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={menuItemForm.isVegan}
                        onChange={(e) =>
                          setMenuItemForm({ ...menuItemForm, isVegan: e.target.checked })
                        }
                        className="accent-[#2F7D24]"
                      />
                      <span>Vegano</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={menuItemForm.available}
                        onChange={(e) =>
                          setMenuItemForm({ ...menuItemForm, available: e.target.checked })
                        }
                        className="accent-[#0B3B5A]"
                      />
                      <span className="font-semibold text-[#0B3B5A]">Disponível hoje</span>
                    </label>
                  </div>

                  <button
                    type="submit"
                    disabled={savingMenuItem}
                    className="px-4 py-2 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] font-semibold hover:bg-[#134E73] disabled:opacity-50 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5 text-[#8BC34A]" />
                    <span>
                      {savingMenuItem
                        ? 'Salvando...'
                        : editingItemId
                        ? 'Atualizar Item'
                        : 'Adicionar ao Cardápio'}
                    </span>
                  </button>
                </div>
              </form>
            )}

            {/* Lista de Itens do Cardápio */}
            <div className="space-y-3">
              <div className="text-xs font-semibold text-[#0B3B5A]">
                Itens Cadastrados ({activeMenuItems.length})
              </div>
              {activeMenuItems.length === 0 ? (
                <div className="rounded-2xl border border-[#0B3B5A]/10 p-6 text-center text-xs text-[#16232D]/65">
                  Nenhum item cadastrado na subcoleção <code className="font-mono">/menuItems</code>{' '}
                  para este estabelecimento.
                </div>
              ) : (
                <div className="space-y-2.5">
                  {activeMenuItems.map((item) => (
                    <div
                      key={item.itemId}
                      className={`rounded-2xl border p-4 flex flex-wrap items-start justify-between gap-3 text-xs ${
                        item.available
                          ? 'bg-white border-[#0B3B5A]/12'
                          : 'bg-[#F1F6F6]/60 border-[#0B3B5A]/10 opacity-75'
                      }`}
                    >
                      <div className="space-y-1 max-w-lg">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm text-[#0B3B5A]">{item.name}</span>
                          <span className="font-mono font-semibold text-[#2F7D24]">
                            {item.priceLabel}
                          </span>
                          <span className="text-[11px] text-[#16232D]/60">· {item.category}</span>
                          {!item.available && (
                            <span className="text-[11px] font-semibold text-amber-800">
                              (Indisponível / Pausado)
                            </span>
                          )}
                        </div>
                        <p className="text-[#16232D]/75 leading-relaxed">{item.description}</p>
                        <div className="flex flex-wrap items-center gap-3 text-[11px]">
                          {item.isVegetarian && (
                            <span className="text-[#2F7D24] font-semibold inline-flex items-center gap-1">
                              <Leaf className="w-3 h-3" /> Vegetariano
                            </span>
                          )}
                          {item.isVegan && (
                            <span className="text-[#0B3B5A] font-semibold inline-flex items-center gap-1">
                              <Leaf className="w-3 h-3" /> Vegano
                            </span>
                          )}
                          {item.allergenNote && (
                            <span className="text-amber-900">
                              Alergênicos: {item.allergenNote}
                            </span>
                          )}
                        </div>
                      </div>

                      {canManage && (
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleToggleItemAvailability(menuPartner, item)}
                            className="px-2.5 py-1.5 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-[11px] font-semibold hover:bg-[#E1ECEC] cursor-pointer"
                          >
                            {item.available ? 'Pausar' : 'Disponibilizar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => startEditMenuItem(item)}
                            className="p-1.5 rounded-xl border border-[#0B3B5A]/15 text-[#0B3B5A] hover:bg-[#F1F6F6] cursor-pointer"
                            title="Editar item"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleRemoveMenuItem(menuPartner, item)}
                            className="p-1.5 rounded-xl bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 cursor-pointer"
                            title="Remover item"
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
          </div>
        </div>
      )}
    </div>
  );
};
