/**
 * CHÁCARA CONECTA — CLUBE DE BENEFÍCIOS (VISÃO DO MORADOR · v1)
 * Lista empresas parceiras cadastradas pelo Master (independente dos patrocinadores).
 */

import React, { useMemo, useState } from 'react';
import { Gift, Globe, Instagram, MapPin, MessageCircle, Search, Ticket } from 'lucide-react';
import { BenefitPartner, isBenefitPartnerVisible } from '../../domain/models';

function whatsappHref(v?: string): string | null {
  const digits = (v || '').replace(/\D/g, '');
  if (digits.length < 8) return null;
  return `https://wa.me/${digits.startsWith('55') ? digits : `55${digits}`}`;
}

function safeHttpHref(v?: string, instagram = false): string | null {
  const raw = (v || '').trim();
  if (!raw || /^(javascript|data|vbscript):/i.test(raw)) return null;
  const candidate = /^https?:\/\//.test(raw)
    ? raw
    : instagram
      ? `https://instagram.com/${encodeURIComponent(raw.replace(/^@/, ''))}`
      : `https://${raw}`;
  try {
    const url = new URL(candidate);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null;
  } catch {
    return null;
  }
}

function formatDateBR(iso?: string): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '';
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
}

export function todayIsoSaoPaulo(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
}

export const ResidentBenefitClub: React.FC<{
  tenantName: string;
  items: BenefitPartner[];
  loading: boolean;
  error: string | null;
}> = ({ tenantName, items, loading, error }) => {
  const [search, setSearch] = useState('');
  const visible = useMemo(() => {
    const today = todayIsoSaoPaulo();
    const q = search.trim().toLowerCase();
    return items.filter(
      (i) =>
        isBenefitPartnerVisible(i, today) &&
        (!q ||
          i.companyName.toLowerCase().includes(q) ||
          i.category.toLowerCase().includes(q) ||
          i.benefitHeadline.toLowerCase().includes(q)),
    );
  }, [items, search]);

  return (
    <div className="space-y-6">
      <div className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-6 space-y-1.5">
        <div className="text-xs font-semibold text-[#2F7D24] inline-flex items-center gap-1.5">
          <Gift className="w-3.5 h-3.5" />
          <span>Clube de Benefícios · {tenantName}</span>
        </div>
        <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">
          Vantagens para moradores
        </h2>
        <p className="text-xs text-[#16232D]/70 leading-relaxed max-w-2xl">
          Empresas parceiras do Chácara Conecta com condições especiais para moradores. Para usar,
          apresente seu aplicativo com cadastro aprovado. As condições são definidas por cada
          empresa e podem mudar sem aviso.
        </p>
      </div>

      <div className="relative">
        <Search className="w-4 h-4 text-[#0B3B5A]/45 absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar empresa, categoria ou benefício"
          aria-label="Buscar no Clube de Benefícios"
          className="w-full pl-10 pr-4 py-3 rounded-xl border border-[#0B3B5A]/15 bg-white text-sm sm:text-xs"
        />
      </div>

      {loading && items.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-8 text-center text-xs text-[#16232D]/65">
          Carregando benefícios…
        </div>
      ) : error ? (
        <div className="rounded-2xl bg-red-50 border border-red-200 p-6 text-center text-xs text-red-900">
          {error}
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-8 text-center text-xs text-[#16232D]/65">
          {search ? 'Nenhum benefício encontrado para a busca.' : 'Nenhum benefício ativo no momento.'}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visible.map((b) => {
            const wa = whatsappHref(b.whatsapp);
            const ig = safeHttpHref(b.instagram, true);
            const site = safeHttpHref(b.websiteUrl);
            return (
              <article
                key={b.benefitId}
                className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-5 flex flex-col gap-4"
              >
                <div className="flex items-start gap-3">
                  {b.logoUrl ? (
                    <div className="w-14 h-14 rounded-xl bg-[#F8FBFB] border border-[#0B3B5A]/10 p-1.5 flex items-center justify-center shrink-0">
                      <img src={b.logoUrl} alt={b.companyName} className="max-w-full max-h-full object-contain" loading="lazy" />
                    </div>
                  ) : (
                    <div className="w-14 h-14 rounded-xl bg-[#0B3B5A] text-[#8BC34A] font-editorial text-lg font-semibold flex items-center justify-center shrink-0">
                      {b.companyName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-[11px] font-semibold text-[#2F7D24]">{b.category}</div>
                    <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A] leading-tight">
                      {b.companyName}
                    </h3>
                  </div>
                </div>

                <div className="rounded-xl bg-[#8BC34A]/20 border border-[#8BC34A]/40 p-3">
                  <div className="text-sm font-semibold text-[#0B3B5A] inline-flex items-start gap-1.5">
                    <Ticket className="w-4 h-4 mt-0.5 shrink-0 text-[#1B7F8C]" />
                    <span>{b.benefitHeadline}</span>
                  </div>
                  {b.benefitDetails && (
                    <p className="text-xs text-[#16232D]/80 mt-1.5 leading-relaxed whitespace-pre-line">
                      {b.benefitDetails}
                    </p>
                  )}
                </div>

                {b.description && (
                  <p className="text-xs text-[#16232D]/75 leading-relaxed">{b.description}</p>
                )}

                <div className="text-[11px] text-[#16232D]/70 space-y-1">
                  {b.howToRedeem && (
                    <p>
                      <strong className="text-[#0B3B5A]">Como usar:</strong> {b.howToRedeem}
                    </p>
                  )}
                  {b.address && (
                    <p className="inline-flex items-start gap-1">
                      <MapPin className="w-3.5 h-3.5 text-[#2F7D24] shrink-0 mt-0.5" />
                      {b.address}
                    </p>
                  )}
                  {b.validUntil && <p>Válido até {formatDateBR(b.validUntil)}</p>}
                </div>

                {(wa || ig || site) && (
                  <div className="mt-auto pt-3 border-t border-[#0B3B5A]/10 flex flex-wrap gap-1.5">
                    {wa && (
                      <a href={wa} target="_blank" rel="noopener noreferrer" className="min-h-[40px] px-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-[11px] font-semibold inline-flex items-center gap-1">
                        <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                      </a>
                    )}
                    {ig && (
                      <a href={ig} target="_blank" rel="noopener noreferrer" className="min-h-[40px] px-3 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-[11px] font-semibold inline-flex items-center gap-1">
                        <Instagram className="w-3.5 h-3.5 text-[#2F7D24]" /> Instagram
                      </a>
                    )}
                    {site && (
                      <a href={site} target="_blank" rel="noopener noreferrer" className="min-h-[40px] px-3 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-[11px] font-semibold inline-flex items-center gap-1">
                        <Globe className="w-3.5 h-3.5 text-[#2F7D24]" /> Site
                      </a>
                    )}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
};
