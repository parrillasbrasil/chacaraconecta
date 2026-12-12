/**
 * CHÁCARA CONECTA — CATEGORIAS E COTAS DE PATROCÍNIO (super admin)
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Plus, Sparkles, Trash2 } from 'lucide-react';
import {
  COUNTERPART_FREQUENCY_LABELS,
  formatCentsBrl,
  parseBrlToCents,
  type CounterpartFrequency,
  type SponsorCategory,
  type SponsorCategoryWithUsage,
} from '../../../../shared/sponsorship';
import { sponsorshipApi } from '../../../services/sponsorshipService';
import { Field, inputClass } from '../../sponsorship/SponsorProfileForms';
import { btnPrimary, btnSecondary, cardClass, ErrorBox, Spinner } from './ui';

function blankCategory(tenantId: string): SponsorCategory {
  const year = new Date().getFullYear() + 1;
  return {
    categoryId: '', tenantId, name: '', description: '', slots: 1, referencePriceCents: 0, displayPriority: 20,
    color: '#2F7D24', displayTier: 'official', counterparts: [], advertisingFrequency: '', referenceYear: year,
    validFrom: `${year}-01-01`, validUntil: `${year}-12-31`, status: 'active',
  };
}

const CategoryEditor: React.FC<{
  tenantId: string;
  initial: SponsorCategory;
  onDone: () => void;
  onCancel: () => void;
}> = ({ tenantId, initial, onDone, onCancel }) => {
  const [c, setC] = useState<SponsorCategory>(initial);
  const [price, setPrice] = useState(initial.referencePriceCents ? (initial.referencePriceCents / 100).toFixed(2).replace('.', ',') : '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const set = (p: Partial<SponsorCategory>) => setC((x) => ({ ...x, ...p }));

  const save = async () => {
    setSaving(true);
    setError('');
    try {
      const body = { ...c, referencePriceCents: parseBrlToCents(price) };
      if (c.categoryId) await sponsorshipApi.saveCategory(tenantId, body);
      else await sponsorshipApi.createCategory(tenantId, body);
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao salvar.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className={`${cardClass} space-y-4`}>
      <h3 className="text-sm font-semibold text-[#0B3B5A]">{c.categoryId ? `Editar: ${initial.name}` : 'Nova categoria'}</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
        <Field label="Nome da categoria *"><input className={inputClass} value={c.name} onChange={(e) => set({ name: e.target.value })} /></Field>
        <Field label="Ano de referência"><input type="number" className={inputClass} value={c.referenceYear} onChange={(e) => set({ referenceYear: Number(e.target.value) })} /></Field>
        <Field label="Quantidade de vagas"><input type="number" min={0} className={inputClass} value={c.slots} onChange={(e) => set({ slots: Number(e.target.value) })} /></Field>
        <Field label="Preço de referência (R$)" hint="Privado. Não aparece no app."><input className={inputClass} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0,00" /></Field>
        <Field label="Prioridade de exibição" hint="Menor aparece primeiro."><input type="number" min={0} max={999} className={inputClass} value={c.displayPriority} onChange={(e) => set({ displayPriority: Number(e.target.value) })} /></Field>
        <Field label="Cor identificadora">
          <input type="color" className={`${inputClass} p-1`} value={c.color} onChange={(e) => set({ color: e.target.value })} />
        </Field>
        <Field label="Destaque na vitrine">
          <select className={inputClass} value={c.displayTier} onChange={(e) => set({ displayTier: e.target.value === 'master' ? 'master' : 'official' })}>
            <option value="official">Padrão (como Oficial)</option>
            <option value="master">Máximo (como Master)</option>
          </select>
        </Field>
        <Field label="Início da vigência"><input type="date" className={inputClass} value={c.validFrom} onChange={(e) => set({ validFrom: e.target.value })} /></Field>
        <Field label="Fim da vigência"><input type="date" className={inputClass} value={c.validUntil} onChange={(e) => set({ validUntil: e.target.value })} /></Field>
        <Field label="Situação">
          <select className={inputClass} value={c.status} onChange={(e) => set({ status: e.target.value === 'inactive' ? 'inactive' : 'active' })}>
            <option value="active">Ativa</option>
            <option value="inactive">Inativa</option>
          </select>
        </Field>
        <Field label="Frequência de publicidade" className="sm:col-span-2">
          <input className={inputClass} value={c.advertisingFrequency} onChange={(e) => set({ advertisingFrequency: e.target.value })} />
        </Field>
        <Field label="Descrição" className="sm:col-span-2 lg:col-span-3">
          <textarea className={`${inputClass} py-2 min-h-[72px]`} value={c.description} onChange={(e) => set({ description: e.target.value })} />
        </Field>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-semibold text-[#0B3B5A]">Contrapartidas da categoria</p>
        <p className="text-[11px] text-[#16232D]/60">
          Marque "exige autorização" para espaços comuns ou canais de terceiros: nenhuma divulgação desse tipo é considerada autorizada automaticamente.
        </p>
        {c.counterparts.map((cp, i) => (
          <div key={cp.id} className="grid grid-cols-1 sm:grid-cols-[1fr_170px_70px_auto_auto] gap-2 items-center rounded-xl bg-[#F8FBFB] border border-[#0B3B5A]/10 p-2">
            <input className={inputClass} value={cp.label} onChange={(e) => set({ counterparts: c.counterparts.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
            <select className={inputClass} value={cp.frequency} onChange={(e) => set({ counterparts: c.counterparts.map((x, j) => (j === i ? { ...x, frequency: e.target.value as CounterpartFrequency } : x)) })}>
              {Object.entries(COUNTERPART_FREQUENCY_LABELS).map(([k, l]) => (
                <option key={k} value={k}>{l}</option>
              ))}
            </select>
            <input type="number" min={1} max={99} aria-label="Quantidade" className={inputClass} value={cp.quantity} onChange={(e) => set({ counterparts: c.counterparts.map((x, j) => (j === i ? { ...x, quantity: Number(e.target.value) } : x)) })} />
            <label className="text-xs text-[#0B3B5A] inline-flex items-center gap-1.5 px-1">
              <input type="checkbox" className="accent-[#2F7D24]" checked={cp.requiresAuthorization} onChange={(e) => set({ counterparts: c.counterparts.map((x, j) => (j === i ? { ...x, requiresAuthorization: e.target.checked } : x)) })} />
              exige autorização
            </label>
            <button type="button" aria-label="Remover contrapartida" onClick={() => set({ counterparts: c.counterparts.filter((_, j) => j !== i) })} className="p-2 text-red-700 cursor-pointer">
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}
        <button
          type="button"
          className={btnSecondary}
          onClick={() => set({ counterparts: [...c.counterparts, { id: `cp-${Date.now().toString(36)}`, label: '', frequency: 'per_contract', quantity: 1, requiresAuthorization: false }] })}
        >
          <Plus className="w-4 h-4" /> Adicionar contrapartida
        </button>
      </div>

      {error && <ErrorBox text={error} />}
      <div className="flex gap-2">
        <button type="button" className={btnPrimary} disabled={saving} onClick={save}>Salvar categoria</button>
        <button type="button" className={btnSecondary} onClick={onCancel}>Cancelar</button>
      </div>
    </div>
  );
};

export const SponsorshipCategories: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const [items, setItems] = useState<SponsorCategoryWithUsage[] | null>(null);
  const [error, setError] = useState('');
  const [editing, setEditing] = useState<SponsorCategory | null>(null);
  const [seedYear, setSeedYear] = useState(new Date().getFullYear() + 1);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    setError('');
    sponsorshipApi.listCategories(tenantId).then(setItems).catch((e: Error) => setError(e.message));
  }, [tenantId]);
  useEffect(load, [load]);

  if (editing) {
    return <CategoryEditor tenantId={tenantId} initial={editing} onCancel={() => setEditing(null)} onDone={() => { setEditing(null); load(); }} />;
  }

  return (
    <div className="space-y-4">
      {error && <ErrorBox text={error} />}
      <div className="flex flex-wrap gap-2 items-end">
        <button type="button" className={btnPrimary} onClick={() => setEditing(blankCategory(tenantId))}>
          <Plus className="w-4 h-4" /> Nova categoria
        </button>
        <div className="flex gap-2 items-end">
          <Field label="Ano">
            <input type="number" className={`${inputClass} w-28`} value={seedYear} onChange={(e) => setSeedYear(Number(e.target.value))} />
          </Field>
          <button
            type="button"
            className={btnSecondary}
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              setError('');
              try {
                await sponsorshipApi.seedCategories(tenantId, seedYear);
                load();
              } catch (e) {
                setError(e instanceof Error ? e.message : 'Falha.');
              } finally {
                setBusy(false);
              }
            }}
          >
            <Sparkles className="w-4 h-4" /> Criar categorias iniciais (1 Master + 6 Oficiais)
          </button>
        </div>
      </div>

      {!items ? (
        <Spinner />
      ) : items.length === 0 ? (
        <div className={`${cardClass} text-sm text-[#16232D]/70`}>Nenhuma categoria ainda. Use "Criar categorias iniciais" para começar com Master e Oficial.</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {items.map((c) => (
            <div key={c.categoryId} className={`${cardClass} space-y-2`} style={{ borderLeft: `6px solid ${c.color}` }}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-semibold text-[#0B3B5A]">{c.name}</p>
                  <p className="text-xs text-[#16232D]/60">
                    {c.referenceYear} · {c.status === 'active' ? 'Ativa' : 'Inativa'} · prioridade {c.displayPriority}
                  </p>
                </div>
                <button type="button" className={btnSecondary} onClick={() => setEditing(c)}>Editar</button>
              </div>
              <p className="text-sm text-[#0B3B5A]">
                <strong>{c.usedSlots}</strong> de {c.slots} cotas ocupadas · <strong>{c.availableSlots}</strong> disponíveis
              </p>
              <p className="text-xs text-[#16232D]/70">
                Preço de referência: {c.referencePriceCents ? formatCentsBrl(c.referencePriceCents) : 'não definido'} · {c.counterparts.length} contrapartidas
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
