/**
 * CHÁCARA CONECTA — GUIA COMERCIAL DOS MORADORES (C16 + v1)
 * Desenvolvido por MODTRAX
 *
 * Duas abas:
 * - "Do Chácara": empresas e prestadores de serviço de moradores, cadastrados pelos próprios moradores.
 * - "De Fora": comércios e prestadores externos próximos ao bairro (moradores também podem indicar).
 * O Master edita ou exclui qualquer cadastro; o morador edita ou exclui os próprios.
 * v1.17: o cadastro do morador (e cada edição) vai para aprovação da gestão antes de aparecer.
 */

import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  Hourglass,
  Clock,
  Home,
  Pencil,
  Plus,
  Trash2,
  ExternalLink,
  Globe,
  Instagram,
  MapPin,
  MessageCircle,
  Phone,
  Search,
  Sparkles,
  Store,
  Truck,
  X,
} from 'lucide-react';
import {
  canManageCommercialGuide,
  COMMERCIAL_GUIDE_CATEGORIES,
  COMMERCIAL_GUIDE_LISTING_TYPE_LABELS,
  CommercialGuideItem,
  CommercialGuideListingType,
  CommercialGuideSection,
  COMMERCIAL_GUIDE_STATUS_LABELS,
} from '../../domain/models';
import { useTenant } from '../../context/TenantContext';
import { compressCommercialGuideImageFile } from '../../services/commercialGuideService';
import { ImageUploadSpecBadge } from '../ui/DesignSystem';
import { canRateGuideItem } from '../../domain/models';
import { GuideStarRating } from './GuideStarRating';

interface ResidentCommercialGuideProps {
  onNavigateToSponsors?: () => void;
  onNavigateToBenefits?: () => void;
}

function formatWhatsappHref(whatsapp?: string): string | null {
  if (!whatsapp) return null;
  const digits = whatsapp.replace(/\D/g, '');
  if (digits.length < 8) return null;
  return `https://wa.me/${digits.startsWith('55') ? digits : `55${digits}`}`;
}

function formatTelHref(phone?: string): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, '');
  if (digits.length < 8) return null;
  return `tel:${digits}`;
}

