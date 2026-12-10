/**
 * Painel do gestor: programação da Feira Orgânica (dia da semana, horário, ligar/desligar,
 * cancelar datas específicas).
 */

import React, { useEffect, useState } from 'react';
import { CalendarX, Leaf, Loader2 } from 'lucide-react';
import {
  formatFairHours,
  upcomingFairDates,
  validateOrganicFairConfig,
  WEEKDAY_LABELS,
  type OrganicFairConfig,
} from '../../domain/organicFair';
import { loadOrganicFair, saveOrganicFair } from '../../services/organicFairService';

function formatDate(key: string): string {
  const [, m, d] = key.split('-');
  return `${d}/${m}`;
}

export const AdminOrganicFairCard: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const [config, setConfig] = useState<OrganicFairConfig | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void loadOrganicFair(tenantId).then(setConfig);
  }, [tenantId]);

  if (!config) return null;

  const update = (patch: Partial<OrganicFairConfig>) => {
    setMessage(null);
    setConfig({ ...config, ...patch });
  };

  const toggleSkip = (date: string) => {
    const skip = config.skipDates.includes(date)
      ? config.skipDates.filter((d) => d !== date)
      : [...config.skipDates, date];
    update({ skipDates: skip });
  };

  const save = async () => {
    const v = validateOrganicFairConfig(config);
    if (!v.valid) {
      setMessage({ ok: false, text: v.errors.join(' ') });
      return;
    }
    setSaving(true);
    try {
      await saveOrganicFair(tenantId, config);
      setMessage({ ok: true, text: 'Programação da feira salva.' });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Não foi possível salvar.' });
    } finally {
      setSaving(false);
    }
  };

  const nextDates = upcomingFairDates(config, new Date(), 6);

  return (
    <section className="rounded-2xl bg-white border border-[#0B3B5A]/10 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Leaf className="w-5 h-5 text-[#2F7D24]" />
          <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A]">Feira Orgânica · entrada do Chácara</h3>
        </div>
        <label className="inline-flex items-center gap-2 text-sm font-semibold text-[#0B3B5A] cursor-pointer">
          <input
            type="checkbox"
            checked={config.enabled}
            onChange={(e) => update({ enabled: e.target.checked })}
            className="w-5 h-5 accent-[#2F7D24]"
          />
          {config.enabled ? 'Ativa' : 'Desligada'}
        </label>
      </div>

      <p className="text-xs text-[#16232D]/70">
        No dia da feira, os moradores veem um aviso no topo do app até o fim do horário.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <label className="text-xs font-semibold text-[#0B3B5A] space-y-1">
          <span>Dia da semana</span>
          <select
            value={config.weekday}
            onChange={(e) => update({ weekday: Number(e.target.value) })}
            className="w-full min-h-[42px] rounded-xl border border-[#0B3B5A]/20 px-3 text-sm font-normal bg-white"
          >
            {WEEKDAY_LABELS.map((label, i) => (
              <option key={label} value={i}>
                Toda {label}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs font-semibold text-[#0B3B5A] space-y-1">
          <span>Começa</span>
          <input
            type="time"
            value={config.startTime}
            onChange={(e) => update({ startTime: e.target.value })}
            className="w-full min-h-[42px] rounded-xl border border-[#0B3B5A]/20 px-3 text-sm font-normal"
          />
        </label>
        <label className="text-xs font-semibold text-[#0B3B5A] space-y-1">
          <span>Termina</span>
          <input
            type="time"
            value={config.endTime}
            onChange={(e) => update({ endTime: e.target.value })}
            className="w-full min-h-[42px] rounded-xl border border-[#0B3B5A]/20 px-3 text-sm font-normal"
          />
        </label>
      </div>

      {config.enabled && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-[#0B3B5A]">
            Próximas feiras ({formatFairHours(config.startTime, config.endTime)}) — toque para cancelar uma data:
          </p>
          <div className="flex flex-wrap gap-2">
            {nextDates.map((d) => {
              const skipped = config.skipDates.includes(d);
              return (
                <button
                  key={d}
                  type="button"
                  onClick={() => toggleSkip(d)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-1 cursor-pointer ${
                    skipped
                      ? 'bg-red-50 border-red-200 text-red-700 line-through'
                      : 'bg-[#2F7D24]/10 border-[#2F7D24]/30 text-[#2F7D24]'
                  }`}
                >
                  {skipped && <CalendarX className="w-3.5 h-3.5" />}
                  {formatDate(d)}
                  {skipped ? ' · sem feira' : ''}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {message && (
        <p className={`text-xs rounded-xl px-3 py-2 ${message.ok ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-800'}`}>
          {message.text}
        </p>
      )}

      <button
        type="button"
        disabled={saving}
        onClick={() => void save()}
        className="min-h-[44px] px-5 rounded-xl bg-[#2F7D24] text-white text-sm font-semibold disabled:opacity-60 inline-flex items-center gap-2 cursor-pointer"
      >
        {saving && <Loader2 className="w-4 h-4 animate-spin" />}
        Salvar programação da feira
      </button>
    </section>
  );
};
