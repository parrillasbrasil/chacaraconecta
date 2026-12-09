/**
 * CHÁCARA CONECTA — GUIA COMERCIAL EXTERNO DOS MORADORES (CICLO C16)
 * Desenvolvido por MODTRAX | Versão 0.4.0
 *
 * Catálogo curado de comércios e prestadores de serviços externos próximos ao bairro.
 * Mantém separação clara em relação a "Nossos Patrocinadores" (C15) e "Clube de Benefícios",
 * sem classificados entre moradores e sem cobranças comerciais.
 */

import React, { useMemo, useState } from 'react';
import {
  ChevronRight,
  Clock,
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
import { COMMERCIAL_GUIDE_CATEGORIES, CommercialGuideItem } from '../../domain/models';
import { useTenant } from '../../context/TenantContext';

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
  const { activeTenant, commercialGuideItems } = useTenant();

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
      <div className="rounded-3xl bg-white border border-[#143D30]/10 p-6 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#39775B] uppercase tracking-wider">
            <Store className="w-3.5 h-3.5" />
            <span>Guia Comercial Externo · {activeTenant.name}</span>
          </div>
          <h2 className="font-editorial text-2xl font-semibold text-[#143D30]">
            Comércios & Serviços Próximos ao Bairro
          </h2>
          <p className="text-xs text-[#242424]/75 leading-relaxed">
            Lista curada pela gestão comunitária com farmácias, mercados, clínicas, pet shops e
            prestadores de serviço externos que atendem o entorno da Chácara das Nascentes. Catálogo
            informativo — distinto de <strong>Nossos Patrocinadores</strong> e do{' '}
            <strong>Clube de Benefícios</strong> (não é classificados entre moradores).
          </p>
        </div>

        {(onNavigateToSponsors || onNavigateToBenefits) && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onNavigateToSponsors && (
              <button
                type="button"
                onClick={onNavigateToSponsors}
                className="px-3.5 py-2 rounded-xl bg-[#F5F2E9] hover:bg-[#ECE7DA] border border-[#143D30]/10 text-xs font-semibold text-[#143D30] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Ver Nossos Patrocinadores</span>
                <ChevronRight className="w-3.5 h-3.5 text-[#39775B]" />
              </button>
            )}
            {onNavigateToBenefits && (
              <button
                type="button"
                onClick={onNavigateToBenefits}
                className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#F5F2E9] border border-[#143D30]/15 text-xs font-semibold text-[#143D30] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>Clube de Benefícios</span>
                <ChevronRight className="w-3.5 h-3.5 text-[#39775B]" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* Barra de Busca e Filtro Rápido */}
      <div className="rounded-2xl bg-white border border-[#143D30]/10 p-4 space-y-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-[#143D30]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar farmácia, padaria, veterinária, eletricista, jardinagem..."
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-[#143D30]/15 bg-[#F5F2E9]/60 text-xs text-[#242424] focus:outline-none focus:border-[#143D30]"
            />
          </div>
          <button
            type="button"
            onClick={() => setDeliveryOnly((prev) => !prev)}
            className={`px-4 py-2.5 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors cursor-pointer shrink-0 ${
              deliveryOnly
                ? 'bg-[#143D30] text-[#F5F2E9] border-[#143D30]'
                : 'bg-[#F5F2E9]/70 text-[#143D30] border-[#143D30]/15 hover:bg-[#ECE7DA]'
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
                ? 'bg-[#143D30] text-[#F5F2E9]'
                : 'bg-[#F5F2E9] text-[#143D30]/80 hover:bg-[#ECE7DA]'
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
                  ? 'bg-[#39775B] text-white'
                  : 'bg-[#F5F2E9] text-[#143D30]/80 hover:bg-[#ECE7DA]'
              }`}
            >
              {cat.name} ({cat.count})
            </button>
          ))}
        </div>
      </div>

      {/* Grid de Comércios & Serviços */}
      {filteredItems.length === 0 ? (
        <div className="rounded-3xl bg-white border border-[#143D30]/10 p-10 text-center space-y-2">
          <Store className="w-8 h-8 text-[#143D30]/35 mx-auto" />
          <div className="font-editorial text-lg font-semibold text-[#143D30]">
            Nenhum comércio ou serviço encontrado para este filtro
          </div>
          <p className="text-xs text-[#242424]/65 max-w-md mx-auto">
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
              className="mt-2 px-4 py-2 rounded-xl bg-[#143D30] text-[#F5F2E9] text-xs font-semibold cursor-pointer"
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
                className="rounded-2xl bg-white border border-[#143D30]/12 shadow-sm hover:border-[#39775B]/45 transition-all p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start gap-3">
                    {item.logoUrl ? (
                      <div className="w-14 h-14 rounded-2xl border border-[#143D30]/10 bg-[#FAF8F2] p-1.5 flex items-center justify-center shrink-0 overflow-hidden">
                        <img
                          src={item.logoUrl}
                          alt={item.name}
                          className="w-full h-full object-contain rounded-lg"
                        />
                      </div>
                    ) : (
                      <div className="w-14 h-14 rounded-2xl bg-[#143D30] text-[#C8AD77] font-editorial text-lg font-semibold flex items-center justify-center shrink-0">
                        {item.name.slice(0, 2).toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md bg-[#F5F2E9] text-[10px] font-semibold text-[#143D30]">
                          {item.category}
                        </span>
                        {item.featured && (
                          <span className="px-2 py-0.5 rounded-md bg-[#C8AD77]/25 text-[10px] font-semibold text-[#143D30] inline-flex items-center gap-0.5">
                            <Sparkles className="w-2.5 h-2.5 text-[#9b7d3e]" />
                            Destaque
                          </span>
                        )}
                      </div>
                      <h3 className="font-editorial text-base font-semibold text-[#143D30] leading-snug">
                        {item.name}
                      </h3>
                    </div>
                  </div>

                  <p className="text-xs text-[#242424]/75 leading-relaxed line-clamp-3">
                    {item.description}
                  </p>

                  <div className="space-y-1.5 text-[11px] text-[#242424]/70">
                    {item.address && (
                      <div className="flex items-start gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#39775B] shrink-0 mt-0.5" />
                        <span>{item.address}</span>
                      </div>
                    )}
                    {item.openingHours && (
                      <div className="flex items-start gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-[#39775B] shrink-0 mt-0.5" />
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

                {/* Ações diretas de contato */}
                <div className="pt-3 border-t border-[#143D30]/10 space-y-2.5">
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
                        className="px-2.5 py-1.5 rounded-xl bg-[#F5F2E9] hover:bg-[#ECE7DA] text-[#143D30] text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Phone className="w-3.5 h-3.5 text-[#39775B]" />
                        <span>Ligar</span>
                      </a>
                    )}
                    {igHref && (
                      <a
                        href={igHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-xl bg-[#F5F2E9] hover:bg-[#ECE7DA] text-[#143D30] text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Instagram className="w-3.5 h-3.5 text-[#39775B]" />
                        <span>Instagram</span>
                      </a>
                    )}
                    {webHref && (
                      <a
                        href={webHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 rounded-xl bg-[#F5F2E9] hover:bg-[#ECE7DA] text-[#143D30] text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <Globe className="w-3.5 h-3.5 text-[#39775B]" />
                        <span>Site</span>
                        <ExternalLink className="w-2.5 h-2.5 opacity-60" />
                      </a>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={() => setSelectedItem(item)}
                    className="w-full py-2 rounded-xl bg-[#F5F2E9]/70 hover:bg-[#ECE7DA] text-[#143D30] text-xs font-semibold inline-flex items-center justify-center gap-1 cursor-pointer"
                  >
                    <span>Ver informações completas</span>
                    <ChevronRight className="w-3.5 h-3.5 text-[#39775B]" />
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
          <div className="w-full max-w-lg rounded-3xl bg-white border border-[#143D30]/15 shadow-2xl overflow-hidden">
            <div className="bg-[#143D30] text-[#F5F2E9] px-6 py-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-[11px] font-semibold text-[#C8AD77] uppercase tracking-wider">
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
                <div className="rounded-2xl bg-[#FAF8F2] border border-[#143D30]/10 p-4 flex items-center justify-center">
                  <img
                    src={selectedItem.logoUrl}
                    alt={selectedItem.name}
                    className="max-h-28 object-contain"
                  />
                </div>
              )}

              <p className="text-xs sm:text-sm text-[#242424]/85 leading-relaxed">
                {selectedItem.description}
              </p>

              <div className="rounded-2xl bg-[#F5F2E9]/70 border border-[#143D30]/10 p-4 space-y-2 text-xs text-[#143D30]">
                {selectedItem.address && (
                  <div className="flex items-start gap-2">
                    <MapPin className="w-4 h-4 text-[#39775B] shrink-0 mt-0.5" />
                    <span>
                      <strong>Endereço:</strong> {selectedItem.address}
                    </span>
                  </div>
                )}
                {selectedItem.openingHours && (
                  <div className="flex items-start gap-2">
                    <Clock className="w-4 h-4 text-[#39775B] shrink-0 mt-0.5" />
                    <span>
                      <strong>Horário:</strong> {selectedItem.openingHours}
                    </span>
                  </div>
                )}
                {selectedItem.phone && (
                  <div className="flex items-start gap-2">
                    <Phone className="w-4 h-4 text-[#39775B] shrink-0 mt-0.5" />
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
                    className="flex-1 min-w-[140px] py-2.5 px-4 rounded-xl bg-[#143D30] hover:bg-[#1c5240] text-[#F5F2E9] text-xs font-semibold inline-flex items-center justify-center gap-2"
                  >
                    <MessageCircle className="w-4 h-4 text-[#C8AD77]" />
                    <span>Chamar no WhatsApp</span>
                  </a>
                )}
                {formatTelHref(selectedItem.phone) && (
                  <a
                    href={formatTelHref(selectedItem.phone)!}
                    className="py-2.5 px-4 rounded-xl bg-[#F5F2E9] hover:bg-[#ECE7DA] text-[#143D30] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Phone className="w-4 h-4 text-[#39775B]" />
                    <span>Ligar</span>
                  </a>
                )}
                {formatInstagramHref(selectedItem.instagram) && (
                  <a
                    href={formatInstagramHref(selectedItem.instagram)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 px-4 rounded-xl bg-[#F5F2E9] hover:bg-[#ECE7DA] text-[#143D30] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Instagram className="w-4 h-4 text-[#39775B]" />
                    <span>Instagram</span>
                  </a>
                )}
                {formatWebsiteHref(selectedItem.websiteUrl) && (
                  <a
                    href={formatWebsiteHref(selectedItem.websiteUrl)!}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="py-2.5 px-4 rounded-xl bg-[#F5F2E9] hover:bg-[#ECE7DA] text-[#143D30] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  >
                    <Globe className="w-4 h-4 text-[#39775B]" />
                    <span>Visitar Site</span>
                    <ExternalLink className="w-3 h-3 opacity-60" />
                  </a>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
