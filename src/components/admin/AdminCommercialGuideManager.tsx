/**
 * CHÁCARA CONECTA — GESTÃO DO GUIA COMERCIAL EXTERNO (CICLO C16)
 * Desenvolvido por MODTRAX | Versão 0.4.0
 *
 * Curadoria de comércios e prestadores de serviços externos próximos à comunidade,
 * gerenciada pelo Gestor Geral. Distinto de "Nossos Patrocinadores" (C15),
 * "Clube de Benefícios" e sem classificados entre moradores ou cobranças.
 */

import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  Globe,
  Instagram,
  Lock,
  MapPin,
  MessageCircle,
  Phone,
  Plus,
  RefreshCw,
  Save,
  Search,
  Sparkles,
  Store,
  Trash2,
  Truck,
  Upload,
  X,
} from 'lucide-react';
import {
  canManageCommercialGuide,
  COMMERCIAL_GUIDE_CATEGORIES,
  COMMERCIAL_GUIDE_LISTING_TYPE_LABELS,
  COMMERCIAL_GUIDE_SECTION_LABELS,
  CommercialGuideListingType,
  CommercialGuideSection,
  COMMERCIAL_GUIDE_STATUS_LABELS,
  CommercialGuideItem,
  CommercialGuideStatus,
  CommercialGuideUpsertInput,
  ROLE_LABELS,
} from '../../domain/models';
import { useTenant } from '../../context/TenantContext';
import { compressCommercialGuideImageFile } from '../../services/commercialGuideService';
import { ImageUploadSpecBadge } from '../ui/DesignSystem';

function buildSlugId(prefix: string, raw: string): string {
  const base = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  const suffix = Date.now().toString(36).slice(-4);
  return `${prefix}-${base || 'estabelecimento'}-${suffix}`;
}

function normalizeWhatsappHref(whatsapp?: string): string | null {
  if (!whatsapp) return null;
  const digits = whatsapp.replace(/\D/g, '');
  if (digits.length < 8) return null;
  return `https://wa.me/${digits.startsWith('55') ? digits : `55${digits}`}`;
}

function normalizeInstagramHref(instagram?: string): string | null {
  if (!instagram) return null;
  const trimmed = instagram.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  return `https://instagram.com/${trimmed.replace(/^@/, '')}`;
}

function normalizeWebsiteHref(websiteUrl?: string): string | null {
  if (!websiteUrl) return null;
  const trimmed = websiteUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  return `https://${trimmed}`;
}

