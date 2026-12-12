/**
 * CHÁCARA CONECTA — MÓDULO "PATROCÍNIOS" (somente super admin)
 * Fase 1: Dashboard, Patrocinadores, Convites de cadastro, Categorias e cotas, Configurações.
 * As demais seções (contratos, financeiro, publicidade…) entram nas próximas fases.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Building2, LayoutDashboard, Layers, Mail, RefreshCw, Settings, Users } from 'lucide-react';
import { sponsorshipApi, type SponsorshipOverview, type SponsorshipSettings } from '../../../services/sponsorshipService';
import { SponsorshipCategories } from './SponsorshipCategories';
import { SponsorshipInvites } from './SponsorshipInvites';
import { SponsorshipSponsors } from './SponsorshipSponsors';
import { Field, inputClass } from '../../sponsorship/SponsorProfileForms';
import { btnPrimary, btnSecondary, cardClass, ErrorBox, Spinner } from './ui';

type Tab = 'dashboard' | 'sponsors' | 'invites' | 'categories' | 'settings';

const TABS: Array<{ id: Tab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'sponsors', label: 'Patrocinadores', icon: Building2 },
  { id: 'invites', label: 'Convites de cadastro', icon: Mail },
  { id: 'categories', label: 'Categorias e cotas', icon: Layers },
  { id: 'settings', label: 'Configurações', icon: Settings },
];

const Kpi: React.FC<{ label: string; value: number | string; hint?: string; tone?: 'default' | 'alert' }> = ({ label, value, hint, tone }) => (
  <div className={`${cardClass} ${tone === 'alert' ? 'border-amber-300 bg-amber-50' : ''}`}>
    <p className="text-xs text-[#16232D]/65">{label}</p>
    <p className="font-editorial text-3xl font-semibold text-[#0B3B5A] mt-1">{value}</p>
    {hint && <p className="text-[11px] text-[#16232D]/55 mt-0.5">{hint}</p>}
  </div>
);

const Dashboard: React.FC<{ tenantId: string; onGo: (t: Tab) => void }> = ({ tenantId, onGo }) => {
  const [data, setData] = useState<SponsorshipOverview | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => {
    setError('');
    sponsorshipApi.overview(tenantId).then(setData).catch((e: Error) => setError(e.message));
  }, [tenantId]);
  useEffect(load, [load]);

  if (error) return <ErrorBox text={error} />;
  if (!data) return <Spinner />;
  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <button type="button" onClick={load} className={btnSecondary}>
          <RefreshCw className="w-4 h-4" /> Atualizar
        </button>
      </div>
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kpi label="Patrocinadores ativos na vitrine" value={data.activeSponsors} hint={`${data.totalSponsors} cadastrados`} />
        <Kpi label="Cotas comercializadas" value={data.slotsUsed} hint={`de ${data.slotsTotal} cotas ativas`} />
        <Kpi label="Cotas disponíveis" value={data.slotsAvailable} />
        <Kpi label="Cadastros aguardando aprovação" value={data.pendingReview} tone={data.pendingReview ? 'alert' : 'default'} />
        <Kpi label="Convites abertos" value={data.openInvites} hint="aguardando preenchimento" />
        <Kpi label="Correções solicitadas" value={data.correctionRequested} />
        <Kpi label="Aprovados não publicados" value={data.unpublishedSponsors} />
      </div>

      <div className={cardClass}>
        <h3 className="text-sm font-semibold text-[#0B3B5A] mb-3">Ocupação das cotas</h3>
        {data.categories.length === 0 ? (
          <div className="text-sm text-[#16232D]/70 space-y-2">
            <p>Nenhuma categoria cadastrada ainda.</p>
            <button type="button" onClick={() => onGo('categories')} className={btnPrimary}>Configurar categorias e cotas</button>
          </div>
        ) : (
          <ul className="space-y-3">
            {data.categories.map((c) => {
              const pct = c.slots ? Math.round((c.usedSlots / c.slots) * 100) : 0;
              return (
                <li key={c.categoryId}>
                  <div className="flex justify-between text-xs mb-1">
                    <span className="font-semibold text-[#0B3B5A]">{c.name} · {c.referenceYear}</span>
                    <span className="text-[#16232D]/70">{c.usedSlots} de {c.slots} ({c.availableSlots} {c.availableSlots === 1 ? 'livre' : 'livres'})</span>
                  </div>
                  <div className="h-3 rounded-full bg-[#F1F6F6] overflow-hidden" role="img" aria-label={`${pct}% ocupado`}>
                    <div className="h-full rounded-full" style={{ width: `${Math.min(100, pct)}%`, background: c.color || '#2F7D24' }} />
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
      <p className="text-[11px] text-[#16232D]/55">
        Indicadores de contratos, receitas, divulgações e contrapartidas chegam nas próximas fases do módulo.
      </p>
    </div>
  );
};

const SettingsPanel: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const [s, setS] = useState<SponsorshipSettings | null>(null);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    sponsorshipApi.getSettings(tenantId).then(setS).catch((e: Error) => setError(e.message));
  }, [tenantId]);
  if (error && !s) return <ErrorBox text={error} />;
  if (!s) return <Spinner />;
  return (
    <div className={`${cardClass} space-y-4 max-w-xl`}>
      <Field label="Validade padrão dos convites (dias)" hint="Entre 1 e 180 dias. Pode ser alterada em cada convite.">
        <input type="number" min={1} max={180} className={inputClass} value={s.inviteValidityDays} onChange={(e) => setS({ ...s, inviteValidityDays: Number(e.target.value) })} />
      </Field>
      <Field label="E-mail para avisos de novos cadastros" hint="Em branco: usa o e-mail do administrador principal.">
        <input type="email" className={inputClass} value={s.notifyEmail} onChange={(e) => setS({ ...s, notifyEmail: e.target.value })} />
      </Field>
      {error && <ErrorBox text={error} />}
      {saved && <p className="text-sm text-[#2F7D24]">Configurações salvas.</p>}
      <button
        type="button"
        disabled={saving}
        className={btnPrimary}
        onClick={async () => {
          setSaving(true);
          setError('');
          setSaved(false);
          try {
            setS(await sponsorshipApi.saveSettings(tenantId, s));
            setSaved(true);
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Falha ao salvar.');
          } finally {
            setSaving(false);
          }
        }}
      >
        Salvar configurações
      </button>
    </div>
  );
};

export const SponsorshipModule: React.FC<{ tenantId: string; onPublicChange?: () => void }> = ({ tenantId, onPublicChange }) => {
  const [tab, setTab] = useState<Tab>('dashboard');
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-[#0B3B5A] text-white p-4 flex items-start gap-3">
        <Users className="w-5 h-5 text-[#8BC34A] shrink-0 mt-0.5" />
        <p className="text-xs leading-relaxed text-white/85">
          Área restrita ao administrador responsável. Dados do representante legal, contratação e observações internas
          ficam guardados no servidor e nunca aparecem no aplicativo dos moradores.
        </p>
      </div>
      <nav className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Seções de Patrocínios">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`shrink-0 min-h-[40px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
              tab === id ? 'bg-[#2F7D24] text-white' : 'bg-white border border-[#0B3B5A]/15 text-[#0B3B5A] hover:bg-[#F1F6F6]'
            }`}
            aria-current={tab === id ? 'page' : undefined}
          >
            <Icon className="w-4 h-4" /> {label}
          </button>
        ))}
      </nav>
      {tab === 'dashboard' && <Dashboard tenantId={tenantId} onGo={setTab} />}
      {tab === 'sponsors' && <SponsorshipSponsors tenantId={tenantId} onPublicChange={onPublicChange} />}
      {tab === 'invites' && <SponsorshipInvites tenantId={tenantId} onApproved={() => setTab('sponsors')} />}
      {tab === 'categories' && <SponsorshipCategories tenantId={tenantId} />}
      {tab === 'settings' && <SettingsPanel tenantId={tenantId} />}
    </div>
  );
};
