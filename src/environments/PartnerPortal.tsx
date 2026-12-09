/**
 * CHÁCARA CONECTA — AMBIENTE D: PORTAL DOS PARCEIROS E PATROCINADORES (CICLOS C06 + C07)
 * Desenvolvido por MODTRAX | Versão 0.1.0
 *
 * Autoatendimento operacional para parceiros gastronômicos (Atendendo Hoje, horários,
 * declaração obrigatória de alergênicos Seção 10 e subcoleção `/menuItems`) e
 * painel de transparência, preservação de marcas e campanhas (`/campaigns`) para
 * patrocinadores (Seção 14).
 */

import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowLeft,
  Award,
  BarChart3,
  BookOpen,
  Calendar,
  CheckCircle2,
  Clock,
  Eye,
  Gift,
  Globe,
  Instagram,
  Leaf,
  Lock,
  Megaphone,
  Phone,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  Utensils,
} from 'lucide-react';
import { DemoDataNotice, ModtraxFooter, ResilientImage } from '../components/ui/DesignSystem';
import {
  canManageGastronomy,
  canManageSponsors,
  FoodMenuItem,
  FoodPartner,
  ROLE_LABELS,
  SPONSOR_CAMPAIGN_PLACEMENT_LABELS,
  SPONSOR_CAMPAIGN_STATUS_LABELS,
  SPONSOR_STATUS_LABELS,
  SPONSOR_TIER_LABELS,
  Sponsor,
  SponsorCampaign,
  SponsorCampaignPlacement,
} from '../domain/models';
import { useTenant } from '../context/TenantContext';

