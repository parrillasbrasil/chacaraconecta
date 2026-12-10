/**
 * CHÁCARA CONECTA — COLAR AGENDA DE FOOD TRUCKS
 * O gestor cola um texto ("01/12 - Marios Pastel" por linha), confere a prévia e salva tudo de uma vez.
 */

import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ClipboardPaste, Loader2, Plus, X } from 'lucide-react';
import { useTenant } from '../../context/TenantContext';
import { buildScheduleImportPreview, type ScheduleImportRow } from '../../domain/foodScheduleImport';

interface Props {
  onClose: () => void;
  /** Chamado após salvar, com a primeira data importada (para o calendário mostrar o mês). */
  onImported: (firstDate: string | null, message: string) => void;
}

const DEFAULT_TIME = '18h00 às 22h30';

function formatDay(date: string): string {
  const [, m, d] = date.split('-');
  return `${d}/${m}`;
}

export const FoodScheduleImportModal: React.FC<Props> = ({ onClose, onImported }) => {
  const { activeTenant, adminFoodPartners, foodSchedules, saveFoodTruckSchedule } = useTenant();
  const partners = useMemo(
    () => adminFoodPartners.filter((p) => p.status === 'active'),
    [adminFoodPartners],
  );
  const [text, setText] = useState('');
  const [rows, setRows] = useState<Array<ScheduleImportRow & { ignored: boolean }> | null>(null);
  const [timeRange, setTimeRange] = useState('');
  const [location, setLocation] = useState('Entrada do Chácara');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const partnerName = (id: string) => partners.find((p) => p.partnerId === id)?.name || id;

  const readText = () => {
    setError(null);
    const preview = buildScheduleImportPreview(
      text,
      partners.map((p) => ({ partnerId: p.partnerId, name: p.name })),
      foodSchedules.map((s) => ({ partnerId: s.partnerId, date: s.date, status: s.status })),
      new Date(),
    ).filter((r) => r.status !== 'no_date');
    if (preview.length === 0) {
      setError('Nenhuma linha com data encontrada. Use o formato "01/12 - Nome do food truck".');
      return;
    }
    setRows(preview.map((r) => ({ ...r, ignored: r.status !== 'ok' })));
  };

  const updateRow = (idx: number, patch: Partial<ScheduleImportRow & { ignored: boolean }>) => {
    setRows((prev) => prev && prev.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  };

  const toSave = (rows || []).filter((r) => !r.ignored && r.partnerIds.length > 0);
  const totalSchedules = toSave.reduce((n, r) => n + r.partnerIds.length, 0);

  const save = async () => {
    setSaving(true);
    setError(null);
    let ok = 0;
    const failures: string[] = [];
    let seq = 0;
    for (const row of toSave) {
      for (const partnerId of row.partnerIds) {
        const partner = partners.find((p) => p.partnerId === partnerId);
        const res = await saveFoodTruckSchedule({
          tenantId: activeTenant.tenantId,
          scheduleId: `fts-${Date.now()}-${seq++}`,
          partnerId,
          partnerName: partner?.name || partnerId,
          date: row.date!,
          timeRange: timeRange.trim() || partner?.hours?.replace(/^Hoje\s*·\s*/i, '') || DEFAULT_TIME,
          location: location.trim() || 'Entrada do Chácara',
          highlightDish: '',
          notes: '',
          status: 'confirmed',
        });
        if (res.ok) ok++;
        else failures.push(`${formatDay(row.date!)} ${partner?.name || partnerId}: ${res.message}`);
      }
    }
    setSaving(false);
    if (failures.length > 0) {
      setError(`${ok} salvos. Falharam: ${failures.join(' · ')}`);
      return;
    }
    onImported(toSave[0]?.date ?? null, `${ok} agendamento(s) criado(s) a partir da agenda colada.`);
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true">
      <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A] inline-flex items-center gap-2">
              <ClipboardPaste className="w-5 h-5 text-[#2F7D24]" /> Colar agenda
            </h2>
            <p className="text-xs text-[#16232D]/70 mt-1">
              Uma linha por dia, ex.: <code>01/12 - Marios Pastel</code>. O sistema encontra os food trucks cadastrados.
            </p>
          </div>
          <button type="button" onClick={onClose} aria-label="Fechar" className="p-2 rounded-xl hover:bg-[#F1F6F6] cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {!rows ? (
          <>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              rows={10}
              placeholder={'01/12 Marios Pastel\n02/12 - Johnny Burger\n05/ Natal do Chácara'}
              className="w-full rounded-2xl border border-[#0B3B5A]/20 p-3 text-sm font-mono text-[#0B3B5A] focus:outline-none focus:ring-2 focus:ring-[#2F7D24]/40"
            />
            {error && <p className="text-xs text-red-700">{error}</p>}
            <button
              type="button"
              disabled={!text.trim()}
              onClick={readText}
              className="w-full min-h-[48px] rounded-2xl bg-[#2F7D24] text-white font-semibold disabled:opacity-50 cursor-pointer"
            >
              Ler agenda
            </button>
          </>
        ) : (
          <>
            <ul className="space-y-2">
              {rows.map((row, idx) => (
                <li
                  key={`${row.lineNo}-${idx}`}
                  className={`rounded-2xl border p-3 space-y-2 ${row.ignored ? 'border-[#0B3B5A]/10 bg-[#F8FBFB] opacity-70' : 'border-[#2F7D24]/30 bg-white'}`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-sm font-semibold text-[#0B3B5A] mr-2">{formatDay(row.date!)}</span>
                      <span className="text-xs text-[#16232D]/70">{row.text}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => updateRow(idx, { ignored: !row.ignored })}
                      className="text-xs font-semibold text-[#0B3B5A] underline shrink-0 cursor-pointer"
                    >
                      {row.ignored ? 'Incluir' : 'Ignorar'}
                    </button>
                  </div>

                  {row.status === 'duplicate' && (
                    <p className="text-[11px] text-amber-800 inline-flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> Já agendado neste dia — ignorado.
                    </p>
                  )}
                  {row.partnerIds.length === 0 && (
                    <p className="text-[11px] text-amber-800 inline-flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> Food truck não encontrado — escolha abaixo ou ignore.
                    </p>
                  )}

                  <div className="flex flex-wrap items-center gap-1.5">
                    {row.partnerIds.map((id) => (
                      <span key={id} className="inline-flex items-center gap-1 rounded-xl bg-[#2F7D24]/10 text-[#2F7D24] text-xs font-semibold px-2.5 py-1">
                        <CheckCircle2 className="w-3.5 h-3.5" /> {partnerName(id)}
                        <button
                          type="button"
                          aria-label={`Remover ${partnerName(id)}`}
                          onClick={() => {
                            const next = row.partnerIds.filter((p) => p !== id);
                            updateRow(idx, { partnerIds: next, ignored: next.length === 0 ? true : row.ignored });
                          }}
                          className="ml-0.5 cursor-pointer"
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    ))}
                    <label className="inline-flex items-center gap-1 text-xs text-[#0B3B5A]">
                      <Plus className="w-3.5 h-3.5" />
                      <select
                        value=""
                        onChange={(e) => {
                          const id = e.target.value;
                          if (!id || row.partnerIds.includes(id)) return;
                          updateRow(idx, { partnerIds: [...row.partnerIds, id], ignored: false });
                        }}
                        className="rounded-lg border border-[#0B3B5A]/15 bg-white px-2 py-1 text-xs"
                      >
                        <option value="">{row.partnerIds.length ? 'Adicionar truck' : 'Escolher truck'}</option>
                        {partners.map((p) => (
                          <option key={p.partnerId} value={p.partnerId}>
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </li>
              ))}
            </ul>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="text-xs font-semibold text-[#0B3B5A] space-y-1">
                <span>Horário (para todos)</span>
                <input
                  value={timeRange}
                  onChange={(e) => setTimeRange(e.target.value)}
                  placeholder="Vazio = horário cadastrado de cada truck"
                  className="w-full min-h-[42px] rounded-xl border border-[#0B3B5A]/20 px-3 text-sm font-normal"
                />
              </label>
              <label className="text-xs font-semibold text-[#0B3B5A] space-y-1">
                <span>Local (para todos)</span>
                <input
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-[#0B3B5A]/20 px-3 text-sm font-normal"
                />
              </label>
            </div>

            {error && <p className="text-xs text-red-700">{error}</p>}

            <div className="flex flex-col sm:flex-row gap-2">
              <button
                type="button"
                onClick={() => setRows(null)}
                className="min-h-[48px] px-4 rounded-2xl border border-[#0B3B5A]/15 text-sm font-semibold text-[#0B3B5A] cursor-pointer"
              >
                Voltar ao texto
              </button>
              <button
                type="button"
                disabled={saving || totalSchedules === 0}
                onClick={() => void save()}
                className="flex-1 min-h-[48px] rounded-2xl bg-[#2F7D24] text-white font-semibold disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                Salvar {totalSchedules} agendamento{totalSchedules === 1 ? '' : 's'}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
