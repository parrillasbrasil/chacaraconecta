/**
 * CHÁCARA CONECTA — PATROCÍNIOS › FINANCEIRO (Fase 2, só super admin)
 * Receitas de patrocínio: indicadores do ano, previsto × recebido por mês, saldo por patrocinador,
 * parcelas com pagamento manual (inclusive parcial), comprovantes, recibos, desconto/acréscimo,
 * cancelamento e renegociação. Sem gateway de pagamento. Recibo não é documento fiscal.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, FileText, Paperclip, RefreshCw, Receipt } from 'lucide-react';
import { formatCentsBrl, parseBrlToCents, PAYMENT_METHOD_LABELS, type PaymentMethod } from '../../../../shared/sponsorship';
import {
  formatDateBr,
  RECEIPT_DISCLAIMER,
  RECEIVABLE_STATUS_LABELS,
  type ReceivableDisplayStatus,
} from '../../../../shared/sponsorshipContracts';
import { contractsApi, openBlobUrl, type FinanceOverview, type ReceivableView } from '../../../services/sponsorshipContractsService';
import { Field, inputClass } from '../../sponsorship/SponsorProfileForms';
import { Badge, btnDanger, btnPrimary, btnSecondary, cardClass, ErrorBox, Spinner } from './ui';

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir.');
const MONTHS_SHORT = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
/** Paleta validada (light): previsto azul, recebido verde da marca. */
const SERIES = { expected: '#3E7CB1', received: '#2F7D24' };

export function receivableTone(r: Pick<ReceivableView, 'displayStatus' | 'overdue'>): 'green' | 'amber' | 'red' | 'gray' | 'blue' {
  if (r.displayStatus === 'received') return 'green';
  if (r.overdue) return 'red';
  if (r.displayStatus === 'cancelled' || r.displayStatus === 'renegotiated') return 'gray';
  if (r.displayStatus === 'partial') return 'blue';
  return 'amber';
}

const Money: React.FC<{ label: string; cents: number; hint?: string; alert?: boolean }> = ({ label, cents, hint, alert }) => (
  <div className={`${cardClass} ${alert ? 'border-red-200 bg-red-50' : ''}`}>
    <p className="text-xs text-[#16232D]/65">{label}</p>
    <p className="font-editorial text-2xl font-semibold text-[#0B3B5A] mt-1 tabular-nums">{formatCentsBrl(cents)}</p>
    {hint && <p className="text-[11px] text-[#16232D]/60 mt-0.5">{hint}</p>}
  </div>
);