export const AdminCommercialGuideManager: React.FC = () => {
  const {
    activeTenant,
    activeRole,
    adminCommercialGuideItems,
    refreshCommercialGuide,
    saveCommercialGuideItem,
    removeCommercialGuideItem,
  } = useTenant();

  const canManage = canManageCommercialGuide(activeRole);

  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'all' | CommercialGuideStatus>('all');
  const [sectionFilter, setSectionFilter] = useState<'all' | CommercialGuideSection>('all');
  const [section, setSection] = useState<CommercialGuideSection>('externo');
  const [listingType, setListingType] = useState<CommercialGuideListingType>('empresa');
  const [syncing, setSyncing] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<CommercialGuideItem | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>(COMMERCIAL_GUIDE_CATEGORIES[0]);
  const [description, setDescription] = useState('');
  const [address, setAddress] = useState('');
  const [openingHours, setOpeningHours] = useState('');
  const [phone, setPhone] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [instagram, setInstagram] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [deliveryAvailable, setDeliveryAvailable] = useState(true);
  const [featured, setFeatured] = useState(false);
  const [displayOrder, setDisplayOrder] = useState(10);
  const [status, setStatus] = useState<CommercialGuideStatus>('active');
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);

  const pendingItems = useMemo(
    () => adminCommercialGuideItems.filter((i) => i.status === 'pending'),
    [adminCommercialGuideItems],
  );
  const activeItemsCount = useMemo(
    () => adminCommercialGuideItems.filter((i) => i.status === 'active').length,
    [adminCommercialGuideItems],
  );
  const inactiveItemsCount = useMemo(
    () => adminCommercialGuideItems.filter((i) => i.status === 'inactive').length,
    [adminCommercialGuideItems],
  );
  const deliveryCount = useMemo(
    () =>
      adminCommercialGuideItems.filter((i) => i.status === 'active' && i.deliveryAvailable).length,
    [adminCommercialGuideItems],
  );
  const categoriesCoveredCount = useMemo(
    () =>
      new Set(
        adminCommercialGuideItems
          .filter((i) => i.status === 'active')
          .map((i) => i.category.trim()),
      ).size,
    [adminCommercialGuideItems],
  );

  const availableCategories = useMemo(() => {
    const set = new Set<string>(COMMERCIAL_GUIDE_CATEGORIES);
    for (const item of adminCommercialGuideItems) {
      if (item.category.trim()) set.add(item.category.trim());
    }
    return Array.from(set);
  }, [adminCommercialGuideItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return adminCommercialGuideItems.filter((item) => {
      if (statusFilter !== 'all' && item.status !== statusFilter) return false;
      if (sectionFilter !== 'all' && item.section !== sectionFilter) return false;
      if (categoryFilter !== 'all' && item.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        (item.address || '').toLowerCase().includes(q)
      );
    });
  }, [adminCommercialGuideItems, categoryFilter, searchQuery, sectionFilter, statusFilter]);

  const openCreateModal = () => {
    setEditingItem(null);
    setName('');
    setCategory(COMMERCIAL_GUIDE_CATEGORIES[0]);
    setDescription('');
    setAddress('');
    setOpeningHours('');
    setPhone('');
    setWhatsapp('');
    setInstagram('');
    setWebsiteUrl('');
    setLogoUrl('');
    setDeliveryAvailable(true);
    setFeatured(false);
    setDisplayOrder(adminCommercialGuideItems.length + 1);
    setStatus('active');
    setSection('externo');
    setListingType('empresa');
    setModalOpen(true);
  };

  const openEditModal = (item: CommercialGuideItem) => {
    setEditingItem(item);
    setName(item.name);
    setCategory(item.category || COMMERCIAL_GUIDE_CATEGORIES[0]);
    setDescription(item.description);
    setAddress(item.address || '');
    setOpeningHours(item.openingHours || '');
    setPhone(item.phone || '');
    setWhatsapp(item.whatsapp || '');
    setInstagram(item.instagram || '');
    setWebsiteUrl(item.websiteUrl || '');
    setLogoUrl(item.logoUrl || '');
    setDeliveryAvailable(Boolean(item.deliveryAvailable));
    setFeatured(Boolean(item.featured));
    setDisplayOrder(item.displayOrder ?? 10);
    setStatus(item.status);
    setSection(item.section);
    setListingType(item.listingType);
    setModalOpen(true);
  };

  const handleSync = async () => {
    setSyncing(true);
    setFeedback(null);
    await refreshCommercialGuide();
    setSyncing(false);
    setFeedback({
      type: 'success',
      text: 'Guia Comercial atualizado.',
    });
  };

  const handleImageUpload = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    try {
      const compressed = await compressCommercialGuideImageFile(file);
      setLogoUrl(compressed);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Falha ao processar a imagem selecionada.',
      });
    } finally {
      setUploadingImage(false);
      event.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;
    setSaving(true);
    setFeedback(null);

    const payload: CommercialGuideUpsertInput = {
      businessId: editingItem ? editingItem.businessId : buildSlugId('guide', name),
      tenantId: activeTenant.tenantId,
      section,
      listingType,
      name: name.trim(),
      category: category.trim(),
      description: description.trim(),
      address: address.trim(),
      openingHours: openingHours.trim(),
      phone: phone.trim(),
      whatsapp: whatsapp.trim(),
      instagram: instagram.trim(),
      websiteUrl: websiteUrl.trim(),
      logoUrl: logoUrl.trim(),
      deliveryAvailable,
      featured,
      displayOrder: Math.max(0, Math.min(999, Math.trunc(Number(displayOrder) || 0))),
      status,
    };

    const result = await saveCommercialGuideItem(payload);
    setSaving(false);
    if (result.ok) {
      setFeedback({ type: 'success', text: result.message });
      setModalOpen(false);
    } else {
      setFeedback({ type: 'error', text: result.message });
    }
  };

  const handleToggleStatus = (item: CommercialGuideItem) =>
    setItemStatus(item, item.status === 'active' ? 'inactive' : 'active');

  const setItemStatus = async (item: CommercialGuideItem, nextStatus: CommercialGuideStatus) => {
    if (!canManage) return;
    const result = await saveCommercialGuideItem({
      businessId: item.businessId,
      tenantId: item.tenantId,
      section: item.section,
      listingType: item.listingType,
      name: item.name,
      category: item.category,
      description: item.description,
      address: item.address || '',
      openingHours: item.openingHours || '',
      phone: item.phone || '',
      whatsapp: item.whatsapp || '',
      instagram: item.instagram || '',
      websiteUrl: item.websiteUrl || '',
      logoUrl: item.logoUrl || '',
      deliveryAvailable: item.deliveryAvailable,
      featured: item.featured,
      displayOrder: item.displayOrder,
      status: nextStatus,
    });
    setFeedback({
      type: result.ok ? 'success' : 'error',
      text: result.ok
        ? nextStatus === 'active' && item.status === 'pending'
          ? `"${item.name}" aprovado e publicado no Guia.`
          : `"${item.name}" marcado como ${COMMERCIAL_GUIDE_STATUS_LABELS[nextStatus]}.`
        : result.message,
    });
  };

  const handleConfirmDelete = async (item: CommercialGuideItem) => {
    const result = await removeCommercialGuideItem(item.businessId, item.isDemoData);
    setPendingDeleteId(null);
    setFeedback({
      type: result.ok ? 'success' : 'error',
      text: result.message,
    });
  };

  return (
    <div className="space-y-6">
      {/* Cabeçalho Institucional */}
      <div className="rounded-3xl bg-[#0B3B5A] text-[#F1F6F6] p-6 sm:p-7 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-2 max-w-2xl">
          <div className="inline-flex items-center gap-2 text-xs font-semibold text-[#8BC34A] uppercase tracking-wider">
            <Store className="w-4 h-4" />
            <span>Guia Comercial Externo</span>
          </div>
          <h2 className="font-editorial text-2xl sm:text-3xl font-semibold">
            Curadoria de Comércios & Serviços do Entorno
          </h2>
          <p className="text-xs sm:text-sm text-[#F1F6F6]/80 leading-relaxed">
            Cadastre farmácias, mercados, clínicas, serviços residenciais e comércios externos que
            atendem a Chácara das Nascentes. Este diretório é independente de{' '}
            <strong>Nossos Patrocinadores</strong> e do <strong>Clube de Benefícios</strong>, e não
            funciona como classificados entre moradores.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => void handleSync()}
            disabled={syncing}
            className="px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-[#F1F6F6] inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-4 h-4 ${syncing ? 'animate-spin' : ''}`} />
            <span>Atualizar lista</span>
          </button>
          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2.5 rounded-xl bg-[#8BC34A] hover:bg-[#9DD05E] text-[#0B3B5A] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Novo Comércio / Serviço</span>
            </button>
          )}
        </div>
      </div>

      {/* Aviso RBAC se perfil sem permissão */}
      {!canManage && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 flex items-start gap-3">
          <Lock className="w-5 h-5 text-amber-800 shrink-0 mt-0.5" />
          <div>
            <div className="font-semibold">Acesso somente leitura</div>
            <p className="mt-0.5">
              O perfil <strong>{ROLE_LABELS[activeRole]}</strong> pode consultar o Guia Comercial,
              mas apenas o <strong>Gestor geral</strong> pode cadastrar, editar ou desativar
              estabelecimentos.
            </p>
          </div>
        </div>
      )}

      {/* Feedback de ação */}
      {feedback && (
        <div
          className={`rounded-2xl p-4 text-xs flex items-center justify-between gap-3 border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          <div className="flex items-center gap-2.5">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-current/70 hover:text-current cursor-pointer"
            aria-label="Fechar aviso"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 space-y-1">
          <div className="text-xs text-[#16232D]/65">Ativos no Guia</div>
          <div className="font-mono text-2xl font-semibold text-[#0B3B5A] tabular-nums">
            {activeItemsCount}
          </div>
          <div className="text-[11px] text-[#2F7D24]">Visíveis para moradores</div>
        </div>
        <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 space-y-1">
          <div className="text-xs text-[#16232D]/65">Entrega / Atendimento no Bairro</div>
          <div className="font-mono text-2xl font-semibold text-[#0B3B5A] tabular-nums">
            {deliveryCount}
          </div>
          <div className="text-[11px] text-[#2F7D24]">Delivery ou domicílio</div>
        </div>
        <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 space-y-1">
          <div className="text-xs text-[#16232D]/65">Categorias Ativas</div>
          <div className="font-mono text-2xl font-semibold text-[#0B3B5A] tabular-nums">
            {categoriesCoveredCount}
          </div>
          <div className="text-[11px] text-[#16232D]/60">
            de {COMMERCIAL_GUIDE_CATEGORIES.length} segmentos padrão
          </div>
        </div>
        <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 space-y-1">
          <div className="text-xs text-[#16232D]/65">Inativos / Pausados</div>
          <div className="font-mono text-2xl font-semibold text-amber-800 tabular-nums">
            {inactiveItemsCount}
          </div>
          <div className="text-[11px] text-[#16232D]/60">Ocultos no app do morador</div>
        </div>
      </div>

      {/* Fila de aprovação (cadastros enviados por moradores) */}
      {canManage && pendingItems.length > 0 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
            <AlertCircle className="w-4 h-4" />
            <span>
              {pendingItems.length === 1
                ? '1 cadastro aguardando aprovação'
                : `${pendingItems.length} cadastros aguardando aprovação`}
            </span>
          </div>
          <ul className="space-y-2">
            {pendingItems.map((item) => (
              <li
                key={item.businessId}
                className="rounded-xl bg-white border border-amber-200/80 p-3 flex flex-col sm:flex-row sm:items-center gap-3"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {item.logoUrl ? (
                    <img
                      src={item.logoUrl}
                      alt=""
                      className="w-12 h-12 object-contain rounded-lg border border-[#0B3B5A]/10 bg-white shrink-0"
                    />
                  ) : (
                    <div className="w-12 h-12 rounded-lg bg-[#0B3B5A] text-[#8BC34A] text-sm font-semibold flex items-center justify-center shrink-0">
                      {item.name.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0B3B5A] truncate">{item.name}</div>
                    <div className="text-[11px] text-[#16232D]/70">
                      {COMMERCIAL_GUIDE_SECTION_LABELS[item.section]} · {item.category}
                    </div>
                    <div className="text-[11px] text-[#16232D]/60 line-clamp-2">{item.description}</div>
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void setItemStatus(item, 'active')}
                    className="min-h-[40px] px-3.5 rounded-lg bg-[#2F7D24] hover:bg-[#256619] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Aprovar
                  </button>
                  <button
                    type="button"
                    onClick={() => openEditModal(item)}
                    className="min-h-[40px] px-3.5 rounded-lg bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5" /> Ver / editar
                  </button>
                  <button
                    type="button"
                    onClick={() => void setItemStatus(item, 'rejected')}
                    className="min-h-[40px] px-3.5 rounded-lg bg-red-50 text-red-700 border border-red-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" /> Recusar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Filtros e Busca */}
      <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#0B3B5A]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar por nome, categoria, serviço ou endereço..."
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#0B3B5A]/15 bg-[#F1F6F6]/60 text-xs text-[#16232D] focus:outline-none focus:border-[#0B3B5A]"
          />
        </div>
        <select
          value={sectionFilter}
          onChange={(e) => setSectionFilter(e.target.value as 'all' | CommercialGuideSection)}
          className="px-3.5 py-2.5 rounded-xl border border-[#0B3B5A]/15 bg-[#F1F6F6]/60 text-xs font-medium text-[#0B3B5A]"
          aria-label="Filtrar por seção do guia"
        >
          <option value="all">Do Chácara + De Fora</option>
          <option value="chacara">{COMMERCIAL_GUIDE_SECTION_LABELS.chacara}</option>
          <option value="externo">{COMMERCIAL_GUIDE_SECTION_LABELS.externo}</option>
        </select>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3.5 py-2.5 rounded-xl border border-[#0B3B5A]/15 bg-[#F1F6F6]/60 text-xs font-medium text-[#0B3B5A]"
        >
          <option value="all">Todas as categorias ({adminCommercialGuideItems.length})</option>
          {availableCategories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <div className="inline-flex flex-wrap rounded-xl bg-[#F1F6F6] p-1 border border-[#0B3B5A]/10">
          {(
            [
              { id: 'all', label: 'Todos' },
              { id: 'pending', label: `Aguardando (${pendingItems.length})` },
              { id: 'active', label: 'Ativos' },
              { id: 'inactive', label: 'Inativos' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusFilter(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                statusFilter === tab.id
                  ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                  : 'text-[#0B3B5A]/70 hover:text-[#0B3B5A]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Lista de Estabelecimentos */}
      {filteredItems.length === 0 ? (
        <div className="rounded-2xl bg-white border border-dashed border-[#0B3B5A]/20 p-10 text-center space-y-2">
          <Store className="w-8 h-8 text-[#0B3B5A]/35 mx-auto" />
          <div className="font-editorial text-lg font-semibold text-[#0B3B5A]">
            Nenhum comércio ou serviço encontrado
          </div>
          <p className="text-xs text-[#16232D]/65 max-w-md mx-auto">
            Ajuste os filtros de busca ou clique em &quot;Novo Comércio / Serviço&quot; para incluir
            um estabelecimento no Guia Comercial Externo.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          {filteredItems.map((item) => {
            const waHref = normalizeWhatsappHref(item.whatsapp);
            const igHref = normalizeInstagramHref(item.instagram);
            const webHref = normalizeWebsiteHref(item.websiteUrl);
            const isConfirmingDelete = pendingDeleteId === item.businessId;

            return (
              <div
                key={item.businessId}
                className={`rounded-2xl bg-white border p-5 flex flex-col justify-between gap-4 transition-all ${
                  item.status === 'active'
                    ? 'border-[#0B3B5A]/12 shadow-sm'
                    : 'border-[#0B3B5A]/10 opacity-75 bg-[#F1F6F6]/40'
                }`}
              >
                <div className="space-y-3">
                  <div className="flex items-start gap-3.5">
                    {item.logoUrl ? (
                      <div className="w-16 h-16 rounded-2xl border border-[#0B3B5A]/10 bg-[#F1F6F6]/60 p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                        <img
                          src={item.logoUrl}
                          alt={item.name}
                          className="w-full h-full object-contain rounded-xl"
                        />
                      </div>
                    ) : (
                      <div className="w-16 h-16 rounded-2xl bg-[#0B3B5A] text-[#8BC34A] font-editorial text-xl font-semibold flex items-center justify-center shrink-0">
                        {item.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-[#0B3B5A] text-[11px] font-semibold text-[#F1F6F6]">
                          {COMMERCIAL_GUIDE_SECTION_LABELS[item.section]} ·{' '}
                          {COMMERCIAL_GUIDE_LISTING_TYPE_LABELS[item.listingType]}
                        </span>
                        <span className="px-2 py-0.5 rounded-md bg-[#F1F6F6] border border-[#0B3B5A]/10 text-[11px] font-semibold text-[#0B3B5A]">
                          {item.category}
                        </span>
                        {item.featured && (
                          <span className="px-2 py-0.5 rounded-md bg-[#8BC34A]/25 text-[11px] font-semibold text-[#0B3B5A] inline-flex items-center gap-1">
                            <Sparkles className="w-3 h-3 text-[#1B7F8C]" />
                            Destaque
                          </span>
                        )}
                        {item.deliveryAvailable && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800 inline-flex items-center gap-1">
                            <Truck className="w-3 h-3" />
                            Atende no bairro
                          </span>
                        )}
                        <span
                          className={`px-2 py-0.5 rounded-md text-[11px] font-semibold ${
                            item.status === 'active'
                              ? 'bg-[#0B3B5A]/10 text-[#0B3B5A]'
                              : 'bg-amber-100 text-amber-900'
                          }`}
                        >
                          {COMMERCIAL_GUIDE_STATUS_LABELS[item.status]}
                        </span>
                        {item.isDemoData && (
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-[10px] font-mono text-slate-600">
                            DEMO
                          </span>
                        )}
                      </div>

                      <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A] leading-snug">
                        {item.name}
                      </h3>
                      <p className="text-xs text-[#16232D]/75 leading-relaxed line-clamp-2">
                        {item.description}
                      </p>
                    </div>
                  </div>

                  {/* Metadados de endereço, horário e canais */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-[11px] text-[#16232D]/75">
                    {item.address && (
                      <div className="flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#2F7D24] shrink-0 mt-0.5" />
                        <span>{item.address}</span>
                      </div>
                    )}
                    {item.openingHours && (
                      <div className="flex items-start gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#2F7D24] shrink-0 mt-0.5" />
                        <span>{item.openingHours}</span>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-[11px] font-semibold inline-flex items-center gap-1 hover:bg-emerald-100"
                      >
                        <MessageCircle className="w-3 h-3" />
                        <span>{item.whatsapp}</span>
                      </a>
                    )}
                    {item.phone && (
                      <span className="px-2.5 py-1 rounded-lg bg-[#F1F6F6] text-[#0B3B5A] text-[11px] font-medium inline-flex items-center gap-1">
                        <Phone className="w-3 h-3 text-[#2F7D24]" />
                        <span>{item.phone}</span>
                      </span>
                    )}
                    {igHref && (
                      <a
                        href={igHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-[#F1F6F6] text-[#0B3B5A] text-[11px] font-medium inline-flex items-center gap-1 hover:bg-[#E1ECEC]"
                      >
                        <Instagram className="w-3 h-3 text-[#2F7D24]" />
                        <span>{item.instagram}</span>
                      </a>
                    )}
                    {webHref && (
                      <a
                        href={webHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1 rounded-lg bg-[#F1F6F6] text-[#0B3B5A] text-[11px] font-medium inline-flex items-center gap-1 hover:bg-[#E1ECEC]"
                      >
                        <Globe className="w-3 h-3 text-[#2F7D24]" />
                        <span>Site</span>
                        <ExternalLink className="w-2.5 h-2.5" />
                      </a>
                    )}
                  </div>
                </div>

                {/* Rodapé de ações administrativas */}
                <div className="pt-3 border-t border-[#0B3B5A]/10 flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[11px] text-[#16232D]/55">
                    Ordem #{item.displayOrder}
                  </span>

                  {canManage && (
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleStatus(item)}
                        className="px-3 py-1.5 rounded-lg border border-[#0B3B5A]/15 bg-[#F1F6F6]/70 hover:bg-[#F1F6F6] text-[11px] font-semibold text-[#0B3B5A] cursor-pointer"
                      >
                        {item.status === 'active'
                          ? 'Inativar'
                          : item.status === 'pending'
                            ? 'Aprovar'
                            : 'Ativar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="px-3 py-1.5 rounded-lg bg-[#0B3B5A] hover:bg-[#134E73] text-[#F1F6F6] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Editar</span>
                      </button>
                      {isConfirmingDelete ? (
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => void handleConfirmDelete(item)}
                            className="px-2.5 py-1.5 rounded-lg bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                          >
                            Confirmar exclusão
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteId(null)}
                            className="px-2 py-1.5 rounded-lg border border-[#0B3B5A]/15 text-[11px] text-[#16232D] cursor-pointer"
                          >
                            Cancelar
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPendingDeleteId(item.businessId)}
                          className="p-1.5 rounded-lg border border-red-200 text-red-700 hover:bg-red-50 cursor-pointer"
                          aria-label={`Excluir ${item.name}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Cadastro / Edição */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
          <div className="w-full max-w-2xl rounded-3xl bg-white border border-[#0B3B5A]/15 shadow-2xl overflow-hidden my-6">
            <div className="bg-[#0B3B5A] text-[#F1F6F6] px-6 py-4 flex items-center justify-between">
              <div>
                <div className="text-[11px] font-semibold text-[#8BC34A] uppercase tracking-wider">
                  Guia Comercial Externo
                </div>
                <h3 className="font-editorial text-xl font-semibold">
                  {editingItem ? 'Editar Comércio / Serviço' : 'Cadastrar Comércio / Serviço'}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
                aria-label="Fechar formulário"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => void handleSubmit(e)}
              className="p-6 space-y-4 max-h-[80vh] overflow-y-auto"
            >
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                    Nome do Comércio ou Serviço *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={120}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ex: Farmácia Nascentes"
                    className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-xs text-[#16232D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                    Seção do guia *
                  </label>
                  <select
                    value={section}
                    onChange={(e) => setSection(e.target.value as CommercialGuideSection)}
                    className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-xs text-[#16232D]"
                  >
                    <option value="chacara">Do Chácara (de moradores)</option>
                    <option value="externo">De Fora (fora do bairro)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                    Tipo de cadastro *
                  </label>
                  <select
                    value={listingType}
                    onChange={(e) => setListingType(e.target.value as CommercialGuideListingType)}
                    className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-xs text-[#16232D]"
                  >
                    <option value="empresa">Empresa</option>
                    <option value="prestador">Prestador de serviço</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                    Categoria *
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-xs text-[#16232D]"
                  >
                    {COMMERCIAL_GUIDE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                  Descrição dos Produtos ou Serviços *
                </label>
                <textarea
                  required
                  minLength={5}
                  maxLength={800}
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Descreva os principais serviços, diferenciais e especialidades..."
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-xs text-[#16232D]"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                    Endereço / Referência Próxima
                  </label>
                  <input
                    type="text"
                    maxLength={240}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder="Ex: Av. das Palmeiras, 412 — a 4 min da portaria"
                    className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-xs text-[#16232D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                    Horário de Funcionamento
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={openingHours}
                    onChange={(e) => setOpeningHours(e.target.value)}
                    placeholder="Ex: Seg a Sáb · 08h às 20h"
                    className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-xs text-[#16232D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                    WhatsApp
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={whatsapp}
                    onChange={(e) => setWhatsapp(e.target.value)}
                    placeholder="(51) 99999-0000"
                    className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-xs text-[#16232D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                    Telefone Fixo / Comercial
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="(51) 3344-0000"
                    className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-xs text-[#16232D]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                    Instagram
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={instagram}
                    onChange={(e) => setInstagram(e.target.value)}
                    placeholder="@estabelecimento"
                    className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-xs text-[#16232D]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#0B3B5A] mb-1">
                    Site (URL)
                  </label>
                  <input
                    type="text"
                    maxLength={300}
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-xs text-[#16232D]"
                  />
                </div>
              </div>

              {/* Logotipo ou Foto */}
              <div className="rounded-2xl bg-[#F1F6F6]/60 border border-[#0B3B5A]/10 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-semibold text-[#0B3B5A]">
                    Logotipo ou Foto (opcional)
                  </label>
                  <label className="px-3 py-1.5 rounded-lg bg-white border border-[#0B3B5A]/15 text-[11px] font-semibold text-[#0B3B5A] hover:bg-[#F1F6F6] inline-flex items-center gap-1.5 cursor-pointer">
                    <Upload className="w-3.5 h-3.5 text-[#2F7D24]" />
                    <span>{uploadingImage ? 'Comprimindo...' : 'Enviar arquivo'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={(e) => void handleImageUpload(e)}
                      className="hidden"
                    />
                  </label>
                </div>
                <ImageUploadSpecBadge specKey="commercialGuideLogo" />
                <input
                  type="text"
                  value={logoUrl}
                  onChange={(e) => setLogoUrl(e.target.value)}
                  placeholder="Cole uma URL https:// ou envie um arquivo PNG/JPG acima"
                  className="w-full rounded-xl border border-[#0B3B5A]/20 bg-white px-3.5 py-2 text-xs text-[#16232D]"
                />
                {logoUrl && (
                  <div className="flex items-center gap-3 pt-1">
                    <img
                      src={logoUrl}
                      alt="Prévia"
                      className="w-14 h-14 rounded-xl object-contain bg-white border border-[#0B3B5A]/10 p-1"
                    />
                    <button
                      type="button"
                      onClick={() => setLogoUrl('')}
                      className="text-[11px] font-semibold text-red-700 hover:underline cursor-pointer"
                    >
                      Remover imagem
                    </button>
                  </div>
                )}
              </div>

              {/* Opções de exibição e status */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-center">
                <label className="flex items-center gap-2.5 rounded-xl border border-[#0B3B5A]/15 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-xs text-[#0B3B5A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={deliveryAvailable}
                    onChange={(e) => setDeliveryAvailable(e.target.checked)}
                    className="accent-[#0B3B5A]"
                  />
                  <span className="font-medium">Atende no bairro / Delivery</span>
                </label>

                <label className="flex items-center gap-2.5 rounded-xl border border-[#0B3B5A]/15 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-xs text-[#0B3B5A] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={featured}
                    onChange={(e) => setFeatured(e.target.checked)}
                    className="accent-[#0B3B5A]"
                  />
                  <span className="font-medium">Destaque editorial</span>
                </label>

                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0B3B5A] mb-1">
                      Ordem
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={999}
                      value={displayOrder}
                      onChange={(e) => setDisplayOrder(Number(e.target.value))}
                      className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3 py-2 text-xs text-[#16232D]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-[#0B3B5A] mb-1">
                      Status
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as CommercialGuideStatus)}
                      className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-2.5 py-2 text-xs text-[#16232D]"
                    >
                      <option value="active">Ativo</option>
                      <option value="inactive">Inativo</option>
                      <option value="pending">Aguardando aprovação</option>
                      <option value="rejected">Não aprovado</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="pt-3 border-t border-[#0B3B5A]/10 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2.5 rounded-xl border border-[#0B3B5A]/15 text-xs font-semibold text-[#0B3B5A] hover:bg-[#F1F6F6] cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-5 py-2.5 rounded-xl bg-[#0B3B5A] hover:bg-[#134E73] text-[#F1F6F6] text-xs font-semibold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-4 h-4 text-[#8BC34A]" />
                  <span>{saving ? 'Salvando...' : 'Salvar no Guia Comercial'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