function formatInstagramHref(instagram?: string): string | null {
  if (!instagram) return null;
  const trimmed = instagram.trim();
  if (!trimmed || /^(javascript|data|vbscript):/i.test(trimmed)) return null;
  const candidate =
    trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : `https://instagram.com/${encodeURIComponent(trimmed.replace(/^@/, ''))}`;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function formatWebsiteHref(websiteUrl?: string): string | null {
  if (!websiteUrl) return null;
  const trimmed = websiteUrl.trim();
  if (!trimmed || /^(javascript|data|vbscript):/i.test(trimmed)) return null;
  const candidate =
    trimmed.startsWith('http://') || trimmed.startsWith('https://')
      ? trimmed
      : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export const ResidentCommercialGuide: React.FC<ResidentCommercialGuideProps> = ({
  onNavigateToSponsors,
  onNavigateToBenefits,
}) => {
  const {
    activeTenant,
    activeRole,
    commercialGuideItems: allGuideItems,
    adminCommercialGuideItems,
    firebaseUser,
    saveCommercialGuideItem,
    removeCommercialGuideItem,
  } = useTenant();

  const [activeSection, setActiveSection] = useState<CommercialGuideSection>('chacara');
  const [formItem, setFormItem] = useState<CommercialGuideItem | 'new' | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(
    null,
  );
  const isManager = canManageCommercialGuide(activeRole);
  const canEditItem = (item: CommercialGuideItem) =>
    isManager || (Boolean(firebaseUser) && item.authorId === firebaseUser?.uid);

  // Envios do próprio morador que ainda não estão no ar (aguardando aprovação ou não aprovados).
  const myUnpublishedItems = useMemo(
    () =>
      firebaseUser
        ? adminCommercialGuideItems.filter(
            (i) =>
              i.authorId === firebaseUser.uid && (i.status === 'pending' || i.status === 'rejected'),
          )
        : [],
    [adminCommercialGuideItems, firebaseUser],
  );

  const sectionCounts = useMemo(
    () => ({
      chacara: allGuideItems.filter((i) => i.status === 'active' && i.section === 'chacara').length,
      externo: allGuideItems.filter((i) => i.status === 'active' && i.section === 'externo').length,
    }),
    [allGuideItems],
  );

  const commercialGuideItems = useMemo(
    () => allGuideItems.filter((i) => i.status === 'active' && i.section === activeSection),
    [activeSection, allGuideItems],
  );

  const handleDelete = async (item: CommercialGuideItem) => {
    if (!window.confirm(`Excluir "${item.name}" do Guia Comercial?`)) return;
    const result = await removeCommercialGuideItem(item.businessId, item.isDemoData);
    setFeedback({ type: result.ok ? 'success' : 'error', text: result.message });
    setSelectedItem(null);
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [deliveryOnly, setDeliveryOnly] = useState(false);
  const [selectedItem, setSelectedItem] = useState<CommercialGuideItem | null>(null);

  const categoriesWithCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of commercialGuideItems) {
      const cat = item.category.trim() || 'Outros Serviços';
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    const ordered: Array<{ name: string; count: number }> = [];
    for (const cat of COMMERCIAL_GUIDE_CATEGORIES) {
      const count = counts.get(cat) || 0;
      if (count > 0) ordered.push({ name: cat, count });
    }
    for (const [cat, count] of counts.entries()) {
      if (!ordered.some((entry) => entry.name === cat)) {
        ordered.push({ name: cat, count });
      }
    }
    return ordered;
  }, [commercialGuideItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return commercialGuideItems.filter((item) => {
      if (deliveryOnly && !item.deliveryAvailable) return false;
      if (selectedCategory !== 'all' && item.category !== selectedCategory) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        item.description.toLowerCase().includes(q) ||
        (item.address || '').toLowerCase().includes(q)
      );
    });
  }, [commercialGuideItems, deliveryOnly, searchQuery, selectedCategory]);

  return (
    <div className="space-y-6">
      {/* Cabeçalho Institucional do Guia Comercial Externo */}
      <div className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#2F7D24] uppercase tracking-wider">
            <Store className="w-3.5 h-3.5" />
            <span>Guia Comercial · {activeTenant.name}</span>
          </div>
          <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
            Empresas & Prestadores de Serviço
          </h2>
          <p className="text-xs text-[#16232D]/75 leading-relaxed">
            Na aba <strong>Do Chácara</strong> ficam as empresas e os serviços de moradores. Na aba{' '}
            <strong>De Fora</strong>, comércios e prestadores que atendem o bairro. Qualquer morador
            aprovado pode cadastrar; o cadastro aparece aqui depois que a gestão do Chácara Conecta
            aprovar.
          </p>
        </div>

        {(onNavigateToSponsors || onNavigateToBenefits) && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onNavigateToSponsors && (
              <button
                type="button"
                onClick={onNavigateToSponsors}
                className="px-3.5 py-2 rounded-xl bg-[#F1F6F6] hover:bg-[#E1ECEC] border border-[#0B3B5A]/10 text-xs font-semibold text-[#0B3B5A] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Ver Nossos Patrocinadores</span>
                <ChevronRight className="w-3.5 h-3.5 text-[#2F7D24]" />
              </button>
            )}
            {onNavigateToBenefits && (
              <button
                type="button"
                onClick={onNavigateToBenefits}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#F1F6F6] border border-[#0B3B5A]/15 text-xs font-semibold text-[#0B3B5A] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Clube de Benefícios</span>
                <ChevronRight className="w-3.5 h-3.5 text-[#2F7D24]" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Abas: Do Chácara / De Fora + Cadastrar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="inline-flex rounded-2xl bg-white border border-[#0B3B5A]/10 p-1" role="tablist">
          {(
            [
              { id: 'chacara', label: 'Do Chácara', icon: Home },
              { id: 'externo', label: 'De Fora', icon: Store },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeSection === tab.id}
              onClick={() => {
                setActiveSection(tab.id);
                setSelectedCategory('all');
              }}
              className={`min-h-[44px] px-4 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                activeSection === tab.id
                  ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                  : 'text-[#0B3B5A]/75 hover:text-[#0B3B5A]'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              <span>
                {tab.label} ({sectionCounts[tab.id]})
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          onClick={() => {
            setFeedback(null);
            setFormItem('new');
          }}
          className="min-h-[44px] px-4 rounded-xl bg-[#8BC34A] hover:bg-[#6FA834] text-[#0B3B5A] text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>
            {activeSection === 'chacara'
              ? 'Cadastrar minha empresa ou serviço'
              : 'Indicar empresa ou prestador'}
          </span>
        </button>
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-xs font-medium border ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-900'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {myUnpublishedItems.length > 0 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-2">
          <div className="text-xs font-semibold text-amber-900 inline-flex items-center gap-1.5">
            <Hourglass className="w-3.5 h-3.5" />
            <span>Meus envios</span>
          </div>
          <ul className="space-y-1.5">
            {myUnpublishedItems.map((item) => (
              <li
                key={item.businessId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-amber-200/70 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#0B3B5A] truncate">{item.name}</div>
                  <div
                    className={`text-[11px] font-medium ${item.status === 'rejected' ? 'text-red-700' : 'text-amber-800'}`}
                  >
                    {COMMERCIAL_GUIDE_STATUS_LABELS[item.status]}
                    {item.status === 'rejected' && ' · edite e envie de novo, ou exclua'}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setFeedback(null);
                      setFormItem(item);
                    }}
                    className="min-h-[36px] px-3 rounded-lg bg-[#F1F6F6] text-[#0B3B5A] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(item)}
                    className="min-h-[36px] px-3 rounded-lg bg-red-50 text-red-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" /> Excluir
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Barra de Busca e Filtro Rápido */}
      <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#0B3B5A]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar farmácia, padaria, veterinária, eletricista, jardinagem..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#0B3B5A]/15 bg-[#F1F6F6]/60 text-xs text-[#16232D] focus:outline-none focus:border-[#0B3B5A]"
            />
          </div>
          <button
            type="button"
            onClick={() => setDeliveryOnly((prev) => !prev)}
            className={`px-4 py-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0 ${
              deliveryOnly
                ? 'bg-[#0B3B5A] text-[#F1F6F6] border-[#0B3B5A]'
                : 'bg-[#F1F6F6]/70 text-[#0B3B5A] border-[#0B3B5A]/15 hover:bg-[#E1ECEC]'
            }`}
          >
            <Truck className="w-4 h-4" />
            <span>Atende no bairro / Delivery</span>
          </button>
        </div>

        {/* Filtro por Categorias */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setSelectedCategory('all')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-[#0B3B5A] text-[#F1F6F6]'
                : 'bg-[#F1F6F6] text-[#0B3B5A]/80 hover:bg-[#E1ECEC]'
            }`}
          >
            Todas ({commercialGuideItems.length})
          </button>
          {categoriesWithCounts.map((cat) => (
            <button
              key={cat.name}
              type="button"
              onClick={() => setSelectedCategory(cat.name)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                selectedCategory === cat.name
                  ? 'bg-[#2F7D24] text-white'
                  : 'bg-[#F1F6F6] text-[#0B3B5A]/80 hover:bg-[#E1ECEC]'
              }`}
            >
              {cat.name} ({cat.count})
            </button>
          ))}
        </div>
      </div>

      {/* Grid de Comércios & Serviços */}
      {filteredItems.length === 0 ? (
        <div className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-10 text-center space-y-2">
          <Store className="w-8 h-8 text-[#0B3B5A]/35 mx-auto" />
          <div className="font-editorial text-lg font-semibold text-[#0B3B5A]">
            Nenhum comércio ou serviço encontrado para este filtro
          </div>
          <p className="text-xs text-[#16232D]/65 max-w-md mx-auto">
            Limpe a busca ou selecione outra categoria para visualizar todos os estabelecimentos
            cadastrados no Guia Comercial Externo.
          </p>
          {(searchQuery || selectedCategory !== 'all' || deliveryOnly) && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSelectedCategory('all');
                setDeliveryOnly(false);
              }}
              className="mt-2 px-4 py-2 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold cursor-pointer"
            >
              Mostrar todos os estabelecimentos
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredItems.map((item) => {
            const waHref = formatWhatsappHref(item.whatsapp);
            const telHref = formatTelHref(item.phone);
            const igHref = formatInstagramHref(item.instagram);
            const webHref = formatWebsiteHref(item.websiteUrl);

            return (
              <div
                key={item.businessId}
                className="rounded-2xl bg-white border border-[#0B3B5A]/12 shadow-sm hover:border-[#2F7D24]/45 transition-all p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    {item.logoUrl ? (
                      <div className="w-14 h-14 rounded-2xl border border-[#0B3B5A]/10 bg-[#F8FBFB] p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                        <img
                          src={item.logoUrl}
                          alt={item.name}
                          className="w-full h-full object-contain rounded-lg"
                        />
                      </div>
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-[#0B3B5A] text-[#8BC34A] font-editorial text-lg font-semibold flex items-center justify-center shrink-0">
                        {item.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-[#F1F6F6] text-[10px] font-semibold text-[#0B3B5A]">
                          {item.category}
                        </span>
                        {item.listingType === 'prestador' && (
                          <span className="px-2 py-0.5 rounded-md bg-[#2F7D24]/12 text-[10px] font-semibold text-[#2F7D24]">
                            {COMMERCIAL_GUIDE_LISTING_TYPE_LABELS.prestador}
                          </span>
                        )}
                        {item.featured && (
                          <span className="px-2 py-0.5 rounded-md bg-[#8BC34A]/25 text-[10px] font-semibold text-[#0B3B5A] inline-flex items-center gap-0.5">
                            <Sparkles className="w-2.5 h-2.5 text-[#1B7F8C]" />
                            Destaque
                          </span>
                        )}
                      </div>
                      <h3 className="font-editorial text-base font-semibold text-[#0B3B5A] leading-snug">
                        {item.name}
                      </h3>
                    </div>
                  </div>

                  <p className="text-xs text-[#16232D]/75 leading-relaxed line-clamp-3">
                    {item.description}
                  </p>

                  <div className="space-y-1.5 text-[11px] text-[#16232D]/70">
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
                    {item.deliveryAvailable && (
                      <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-semibold">
                        <Truck className="w-3 h-3" />
                        <span>Atende no bairro / Delivery</span>
                      </div>
                    )}
                  </div>
                </div>

                {canRateGuideItem(item) && (
                  <GuideStarRating
                    tenantId={activeTenant.tenantId}
                    businessId={item.businessId}
                    uid={firebaseUser?.uid ?? null}
                  />
                )}

                {/* Ações diretas de contato */}
                <div className="pt-3 border-t border-[#0B3B5A]/10 space-y-2.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {waHref && (
                      <a
                        href={waHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-900 text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        <span>WhatsApp</span>
                      </a>
                    )}
                    {telHref && (
                      <a
                        href={telHref}
                        className="px-2.5 py-1.5 rounded-xl bg-[#F1F6F6] hover:bg-[#E1ECEC] text-[#0B3B5A] text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Phone className="w-3.5 h-3.5 text-[#2F7D24]" />
                        <span>Ligar</span>
                      </a>
                    )}
                    {igHref && (
                      <a
                        href={igHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-xl bg-[#F1F6F6] hover:bg-[#E1ECEC] text-[#0B3B5A] text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Instagram className="w-3.5 h-3.5 text-[#2F7D24]" />
                        <span>Instagram</span>
                      </a>
                    )}
                    {webHref && (
                      <a
                        href={webHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-xl bg-[#F1F6F6] hover:bg-[#E1ECEC] text-[#0B3B5A] text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Globe className="w-3.5 h-3.5 text-[#2F7D24]" />
                        <span>Site</span>
                        <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                      </a>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedItem(item)}
                    className="w-full py-2 rounded-xl bg-[#F1F6F6]/70 hover:bg-[#E1ECEC] text-[#0B3B5A] text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <span>Ver informações completas</span>
                    <ChevronRight className="w-3.5 h-3.5 text-[#2F7D24]" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de Detalhes do Estabelecimento */}
      {selectedItem && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-3xl bg-white border border-[#0B3B5A]/15 shadow-2xl overflow-hidden">
            <div className="bg-[#0B3B5A] text-[#F1F6F6] px-6 py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#8BC34A] uppercase tracking-wider">
                  {selectedItem.category}
                </div>
                <h3 className="font-editorial text-xl font-semibold truncate">
                  {selectedItem.name}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedItem(null)}
                className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer shrink-0"
                aria-label="Fechar detalhes"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-6 space-y-4">
              {selectedItem.logoUrl && (
                <div className="rounded-2xl bg-[#F8FBFB] border border-[#0B3B5A]/10 p-4 flex items-center justify-center">
                  <img
                    src={selectedItem.logoUrl}
                    alt={selectedItem.name}
                    className="max-h-28 object-contain"
                  />
                </div>
              )}

              <p className="text-xs sm:text-sm text-[#16232D]/85 leading-relaxed">
                {selectedItem.description}
              </p>

              <div className="rounded-2xl bg-[#F1F6F6]/70 border border-[#0B3B5A]/10 p-4 space-y-2 text-xs text-[#0B3B5A]">
                {selectedItem.address && (
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
                    <span>
                      <strong>Endereço:</strong> {selectedItem.address}
                    </span>
                  </div>
                )}
                {selectedItem.openingHours && (
                  <div className="flex items-start gap-2">
                    <Clock className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
                    <span>
                      <strong>Horário:</strong> {selectedItem.openingHours}
                    </span>
                  </div>
                )}
                {selectedItem.phone && (
                  <div className="flex items-start gap-2">
                    <Phone className="w-4 h-4 text-[#2F7D24] shrink-0 mt-0.5" />
                    <span>
                      <strong>Telefone:</strong> {selectedItem.phone}
                    </span>
                  </div>
                )}
                {selectedItem.deliveryAvailable && (
                  <div className="flex items-center gap-2 text-emerald-800 font-semibold pt-1">
                    <Truck className="w-4 h-4" />
                    <span>Atende entrega ou serviço em domicílio na Chácara das Nascentes</span>
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                {formatWhatsappHref(selectedItem.whatsapp) && (
                  <a
                    href={formatWhatsappHref(selectedItem.whatsapp)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 min-w-[140px] py-2.5 px-4 rounded-xl bg-[#0B3B5A] hover:bg-[#134E73] text-[#F1F6F6] text-xs font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4 text-[#8BC34A]" />
                    <span>Chamar no WhatsApp</span>
                  </a>
                )}
                {formatTelHref(selectedItem.phone) && (
                  <a
                    href={formatTelHref(selectedItem.phone)!}
                    className="py-2.5 px-4 rounded-xl bg-[#F1F6F6] hover:bg-[#E1ECEC] text-[#0B3B5A] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Phone className="w-4 h-4 text-[#2F7D24]" />
                    <span>Ligar</span>
                  </a>
                )}
                {formatInstagramHref(selectedItem.instagram) && (
                  <a
                    href={formatInstagramHref(selectedItem.instagram)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 px-4 rounded-xl bg-[#F1F6F6] hover:bg-[#E1ECEC] text-[#0B3B5A] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Instagram className="w-4 h-4 text-[#2F7D24]" />
                    <span>Instagram</span>
                  </a>
                )}
                {formatWebsiteHref(selectedItem.websiteUrl) && (
                  <a
                    href={formatWebsiteHref(selectedItem.websiteUrl)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 px-4 rounded-xl bg-[#F1F6F6] hover:bg-[#E1ECEC] text-[#0B3B5A] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Globe className="w-4 h-4 text-[#2F7D24]" />
                    <span>Visitar Site</span>
                    <ExternalLink className="w-3 h-3 opacity-60" />
                  </a>
                )}
              </div>

              {canEditItem(selectedItem) && (
                <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-[#0B3B5A]/10">
                  <button
                    type="button"
                    onClick={() => {
                      setFormItem(selectedItem);
                      setSelectedItem(null);
                    }}
                    className="py-2 px-3.5 rounded-xl bg-[#F1F6F6] hover:bg-[#E1ECEC] text-[#0B3B5A] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Editar cadastro</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(selectedItem)}
                    className="py-2 px-3.5 rounded-xl bg-red-50 hover:bg-red-100 border border-red-200 text-red-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Excluir</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {formItem && (
        <ResidentGuideItemForm
          tenantId={activeTenant.tenantId}
          defaultSection={activeSection}
          item={formItem === 'new' ? null : formItem}
          isManager={isManager}
          onCancel={() => setFormItem(null)}
          onSave={async (input) => {
            const result = await saveCommercialGuideItem(input);
            const text =
              result.ok && input.status === 'pending'
                ? `"${input.name}" enviado! Ele aparece no Guia assim que a gestão aprovar.`
                : result.message;
            setFeedback({ type: result.ok ? 'success' : 'error', text });
            if (result.ok) {
              setFormItem(null);
              setActiveSection(input.section);
            }
            return result.ok;
          }}
        />
      )}
    </div>
  );
};

// ----------------------------------------------------------------------------
// Formulário de cadastro/edição pelo morador
// ----------------------------------------------------------------------------

function buildGuideId(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  const rand = Math.random().toString(36).slice(2, 8);
  return `guide-${slug || 'item'}-${rand}`;
}

const ResidentGuideItemForm: React.FC<{
  tenantId: string;
  defaultSection: CommercialGuideSection;
  item: CommercialGuideItem | null;
  isManager: boolean;
  onCancel: () => void;
  onSave: (input: import('../../domain/models').CommercialGuideUpsertInput) => Promise<boolean>;
}> = ({ tenantId, defaultSection, item, isManager, onCancel, onSave }) => {
  const [section, setSection] = useState<CommercialGuideSection>(item?.section ?? defaultSection);
  const [listingType, setListingType] = useState<CommercialGuideListingType>(
    item?.listingType ?? 'empresa',
  );
  const [name, setName] = useState(item?.name ?? '');
  const [category, setCategory] = useState<string>(item?.category ?? COMMERCIAL_GUIDE_CATEGORIES[0]);
  const [description, setDescription] = useState(item?.description ?? '');
  const [address, setAddress] = useState(item?.address ?? '');
  const [openingHours, setOpeningHours] = useState(item?.openingHours ?? '');
  const [phone, setPhone] = useState(item?.phone ?? '');
  const [whatsapp, setWhatsapp] = useState(item?.whatsapp ?? '');
  const [instagram, setInstagram] = useState(item?.instagram ?? '');
  const [websiteUrl, setWebsiteUrl] = useState(item?.websiteUrl ?? '');
  const [deliveryAvailable, setDeliveryAvailable] = useState(item?.deliveryAvailable ?? true);
  const [logoUrl, setLogoUrl] = useState(item?.logoUrl ?? '');
  const [logoError, setLogoError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleLogo = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    setLogoError(null);
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      setLogoError('Use uma imagem PNG, JPG ou WebP.');
      ev.target.value = '';
      return;
    }
    try {
      setLogoUrl(await compressCommercialGuideImageFile(file));
    } catch (err) {
      setLogoError(err instanceof Error ? err.message : 'Não foi possível ler a imagem.');
    } finally {
      ev.target.value = '';
    }
  };

  const inputCls =
    'w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-sm sm:text-xs text-[#16232D]';
  const labelCls = 'block text-xs font-semibold text-[#0B3B5A] mb-1';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    await onSave({
      businessId: item?.businessId ?? buildGuideId(name),
      tenantId,
      section,
      listingType,
      name: name.trim(),
      category,
      description: description.trim(),
      address: address.trim(),
      openingHours: openingHours.trim(),
      phone: phone.trim(),
      whatsapp: whatsapp.trim(),
      instagram: instagram.trim(),
      websiteUrl: websiteUrl.trim(),
      logoUrl,
      deliveryAvailable,
      // Moradores não definem destaque nem ordem; o envio (e cada edição) aguarda aprovação.
      featured: item?.featured ?? false,
      displayOrder: item?.displayOrder ?? 10,
      status: isManager ? (item?.status ?? 'active') : 'pending',
    });
    setSaving(false);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white border border-[#0B3B5A]/15 shadow-2xl"
      >
        <div className="sticky top-0 bg-[#0B3B5A] text-[#F1F6F6] px-6 py-4 flex items-center justify-between gap-3">
          <h3 className="font-editorial text-lg font-semibold">
            {item ? 'Editar cadastro' : 'Novo cadastro no Guia'}
          </h3>
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-xl bg-white/10 hover:bg-white/20 cursor-pointer"
            aria-label="Fechar formulário"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Onde fica *</label>
              <select
                value={section}
                onChange={(e) => setSection(e.target.value as CommercialGuideSection)}
                className={inputCls}
              >
                <option value="chacara">Do Chácara</option>
                <option value="externo">De Fora</option>
              </select>
            </div>
            <div>
              <label className={labelCls}>Tipo *</label>
              <select
                value={listingType}
                onChange={(e) => setListingType(e.target.value as CommercialGuideListingType)}
                className={inputCls}
              >
                <option value="empresa">Empresa</option>
                <option value="prestador">Prestador de serviço</option>
              </select>
            </div>
          </div>
          <div>
            <label className={labelCls}>Nome *</label>
            <input
              required
              minLength={2}
              maxLength={120}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: Doces da Ana, João Eletricista"
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Categoria *</label>
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputCls}>
              {COMMERCIAL_GUIDE_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>O que oferece *</label>
            <textarea
              required
              minLength={5}
              maxLength={800}
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputCls}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>WhatsApp</label>
              <input
                inputMode="tel"
                maxLength={40}
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Telefone</label>
              <input
                inputMode="tel"
                maxLength={40}
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Instagram</label>
              <input
                maxLength={80}
                value={instagram}
                onChange={(e) => setInstagram(e.target.value)}
                placeholder="@perfil"
                className={inputCls}
              />
            </div>
            <div>
              <label className={labelCls}>Site</label>
              <input
                maxLength={300}
                value={websiteUrl}
                onChange={(e) => setWebsiteUrl(e.target.value)}
                className={inputCls}
              />
            </div>
          </div>
          <div>
            <label className={labelCls}>Endereço ou região de atendimento</label>
            <input
              maxLength={240}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Horário</label>
            <input
              maxLength={120}
              value={openingHours}
              onChange={(e) => setOpeningHours(e.target.value)}
              placeholder="Ex: Seg a Sex, 8h às 18h"
              className={inputCls}
            />
          </div>
          <div className="space-y-2">
            <label className={labelCls}>Logo ou foto</label>
            <ImageUploadSpecBadge specKey="commercialGuideLogo" />
            <div className="flex flex-wrap items-center gap-3">
              {logoUrl && (
                <img
                  src={logoUrl}
                  alt="Prévia do logo"
                  className="w-16 h-16 object-contain rounded-xl border border-[#0B3B5A]/10 bg-white"
                />
              )}
              <label className="min-h-[44px] px-4 rounded-xl bg-[#F1F6F6] hover:bg-[#E1ECEC] text-[#0B3B5A] text-xs font-semibold inline-flex items-center cursor-pointer">
                {logoUrl ? 'Trocar imagem' : 'Escolher imagem'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleLogo}
                  className="sr-only"
                />
              </label>
              {logoUrl && (
                <button
                  type="button"
                  onClick={() => setLogoUrl('')}
                  className="text-xs text-red-700 underline cursor-pointer"
                >
                  Remover
                </button>
              )}
            </div>
            {logoError && <p className="text-[11px] text-red-700">{logoError}</p>}
          </div>
          <label className="flex items-center gap-2 text-xs text-[#0B3B5A] min-h-[44px]">
            <input
              type="checkbox"
              checked={deliveryAvailable}
              onChange={(e) => setDeliveryAvailable(e.target.checked)}
              className="w-4 h-4"
            />
            Atende dentro do bairro / entrega
          </label>
          <p className="text-[11px] text-[#16232D]/60 leading-relaxed">
            {isManager
              ? 'Como gestão, o cadastro entra no ar com o status atual.'
              : 'Seu cadastro vai para a gestão do Chácara Conecta e aparece para os moradores depois de aprovado. Cada edição também passa por aprovação.'}
          </p>
          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onCancel}
              className="flex-1 min-h-[44px] rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 min-h-[44px] rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Enviando…' : isManager ? 'Salvar' : 'Enviar para aprovação'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
