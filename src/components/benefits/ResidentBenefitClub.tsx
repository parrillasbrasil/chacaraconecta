/**
 * CHÁCARA CONECTA — CLUBE DE BENEFÍCIOS (VISÃO DO MORADOR · v1)
 * Lista empresas parceiras (independente dos patrocinadores).
 * v1.17: o morador cadastra um benefício (da própria empresa ou indicado); ele só aparece
 * depois que a gestão aprovar. Cada edição do morador também volta para aprovação.
 */

import React, { useMemo, useState } from 'react';
import {
  Gift,
  Globe,
  Hourglass,
  Instagram,
  MapPin,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Ticket,
  Trash2,
  X,
} from 'lucide-react';
import {
  BenefitPartner,
  BenefitPartnerInput,
  COMMERCIAL_GUIDE_CATEGORIES,
  isBenefitPartnerVisible,
} from '../../domain/models';
import { compressCommercialGuideImageFile } from '../../services/commercialGuideService';
import { ImageUploadSpecBadge } from '../ui/DesignSystem';

function newBenefitId(name: string): string {
  const slug = name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `benefit-${slug || 'empresa'}-${Math.random().toString(36).slice(2, 8)}`;
}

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
  tenantId?: string;
  currentUserId?: string | null;
  items: BenefitPartner[];
  loading: boolean;
  error: string | null;
  onSubmit?: (input: BenefitPartnerInput) => Promise<unknown>;
  onRemove?: (benefitId: string) => Promise<void>;
}> = ({ tenantName, tenantId, currentUserId, items, loading, error, onSubmit, onRemove }) => {
  const [search, setSearch] = useState('');
  const [form, setForm] = useState<BenefitPartnerInput | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const canSubmit = Boolean(onSubmit && tenantId && currentUserId);
  const myUnpublished = useMemo(
    () =>
      currentUserId
        ? items.filter(
            (i) => i.authorId === currentUserId && (i.status === 'pending' || i.status === 'rejected'),
          )
        : [],
    [currentUserId, items],
  );

  const openNew = () => {
    if (!tenantId) return;
    setFeedback(null);
    setForm({
      benefitId: '',
      tenantId,
      companyName: '',
      category: COMMERCIAL_GUIDE_CATEGORIES[0],
      description: '',
      benefitHeadline: '',
      benefitDetails: '',
      howToRedeem: 'Apresente o app Chácara Conecta com cadastro aprovado.',
      address: '',
      whatsapp: '',
      instagram: '',
      websiteUrl: '',
      logoUrl: '',
      validUntil: '',
      displayOrder: 10,
      status: 'pending',
    });
  };

  const openEdit = (b: BenefitPartner) => {
    const { authorId: _authorId, ...rest } = b;
    setFeedback(null);
    setForm({ ...rest, status: 'pending' });
  };

  const handleRemove = async (b: BenefitPartner) => {
    if (!onRemove) return;
    try {
      await onRemove(b.benefitId);
      setFeedback({ ok: true, text: `"${b.companyName}" excluído.` });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Falha ao excluir.' });
    } finally {
      setConfirmDeleteId(null);
    }
  };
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
        {canSubmit && (
          <div className="pt-2">
            <button
              type="button"
              onClick={openNew}
              className="min-h-[44px] px-4 rounded-xl bg-[#8BC34A] hover:bg-[#6FA834] text-[#0B3B5A] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Cadastrar um benefício
            </button>
          </div>
        )}
      </div>

      {feedback && (
        <div
          role="status"
          className={`rounded-xl px-4 py-3 text-xs font-medium border ${feedback.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-900'}`}
        >
          {feedback.text}
        </div>
      )}

      {myUnpublished.length > 0 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 space-y-2">
          <div className="text-xs font-semibold text-amber-900 inline-flex items-center gap-1.5">
            <Hourglass className="w-3.5 h-3.5" />
            <span>Meus envios</span>
          </div>
          <ul className="space-y-1.5">
            {myUnpublished.map((b) => (
              <li
                key={b.benefitId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white border border-amber-200/70 px-3 py-2"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-[#0B3B5A] truncate">{b.companyName}</div>
                  <div className={`text-[11px] font-medium ${b.status === 'rejected' ? 'text-red-700' : 'text-amber-800'}`}>
                    {b.status === 'rejected'
                      ? 'Não aprovado · edite e envie de novo, ou exclua'
                      : 'Aguardando aprovação da gestão'}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => openEdit(b)}
                    className="min-h-[36px] px-3 rounded-lg bg-[#F1F6F6] text-[#0B3B5A] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" /> Editar
                  </button>
                  {confirmDeleteId === b.benefitId ? (
                    <button
                      type="button"
                      onClick={() => void handleRemove(b)}
                      className="min-h-[36px] px-3 rounded-lg bg-red-600 text-white text-[11px] font-semibold cursor-pointer"
                    >
                      Confirmar exclusão
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(b.benefitId)}
                      className="min-h-[36px] px-3 rounded-lg bg-red-50 text-red-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Excluir
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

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

      {form && onSubmit && (
        <ResidentBenefitForm
          initial={form}
          onCancel={() => setForm(null)}
          onSubmit={async (input) => {
            const finalInput = {
              ...input,
              benefitId: input.benefitId || newBenefitId(input.companyName),
              status: 'pending' as const,
              displayOrder: input.displayOrder || 10,
            };
            await onSubmit(finalInput);
            setForm(null);
            setFeedback({
              ok: true,
              text: `"${finalInput.companyName}" enviado! O benefício aparece no Clube assim que a gestão aprovar.`,
            });
          }}
        />
      )}
    </div>
  );
};

const ResidentBenefitForm: React.FC<{
  initial: BenefitPartnerInput;
  onCancel: () => void;
  onSubmit: (input: BenefitPartnerInput) => Promise<void>;
}> = ({ initial, onCancel, onSubmit }) => {
  const [form, setForm] = useState<BenefitPartnerInput>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof BenefitPartnerInput>(key: K, value: BenefitPartnerInput[K]) =>
    setForm((prev) => ({ ...prev, [key]: value }));

  const handleLogo = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    setError(null);
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      setError('Use uma imagem PNG, JPG ou WebP.');
      ev.target.value = '';
      return;
    }
    try {
      set('logoUrl', await compressCommercialGuideImageFile(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível ler a imagem.');
    } finally {
      ev.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);
    try {
      await onSubmit(form);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar.');
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-sm sm:text-xs text-[#16232D]';
  const labelCls = 'block text-xs font-semibold text-[#0B3B5A] mb-1';

  return (
    <div className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center sm:p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl"
      >
        <div className="sticky top-0 z-10 bg-[#0B3B5A] text-[#F1F6F6] px-6 py-4 flex items-center justify-between gap-3">
          <h3 className="font-editorial text-lg font-semibold">
            {initial.benefitId ? 'Editar benefício' : 'Cadastrar benefício'}
          </h3>
          <button type="button" onClick={onCancel} aria-label="Fechar" className="p-1.5 rounded-xl bg-white/10 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="p-6 space-y-4">
          <div>
            <label className={labelCls}>Empresa *</label>
            <input required minLength={2} maxLength={120} value={form.companyName} onChange={(e) => set('companyName', e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Categoria *</label>
            <select value={form.category} onChange={(e) => set('category', e.target.value)} className={inputCls}>
              {COMMERCIAL_GUIDE_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelCls}>Benefício para os moradores *</label>
            <input required minLength={3} maxLength={120} value={form.benefitHeadline} onChange={(e) => set('benefitHeadline', e.target.value)} placeholder="Ex: 10% de desconto em todo o cardápio" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Condições</label>
            <textarea rows={3} maxLength={800} value={form.benefitDetails} onChange={(e) => set('benefitDetails', e.target.value)} placeholder="Regras, exceções, dias válidos" className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Como usar</label>
            <input maxLength={400} value={form.howToRedeem} onChange={(e) => set('howToRedeem', e.target.value)} className={inputCls} />
          </div>
          <div>
            <label className={labelCls}>Sobre a empresa</label>
            <textarea rows={2} maxLength={600} value={form.description} onChange={(e) => set('description', e.target.value)} className={inputCls} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>WhatsApp</label>
              <input inputMode="tel" maxLength={40} value={form.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Instagram</label>
              <input maxLength={80} value={form.instagram} onChange={(e) => set('instagram', e.target.value)} placeholder="@perfil" className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Site</label>
              <input maxLength={300} value={form.websiteUrl} onChange={(e) => set('websiteUrl', e.target.value)} className={inputCls} />
            </div>
            <div>
              <label className={labelCls}>Válido até (opcional)</label>
              <input type="date" value={form.validUntil} onChange={(e) => set('validUntil', e.target.value)} className={inputCls} />
            </div>
          </div>
          <div>
            <label className={labelCls}>Endereço</label>
            <input maxLength={240} value={form.address} onChange={(e) => set('address', e.target.value)} className={inputCls} />
          </div>
          <div className="space-y-2">
            <label className={labelCls}>Logo</label>
            <ImageUploadSpecBadge specKey="commercialGuideLogo" />
            <div className="flex flex-wrap items-center gap-3">
              {form.logoUrl && (
                <img src={form.logoUrl} alt="Prévia do logo" className="w-16 h-16 object-contain rounded-xl border border-[#0B3B5A]/10 bg-white" />
              )}
              <label className="min-h-[44px] px-4 rounded-xl bg-[#F1F6F6] hover:bg-[#E1ECEC] text-[#0B3B5A] text-xs font-semibold inline-flex items-center cursor-pointer">
                {form.logoUrl ? 'Trocar imagem' : 'Escolher imagem'}
                <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogo} className="sr-only" />
              </label>
              {form.logoUrl && (
                <button type="button" onClick={() => set('logoUrl', '')} className="text-xs text-red-700 underline cursor-pointer">
                  Remover
                </button>
              )}
            </div>
          </div>
          {error && (
            <div role="alert" className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-900">
              {error}
            </div>
          )}
          <p className="text-[11px] text-[#16232D]/60 leading-relaxed">
            O benefício vai para a gestão do Chácara Conecta e aparece para os moradores depois de
            aprovado. Cada edição também passa por aprovação.
          </p>
          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onCancel} className="flex-1 min-h-[44px] rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold cursor-pointer">
              Cancelar
            </button>
            <button type="submit" disabled={saving} className="flex-1 min-h-[44px] rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold cursor-pointer disabled:opacity-60">
              {saving ? 'Enviando…' : 'Enviar para aprovação'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