/** Barras agrupadas por mês: previsto × recebido. Uma escala só; legenda + tooltip + tabela. */
export const MonthlyRevenueChart: React.FC<{ data: FinanceOverview['monthly'] }> = ({ data }) => {
  const [hover, setHover] = useState<number | null>(null);
  const [asTable, setAsTable] = useState(false);
  const max = Math.max(1, ...data.flatMap((m) => [m.expectedCents, m.receivedCents]));
  const H = 160;
  const empty = data.every((m) => !m.expectedCents && !m.receivedCents);
  return (
    <div className={`${cardClass} space-y-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold text-[#0B3B5A]">Receita mensal: prevista × recebida</h3>
        <div className="flex items-center gap-3 text-xs text-[#16232D]/75">
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm" style={{ background: SERIES.expected }} /> Prevista</span>
          <span className="inline-flex items-center gap-1.5"><span className="w-3 h-3 rounded-sm" style={{ background: SERIES.received }} /> Recebida</span>
          <button type="button" className="underline cursor-pointer" onClick={() => setAsTable(!asTable)}>{asTable ? 'Ver gráfico' : 'Ver tabela'}</button>
        </div>
      </div>
      {empty ? (
        <p className="text-sm text-[#16232D]/60 py-6 text-center">Sem parcelas neste ano ainda. Gere o cronograma em um contrato aprovado.</p>
      ) : asTable ? (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead><tr className="text-left text-[#16232D]/60"><th className="py-1.5">Mês</th><th className="py-1.5 text-right">Prevista</th><th className="py-1.5 text-right">Recebida</th></tr></thead>
            <tbody className="divide-y divide-[#0B3B5A]/10">
              {data.map((m, i) => (
                <tr key={m.month}><td className="py-1.5">{MONTHS_SHORT[i]}</td><td className="py-1.5 text-right tabular-nums">{formatCentsBrl(m.expectedCents)}</td><td className="py-1.5 text-right tabular-nums">{formatCentsBrl(m.receivedCents)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div>
          <p className="text-xs text-[#16232D]/75 min-h-[18px]" aria-live="polite">
            {hover !== null
              ? `${MONTHS_SHORT[hover]}: prevista ${formatCentsBrl(data[hover].expectedCents)} · recebida ${formatCentsBrl(data[hover].receivedCents)}`
              : `Maior valor no mês: ${formatCentsBrl(max)}`}
          </p>
          <div className="flex items-end gap-1 border-b border-[#0B3B5A]/15" style={{ height: H }} role="img" aria-label="Gráfico de receita mensal prevista e recebida; use 'Ver tabela' para os valores">
            {data.map((m, i) => (
              <div
                key={m.month}
                className={`flex-1 h-full flex items-end justify-center gap-[2px] rounded-t ${hover === i ? 'bg-[#F1F6F6]' : ''}`}
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
                onClick={() => setHover(hover === i ? null : i)}
              >
                <div className="w-[38%] max-w-[14px] rounded-t-[4px]" style={{ height: `${(m.expectedCents / max) * 100}%`, background: SERIES.expected, minHeight: m.expectedCents ? 2 : 0 }} />
                <div className="w-[38%] max-w-[14px] rounded-t-[4px]" style={{ height: `${(m.receivedCents / max) * 100}%`, background: SERIES.received, minHeight: m.receivedCents ? 2 : 0 }} />
              </div>
            ))}
          </div>
          <div className="flex gap-1 mt-1">
            {data.map((m, i) => <span key={m.month} className="flex-1 text-center text-[10px] text-[#16232D]/55">{MONTHS_SHORT[i]}</span>)}
          </div>
        </div>
      )}
    </div>
  );
};

const PaymentForm: React.FC<{ r: ReceivableView; tenantId: string; onDone: (msg: string) => void }> = ({ r, tenantId, onDone }) => {
  const [date, setDate] = useState(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()));
  const [value, setValue] = useState((r.openCents / 100).toFixed(2).replace('.', ','));
  const [method, setMethod] = useState<PaymentMethod>('pix');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <div className="rounded-xl bg-[#F8FBFB] border border-[#0B3B5A]/10 p-3 space-y-2">
      <p className="text-xs font-semibold text-[#0B3B5A]">Registrar pagamento (saldo {formatCentsBrl(r.openCents)})</p>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
        <Field label="Data"><input type="date" className={inputClass} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Valor (R$)"><input inputMode="decimal" className={inputClass} value={value} onChange={(e) => setValue(e.target.value)} /></Field>
        <Field label="Forma">
          <select className={inputClass} value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
            {Object.entries(PAYMENT_METHOD_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Observação"><input className={inputClass} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {error && <ErrorBox text={error} />}
      <button
        type="button"
        className={btnPrimary}
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            const cents = parseBrlToCents(value);
            await contractsApi.pay(tenantId, r.receivableId, { date, amountCents: cents, method, note });
            onDone(`Pagamento de ${formatCentsBrl(cents)} registrado.`);
          } catch (e) {
            setError(errMsg(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        Registrar
      </button>
    </div>
  );
};

const AdjustForm: React.FC<{ r: ReceivableView; tenantId: string; onDone: (msg: string) => void }> = ({ r, tenantId, onDone }) => {
  const [discount, setDiscount] = useState(r.discountCents ? (r.discountCents / 100).toFixed(2).replace('.', ',') : '');
  const [surcharge, setSurcharge] = useState(r.surchargeCents ? (r.surchargeCents / 100).toFixed(2).replace('.', ',') : '');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  return (
    <div className="rounded-xl bg-[#F8FBFB] border border-[#0B3B5A]/10 p-3 space-y-2">
      <p className="text-xs font-semibold text-[#0B3B5A]">Desconto / acréscimo</p>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Desconto (R$)"><input inputMode="decimal" className={inputClass} value={discount} onChange={(e) => setDiscount(e.target.value)} /></Field>
        <Field label="Acréscimo (R$)"><input inputMode="decimal" className={inputClass} value={surcharge} onChange={(e) => setSurcharge(e.target.value)} /></Field>
      </div>
      <Field label="Motivo"><input className={inputClass} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {error && <ErrorBox text={error} />}
      <button
        type="button"
        className={btnSecondary}
        onClick={async () => {
          setError('');
          try {
            await contractsApi.adjust(tenantId, r.receivableId, { discountCents: parseBrlToCents(discount), surchargeCents: parseBrlToCents(surcharge), note });
            onDone('Valor da parcela ajustado.');
          } catch (e) {
            setError(errMsg(e));
          }
        }}
      >
        Aplicar
      </button>
    </div>
  );
};

const ReceivableRow: React.FC<{
  r: ReceivableView;
  tenantId: string;
  selected: boolean;
  onSelect: (v: boolean) => void;
  onChanged: (msg: string) => void;
  onError: (msg: string) => void;
}> = ({ r, tenantId, selected, onSelect, onChanged, onError }) => {
  const [open, setOpen] = useState(false);
  const [panel, setPanel] = useState<'' | 'pay' | 'adjust' | 'cancel'>('');
  const [reason, setReason] = useState('');
  const [voiding, setVoiding] = useState<string | null>(null);
  const isOpen = r.status === 'open';
  const done = (msg: string) => {
    setPanel('');
    onChanged(msg);
  };
  const file = async (fn: () => Promise<string>, name: string) => {
    try {
      openBlobUrl(await fn(), name);
    } catch (e) {
      onError(errMsg(e));
    }
  };

  return (
    <li className="py-3">
      <div className="flex items-start gap-2">
        {isOpen && r.openCents > 0 ? (
          <input type="checkbox" className="w-4 h-4 mt-1" aria-label="Selecionar para renegociar" checked={selected} onChange={(e) => onSelect(e.target.checked)} />
        ) : (
          <span className="w-4" />
        )}
        <button type="button" className="flex-1 text-left cursor-pointer min-w-0" onClick={() => setOpen(!open)} aria-expanded={open}>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[#0B3B5A] inline-flex items-center gap-1">
              {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
              {r.sponsorName} · {r.sequence}/{r.total}
            </span>
            <Badge tone={receivableTone(r)}>{r.overdue && r.displayStatus === 'partial' ? 'Parcial · em atraso' : RECEIVABLE_STATUS_LABELS[r.displayStatus]}</Badge>
          </div>
          <div className="text-xs text-[#16232D]/65 pl-5">
            {r.contractNumber} · vence {formatDateBr(r.dueDate)} · {formatCentsBrl(r.netCents)}
            {r.paidCents > 0 && ` · recebido ${formatCentsBrl(r.paidCents)}`}
            {r.openCents > 0 && isOpen && ` · saldo ${formatCentsBrl(r.openCents)}`}
          </div>
        </button>
      </div>

      {open && (
        <div className="pl-6 pt-2 space-y-3">
          {(r.discountCents > 0 || r.surchargeCents > 0) && (
            <p className="text-xs text-[#16232D]/70">Valor original {formatCentsBrl(r.amountCents)} · desconto {formatCentsBrl(r.discountCents)} · acréscimo {formatCentsBrl(r.surchargeCents)}</p>
          )}
          {r.note && <p className="text-xs text-[#16232D]/70">Obs.: {r.note}</p>}
          {r.payments.length > 0 && (
            <ul className="space-y-2">
              {r.payments.map((p) => (
                <li key={p.paymentId} className={`rounded-xl border p-2.5 text-xs ${p.voided ? 'border-gray-200 bg-gray-50 text-gray-500 line-through' : 'border-[#0B3B5A]/10'}`}>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span>{formatDateBr(p.date)} · {formatCentsBrl(p.amountCents)} · {PAYMENT_METHOD_LABELS[p.method as Exclude<PaymentMethod, ''>] || ''}{p.note && ` · ${p.note}`}</span>
                    {!p.voided && (
                      <span className="flex flex-wrap gap-1.5 no-underline">
                        <button type="button" className="inline-flex items-center gap-1 font-semibold text-[#2F7D24] cursor-pointer" onClick={() => void file(() => contractsApi.receiptUrl(tenantId, r.receivableId, p.paymentId), `recibo-${p.receiptNumber}.pdf`)}>
                          <Receipt className="w-3.5 h-3.5" /> Recibo
                        </button>
                        {p.proofFile ? (
                          <button type="button" className="inline-flex items-center gap-1 font-semibold text-[#0B3B5A] cursor-pointer" onClick={() => void file(() => contractsApi.proofUrl(tenantId, r.receivableId, p.paymentId), 'comprovante')}>
                            <FileText className="w-3.5 h-3.5" /> Comprovante
                          </button>
                        ) : (
                          <label className="inline-flex items-center gap-1 font-semibold text-[#0B3B5A] cursor-pointer">
                            <Paperclip className="w-3.5 h-3.5" /> Anexar comprovante
                            <input
                              type="file"
                              accept="application/pdf,image/png,image/jpeg,image/webp"
                              className="sr-only"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                e.target.value = '';
                                if (!f) return;
                                try {
                                  await contractsApi.uploadProof(tenantId, r.receivableId, p.paymentId, f);
                                  onChanged('Comprovante anexado.');
                                } catch (err) {
                                  onError(errMsg(err));
                                }
                              }}
                            />
                          </label>
                        )}
                        <button type="button" className="font-semibold text-red-700 cursor-pointer" onClick={() => setVoiding(voiding === p.paymentId ? null : p.paymentId)}>Estornar</button>
                      </span>
                    )}
                  </div>
                  {p.voided && <p className="no-underline">Estornado: {p.voidReason}</p>}
                  {voiding === p.paymentId && (
                    <div className="flex gap-2 mt-2">
                      <input className={inputClass} placeholder="Motivo do estorno" value={reason} onChange={(e) => setReason(e.target.value)} />
                      <button
                        type="button"
                        className={btnDanger}
                        disabled={reason.trim().length < 3}
                        onClick={async () => {
                          try {
                            await contractsApi.voidPayment(tenantId, r.receivableId, p.paymentId, reason.trim());
                            setVoiding(null);
                            setReason('');
                            onChanged('Pagamento estornado.');
                          } catch (err) {
                            onError(errMsg(err));
                          }
                        }}
                      >
                        Estornar
                      </button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
          {isOpen && (
            <div className="flex flex-wrap gap-2">
              {r.openCents > 0 && <button type="button" className={btnPrimary} onClick={() => setPanel(panel === 'pay' ? '' : 'pay')}>Registrar pagamento</button>}
              <button type="button" className={btnSecondary} onClick={() => setPanel(panel === 'adjust' ? '' : 'adjust')}>Desconto / acréscimo</button>
              {r.paidCents === 0 && <button type="button" className={btnDanger} onClick={() => setPanel(panel === 'cancel' ? '' : 'cancel')}>Cancelar parcela</button>}
            </div>
          )}
          {panel === 'pay' && <PaymentForm r={r} tenantId={tenantId} onDone={done} />}
          {panel === 'adjust' && <AdjustForm r={r} tenantId={tenantId} onDone={done} />}
          {panel === 'cancel' && (
            <div className="flex gap-2">
              <input className={inputClass} placeholder="Motivo do cancelamento" value={reason} onChange={(e) => setReason(e.target.value)} />
              <button
                type="button"
                className={btnDanger}
                disabled={reason.trim().length < 3}
                onClick={async () => {
                  try {
                    await contractsApi.cancelReceivable(tenantId, r.receivableId, reason.trim());
                    setReason('');
                    done('Parcela cancelada.');
                  } catch (err) {
                    onError(errMsg(err));
                  }
                }}
              >
                Confirmar
              </button>
            </div>
          )}
        </div>
      )}
    </li>
  );
};

const RenegotiatePanel: React.FC<{ tenantId: string; selected: ReceivableView[]; onDone: (msg: string) => void; onCancel: () => void }> = ({ tenantId, selected, onDone, onCancel }) => {
  const openTotal = selected.reduce((n, r) => n + r.openCents, 0);
  const [rows, setRows] = useState([{ dueDate: '', value: (openTotal / 100).toFixed(2).replace('.', ',') }]);
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const sum = rows.reduce((n, r) => n + parseBrlToCents(r.value), 0);
  return (
    <div className={`${cardClass} space-y-3 border-[#2F7D24]/40`}>
      <h4 className="text-sm font-semibold text-[#0B3B5A]">Renegociar {selected.length} parcela(s) — saldo {formatCentsBrl(openTotal)}</h4>
      {rows.map((r, i) => (
        <div key={i} className="flex gap-2">
          <input type="date" aria-label={`Nova parcela ${i + 1}: vencimento`} className={inputClass} value={r.dueDate} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, dueDate: e.target.value } : x)))} />
          <input inputMode="decimal" aria-label={`Nova parcela ${i + 1}: valor`} className={inputClass} value={r.value} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
        </div>
      ))}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button type="button" className={btnSecondary} onClick={() => setRows([...rows, { dueDate: '', value: '' }])}>+ Parcela</button>
        <span className="text-xs text-[#16232D]/70">Novo total: {formatCentsBrl(sum)} {sum !== openTotal && `(${sum > openTotal ? 'acréscimo' : 'desconto'} de ${formatCentsBrl(Math.abs(sum - openTotal))})`}</span>
      </div>
      <Field label="Motivo / acordo"><input className={inputClass} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      {error && <ErrorBox text={error} />}
      <div className="flex gap-2">
        <button
          type="button"
          className={btnPrimary}
          onClick={async () => {
            setError('');
            try {
              await contractsApi.renegotiate(tenantId, {
                receivableIds: selected.map((r) => r.receivableId),
                plan: rows.map((r) => ({ dueDate: r.dueDate, amountCents: parseBrlToCents(r.value) })),
                note,
              });
              onDone('Renegociação registrada.');
            } catch (e) {
              setError(errMsg(e));
            }
          }}
        >
          Confirmar renegociação
        </button>
        <button type="button" className={btnSecondary} onClick={onCancel}>Voltar</button>
      </div>
    </div>
  );
};