function getSponsorInitials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return 'CC';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export const PartnerPortal: React.FC = () => {
  const {
    activeTenant,
    activeRole,
    firebaseUser,
    events,
    adminFoodPartners,
    adminSponsors,
    saveFoodPartner,
    menuItemsByPartnerId,
    loadPartnerMenuItems,
    saveFoodMenuItem,
    removeFoodMenuItem,
    campaignsBySponsorId,
    loadSponsorCampaigns,
    saveSponsorCampaign,
    removeSponsorCampaign,
  } = useTenant();

  const [selectedTab, setSelectedTab] = useState<'gastronomy' | 'sponsors'>('gastronomy');
  const [selectedPartnerId, setSelectedPartnerId] = useState<string>(
    () => adminFoodPartners[0]?.partnerId || '',
  );
  const [selectedSponsorId, setSelectedSponsorId] = useState<string>(
    () => adminSponsors[0]?.sponsorId || '',
  );

  // Estado de edição rápida do estabelecimento selecionado
  const [servingTodayInput, setServingTodayInput] = useState(true);
  const [hoursInput, setHoursInput] = useState('');
  const [scheduleInput, setScheduleInput] = useState('');
  const [disclaimerInput, setDisclaimerInput] = useState('');
  const [savingPartner, setSavingPartner] = useState(false);

  // Estado do formulário de novo item no cardápio (/menuItems)
  const [itemName, setItemName] = useState('');
  const [itemCategory, setItemCategory] = useState('Prato Principal');
  const [itemPrice, setItemPrice] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [itemAllergenNote, setItemAllergenNote] = useState('');
  const [itemVegetarian, setItemVegetarian] = useState(false);
  const [itemVegan, setItemVegan] = useState(false);
  const [savingItem, setSavingItem] = useState(false);

  // Estado de campanhas do patrocinador selecionado (/campaigns — Ciclo C07)
  const [campTitle, setCampTitle] = useState('');
  const [campHeadline, setCampHeadline] = useState('');
  const [campDetails, setCampDetails] = useState('');
  const [campPlacement, setCampPlacement] = useState<SponsorCampaignPlacement>('benefits_club');
  const [campValidUntil, setCampValidUntil] = useState('2027-06-30');
  const [savingCampaign, setSavingCampaign] = useState(false);
  const [sponsorFeedback, setSponsorFeedback] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);

  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(
    null,
  );

  const selectedPartner: FoodPartner | undefined =
    adminFoodPartners.find((p) => p.partnerId === selectedPartnerId) || adminFoodPartners[0];

  const selectedSponsor: Sponsor | undefined =
    adminSponsors.find((s) => s.sponsorId === selectedSponsorId) || adminSponsors[0];

  const canEditSelected = Boolean(
    selectedPartner &&
      (canManageGastronomy(activeRole) ||
        (firebaseUser && selectedPartner.ownerId === firebaseUser.uid)),
  );

  const canEditSponsorCampaigns = canManageSponsors(activeRole);

  useEffect(() => {
    if (selectedPartner) {
      setSelectedPartnerId(selectedPartner.partnerId);
      setServingTodayInput(selectedPartner.servingToday);
      setHoursInput(selectedPartner.hours);
      setScheduleInput(selectedPartner.scheduleSummary);
      setDisclaimerInput(selectedPartner.allergenDisclaimer);
      void loadPartnerMenuItems(selectedPartner.partnerId, selectedPartner.isDemoData);
    }
  }, [loadPartnerMenuItems, selectedPartner]);

  useEffect(() => {
    if (selectedSponsor) {
      setSelectedSponsorId(selectedSponsor.sponsorId);
      setCampValidUntil(selectedSponsor.validUntil || '2027-06-30');
      void loadSponsorCampaigns(selectedSponsor.sponsorId, selectedSponsor.isDemoData);
    }
  }, [loadSponsorCampaigns, selectedSponsor]);

  const handleSavePartnerOperation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPartner) return;
    setSavingPartner(true);
    setFeedback(null);
    try {
      const res = await saveFoodPartner({
        tenantId: activeTenant.tenantId,
        partnerId: selectedPartner.partnerId,
        name: selectedPartner.name,
        category: selectedPartner.category,
        description: selectedPartner.description,
        coverImage: selectedPartner.coverImage,
        servingToday: servingTodayInput,
        scheduleSummary: scheduleInput,
        hours: hoursInput,
        whatsapp: selectedPartner.whatsapp,
        instagram: selectedPartner.instagram,
        hasVegetarian: selectedPartner.dietaryFlags.hasVegetarian,
        hasVegan: selectedPartner.dietaryFlags.hasVegan,
        glutenInfo: selectedPartner.dietaryFlags.glutenInfo,
        lactoseInfo: selectedPartner.dietaryFlags.lactoseInfo,
        allergenDisclaimer: disclaimerInput,
        eventIds: selectedPartner.eventIds,
        status: selectedPartner.status,
      });
      setFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
    } finally {
      setSavingPartner(false);
    }
  };

  const handleAddMenuItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPartner) return;
    setSavingItem(true);
    setFeedback(null);
    try {
      const res = await saveFoodMenuItem(
        {
          tenantId: activeTenant.tenantId,
          partnerId: selectedPartner.partnerId,
          itemId: `item-${Date.now()}`,
          name: itemName,
          category: itemCategory,
          description: itemDescription,
          priceLabel: itemPrice,
          isVegetarian: itemVegetarian,
          isVegan: itemVegan,
          allergenNote: itemAllergenNote,
          available: true,
        },
        !selectedPartner.isDemoData,
      );
      setFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) {
        setItemName('');
        setItemPrice('');
        setItemDescription('');
        setItemAllergenNote('');
        setItemVegetarian(false);
        setItemVegan(false);
      }
    } finally {
      setSavingItem(false);
    }
  };

  const handleToggleItemAvailability = async (item: FoodMenuItem) => {
    if (!selectedPartner) return;
    setFeedback(null);
    const res = await saveFoodMenuItem(
      {
        tenantId: activeTenant.tenantId,
        partnerId: selectedPartner.partnerId,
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
      !selectedPartner.isDemoData,
    );
    setFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
  };

  const handleDeleteItem = async (item: FoodMenuItem) => {
    if (!selectedPartner) return;
    setFeedback(null);
    const res = await removeFoodMenuItem(selectedPartner.partnerId, item.itemId, item.isDemoData);
    setFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
  };

  const handleAddSponsorCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSponsor) return;
    setSavingCampaign(true);
    setSponsorFeedback(null);
    try {
      const res = await saveSponsorCampaign(
        {
          tenantId: activeTenant.tenantId,
          sponsorId: selectedSponsor.sponsorId,
          campaignId: `camp-${Date.now()}`,
          title: campTitle,
          benefitHeadline: campHeadline,
          benefitDetails: campDetails,
          validFrom: new Date().toISOString().slice(0, 10),
          validUntil: campValidUntil,
          placement: campPlacement,
          impressionsCount: 0,
          appClicksCount: 0,
          status: 'active',
        },
        !selectedSponsor.isDemoData,
      );
      setSponsorFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
      if (res.ok) {
        setCampTitle('');
        setCampHeadline('');
        setCampDetails('');
      }
    } finally {
      setSavingCampaign(false);
    }
  };

  const handleToggleSponsorCampaign = async (camp: SponsorCampaign) => {
    if (!selectedSponsor) return;
    setSponsorFeedback(null);
    const res = await saveSponsorCampaign(
      {
        tenantId: activeTenant.tenantId,
        sponsorId: selectedSponsor.sponsorId,
        campaignId: camp.campaignId,
        title: camp.title,
        benefitHeadline: camp.benefitHeadline,
        benefitDetails: camp.benefitDetails || '',
        validFrom: camp.validFrom || '',
        validUntil: camp.validUntil || '',
        placement: camp.placement,
        impressionsCount: camp.impressionsCount,
        appClicksCount: camp.appClicksCount,
        status: camp.status === 'active' ? 'paused' : 'active',
      },
      !selectedSponsor.isDemoData,
    );
    setSponsorFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
  };

  const handleRemoveSponsorCampaign = async (camp: SponsorCampaign) => {
    if (!selectedSponsor) return;
    setSponsorFeedback(null);
    const res = await removeSponsorCampaign(
      selectedSponsor.sponsorId,
      camp.campaignId,
      camp.isDemoData,
    );
    setSponsorFeedback({ type: res.ok ? 'success' : 'error', message: res.message });
  };

  const partnerMenuItems = selectedPartner
    ? menuItemsByPartnerId[selectedPartner.partnerId] || []
    : [];

  const sponsorCampaigns = selectedSponsor
    ? campaignsBySponsorId[selectedSponsor.sponsorId] || []
    : [];

  const linkedSponsorEvents = selectedSponsor
    ? events.filter((evt) => (selectedSponsor.eventIds || []).includes(evt.eventId))
    : [];

  return (
    <div className="min-h-screen flex flex-col bg-[#F5F2E9] text-[#242424]">
      <header className="sticky top-0 z-30 h-16 bg-[#143D30] text-[#F5F2E9] border-b border-white/10 px-6 flex items-center justify-between gap-8">
        <div className="font-editorial text-lg font-semibold text-white whitespace-nowrap shrink-0">
          Portal dos Parceiros · {activeTenant.name}
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/"
            className="px-3.5 py-2 rounded-xl bg-[#C8AD77] text-[#143D30] text-xs font-semibold hover:bg-[#d4bc89] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Voltar ao App dos Moradores</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 space-y-8">
        <DemoDataNotice tenantName={activeTenant.name} />

        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#143D30]">
              Ambiente de Estabelecimentos Gastronômicos & Patrocinadores
            </h1>
            <p className="text-sm text-[#242424]/75 mt-1">
              Gestão de cardápios em tempo real (<code className="font-mono">/menuItems</code>), declaração obrigatória de alergênicos (Seção 10) e métricas transparentes de exposição (Seção 14).
            </p>
          </div>

          <div className="flex items-center gap-1.5 bg-white p-1.5 rounded-xl border border-[#143D30]/10">
            <button
              type="button"
              onClick={() => setSelectedTab('gastronomy')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                selectedTab === 'gastronomy'
                  ? 'bg-[#143D30] text-[#F5F2E9]'
                  : 'text-[#242424]/75 hover:text-[#143D30]'
              }`}
            >
              Parceiros Gastronômicos ({adminFoodPartners.length})
            </button>
            <button
              type="button"
              onClick={() => setSelectedTab('sponsors')}
              className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                selectedTab === 'sponsors'
                  ? 'bg-[#143D30] text-[#F5F2E9]'
                  : 'text-[#242424]/75 hover:text-[#143D30]'
              }`}
            >
              Patrocinadores Oficiais ({adminSponsors.length})
            </button>
          </div>
        </div>

        {selectedTab === 'gastronomy' ? (
          <div className="space-y-6">
            <div className="rounded-2xl bg-white border border-[#143D30]/15 p-5 flex items-start gap-3 text-xs text-[#242424]/80">
              <ShieldAlert className="w-5 h-5 text-[#39775B] shrink-0 mt-0.5" />
              <div>
                <strong className="text-[#143D30] block mb-0.5">
                  Diretriz de Segurança Alimentar (Seção 10):
                </strong>
                As informações sobre ingredientes, glúten, lactose, opções veganas e alergênicos são de responsabilidade declaratória de cada estabelecimento. O sistema nunca infere automaticamente que um alimento é seguro para alérgicos.
              </div>
            </div>

            {/* Seletor visual de estabelecimentos */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {adminFoodPartners.map((fp) => {
                const isSelected = selectedPartner?.partnerId === fp.partnerId;
                const count =
                  menuItemsByPartnerId[fp.partnerId]?.length ?? fp.featuredItems.length;
                return (
                  <button
                    key={fp.partnerId}
                    type="button"
                    onClick={() => {
                      setSelectedPartnerId(fp.partnerId);
                      setFeedback(null);
                    }}
                    className={`text-left rounded-3xl bg-white border overflow-hidden flex flex-col justify-between transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[#143D30] ring-2 ring-[#143D30]/15'
                        : 'border-[#143D30]/10 hover:border-[#39775B]'
                    }`}
                  >
                    <div>
                      <div className="h-40 relative">
                        <ResilientImage
                          src={fp.coverImage}
                          alt={fp.name}
                          className="w-full h-full object-cover"
                        />
                        <div className="absolute top-3 right-3 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-[#143D30]/90 text-[#F5F2E9]">
                          {fp.servingToday ? 'Atendendo Hoje' : 'Agendado'}
                        </div>
                      </div>
                      <div className="p-5 space-y-2">
                        <div className="flex items-center gap-2 text-xs text-[#39775B] font-medium">
                          <Utensils className="w-3.5 h-3.5" />
                          <span>{fp.categoryLabel}</span>
                        </div>
                        <h2 className="font-editorial text-lg font-semibold text-[#143D30]">
                          {fp.name}
                        </h2>
                        <p className="text-xs text-[#242424]/75">{fp.hours}</p>
                      </div>
                    </div>
                    <div className="px-5 pb-4 pt-2 border-t border-[#143D30]/10 flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1 text-[#39775B] font-semibold">
                        <BookOpen className="w-3.5 h-3.5" />
                        <span>{count} item(ns) no cardápio</span>
                      </span>
                      <span className="font-mono text-[11px] text-[#242424]/60">
                        {isSelected ? 'Selecionado' : 'Gerenciar →'}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Painel de Autoatendimento do Estabelecimento Selecionado */}
            {selectedPartner && (
              <div className="rounded-3xl bg-white border border-[#143D30]/15 p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#143D30]/10 pb-4">
                  <div>
                    <div className="text-xs font-semibold text-[#39775B]">
                      Gestão Operacional do Parceiro (Ciclo C06) ·{' '}
                      {selectedPartner.isDemoData ? 'Sessão Demonstrativa' : 'Cloud Firestore'}
                    </div>
                    <h2 className="font-editorial text-2xl font-semibold text-[#143D30]">
                      {selectedPartner.name}
                    </h2>
                  </div>
                  <div className="text-xs text-[#242424]/70">
                    Perfil ativo: <strong className="text-[#143D30]">{ROLE_LABELS[activeRole]}</strong>
                  </div>
                </div>

                {!canEditSelected && (
                  <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-950 flex items-start gap-2.5">
                    <Lock className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                    <span>
                      Somente o perfil <strong>Gestor agenda trucks</strong> ou <strong>Gestor geral</strong> pode gravar alterações de food trucks e cardápios. As regras do Cloud Firestore validam esta restrição no servidor.
                    </span>
                  </div>
                )}

                {feedback && (
                  <div
                    className={`rounded-2xl p-4 text-xs flex items-start gap-2 border ${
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

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Coluna 1: Operação Hoje & Alergênicos */}
                  <form
                    onSubmit={handleSavePartnerOperation}
                    className="lg:col-span-5 rounded-2xl bg-[#F5F2E9] p-5 space-y-4 text-xs"
                  >
                    <div className="font-semibold text-sm text-[#143D30] flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[#39775B]" />
                      <span>Status de Atendimento & Declaração</span>
                    </div>

                    <label className="flex items-center justify-between rounded-xl bg-white border border-[#143D30]/15 p-3 cursor-pointer">
                      <span className="font-semibold text-[#143D30]">
                        Atendendo Hoje no Bairro
                      </span>
                      <input
                        type="checkbox"
                        disabled={!canEditSelected}
                        checked={servingTodayInput}
                        onChange={(e) => setServingTodayInput(e.target.checked)}
                        className="accent-[#143D30] w-4 h-4"
                      />
                    </label>

                    <div>
                      <label className="block font-semibold text-[#143D30] mb-1">
                        Horário de Funcionamento
                      </label>
                      <input
                        type="text"
                        disabled={!canEditSelected}
                        maxLength={120}
                        value={hoursInput}
                        onChange={(e) => setHoursInput(e.target.value)}
                        className="w-full rounded-xl border border-[#143D30]/15 bg-white px-3 py-2 text-[#242424] disabled:opacity-60"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-[#143D30] mb-1">
                        Resumo da Agenda Semanal
                      </label>
                      <input
                        type="text"
                        disabled={!canEditSelected}
                        maxLength={160}
                        value={scheduleInput}
                        onChange={(e) => setScheduleInput(e.target.value)}
                        className="w-full rounded-xl border border-[#143D30]/15 bg-white px-3 py-2 text-[#242424] disabled:opacity-60"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-amber-900 mb-1">
                        Declaração Obrigatória de Alergênicos (Seção 10) *
                      </label>
                      <textarea
                        rows={4}
                        required
                        minLength={10}
                        maxLength={600}
                        disabled={!canEditSelected}
                        value={disclaimerInput}
                        onChange={(e) => setDisclaimerInput(e.target.value)}
                        className="w-full rounded-xl border border-amber-300 bg-amber-50/70 px-3 py-2 text-[#242424] disabled:opacity-60"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={!canEditSelected || savingPartner}
                      className="w-full py-2.5 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <Save className="w-4 h-4 text-[#C8AD77]" />
                      <span>{savingPartner ? 'Salvando...' : 'Atualizar Status e Declaração'}</span>
                    </button>
                  </form>

                  {/* Coluna 2: Gestão do Cardápio (/menuItems) */}
                  <div className="lg:col-span-7 space-y-5">
                    <div className="space-y-2.5">
                      <div className="text-xs font-semibold text-[#143D30]">
                        Cardápio Publicado ({partnerMenuItems.length} itens)
                      </div>
                      {partnerMenuItems.length === 0 ? (
                        <div className="rounded-2xl border border-[#143D30]/10 p-5 text-xs text-[#242424]/65">
                          Nenhum item cadastrado ainda. Utilize o formulário abaixo para publicar seu cardápio.
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          {partnerMenuItems.map((item) => (
                            <div
                              key={item.itemId}
                              className={`rounded-2xl border p-4 flex flex-wrap items-start justify-between gap-3 text-xs ${
                                item.available
                                  ? 'bg-white border-[#143D30]/12'
                                  : 'bg-[#F5F2E9]/70 border-[#143D30]/10 opacity-75'
                              }`}
                            >
                              <div className="space-y-1 max-w-md">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-semibold text-sm text-[#143D30]">
                                    {item.name}
                                  </span>
                                  <span className="font-mono font-semibold text-[#39775B]">
                                    {item.priceLabel}
                                  </span>
                                  <span className="text-[11px] text-[#242424]/60">
                                    · {item.category}
                                  </span>
                                </div>
                                <p className="text-[#242424]/75">{item.description}</p>
                                <div className="flex flex-wrap items-center gap-3 text-[11px]">
                                  {item.isVegetarian && (
                                    <span className="text-[#39775B] font-semibold inline-flex items-center gap-1">
                                      <Leaf className="w-3 h-3" /> Vegetariano
                                    </span>
                                  )}
                                  {item.isVegan && (
                                    <span className="text-[#143D30] font-semibold inline-flex items-center gap-1">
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

                              {canEditSelected && (
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => void handleToggleItemAvailability(item)}
                                    className="px-2.5 py-1.5 rounded-xl bg-[#F5F2E9] text-[#143D30] text-[11px] font-semibold hover:bg-[#ECE7DA] cursor-pointer"
                                  >
                                    {item.available ? 'Pausar Item' : 'Ativar Item'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => void handleDeleteItem(item)}
                                    className="p-1.5 rounded-xl bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 cursor-pointer"
                                    title="Remover item do cardápio"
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

                    {canEditSelected && (
                      <form
                        onSubmit={handleAddMenuItem}
                        className="rounded-2xl border border-[#143D30]/15 bg-[#F5F2E9]/60 p-4 space-y-3 text-xs"
                      >
                        <div className="font-semibold text-[#143D30] flex items-center gap-1.5">
                          <Plus className="w-4 h-4 text-[#39775B]" />
                          <span>Adicionar Novo Prato / Bebida ao Cardápio</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <input
                            type="text"
                            required
                            minLength={2}
                            maxLength={120}
                            value={itemName}
                            onChange={(e) => setItemName(e.target.value)}
                            placeholder="Nome do item *"
                            className="sm:col-span-2 rounded-xl border border-[#143D30]/15 bg-white px-3 py-2"
                          />
                          <input
                            type="text"
                            required
                            maxLength={40}
                            value={itemPrice}
                            onChange={(e) => setItemPrice(e.target.value)}
                            placeholder="R$ 45,00 *"
                            className="rounded-xl border border-[#143D30]/15 bg-white px-3 py-2 font-mono"
                          />
                          <input
                            type="text"
                            required
                            maxLength={60}
                            value={itemCategory}
                            onChange={(e) => setItemCategory(e.target.value)}
                            placeholder="Categoria *"
                            className="rounded-xl border border-[#143D30]/15 bg-white px-3 py-2"
                          />
                          <input
                            type="text"
                            maxLength={300}
                            value={itemAllergenNote}
                            onChange={(e) => setItemAllergenNote(e.target.value)}
                            placeholder="Nota de alergênicos do item (opcional)"
                            className="sm:col-span-2 rounded-xl border border-[#143D30]/15 bg-white px-3 py-2"
                          />
                          <textarea
                            rows={2}
                            required
                            minLength={5}
                            maxLength={500}
                            value={itemDescription}
                            onChange={(e) => setItemDescription(e.target.value)}
                            placeholder="Descrição curta dos ingredientes e porção *"
                            className="sm:col-span-3 rounded-xl border border-[#143D30]/15 bg-white px-3 py-2"
                          />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-4">
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={itemVegetarian}
                                onChange={(e) => setItemVegetarian(e.target.checked)}
                                className="accent-[#39775B]"
                              />
                              <span>Vegetariano</span>
                            </label>
                            <label className="inline-flex items-center gap-1.5 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={itemVegan}
                                onChange={(e) => setItemVegan(e.target.checked)}
                                className="accent-[#39775B]"
                              />
                              <span>Vegano</span>
                            </label>
                          </div>
                          <button
                            type="submit"
                            disabled={savingItem}
                            className="px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] disabled:opacity-50 cursor-pointer"
                          >
                            {savingItem ? 'Publicando...' : 'Publicar Item'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-6">
            <div className="rounded-2xl bg-white border border-[#143D30]/15 p-5 flex items-start gap-3 text-xs text-[#242424]/80">
              <Award className="w-5 h-5 text-[#39775B] shrink-0 mt-0.5" />
              <div>
                <strong className="text-[#143D30] block mb-0.5">
                  Divulgação Institucional de Marcas Apoiadoras (Ciclo C15):
                </strong>
                Os logotipos oficiais dos patrocinadores nunca sofrem alterações automáticas e são exibidos em moldura clara neutra com proporção preservada (<code className="font-mono">object-contain</code>). O Programa Anual 2027 destaca <strong>1 Patrocinador Master</strong> e <strong>6 Patrocinadores Oficiais</strong> nos eventos da comunidade.
              </div>
            </div>

            {/* Grade selecionável de Patrocinadores */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {adminSponsors.map((sp) => {
                const isSelected = selectedSponsor?.sponsorId === sp.sponsorId;
                const count = campaignsBySponsorId[sp.sponsorId]?.length ?? 0;
                return (
                  <button
                    key={sp.sponsorId}
                    type="button"
                    onClick={() => {
                      setSelectedSponsorId(sp.sponsorId);
                      setSponsorFeedback(null);
                    }}
                    className={`text-left rounded-3xl bg-white border p-5 flex flex-col justify-between space-y-4 transition-all cursor-pointer ${
                      isSelected
                        ? 'border-[#143D30] ring-2 ring-[#143D30]/15'
                        : 'border-[#143D30]/10 hover:border-[#39775B]'
                    }`}
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="w-16 h-16 rounded-2xl bg-[#FAF8F2] border border-[#143D30]/12 flex items-center justify-center p-2 shrink-0">
                          {sp.logoUrl ? (
                            <img
                              src={sp.logoUrl}
                              alt={`Logotipo oficial ${sp.companyName}`}
                              className="max-w-full max-h-full object-contain"
                            />
                          ) : (
                            <span className="font-editorial text-lg font-semibold text-[#143D30]">
                              {getSponsorInitials(sp.companyName)}
                            </span>
                          )}
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold ${
                            sp.status === 'active'
                              ? 'bg-[#143D30]/10 text-[#143D30]'
                              : 'bg-stone-200 text-stone-700'
                          }`}
                        >
                          {SPONSOR_STATUS_LABELS[sp.status]}
                        </span>
                      </div>

                      <div>
                        <div className="text-[11px] text-[#39775B] font-semibold">
                          {SPONSOR_TIER_LABELS[sp.tier]} · Ordem #{sp.displayOrder ?? 1}
                        </div>
                        <h2 className="font-editorial text-lg font-semibold text-[#143D30] mt-0.5">
                          {sp.companyName}
                        </h2>
                        <p className="text-xs text-[#242424]/75 line-clamp-2 mt-1">
                          {sp.description}
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#143D30]/10 flex items-center justify-between text-xs">
                      <span className="inline-flex items-center gap-1 text-[#39775B] font-semibold">
                        <Megaphone className="w-3.5 h-3.5" />
                        <span>{(sp.eventIds || []).length} evento(s)</span>
                      </span>
                      <span className="font-mono text-[11px] text-[#143D30] font-semibold tabular-nums">
                        {count} benefício(s)
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Painel de Divulgação Institucional do Patrocinador Selecionado */}
            {selectedSponsor && (
              <div className="rounded-3xl bg-white border border-[#143D30]/15 p-6 sm:p-8 space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#143D30]/10 pb-5">
                  <div className="flex items-center gap-4">
                    <div className="w-20 h-20 rounded-2xl bg-[#FAF8F2] border border-[#143D30]/12 flex items-center justify-center p-2.5 shrink-0">
                      {selectedSponsor.logoUrl ? (
                        <img
                          src={selectedSponsor.logoUrl}
                          alt={`Logotipo oficial ${selectedSponsor.companyName}`}
                          className="max-w-full max-h-full object-contain"
                        />
                      ) : (
                        <span className="font-editorial text-2xl font-semibold text-[#143D30]">
                          {getSponsorInitials(selectedSponsor.companyName)}
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-[#39775B]">
                        Ficha de Divulgação da Marca (Ciclo C15) ·{' '}
                        {selectedSponsor.isDemoData ? 'Sessão Demonstrativa' : 'Cloud Firestore'}
                      </div>
                      <h2 className="font-editorial text-2xl font-semibold text-[#143D30]">
                        {selectedSponsor.companyName}
                      </h2>
                      <div className="text-xs text-[#242424]/70 mt-0.5">
                        {SPONSOR_TIER_LABELS[selectedSponsor.tier]} · {selectedSponsor.category} · Período:{' '}
                        <span className="font-mono">
                          {selectedSponsor.validFrom || '2027-01-01'} até {selectedSponsor.validUntil || '2027-12-31'}
                        </span>
                      </div>
                    </div>
                  </div>
                  <div className="text-xs text-[#242424]/70">
                    Perfil ativo:{' '}
                    <strong className="text-[#143D30]">{ROLE_LABELS[activeRole]}</strong>
                  </div>
                </div>

                {/* Indicadores de Divulgação Institucional */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="rounded-2xl bg-[#F5F2E9] p-4 space-y-1">
                    <div className="text-xs text-[#242424]/70 inline-flex items-center gap-1.5">
                      <Eye className="w-4 h-4 text-[#39775B]" />
                      <span>Categoria & Ordem de Exibição</span>
                    </div>
                    <div className="font-editorial text-xl font-semibold text-[#143D30]">
                      {SPONSOR_TIER_LABELS[selectedSponsor.tier]} (#{selectedSponsor.displayOrder ?? 1})
                    </div>
                    <div className="text-[11px] text-[#39775B]">
                      {selectedSponsor.tier === 'master'
                        ? 'Maior destaque visual no aplicativo'
                        : 'Destaque equivalente entre patrocinadores oficiais'}
                    </div>
                  </div>
                  <div className="rounded-2xl bg-[#F5F2E9] p-4 space-y-1">
                    <div className="text-xs text-[#242424]/70 inline-flex items-center gap-1.5">
                      <BarChart3 className="w-4 h-4 text-[#39775B]" />
                      <span>Eventos Comunitários Apoiados</span>
                    </div>
                    <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
                      {(selectedSponsor.eventIds || []).length} evento(s)
                    </div>
                    <div className="text-[11px] text-[#242424]/60">
                      Presença de marca nas páginas dos eventos
                    </div>
                  </div>
                  <div className="rounded-2xl bg-[#F5F2E9] p-4 space-y-1">
                    <div className="text-xs text-[#242424]/70 inline-flex items-center gap-1.5">
                      <Megaphone className="w-4 h-4 text-[#39775B]" />
                      <span>Benefícios Opcionais (Clube)</span>
                    </div>
                    <div className="font-mono text-2xl font-semibold text-[#143D30] tabular-nums">
                      {sponsorCampaigns.length}
                    </div>
                    <div className="text-[11px] text-[#242424]/60">
                      Clube de Benefícios independente
                    </div>
                  </div>
                </div>

                {sponsorFeedback && (
                  <div
                    className={`rounded-2xl p-4 text-xs flex items-start gap-2 border ${
                      sponsorFeedback.type === 'success'
                        ? 'bg-[#143D30]/10 border-[#143D30]/25 text-[#143D30]'
                        : 'bg-red-50 border-red-200 text-red-900'
                    }`}
                  >
                    {sponsorFeedback.type === 'success' ? (
                      <CheckCircle2 className="w-4 h-4 text-[#39775B] shrink-0 mt-0.5" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
                    )}
                    <span>{sponsorFeedback.message}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Coluna 1: Benefício Oficial, Contatos e Eventos Vinculados */}
                  <div className="lg:col-span-5 space-y-4 text-xs">
                    <div className="rounded-2xl bg-[#F5F2E9] border border-[#C8AD77]/35 p-4 space-y-2">
                      <div className="font-semibold text-[#143D30] inline-flex items-center gap-1.5">
                        <Gift className="w-4 h-4 text-[#39775B]" />
                        <span>Benefício Ativo para Moradores</span>
                      </div>
                      <p className="text-[#242424]/85 leading-relaxed">
                        {selectedSponsor.residentBenefit ||
                          'Nenhum benefício cadastrado para o Clube de Vantagens.'}
                      </p>
                    </div>

                    <div className="rounded-2xl border border-[#143D30]/12 p-4 space-y-2">
                      <div className="font-semibold text-[#143D30]">Canais Oficiais da Marca</div>
                      <div className="space-y-1.5 text-[#242424]/80">
                        {selectedSponsor.contactPhone && (
                          <div className="inline-flex items-center gap-2 font-mono block">
                            <Phone className="w-3.5 h-3.5 text-[#39775B]" />
                            <span>{selectedSponsor.contactPhone}</span>
                          </div>
                        )}
                        {selectedSponsor.instagram && (
                          <div className="flex items-center gap-2">
                            <Instagram className="w-3.5 h-3.5 text-[#39775B]" />
                            <span>{selectedSponsor.instagram}</span>
                          </div>
                        )}
                        {selectedSponsor.websiteUrl && (
                          <div className="flex items-center gap-2">
                            <Globe className="w-3.5 h-3.5 text-[#39775B]" />
                            <span className="truncate">{selectedSponsor.websiteUrl}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="rounded-2xl border border-[#143D30]/12 p-4 space-y-2">
                      <div className="font-semibold text-[#143D30] inline-flex items-center gap-1.5">
                        <Calendar className="w-4 h-4 text-[#39775B]" />
                        <span>Eventos Comunitários Apoiados ({linkedSponsorEvents.length})</span>
                      </div>
                      {linkedSponsorEvents.length === 0 ? (
                        <p className="text-[#242424]/65">
                          Cota institucional contínua válida para toda a comunidade.
                        </p>
                      ) : (
                        <ul className="space-y-1.5">
                          {linkedSponsorEvents.map((evt) => (
                            <li
                              key={evt.eventId}
                              className="flex items-center justify-between bg-[#F5F2E9]/70 rounded-xl px-3 py-2"
                            >
                              <span className="font-semibold text-[#143D30]">{evt.title}</span>
                              <span className="font-mono text-[10px] text-[#39775B]">
                                {evt.startDate}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  {/* Coluna 2: Campanhas Ativas & Gestão (/campaigns) */}
                  <div className="lg:col-span-7 space-y-4">
                    <div className="text-xs font-semibold text-[#143D30]">
                      Campanhas da Marca ({sponsorCampaigns.length})
                    </div>

                    {!canEditSponsorCampaigns && (
                      <div className="rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-950 flex items-start gap-2.5">
                        <Lock className="w-4 h-4 text-amber-800 shrink-0 mt-0.5" />
                        <span>
                          Acompanhamento transparente em modo leitura. Para criar ou alterar campanhas oficiais (<code className="font-mono">/campaigns</code>), solicite à Comissão de Eventos ou à Administração da Comunidade.
                        </span>
                      </div>
                    )}

                    {sponsorCampaigns.length === 0 ? (
                      <div className="rounded-2xl border border-[#143D30]/10 p-5 text-xs text-[#242424]/65">
                        Nenhuma campanha cadastrada para esta marca no momento.
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {sponsorCampaigns.map((camp) => (
                          <div
                            key={camp.campaignId}
                            className="rounded-2xl border border-[#143D30]/12 bg-[#FAF8F2] p-4 flex flex-wrap items-start justify-between gap-3 text-xs"
                          >
                            <div className="space-y-1 max-w-md">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-sm text-[#143D30]">
                                  {camp.title}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded-lg text-[10px] font-semibold ${
                                    camp.status === 'active'
                                      ? 'bg-[#143D30]/10 text-[#143D30]'
                                      : 'bg-amber-100 text-amber-900'
                                  }`}
                                >
                                  {SPONSOR_CAMPAIGN_STATUS_LABELS[camp.status]}
                                </span>
                              </div>
                              <div className="font-medium text-[#39775B]">
                                {camp.benefitHeadline}
                              </div>
                              {camp.benefitDetails && (
                                <p className="text-[#242424]/75">{camp.benefitDetails}</p>
                              )}
                              <div className="text-[11px] text-[#242424]/60 font-mono">
                                {SPONSOR_CAMPAIGN_PLACEMENT_LABELS[camp.placement]} · Até{' '}
                                {camp.validUntil || '—'} ·{' '}
                                {camp.impressionsCount.toLocaleString('pt-BR')} imp.
                              </div>
                            </div>

                            {canEditSponsorCampaigns && (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void handleToggleSponsorCampaign(camp)}
                                  className="px-2.5 py-1.5 rounded-xl bg-white border border-[#143D30]/15 text-[11px] font-semibold text-[#143D30] hover:bg-[#F5F2E9] cursor-pointer"
                                >
                                  {camp.status === 'active' ? 'Pausar' : 'Ativar'}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => void handleRemoveSponsorCampaign(camp)}
                                  className="p-1.5 rounded-xl bg-red-50 border border-red-200 text-red-700 hover:bg-red-100 cursor-pointer"
                                  title="Remover campanha"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {canEditSponsorCampaigns && (
                      <form
                        onSubmit={handleAddSponsorCampaign}
                        className="rounded-2xl border border-[#143D30]/15 bg-[#F5F2E9]/60 p-4 space-y-3 text-xs"
                      >
                        <div className="font-semibold text-[#143D30] flex items-center gap-1.5">
                          <Plus className="w-4 h-4 text-[#39775B]" />
                          <span>Publicar Nova Campanha da Marca</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          <input
                            type="text"
                            required
                            minLength={3}
                            maxLength={120}
                            value={campTitle}
                            onChange={(e) => setCampTitle(e.target.value)}
                            placeholder="Título da campanha *"
                            className="sm:col-span-2 rounded-xl border border-[#143D30]/15 bg-white px-3 py-2"
                          />
                          <input
                            type="text"
                            required
                            minLength={3}
                            maxLength={200}
                            value={campHeadline}
                            onChange={(e) => setCampHeadline(e.target.value)}
                            placeholder="Chamada do benefício / destaque *"
                            className="sm:col-span-2 rounded-xl border border-[#143D30]/15 bg-white px-3 py-2"
                          />
                          <select
                            value={campPlacement}
                            onChange={(e) =>
                              setCampPlacement(e.target.value as SponsorCampaignPlacement)
                            }
                            className="rounded-xl border border-[#143D30]/15 bg-white px-3 py-2 text-[#143D30]"
                          >
                            <option value="resident_home">Destaque no App dos Moradores</option>
                            <option value="event_highlight">Campanha em Eventos Comunitários</option>
                            <option value="benefits_club">Clube de Benefícios do Bairro</option>
                          </select>
                          <input
                            type="date"
                            value={campValidUntil}
                            onChange={(e) => setCampValidUntil(e.target.value)}
                            className="rounded-xl border border-[#143D30]/15 bg-white px-3 py-2 font-mono"
                          />
                          <textarea
                            rows={2}
                            maxLength={600}
                            value={campDetails}
                            onChange={(e) => setCampDetails(e.target.value)}
                            placeholder="Detalhes e condições de uso (opcional)"
                            className="sm:col-span-2 rounded-xl border border-[#143D30]/15 bg-white px-3 py-2"
                          />
                        </div>
                        <div className="flex justify-end">
                          <button
                            type="submit"
                            disabled={savingCampaign}
                            className="px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] font-semibold hover:bg-[#1C5240] disabled:opacity-50 cursor-pointer"
                          >
                            {savingCampaign ? 'Publicando...' : 'Publicar Campanha'}
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <ModtraxFooter />
    </div>
  );
};
