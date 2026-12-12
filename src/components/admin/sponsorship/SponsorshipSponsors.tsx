/**
 * CHÁCARA CONECTA — PATROCINADORES: LISTA E CADASTRO EM 7 ABAS (super admin)
 * Reaproveita os patrocinadores já existentes na vitrine (sem duplicar) e completa o cadastro privado.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Eye, EyeOff, Plus, Search } from 'lucide-react';
import {
  COUNTERPART_FREQUENCY_LABELS,
  emptyContracting,
  emptySignupData,
  formatCentsBrl,
  parseBrlToCents,
  PAYMENT_METHOD_LABELS,
  SPONSOR_HISTORY_LABELS,
  type PaymentMethod,
  type SponsorCategoryWithUsage,
  type SponsorContracting,
  type SponsorHistoryEntry,
  type SponsorSignupData,
} from '../../../../shared/sponsorship';
import { sponsorshipApi, type SponsorListItem } from '../../../services/sponsorshipService';
import { uploadManagedImage } from '../../../services/imageUpload';
import {
  BenefitFields,
  CompanyFields,
  ContactsFields,
  Field,
  inputClass,
  RepresentativeFields,
  VisualFields,
  type MaterialAdapter,
} from '../../sponsorship/SponsorProfileForms';
import { Badge, btnPrimary, btnSecondary, cardClass, ErrorBox, Spinner } from './ui';

const TABS = [
  'Dados empresariais',
  'Contatos',
  'Representante legal',
  'Identidade visual',
  'Contratação',
  'Clube de Benefícios',
  'Histórico',
] as const;

const STATUS_LABEL: Record<string, { label: string; tone: 'green' | 'gray' | 'red' }> = {
  active: { label: 'Publicado', tone: 'green' },
  inactive: { label: 'Não publicado', tone: 'gray' },
  paused: { label: 'Pausado', tone: 'gray' },
  expired: { label: 'Encerrado', tone: 'red' },
};

const ContractingFields: React.FC<{
  value: SponsorContracting;
  onChange: (p: Partial<SponsorContracting>) => void;
  categories: SponsorCategoryWithUsage[];
}> = ({ value, onChange, categories }) => {
  const [money, setMoney] = useState(value.totalValueCents ? (value.totalValueCents / 100).toFixed(2).replace('.', ',') : '');
  const category = categories.find((c) => c.categoryId === value.categoryId);
  return (
    <div className="space-y-4">
      <p className="text-xs text-[#16232D]/65">
        Dados internos da contratação (privados). Contratos em PDF e o cronograma de recebimentos chegam na Fase 2.
      </p>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <Field label="Categoria de patrocínio" className="sm:col-span-2">
          <select
            className={inputClass}
            value={value.categoryId}
            onChange={(e) => {
              const c = categories.find((x) => x.categoryId === e.target.value);
              onChange({
                categoryId: e.target.value,
                ...(c ? { referenceYear: c.referenceYear, startDate: value.startDate || c.validFrom, endDate: value.endDate || c.validUntil } : {}),
              });
            }}
          >
            <option value="">Sem categoria (patrocinador antigo)</option>
            {categories.map((c) => (
              <option key={c.categoryId} value={c.categoryId}>
                {c.name} · {c.referenceYear} ({c.availableSlots} livres)
              </option>
            ))}
          </select>
        </Field>
        <Field label="Ano de referência"><input type="number" className={inputClass} value={value.referenceYear} onChange={(e) => onChange({ referenceYear: Number(e.target.value) })} /></Field>
        <Field label="Data de início"><input type="date" className={inputClass} value={value.startDate} onChange={(e) => onChange({ startDate: e.target.value })} /></Field>
        <Field label="Data de encerramento"><input type="date" className={inputClass} value={value.endDate} onChange={(e) => onChange({ endDate: e.target.value })} /></Field>
        <Field label="Valor total contratado (R$)" hint={value.totalValueCents ? formatCentsBrl(value.totalValueCents) : undefined}>
          <input
            className={inputClass}
            inputMode="decimal"
            placeholder="0,00"
            value={money}
            onChange={(e) => {
              setMoney(e.target.value);
              onChange({ totalValueCents: parseBrlToCents(e.target.value) });
            }}
          />
        </Field>
        <Field label="Forma de pagamento">
          <select className={inputClass} value={value.paymentMethod} onChange={(e) => onChange({ paymentMethod: e.target.value as PaymentMethod })}>
            <option value="">A definir</option>
            {Object.entries(PAYMENT_METHOD_LABELS).map(([k, l]) => (
              <option key={k} value={k}>{l}</option>
            ))}
          </select>
        </Field>
        <Field label="Número de parcelas"><input type="number" min={1} max={60} className={inputClass} value={value.installments} onChange={(e) => onChange({ installments: Number(e.target.value) })} /></Field>
        <Field label="Dia de vencimento" hint="De 1 a 28."><input type="number" min={1} max={28} className={inputClass} value={value.dueDay} onChange={(e) => onChange({ dueDay: Number(e.target.value) })} /></Field>
        <label className="flex items-center gap-2 text-sm text-[#0B3B5A] sm:col-span-2 lg:col-span-3">
          <input type="checkbox" className="w-4 h-4 accent-[#2F7D24]" checked={value.segmentExclusivity} onChange={(e) => onChange({ segmentExclusivity: e.target.checked })} />
          Exclusividade por segmento contratada
        </label>
      </div>
      {category && category.counterparts.length > 0 && (
        <div className="rounded-xl bg-[#F8FBFB] border border-[#0B3B5A]/10 p-3">
          <p className="text-xs font-semibold text-[#0B3B5A] mb-1.5">Contrapartidas da categoria {category.name}</p>
          <ul className="text-xs text-[#16232D]/80 space-y-0.5 list-disc pl-5">
            {category.counterparts.map((cp) => (
              <li key={cp.id}>
                {cp.label} — {COUNTERPART_FREQUENCY_LABELS[cp.frequency]}
                {cp.quantity > 1 ? ` (${cp.quantity}×)` : ''}
                {cp.requiresAuthorization ? ' · exige autorização' : ''}
              </li>
            ))}
          </ul>
        </div>
      )}
      <Field label="Contrapartidas (ajustes deste patrocinador)">
        <textarea className={`${inputClass} py-2 min-h-[80px]`} value={value.counterpartsNotes} onChange={(e) => onChange({ counterpartsNotes: e.target.value })} />
      </Field>
      <Field label="Condições especiais">
        <textarea className={`${inputClass} py-2 min-h-[80px]`} value={value.specialConditions} onChange={(e) => onChange({ specialConditions: e.target.value })} />
      </Field>
      <Field label="Observações internas">
        <textarea className={`${inputClass} py-2 min-h-[80px]`} value={value.internalNotes} onChange={(e) => onChange({ internalNotes: e.target.value })} />
      </Field>
    </div>
  );
};

const HistoryPanel: React.FC<{ tenantId: string; sponsorId: string; history: SponsorHistoryEntry[]; onAdded: (e: SponsorHistoryEntry) => void }> = ({
  tenantId,
  sponsorId,
  history,
  onAdded,
}) => {
  const [text, setText] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-2">
        <textarea className={`${inputClass} py-2 min-h-[64px] flex-1`} placeholder="Nova observação administrativa…" value={text} onChange={(e) => setText(e.target.value)} />
        <button
          type="button"
          className={btnPrimary}
          disabled={busy || text.trim().length < 2}
          onClick={async () => {
            setBusy(true);
            setError('');
            try {
              const r = await sponsorshipApi.addNote(tenantId, sponsorId, text);
              onAdded(r.entry);
              setText('');
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Falha.');
            } finally {
              setBusy(false);
            }
          }}
        >
          Registrar
        </button>
      </div>
      {error && <ErrorBox text={error} />}
      {history.length === 0 ? (
        <p className="text-sm text-[#16232D]/70">Sem registros ainda.</p>
      ) : (
        <ol className="space-y-2">
          {history.map((h) => (
            <li key={h.entryId} className="rounded-xl bg-[#F8FBFB] border border-[#0B3B5A]/10 p-3">
              <p className="text-[11px] text-[#16232D]/60">
                {new Date(h.createdAt).toLocaleString('pt-BR')} · {SPONSOR_HISTORY_LABELS[h.type] || h.type}
              </p>
              <p className="text-sm text-[#0B3B5A] whitespace-pre-line">{h.summary}</p>
            </li>
          ))}
        </ol>
      )}
      <p className="text-[11px] text-[#16232D]/55">Contratos, pagamentos, campanhas e contrapartidas entram neste histórico nas próximas fases.</p>
    </div>
  );
};

const Editor: React.FC<{
  tenantId: string;
  sponsorId: string | null;
  categories: SponsorCategoryWithUsage[];
  onBack: () => void;
  onSaved: () => void;
}> = ({ tenantId, sponsorId, categories, onBack, onSaved }) => {
  const [tab, setTab] = useState(0);
  const [profile, setProfile] = useState<SponsorSignupData | null>(sponsorId ? null : emptySignupData());
  const [contracting, setContracting] = useState<SponsorContracting>(emptyContracting(new Date().getFullYear() + 1));
  const [displayOrder, setDisplayOrder] = useState(10);
  const [info, setInfo] = useState<SponsorListItem | null>(null);
  const [history, setHistory] = useState<SponsorHistoryEntry[]>([]);
  const [error, setError] = useState('');
  const [ok, setOk] = useState('');
  const [busy, setBusy] = useState(false);
  const [currentId, setCurrentId] = useState(sponsorId);
  const [window_, setWindow] = useState({ from: '', until: '' });

  const load = useCallback(async (id: string) => {
    const d = await sponsorshipApi.sponsorDetail(tenantId, id);
    const { record } = d;
    setProfile({ company: record.company, contacts: record.contacts, representative: record.representative, visual: record.visual, benefit: record.benefit });
    setContracting(record.contracting);
    setDisplayOrder(d.displayOrder);
    setInfo(d.sponsor);
    setHistory(d.history);
    setWindow({ from: d.sponsor.validFrom, until: d.sponsor.validUntil });
  }, [tenantId]);

  useEffect(() => {
    if (sponsorId) load(sponsorId).catch((e: Error) => setError(e.message));
  }, [sponsorId, load]);

  const adapter: MaterialAdapter = useMemo(
    () => ({
      allowDocuments: false,
      upload: (slot, file) =>
        uploadManagedImage(slot === 'logo' || slot === 'logoTransparent' ? 'sponsorLogo' : 'sponsorBanner', tenantId, file),
      preview: (ref) => ref,
    }),
    [tenantId],
  );

  if (!profile) return error ? <ErrorBox text={error} /> : <Spinner />;

  const patch = <K extends keyof SponsorSignupData>(key: K) => (p: Partial<SponsorSignupData[K]>) =>
    setProfile((d) => (d ? { ...d, [key]: { ...d[key], ...p } } : d));

  const save = async () => {
    setBusy(true);
    setError('');
    setOk('');
    try {
      if (currentId) {
        await sponsorshipApi.saveSponsor(tenantId, currentId, profile, contracting, displayOrder);
        await load(currentId);
      } else {
        const r = await sponsorshipApi.createSponsor(tenantId, profile, contracting);
        setCurrentId(r.sponsorId);
        await load(r.sponsorId);
      }
      setOk('Cadastro salvo.');
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao salvar.');
    } finally {
      setBusy(false);
    }
  };

  const togglePublish = async () => {
    if (!currentId || !info) return;
    setBusy(true);
    setError('');
    setOk('');
    try {
      if (info.status === 'active') await sponsorshipApi.unpublish(tenantId, currentId);
      else await sponsorshipApi.publish(tenantId, currentId, window_.from, window_.until);
      await load(currentId);
      setOk(info.status === 'active' ? 'Retirado da vitrine.' : 'Publicado na vitrine dos moradores.');
      onSaved();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha.');
    } finally {
      setBusy(false);
    }
  };

  const st = STATUS_LABEL[info?.status || 'inactive'] || STATUS_LABEL.inactive;

  return (
    <div className="space-y-4">
      <button type="button" className={btnSecondary} onClick={onBack}>
        <ArrowLeft className="w-4 h-4" /> Voltar à lista
      </button>

      <div className={`${cardClass} flex flex-col lg:flex-row lg:items-end gap-3`}>
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-editorial text-xl font-semibold text-[#0B3B5A]">{profile.company.tradeName || 'Novo patrocinador'}</h3>
            {info && <Badge tone={st.tone}>{st.label}</Badge>}
          </div>
          {info && <p className="text-xs text-[#16232D]/60">{info.category}</p>}
        </div>
        {currentId && info && (
          <div className="flex flex-wrap items-end gap-2">
            <Field label="Exibir de"><input type="date" className={inputClass} value={window_.from} onChange={(e) => setWindow({ ...window_, from: e.target.value })} /></Field>
            <Field label="até"><input type="date" className={inputClass} value={window_.until} onChange={(e) => setWindow({ ...window_, until: e.target.value })} /></Field>
            <Field label="Ordem"><input type="number" min={0} max={999} className={`${inputClass} w-20`} value={displayOrder} onChange={(e) => setDisplayOrder(Number(e.target.value))} /></Field>
            <button type="button" className={info.status === 'active' ? btnSecondary : btnPrimary} disabled={busy} onClick={togglePublish}>
              {info.status === 'active' ? <><EyeOff className="w-4 h-4" /> Retirar da vitrine</> : <><Eye className="w-4 h-4" /> Publicar</>}
            </button>
          </div>
        )}
      </div>

      <nav className="flex gap-1.5 overflow-x-auto pb-1" aria-label="Abas do cadastro">
        {TABS.map((t, i) => (
          <button
            key={t}
            type="button"
            disabled={i === 6 && !currentId}
            onClick={() => setTab(i)}
            className={`shrink-0 min-h-[38px] px-3 rounded-xl text-xs font-semibold cursor-pointer disabled:opacity-40 ${
              tab === i ? 'bg-[#0B3B5A] text-white' : 'bg-white border border-[#0B3B5A]/15 text-[#0B3B5A]'
            }`}
          >
            {i + 1}. {t}
          </button>
        ))}
      </nav>

      <div className={cardClass}>
        {tab === 0 && <CompanyFields value={profile.company} onChange={patch('company')} />}
        {tab === 1 && <ContactsFields value={profile.contacts} onChange={patch('contacts')} />}
        {tab === 2 && <RepresentativeFields value={profile.representative} onChange={patch('representative')} />}
        {tab === 3 && <VisualFields value={profile.visual} onChange={patch('visual')} adapter={adapter} />}
        {tab === 4 && <ContractingFields value={contracting} onChange={(p) => setContracting((c) => ({ ...c, ...p }))} categories={categories} />}
        {tab === 5 && <BenefitFields value={profile.benefit} onChange={patch('benefit')} adapter={adapter} canSetStatus />}
        {tab === 6 && currentId && (
          <HistoryPanel tenantId={tenantId} sponsorId={currentId} history={history} onAdded={(e) => setHistory((h) => [e, ...h])} />
        )}
      </div>

      {error && <ErrorBox text={error} />}
      {ok && <p className="text-sm text-[#2F7D24]">{ok}</p>}
      {tab !== 6 && (
        <div className="flex gap-2">
          <button type="button" className={btnPrimary} disabled={busy} onClick={save}>
            {currentId ? 'Salvar alterações' : 'Criar patrocinador'}
          </button>
          <p className="text-[11px] text-[#16232D]/55 self-center">Salvar não publica: a vitrine só muda ao clicar em Publicar.</p>
        </div>
      )}
    </div>
  );
};

export const SponsorshipSponsors: React.FC<{ tenantId: string; onPublicChange?: () => void }> = ({ tenantId, onPublicChange }) => {
  const [items, setItems] = useState<SponsorListItem[] | null>(null);
  const [categories, setCategories] = useState<SponsorCategoryWithUsage[]>([]);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<string | null | undefined>(undefined);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  const load = useCallback(() => {
    setError('');
    Promise.all([sponsorshipApi.listSponsors(tenantId), sponsorshipApi.listCategories(tenantId)])
      .then(([s, c]) => {
        setItems(s);
        setCategories(c);
      })
      .catch((e: Error) => setError(e.message));
  }, [tenantId]);
  useEffect(load, [load]);

  const visible = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (items || [])
      .filter((s) => statusFilter === 'all' || s.status === statusFilter)
      .filter((s) => !term || `${s.companyName} ${s.legalName} ${s.category}`.toLowerCase().includes(term))
      .sort((a, b) => (a.tier === 'master' ? -1 : 0) - (b.tier === 'master' ? -1 : 0) || a.companyName.localeCompare(b.companyName, 'pt-BR'));
  }, [items, q, statusFilter]);

  if (editing !== undefined) {
    return (
      <Editor
        tenantId={tenantId}
        sponsorId={editing}
        categories={categories}
        onBack={() => {
          setEditing(undefined);
          load();
        }}
        onSaved={() => onPublicChange?.()}
      />
    );
  }

  return (
    <div className="space-y-4">
      {error && <ErrorBox text={error} />}
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-3.5 text-[#16232D]/50" />
          <input className={`${inputClass} pl-9`} placeholder="Buscar por nome, razão social ou categoria" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className={`${inputClass} sm:w-48`} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filtrar por situação">
          <option value="all">Todas as situações</option>
          <option value="active">Publicados</option>
          <option value="inactive">Não publicados</option>
          <option value="expired">Encerrados</option>
        </select>
        <button type="button" className={btnPrimary} onClick={() => setEditing(null)}>
          <Plus className="w-4 h-4" /> Novo patrocinador
        </button>
      </div>
      {!items ? (
        <Spinner />
      ) : visible.length === 0 ? (
        <div className={`${cardClass} text-sm text-[#16232D]/70`}>
          {items.length === 0 ? 'Nenhum patrocinador ainda. Envie um convite ou cadastre manualmente.' : 'Nenhum resultado para o filtro.'}
        </div>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {visible.map((s) => {
            const st = STATUS_LABEL[s.status] || STATUS_LABEL.inactive;
            return (
              <li key={s.sponsorId}>
                <button type="button" onClick={() => setEditing(s.sponsorId)} className={`${cardClass} w-full text-left flex items-center gap-3 hover:bg-[#F8FBFB] cursor-pointer`}>
                  <div className="w-14 h-14 rounded-xl border border-[#0B3B5A]/10 bg-[#F8FBFB] flex items-center justify-center overflow-hidden shrink-0">
                    {s.logoUrl ? <img src={s.logoUrl} alt="" className="max-w-full max-h-full object-contain" /> : <span className="text-xs text-[#16232D]/50">sem logo</span>}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[#0B3B5A] truncate">{s.companyName}</p>
                    <p className="text-xs text-[#16232D]/60 truncate">{s.category}</p>
                    <div className="flex flex-wrap gap-1.5 mt-1">
                      <Badge tone={st.tone}>{st.label}</Badge>
                      {!s.hasPrivateRecord && <Badge tone="amber">Cadastro incompleto</Badge>}
                    </div>
                  </div>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};
