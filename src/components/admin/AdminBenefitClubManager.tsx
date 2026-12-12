/**
 * CHÁCARA CONECTA — CLUBE DE BENEFÍCIOS (PAINEL MASTER · v1)
 * Cadastro das empresas parceiras prospectadas pelo Master.
 */

import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, Gift, Pencil, Plus, RefreshCw, Trash2, X } from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import {
  BenefitPartner,
  BenefitPartnerInput,
  BenefitPartnerStatus,
  canManageBenefitClub,
  COMMERCIAL_GUIDE_CATEGORIES,
} from '../../domain/models';
import { useBenefitPartners } from '../../services/benefitClubService';
import { compressCommercialGuideImageFile } from '../../services/commercialGuideService';
import { isBootstrappedSuperAdminEmail } from '../../services/residentService';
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

const EMPTY = (tenantId: string): BenefitPartnerInput => ({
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
  status: 'active',
});

export const AdminBenefitClubManager: React.FC = () => {
  const { activeTenant, firebaseUser, activeRole } = useTenant();
  const canManage =
    canManageBenefitClub(activeRole) || isBootstrappedSuperAdminEmail(firebaseUser?.email);
  const { items, loading, error, refresh, save, remove } = useBenefitPartners(
    activeTenant.tenantId,
    firebaseUser,
  );
  const [form, setForm] = useState<BenefitPartnerInput | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null);

  const set = <K extends keyof BenefitPartnerInput>(key: K, value: BenefitPartnerInput[K]) =>
    setForm((prev) => (prev ? { ...prev, [key]: value } : prev));

  const openEdit = (b: BenefitPartner) => {
    const { authorId: _authorId, ...rest } = b;
    setForm(rest);
    setFeedback(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setSaving(true);
    try {
      const input = { ...form, benefitId: form.benefitId || newBenefitId(form.companyName) };
      const saved = await save(input);
      setFeedback({ ok: true, text: `"${saved.companyName}" salvo no Clube de Benefícios.` });
      setForm(null);
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Falha ao salvar.' });
    } finally {
      setSaving(false);
    }
  };

  const pendingItems = items.filter((b) => b.status === 'pending');

  const setStatus = async (b: BenefitPartner, status: BenefitPartnerStatus) => {
    const { authorId: _authorId, ...rest } = b;
    try {
      await save({ ...rest, status });
      setFeedback({
        ok: true,
        text:
          status === 'active'
            ? `"${b.companyName}" aprovado e publicado no Clube de Benefícios.`
            : `"${b.companyName}" não foi aprovado.`,
      });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Falha ao salvar.' });
    }
  };

  const STATUS_BADGE: Record<BenefitPartnerStatus, { label: string; cls: string }> = {
    active: { label: 'Ativa', cls: 'bg-emerald-50 text-emerald-800' },
    inactive: { label: 'Inativa', cls: 'bg-gray-100 text-gray-600' },
    pending: { label: 'Aguardando aprovação', cls: 'bg-amber-100 text-amber-900' },
    rejected: { label: 'Não aprovada', cls: 'bg-red-50 text-red-700' },
  };

  const handleDelete = async (b: BenefitPartner) => {
    if (!window.confirm(`Excluir "${b.companyName}" do Clube de Benefícios?`)) return;
    try {
      await remove(b.benefitId);
      setFeedback({ ok: true, text: `"${b.companyName}" excluído.` });
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Falha ao excluir.' });
    }
  };

  const handleLogo = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    try {
      set('logoUrl', await compressCommercialGuideImageFile(file));
    } catch (err) {
      setFeedback({ ok: false, text: err instanceof Error ? err.message : 'Imagem inválida.' });
    } finally {
      ev.target.value = '';
    }
  };

  if (!canManage) {
    return (
      <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-6 text-sm text-[#16232D]/75">
        Apenas o Gestor geral (Master) gerencia o Clube de Benefícios.
      </div>
    );
  }

  const inputCls =
    'w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F1F6F6]/50 px-3.5 py-2.5 text-xs text-[#16232D]';
  const labelCls = 'block text-xs font-semibold text-[#0B3B5A] mb-1';

  return (
    <div className="space-y-5">
      <div className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-6 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <div className="text-xs font-semibold text-[#2F7D24] inline-flex items-center gap-1.5">
            <Gift className="w-3.5 h-3.5" /> Clube de Benefícios
          </div>
          <h2 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">Empresas parceiras</h2>
          <p className="text-xs text-[#16232D]/70 mt-1 max-w-xl">
            Empresas que oferecem vantagens aos moradores, cadastradas pela gestão ou enviadas por
            moradores para aprovação. Independente dos patrocinadores. Só aparecem para o morador
            quando ativas e dentro da validade.
          </p>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => void refresh()} className="min-h-[42px] px-3.5 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} /> Atualizar
          </button>
          <button type="button" onClick={() => { setFeedback(null); setForm(EMPTY(activeTenant.tenantId)); }} className="min-h-[42px] px-4 rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer">
            <Plus className="w-4 h-4" /> Nova empresa
          </button>
        </div>
      </div>

      {(feedback || error) && (
        <div role="status" className={`rounded-xl px-4 py-3 text-xs font-medium border ${feedback?.ok ? 'bg-emerald-50 border-emerald-200 text-emerald-900' : 'bg-red-50 border-red-200 text-red-900'}`}>
          {feedback?.text || error}
        </div>
      )}

      {pendingItems.length > 0 && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 sm:p-5 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-900">
            <AlertCircle className="w-4 h-4" />
            <span>
              {pendingItems.length === 1
                ? '1 benefício enviado por morador aguardando aprovação'
                : `${pendingItems.length} benefícios enviados por moradores aguardando aprovação`}
            </span>
          </div>
          <ul className="space-y-2">
            {pendingItems.map((b) => (
              <li key={b.benefitId} className="rounded-xl bg-white border border-amber-200/80 p-3 flex flex-col sm:flex-row sm:items-center gap-3">
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  {b.logoUrl ? (
                    <img src={b.logoUrl} alt="" className="w-12 h-12 object-contain rounded-lg border border-[#0B3B5A]/10 bg-white shrink-0" />
                  ) : (
                    <div className="w-12 h-12 rounded-lg bg-[#0B3B5A] text-[#8BC34A] text-sm font-semibold flex items-center justify-center shrink-0">
                      {b.companyName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-[#0B3B5A] truncate">{b.companyName}</div>
                    <div className="text-[11px] text-[#16232D]/70">{b.category} · {b.benefitHeadline}</div>
                    {b.benefitDetails && <div className="text-[11px] text-[#16232D]/60 line-clamp-2">{b.benefitDetails}</div>}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <button type="button" onClick={() => void setStatus(b, 'active')} className="min-h-[40px] px-3.5 rounded-lg bg-[#2F7D24] hover:bg-[#256619] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Aprovar
                  </button>
                  <button type="button" onClick={() => openEdit(b)} className="min-h-[40px] px-3.5 rounded-lg bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer">
                    <Pencil className="w-3.5 h-3.5" /> Ver / editar
                  </button>
                  <button type="button" onClick={() => void setStatus(b, 'rejected')} className="min-h-[40px] px-3.5 rounded-lg bg-red-50 text-red-700 border border-red-200 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer">
                    <X className="w-3.5 h-3.5" /> Recusar
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-8 text-center text-xs text-[#16232D]/65">
          {loading ? 'Carregando…' : 'Nenhuma empresa cadastrada ainda.'}
        </div>
      ) : (
        <div className="rounded-2xl bg-white border border-[#0B3B5A]/10 divide-y divide-[#0B3B5A]/8">
          {items.map((b) => (
            <div key={b.benefitId} className="p-4 flex items-center gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold text-sm text-[#0B3B5A]">{b.companyName}</span>
                  <span className={`px-2 py-0.5 rounded-md text-[10px] font-semibold ${STATUS_BADGE[b.status].cls}`}>
                    {STATUS_BADGE[b.status].label}
                  </span>
                  {b.validUntil && <span className="text-[10px] text-[#16232D]/55 font-mono">até {b.validUntil.split('-').reverse().join('/')}</span>}
                </div>
                <div className="text-xs text-[#16232D]/70 truncate">{b.category} · {b.benefitHeadline}</div>
              </div>
              <button type="button" onClick={() => openEdit(b)} aria-label={`Editar ${b.companyName}`} className="p-2.5 rounded-xl bg-[#F1F6F6] text-[#0B3B5A] cursor-pointer"><Pencil className="w-4 h-4" /></button>
              <button type="button" onClick={() => void handleDelete(b)} aria-label={`Excluir ${b.companyName}`} className="p-2.5 rounded-xl bg-red-50 text-red-700 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
        </div>
      )}

      {form && (
        <div className="fixed inset-0 z-50 bg-black/55 flex items-end sm:items-center justify-center sm:p-4">
          <form onSubmit={handleSubmit} className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-white shadow-2xl">
            <div className="sticky top-0 z-10 bg-[#0B3B5A] text-[#F1F6F6] px-6 py-4 flex items-center justify-between">
              <h3 className="font-editorial text-lg font-semibold">{form.benefitId ? 'Editar empresa' : 'Nova empresa parceira'}</h3>
              <button type="button" onClick={() => setForm(null)} aria-label="Fechar" className="p-1.5 rounded-xl bg-white/10 cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2"><label className={labelCls}>Empresa *</label><input required minLength={2} maxLength={120} value={form.companyName} onChange={(e) => set('companyName', e.target.value)} className={inputCls} /></div>
              <div><label className={labelCls}>Categoria *</label>
                <select value={form.category} onChange={(e) => set('category', e.target.value)} className={inputCls}>
                  {COMMERCIAL_GUIDE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div><label className={labelCls}>Status</label>
                <select value={form.status} onChange={(e) => set('status', e.target.value as BenefitPartnerStatus)} className={inputCls}>
                  <option value="active">Ativa</option><option value="inactive">Inativa</option>
                  <option value="pending">Aguardando aprovação</option><option value="rejected">Não aprovada</option>
                </select>
              </div>
              <div className="sm:col-span-2"><label className={labelCls}>Benefício em destaque *</label><input required minLength={3} maxLength={120} value={form.benefitHeadline} onChange={(e) => set('benefitHeadline', e.target.value)} placeholder="Ex: 10% de desconto em todo o cardápio" className={inputCls} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>Condições</label><textarea rows={3} maxLength={800} value={form.benefitDetails} onChange={(e) => set('benefitDetails', e.target.value)} placeholder="Regras, exceções, dias válidos" className={inputCls} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>Como usar</label><input maxLength={400} value={form.howToRedeem} onChange={(e) => set('howToRedeem', e.target.value)} className={inputCls} /></div>
              <div className="sm:col-span-2"><label className={labelCls}>Sobre a empresa</label><textarea rows={2} maxLength={600} value={form.description} onChange={(e) => set('description', e.target.value)} className={inputCls} /></div>
              <div><label className={labelCls}>WhatsApp</label><input maxLength={40} value={form.whatsapp} onChange={(e) => set('whatsapp', e.target.value)} className={inputCls} /></div>
              <div><label className={labelCls}>Instagram</label><input maxLength={80} value={form.instagram} onChange={(e) => set('instagram', e.target.value)} className={inputCls} /></div>
              <div><label className={labelCls}>Site</label><input maxLength={300} value={form.websiteUrl} onChange={(e) => set('websiteUrl', e.target.value)} className={inputCls} /></div>
              <div><label className={labelCls}>Endereço</label><input maxLength={240} value={form.address} onChange={(e) => set('address', e.target.value)} className={inputCls} /></div>
              <div><label className={labelCls}>Válido até (opcional)</label><input type="date" value={form.validUntil} onChange={(e) => set('validUntil', e.target.value)} className={inputCls} /></div>
              <div><label className={labelCls}>Ordem de exibição</label><input type="number" min={0} max={999} value={form.displayOrder} onChange={(e) => set('displayOrder', Math.max(0, Math.min(999, Math.trunc(Number(e.target.value) || 0))))} className={inputCls} /></div>
              <div className="sm:col-span-2 space-y-2">
                <label className={labelCls}>Logotipo</label>
                <ImageUploadSpecBadge specKey="commercialGuideLogo" />
                <div className="flex items-center gap-3">
                  {form.logoUrl && <img src={form.logoUrl} alt="Prévia do logotipo" className="w-14 h-14 object-contain rounded-xl border border-[#0B3B5A]/10" />}
                  <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogo} className="text-xs" />
                  {form.logoUrl && <button type="button" onClick={() => set('logoUrl', '')} className="text-xs text-red-700 underline cursor-pointer">Remover</button>}
                </div>
              </div>
            </div>
            <div className="px-6 pb-6 flex gap-2">
              <button type="button" onClick={() => setForm(null)} className="flex-1 min-h-[44px] rounded-xl bg-[#F1F6F6] text-[#0B3B5A] text-xs font-semibold cursor-pointer">Cancelar</button>
              <button type="submit" disabled={saving} className="flex-1 min-h-[44px] rounded-xl bg-[#0B3B5A] text-[#F1F6F6] text-xs font-semibold cursor-pointer disabled:opacity-60">{saving ? 'Salvando…' : 'Salvar'}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