type StatusFilter = 'all' | 'pending' | 'overdue' | ReceivableDisplayStatus;

export const SponsorshipFinance: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const thisYear = Number(new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric' }).format(new Date()));
  // Em dezembro, o padrão já é o exercício seguinte (patrocínios são vendidos antes da virada).
  const [year, setYear] = useState(new Date().getMonth() === 11 ? thisYear + 1 : thisYear);
  const [data, setData] = useState<FinanceOverview | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [filter, setFilter] = useState<StatusFilter>('pending');
  const [sponsor, setSponsor] = useState('all');
  const [selected, setSelected] = useState<string[]>([]);
  const [renegotiating, setRenegotiating] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      setData(await contractsApi.finance(tenantId, year));
    } catch (e) {
      setError(errMsg(e));
    }
  }, [tenantId, year]);
  useEffect(() => {
    setData(null);
    void load();
  }, [load]);

  const list = useMemo(() => {
    if (!data) return [];
    return data.receivables.filter((r) => {
      if (sponsor !== 'all' && r.sponsorId !== sponsor) return false;
      if (filter === 'all') return true;
      if (filter === 'pending') return r.status === 'open' && r.openCents > 0;
      if (filter === 'overdue') return r.overdue;
      return r.displayStatus === filter;
    });
  }, [data, filter, sponsor]);

  const selectedRows = (data?.receivables ?? []).filter((r) => selected.includes(r.receivableId));
  const changed = (msg: string) => {
    setNotice(msg);
    setSelected([]);
    setRenegotiating(false);
    void load();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <select className={`${inputClass} w-32`} value={year} onChange={(e) => setYear(Number(e.target.value))} aria-label="Ano">
          {[thisYear - 1, thisYear, thisYear + 1, thisYear + 2].map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <button type="button" className={btnSecondary} onClick={() => void load()}><RefreshCw className="w-4 h-4" /> Atualizar</button>
      </div>
      {error && <ErrorBox text={error} />}
      {notice && <p role="status" className="rounded-xl bg-[#E3EFE3] p-3 text-sm text-[#1F5A18]">{notice}</p>}
      {!data ? (
        !error && <Spinner />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Money label={`Receita contratada ${data.year}`} cents={data.kpis.contractedCents} hint="contratos aprovados, assinados e vigentes" />
            <Money label="Recebido" cents={data.kpis.receivedCents} />
            <Money label="A receber" cents={data.kpis.openCents} hint={data.kpis.dueSoonCount ? `${data.kpis.dueSoonCount} vencendo em breve` : undefined} />
            <Money label="Em atraso" cents={data.kpis.overdueCents} hint={`${data.kpis.overdueCount} parcela(s)`} alert={data.kpis.overdueCount > 0} />
          </div>

          <MonthlyRevenueChart data={data.monthly} />

          <div className={cardClass}>
            <h3 className="text-sm font-semibold text-[#0B3B5A] mb-2">Saldo por patrocinador</h3>
            {data.sponsors.length === 0 ? (
              <p className="text-sm text-[#16232D]/60">Nenhum contrato com valor neste ano.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs min-w-[520px]">
                  <thead><tr className="text-left text-[#16232D]/60"><th className="py-1.5">Patrocinador</th><th className="py-1.5 text-right">Contratado</th><th className="py-1.5 text-right">Recebido</th><th className="py-1.5 text-right">Saldo</th><th className="py-1.5 text-right">Em atraso</th></tr></thead>
                  <tbody className="divide-y divide-[#0B3B5A]/10">
                    {data.sponsors.map((s) => (
                      <tr key={s.sponsorId}>
                        <td className="py-2 font-semibold text-[#0B3B5A]">{s.sponsorName}</td>
                        <td className="py-2 text-right tabular-nums">{formatCentsBrl(s.contractedCents)}</td>
                        <td className="py-2 text-right tabular-nums">{formatCentsBrl(s.receivedCents)}</td>
                        <td className="py-2 text-right tabular-nums">{formatCentsBrl(s.openCents)}</td>
                        <td className={`py-2 text-right tabular-nums ${s.overdueCents ? 'text-red-700 font-semibold' : ''}`}>{formatCentsBrl(s.overdueCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className={cardClass}>
            <div className="flex flex-col sm:flex-row gap-2 sm:items-center sm:justify-between mb-2">
              <h3 className="text-sm font-semibold text-[#0B3B5A]">Parcelas</h3>
              <div className="flex flex-col sm:flex-row gap-2">
                <select className={inputClass} value={filter} onChange={(e) => setFilter(e.target.value as StatusFilter)} aria-label="Filtrar parcelas">
                  <option value="pending">Em aberto</option>
                  <option value="overdue">Em atraso</option>
                  <option value="due_today">Vencendo hoje</option>
                  <option value="partial">Parcialmente recebidas</option>
                  <option value="received">Recebidas</option>
                  <option value="renegotiated">Renegociadas</option>
                  <option value="cancelled">Canceladas</option>
                  <option value="all">Todas</option>
                </select>
                <select className={inputClass} value={sponsor} onChange={(e) => setSponsor(e.target.value)} aria-label="Filtrar por patrocinador">
                  <option value="all">Todos os patrocinadores</option>
                  {data.sponsors.map((s) => <option key={s.sponsorId} value={s.sponsorId}>{s.sponsorName}</option>)}
                </select>
              </div>
            </div>
            {selected.length > 0 && !renegotiating && (
              <div className="flex flex-wrap items-center gap-2 mb-2 text-xs">
                <span>{selected.length} selecionada(s)</span>
                <button type="button" className={btnPrimary} onClick={() => setRenegotiating(true)}>Renegociar</button>
                <button type="button" className={btnSecondary} onClick={() => setSelected([])}>Limpar</button>
              </div>
            )}
            {renegotiating && (
              <RenegotiatePanel tenantId={tenantId} selected={selectedRows} onDone={changed} onCancel={() => setRenegotiating(false)} />
            )}
            {list.length === 0 ? (
              <p className="text-sm text-[#16232D]/60 py-4 text-center">Nenhuma parcela com esse filtro.</p>
            ) : (
              <ul className="divide-y divide-[#0B3B5A]/10">
                {list.map((r) => (
                  <ReceivableRow
                    key={r.receivableId}
                    r={r}
                    tenantId={tenantId}
                    selected={selected.includes(r.receivableId)}
                    onSelect={(v) => setSelected(v ? [...selected, r.receivableId] : selected.filter((x) => x !== r.receivableId))}
                    onChanged={changed}
                    onError={setError}
                  />
                ))}
              </ul>
            )}
          </div>
          <p className="text-[11px] text-[#16232D]/55">{RECEIPT_DISCLAIMER} Pagamentos são registrados manualmente; não há cobrança automática.</p>
        </>
      )}
    </div>
  );
};
