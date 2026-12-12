/**
 * CHÁCARA CONECTA — PATROCÍNIOS › CONTRATOS (Fase 2, só super admin)
 * Lista, rascunho editável, aprovação, PDF, assinatura (upload do PDF assinado), link temporário,
 * versões/aditivos/renovação, cronograma de recebimentos e o editor do modelo contratual.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CheckCircle2,
  Copy,
  Download,
  FilePlus2,
  FileSignature,
  Link2,
  Plus,
  RefreshCw,
  Repeat,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  formatCentsBrl,
  parseBrlToCents,
  PAYMENT_METHOD_LABELS,
  type PaymentMethod,
} from '../../../../shared/sponsorship';
import {
  CONTRACT_KIND_LABELS,
  CONTRACT_PLACEHOLDERS,
  CONTRACT_STATUS_LABELS,
  CONTRACT_TRANSITIONS,
  EDITABLE_CONTRACT_STATUSES,
  formatDateBr,
  RECEIVABLE_STATUS_LABELS,
  type ContractClause,
  type ContractStatus,
  type ContractTemplate,
  type ContractTerms,
  type InstallmentPlanItem,
} from '../../../../shared/sponsorshipContracts';
import { sponsorshipApi, type SponsorListItem } from '../../../services/sponsorshipService';
import {
  contractsApi,
  openBlobUrl,
  type ContractDetail,
  type ContractView,
} from '../../../services/sponsorshipContractsService';
import { Field, inputClass } from '../../sponsorship/SponsorProfileForms';
import { Badge, btnDanger, btnPrimary, btnSecondary, cardClass, ErrorBox, Spinner } from './ui';

export const CONTRACT_TONE: Record<ContractStatus, 'green' | 'amber' | 'red' | 'gray' | 'blue'> = {
  draft: 'gray',
  awaiting_approval: 'amber',
  awaiting_signature: 'amber',
  signed: 'blue',
  active: 'green',
  ended: 'gray',
  cancelled: 'red',
  terminated: 'red',
};

const errMsg = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir.');

/** Botão que pede um motivo antes de executar (sem caixas de diálogo do navegador). */
const ReasonAction: React.FC<{ label: string; placeholder: string; danger?: boolean; onConfirm: (reason: string) => Promise<void> }> = ({
  label, placeholder, danger, onConfirm,
}) => {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  if (!open) {
    return (
      <button type="button" className={danger ? btnDanger : btnSecondary} onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }
  return (
    <div className="w-full rounded-xl border border-[#0B3B5A]/15 p-3 space-y-2 bg-[#F8FBFB]">
      <input className={inputClass} placeholder={placeholder} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy || reason.trim().length < 3}
          className={danger ? btnDanger : btnPrimary}
          onClick={async () => {
            setBusy(true);
            try {
              await onConfirm(reason.trim());
              setOpen(false);
              setReason('');
            } finally {
              setBusy(false);
            }
          }}
        >
          Confirmar: {label.toLowerCase()}
        </button>
        <button type="button" className={btnSecondary} onClick={() => setOpen(false)}>Voltar</button>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Editor dos dados do contrato (rascunho)
// ---------------------------------------------------------------------------

const TermsEditor: React.FC<{ terms: ContractTerms; onChange: (t: ContractTerms) => void }> = ({ terms, onChange }) => {
  const set = <K extends keyof ContractTerms>(k: K, v: ContractTerms[K]) => onChange({ ...terms, [k]: v });
  const [valueText, setValueText] = useState(terms.totalValueCents ? (terms.totalValueCents / 100).toFixed(2).replace('.', ',') : '');
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Field label="Categoria (como aparece no contrato)">
        <input className={inputClass} maxLength={120} value={terms.categoryName} onChange={(e) => set('categoryName', e.target.value)} />
      </Field>
      <Field label="Ano de referência">
        <input type="number" min={2020} max={2100} className={inputClass} value={terms.referenceYear} onChange={(e) => set('referenceYear', Number(e.target.value))} />
      </Field>
      <Field label="Início da vigência">
        <input type="date" className={inputClass} value={terms.startDate} onChange={(e) => set('startDate', e.target.value)} />
      </Field>
      <Field label="Fim da vigência">
        <input type="date" className={inputClass} value={terms.endDate} onChange={(e) => set('endDate', e.target.value)} />
      </Field>
      <Field label="Valor total (R$)">
        <input
          inputMode="decimal"
          className={inputClass}
          value={valueText}
          placeholder="0,00"
          onChange={(e) => {
            setValueText(e.target.value);
            set('totalValueCents', parseBrlToCents(e.target.value));
          }}
        />
      </Field>
      <Field label="Forma de pagamento">
        <select className={inputClass} value={terms.paymentMethod} onChange={(e) => set('paymentMethod', e.target.value as PaymentMethod)}>
          <option value="">Escolha</option>
          {Object.entries(PAYMENT_METHOD_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </Field>
      <Field label="Número de parcelas">
        <input type="number" min={1} max={60} className={inputClass} value={terms.installments} onChange={(e) => set('installments', Number(e.target.value))} />
      </Field>
      <Field label="Dia de vencimento">
        <input type="number" min={1} max={31} className={inputClass} value={terms.dueDay} onChange={(e) => set('dueDay', Number(e.target.value))} />
      </Field>
      <Field label="Data da assinatura">
        <input type="date" className={inputClass} value={terms.signatureDate} onChange={(e) => set('signatureDate', e.target.value)} />
      </Field>
      <label className="flex items-center gap-2 text-sm text-[#0B3B5A] min-h-[44px] sm:mt-6">
        <input type="checkbox" className="w-4 h-4" checked={terms.segmentExclusivity} onChange={(e) => set('segmentExclusivity', e.target.checked)} />
        Exclusividade no segmento
      </label>
      <div className="sm:col-span-2">
        <Field label="Contrapartidas (uma por linha)">
          <textarea
            rows={6}
            className={`${inputClass} py-2.5`}
            value={terms.counterparts.join('\n')}
            onChange={(e) => set('counterparts', e.target.value.split('\n'))}
          />
        </Field>
      </div>
      <div className="sm:col-span-2">
        <Field label="Condições adicionais">
          <textarea rows={3} maxLength={4000} className={`${inputClass} py-2.5`} value={terms.additionalConditions} onChange={(e) => set('additionalConditions', e.target.value)} />
        </Field>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Cronograma
// ---------------------------------------------------------------------------

const ScheduleForm: React.FC<{ tenantId: string; contract: ContractView; onDone: () => void }> = ({ tenantId, contract, onDone }) => {
  const [mode, setMode] = useState<'single' | 'monthly' | 'custom'>(contract.terms.installments > 1 ? 'monthly' : 'single');
  const [installments, setInstallments] = useState(contract.terms.installments);
  const [firstDue, setFirstDue] = useState('');
  const [rows, setRows] = useState<Array<{ dueDate: string; value: string }>>([{ dueDate: '', value: '' }]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const customSum = rows.reduce((n, r) => n + parseBrlToCents(r.value), 0);

  return (
    <div className={`${cardClass} space-y-3`}>
      <h4 className="text-sm font-semibold text-[#0B3B5A]">Gerar cronograma de recebimentos</h4>
      <p className="text-xs text-[#16232D]/65">Valor do contrato: {formatCentsBrl(contract.terms.totalValueCents)}. O cronograma só pode ser gerado uma vez por contrato (ajustes depois: desconto, acréscimo ou renegociação).</p>
      <div className="flex flex-wrap gap-2">
        {([['single', 'Pagamento único'], ['monthly', 'Parcelas mensais'], ['custom', 'Personalizado']] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setMode(id)} className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold cursor-pointer ${mode === id ? 'bg-[#0B3B5A] text-white' : 'bg-[#F1F6F6] text-[#0B3B5A]'}`}>
            {label}
          </button>
        ))}
      </div>
      {mode !== 'custom' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {mode === 'monthly' && (
            <Field label="Parcelas">
              <input type="number" min={1} max={60} className={inputClass} value={installments} onChange={(e) => setInstallments(Number(e.target.value))} />
            </Field>
          )}
          <Field label="Primeiro vencimento" hint="Em branco: dia de vencimento do contrato, a partir do início da vigência.">
            <input type="date" className={inputClass} value={firstDue} onChange={(e) => setFirstDue(e.target.value)} />
          </Field>
        </div>
      )}
      {mode === 'custom' && (
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={i} className="flex gap-2 items-center">
              <input type="date" aria-label={`Vencimento ${i + 1}`} className={inputClass} value={r.dueDate} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, dueDate: e.target.value } : x)))} />
              <input inputMode="decimal" aria-label={`Valor ${i + 1}`} placeholder="0,00" className={inputClass} value={r.value} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
              <button type="button" aria-label="Remover parcela" className="p-2 text-red-700 cursor-pointer" onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button type="button" className={btnSecondary} onClick={() => setRows([...rows, { dueDate: '', value: '' }])}><Plus className="w-4 h-4" /> Parcela</button>
            <span className={`text-xs font-semibold ${customSum === contract.terms.totalValueCents ? 'text-[#2F7D24]' : 'text-amber-800'}`}>
              Soma: {formatCentsBrl(customSum)} de {formatCentsBrl(contract.terms.totalValueCents)}
            </span>
          </div>
        </div>
      )}
      {error && <ErrorBox text={error} />}
      <button
        type="button"
        disabled={busy}
        className={btnPrimary}
        onClick={async () => {
          setBusy(true);
          setError('');
          try {
            const custom: InstallmentPlanItem[] = rows.map((r) => ({ dueDate: r.dueDate, amountCents: parseBrlToCents(r.value) }));
            await contractsApi.schedule(tenantId, contract.contractId, { mode, installments, firstDueDate: firstDue, custom });
            onDone();
          } catch (e) {
            setError(errMsg(e));
          } finally {
            setBusy(false);
          }
        }}
      >
        Gerar cronograma
      </button>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Detalhe do contrato
// ---------------------------------------------------------------------------

const ContractDetailView: React.FC<{ tenantId: string; contractId: string; onBack: () => void; onOpen: (id: string) => void }> = ({
  tenantId, contractId, onBack, onOpen,
}) => {
  const [data, setData] = useState<ContractDetail | null>(null);
  const [terms, setTerms] = useState<ContractTerms | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const [share, setShare] = useState<{ link: string; expiresAt: string } | null>(null);
  const [showSchedule, setShowSchedule] = useState(false);
  const [showText, setShowText] = useState(false);
  const [confirmFreeze, setConfirmFreeze] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const d = await contractsApi.contractDetail(tenantId, contractId);
      setData(d);
      setTerms(d.contract.terms);
    } catch (e) {
      setError(errMsg(e));
    }
  }, [tenantId, contractId]);
  useEffect(() => {
    void load();
  }, [load]);

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
      setNotice(ok);
      await load();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (!data || !terms) return error ? <ErrorBox text={error} /> : <Spinner />;
  const c = data.contract;
  const editable = EDITABLE_CONTRACT_STATUSES.includes(c.status);
  const can = (to: ContractStatus) => CONTRACT_TRANSITIONS[c.status].includes(to);
  const hasSchedule = data.receivables.some((r) => r.status !== 'cancelled');

  return (
    <div className="space-y-4">
      <button type="button" onClick={onBack} className={btnSecondary}><ArrowLeft className="w-4 h-4" /> Contratos</button>

      <div className={`${cardClass} space-y-2`}>
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="font-editorial text-xl font-semibold text-[#0B3B5A]">{c.number}</h3>
          <Badge tone={CONTRACT_TONE[c.status]}>{CONTRACT_STATUS_LABELS[c.status]}</Badge>
          {c.kind !== 'contract' && <Badge tone="blue">{CONTRACT_KIND_LABELS[c.kind]}</Badge>}
        </div>
        <p className="text-sm text-[#16232D]/75">
          {c.sponsorName} · {c.terms.categoryName || 'sem categoria'} {c.terms.referenceYear} · {formatCentsBrl(c.terms.totalValueCents)}
          {c.terms.startDate && ` · ${formatDateBr(c.terms.startDate)} a ${formatDateBr(c.terms.endDate)}`}
        </p>
        {c.parentContractId && (
          <button type="button" className="text-xs font-semibold text-[#2F7D24] underline cursor-pointer" onClick={() => onOpen(c.parentContractId)}>
            Ver contrato de origem
          </button>
        )}
        {c.frozenAt && (
          <p className="text-[11px] text-[#16232D]/60">
            Texto congelado em {new Date(c.frozenAt).toLocaleString('pt-BR')} (modelo v{c.templateVersion}). Impressão digital do PDF: <span className="font-mono">{c.pdfSha256.slice(0, 16)}…</span>
          </p>
        )}
        {c.signedAt && <p className="text-[11px] text-[#16232D]/60">Contrato assinado enviado em {new Date(c.signedAt).toLocaleString('pt-BR')}.</p>}
      </div>

      {notice && <p role="status" className="rounded-xl bg-[#E3EFE3] p-3 text-sm text-[#1F5A18]">{notice}</p>}
      {error && <ErrorBox text={error} />}

      {editable && data.missing.length > 0 && (
        <div className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">
          <p className="font-semibold mb-1">Antes de gerar o contrato final, falta:</p>
          <ul className="list-disc pl-5 space-y-0.5">{data.missing.map((m) => <li key={m}>{m}</li>)}</ul>
          {data.templateStatus !== 'approved' && <p className="mt-1">O modelo de contrato também precisa estar aprovado (aba “Modelo”).</p>}
        </div>
      )}

      {/* Ações */}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnSecondary} disabled={busy} onClick={() => run(async () => openBlobUrl(await contractsApi.contractPdfUrl(tenantId, c.contractId), `${c.number}.pdf`), '')}>
          <Download className="w-4 h-4" /> {c.pdfFile ? 'Baixar PDF' : 'Ver minuta (PDF)'}
        </button>
        {c.signedFile && (
          <button type="button" className={btnSecondary} onClick={() => run(async () => openBlobUrl(await contractsApi.signedPdfUrl(tenantId, c.contractId), `${c.number}-assinado.pdf`), '')}>
            <FileSignature className="w-4 h-4" /> Contrato assinado
          </button>
        )}
        {can('awaiting_approval') && (
          <button type="button" className={btnPrimary} disabled={busy} onClick={() => run(() => contractsApi.setStatus(tenantId, c.contractId, 'awaiting_approval'), 'Enviado para aprovação.')}>
            Enviar para aprovação
          </button>
        )}
        {c.status === 'awaiting_approval' && (
          <button type="button" className={btnSecondary} disabled={busy} onClick={() => run(() => contractsApi.setStatus(tenantId, c.contractId, 'draft'), 'Voltou para rascunho.')}>
            Voltar para rascunho
          </button>
        )}
        {can('awaiting_signature') && !confirmFreeze && (
          <button type="button" className={btnPrimary} disabled={busy} onClick={() => setConfirmFreeze(true)}>
            <CheckCircle2 className="w-4 h-4" /> Aprovar e gerar contrato final
          </button>
        )}
        {can('active') && (
          <button type="button" className={btnPrimary} disabled={busy} onClick={() => run(() => contractsApi.setStatus(tenantId, c.contractId, 'active'), 'Contrato marcado como vigente.')}>
            Marcar como vigente
          </button>
        )}
        {can('ended') && (
          <button type="button" className={btnSecondary} disabled={busy} onClick={() => run(() => contractsApi.setStatus(tenantId, c.contractId, 'ended'), 'Contrato encerrado.')}>
            Encerrar
          </button>
        )}
        {['awaiting_signature', 'cancelled', 'signed', 'active'].includes(c.status) && (
          <button type="button" className={btnSecondary} disabled={busy} onClick={() => run(async () => onOpen((await contractsApi.newVersion(tenantId, c.contractId)).contractId), '')}>
            <FilePlus2 className="w-4 h-4" /> {c.status === 'signed' || c.status === 'active' ? 'Criar aditivo' : 'Nova versão'}
          </button>
        )}
        {['signed', 'active', 'ended'].includes(c.status) && (
          <button type="button" className={btnSecondary} disabled={busy} onClick={() => run(async () => onOpen((await contractsApi.renew(tenantId, c.contractId)).contractId), '')}>
            <Repeat className="w-4 h-4" /> Renovar para {c.terms.referenceYear + 1}
          </button>
        )}
        {can('cancelled') && (
          <ReasonAction label="Cancelar contrato" placeholder="Motivo do cancelamento" danger onConfirm={(r) => run(() => contractsApi.setStatus(tenantId, c.contractId, 'cancelled', r), 'Contrato cancelado.')} />
        )}
        {can('terminated') && (
          <ReasonAction label="Rescindir" placeholder="Motivo da rescisão" danger onConfirm={(r) => run(() => contractsApi.setStatus(tenantId, c.contractId, 'terminated', r), 'Contrato rescindido.')} />
        )}
      </div>

      {confirmFreeze && (
        <div className="rounded-xl bg-amber-50 border border-amber-300 p-4 space-y-2 text-sm text-amber-900">
          <p className="font-semibold">Gerar o contrato final?</p>
          <p>O texto e os dados das partes ficam congelados e o PDF é gerado. Depois disso o contrato não pode mais ser editado — mudanças viram nova versão ou aditivo.</p>
          <div className="flex gap-2">
            <button type="button" className={btnPrimary} disabled={busy} onClick={() => { setConfirmFreeze(false); void run(() => contractsApi.setStatus(tenantId, c.contractId, 'awaiting_signature'), 'Contrato final gerado. Baixe o PDF, colete as assinaturas e envie o arquivo assinado.'); }}>
              Sim, gerar
            </button>
            <button type="button" className={btnSecondary} onClick={() => setConfirmFreeze(false)}>Voltar</button>
          </div>
        </div>
      )}

      {/* Assinatura e compartilhamento */}
      {c.status === 'awaiting_signature' && (
        <div className={`${cardClass} space-y-3`}>
          <h4 className="text-sm font-semibold text-[#0B3B5A]">Assinatura</h4>
          <p className="text-xs text-[#16232D]/70">
            Baixe o PDF, colete as assinaturas (à mão ou por uma plataforma de assinatura eletrônica) e envie aqui o PDF assinado.
            Confirmar na tela não equivale a assinar.
          </p>
          <label className={`${btnPrimary} w-fit`}>
            <Upload className="w-4 h-4" /> Enviar PDF assinado
            <input
              type="file"
              accept="application/pdf"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f) void run(() => contractsApi.uploadSigned(tenantId, c.contractId, f), 'Contrato assinado recebido.');
              }}
            />
          </label>
        </div>
      )}
      {c.pdfFile && !['cancelled', 'terminated'].includes(c.status) && (
        <div className={`${cardClass} space-y-2`}>
          <h4 className="text-sm font-semibold text-[#0B3B5A]">Compartilhar com o patrocinador</h4>
          <p className="text-xs text-[#16232D]/70">Gera um link de download válido por 7 dias. Quem tiver o link baixa o contrato; revogue se enviar por engano.</p>
          {share ? (
            <div className="space-y-2">
              <input readOnly className={inputClass} value={share.link} onFocus={(e) => e.currentTarget.select()} />
              <div className="flex flex-wrap gap-2">
                <button type="button" className={btnSecondary} onClick={() => void navigator.clipboard?.writeText(share.link)}><Copy className="w-4 h-4" /> Copiar</button>
                <a className={btnSecondary} target="_blank" rel="noopener noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`Olá! Segue o contrato de patrocínio ${c.number} do Chácara Conecta para conferência e assinatura: ${share.link}`)}`}>WhatsApp</a>
                <button type="button" className={btnDanger} onClick={() => run(async () => { await contractsApi.revokeShare(tenantId, c.contractId); setShare(null); }, 'Link revogado.')}>Revogar link</button>
              </div>
              <p className="text-[11px] text-[#16232D]/60">Válido até {new Date(share.expiresAt).toLocaleString('pt-BR')}.</p>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnSecondary} disabled={busy} onClick={() => run(async () => setShare(await contractsApi.share(tenantId, c.contractId)), '')}>
                <Link2 className="w-4 h-4" /> {c.share ? 'Gerar novo link' : 'Gerar link de download'}
              </button>
              {c.share && <button type="button" className={btnDanger} onClick={() => run(() => contractsApi.revokeShare(tenantId, c.contractId), 'Link revogado.')}>Revogar link ativo</button>}
            </div>
          )}
        </div>
      )}

      {/* Dados editáveis */}
      {editable && (
        <div className={`${cardClass} space-y-3`}>
          <h4 className="text-sm font-semibold text-[#0B3B5A]">Dados do contrato</h4>
          <TermsEditor terms={terms} onChange={setTerms} />
          <button type="button" className={btnPrimary} disabled={busy} onClick={() => run(() => contractsApi.saveContract(tenantId, c.contractId, terms), 'Dados salvos.')}>
            Salvar dados
          </button>
        </div>
      )}

      {/* Texto */}
      <div className={cardClass}>
        <button type="button" className="text-sm font-semibold text-[#0B3B5A] cursor-pointer" onClick={() => setShowText(!showText)}>
          {showText ? '▾' : '▸'} {c.frozenAt ? 'Texto do contrato' : 'Pré-visualização do texto'}
        </button>
        {showText && (
          <div className="mt-3 space-y-3 max-h-[60vh] overflow-y-auto pr-1">
            {data.preview.map((cl, i) => (
              <section key={i}>
                <h5 className="text-xs font-bold text-[#0B3B5A] uppercase">Cláusula {i + 1} — {cl.title}</h5>
                <p className="text-sm text-[#16232D]/85 whitespace-pre-line">
                  {cl.body.split('[A PREENCHER]').map((part, j, arr) => (
                    <React.Fragment key={j}>{part}{j < arr.length - 1 && <mark className="bg-amber-200 px-1 rounded">[A PREENCHER]</mark>}</React.Fragment>
                  ))}
                </p>
              </section>
            ))}
          </div>
        )}
      </div>

      {/* Recebimentos */}
      {['awaiting_signature', 'signed', 'active'].includes(c.status) && !hasSchedule && (
        showSchedule ? (
          <ScheduleForm tenantId={tenantId} contract={c} onDone={() => { setShowSchedule(false); setNotice('Cronograma gerado. Acompanhe em Financeiro.'); void load(); }} />
        ) : (
          <button type="button" className={btnPrimary} onClick={() => setShowSchedule(true)}>Gerar cronograma de recebimentos</button>
        )
      )}
      {data.receivables.length > 0 && (
        <div className={cardClass}>
          <h4 className="text-sm font-semibold text-[#0B3B5A] mb-2">Parcelas</h4>
          <ul className="divide-y divide-[#0B3B5A]/10 text-sm">
            {data.receivables.map((r) => (
              <li key={r.receivableId} className="py-2 flex flex-wrap items-center justify-between gap-2">
                <span>{r.sequence}/{r.total} · vence {formatDateBr(r.dueDate)}</span>
                <span className="flex items-center gap-2">
                  <span className="font-semibold tabular-nums">{formatCentsBrl(r.netCents)}</span>
                  <Badge tone={r.displayStatus === 'received' ? 'green' : r.overdue ? 'red' : r.displayStatus === 'cancelled' || r.displayStatus === 'renegotiated' ? 'gray' : 'amber'}>
                    {RECEIVABLE_STATUS_LABELS[r.displayStatus]}
                  </Badge>
                </span>
              </li>
            ))}
          </ul>
          <p className="text-[11px] text-[#16232D]/60 mt-2">Pagamentos, recibos e renegociação ficam na aba Financeiro.</p>
        </div>
      )}

      {/* Registro */}
      <div className={cardClass}>
        <h4 className="text-sm font-semibold text-[#0B3B5A] mb-2">Registro de alterações</h4>
        <ul className="space-y-1.5 text-xs text-[#16232D]/75">
          {[...c.events].reverse().map((ev, i) => (
            <li key={i}>
              <span className="text-[#16232D]/55">{new Date(ev.at).toLocaleString('pt-BR')}</span> — {ev.action}
              {ev.note && <span className="text-[#16232D]/60"> ({ev.note})</span>}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Editor do modelo contratual
// ---------------------------------------------------------------------------

const TemplateEditor: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const [tpl, setTpl] = useState<ContractTemplate | null | undefined>(undefined);
  const [clauses, setClauses] = useState<ContractClause[]>([]);
  const [summary, setSummary] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const apply = (t: ContractTemplate | null) => {
    setTpl(t);
    setClauses(t?.clauses ?? []);
    setReviewed(false);
  };
  useEffect(() => {
    contractsApi.listTemplates(tenantId).then((list) => apply(list.find((t) => t.templateId === 'padrao') ?? list[0] ?? null)).catch((e) => setError(errMsg(e)));
  }, [tenantId]);

  const run = async (fn: () => Promise<ContractTemplate>, ok: string) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      apply(await fn());
      setSummary('');
      setNotice(ok);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (tpl === undefined) return error ? <ErrorBox text={error} /> : <Spinner />;
  if (tpl === null) {
    return (
      <div className={`${cardClass} space-y-3`}>
        <p className="text-sm text-[#16232D]/75">Nenhum modelo de contrato ainda. Crie a minuta inicial com as 16 seções previstas (partes, objeto, categoria, contrapartidas, valor, vigência, obrigações, marcas, eventos, inadimplência, rescisão, LGPD, independência da AMBCN, espaços comuns, foro e assinaturas).</p>
        {error && <ErrorBox text={error} />}
        <button type="button" className={btnPrimary} disabled={busy} onClick={() => run(() => contractsApi.seedTemplate(tenantId), 'Minuta criada. Revise o texto e aprove antes de usar.')}>
          Criar minuta inicial
        </button>
      </div>
    );
  }
  const dirty = JSON.stringify(clauses) !== JSON.stringify(tpl.clauses);
  const move = (i: number, d: number) => {
    const next = [...clauses];
    const [x] = next.splice(i, 1);
    next.splice(i + d, 0, x);
    setClauses(next);
  };

  return (
    <div className="space-y-4">
      <div className={`${cardClass} flex flex-wrap items-center gap-2`}>
        <span className="text-sm font-semibold text-[#0B3B5A]">{tpl.name}</span>
        <Badge tone="blue">versão {tpl.version}</Badge>
        <Badge tone={tpl.status === 'approved' ? 'green' : 'amber'}>{tpl.status === 'approved' ? 'Aprovado' : 'Rascunho — não pode ser usado ainda'}</Badge>
      </div>
      <div className="rounded-xl bg-[#F1F6F6] p-3 text-xs text-[#16232D]/75 space-y-1">
        <p className="font-semibold text-[#0B3B5A]">Campos dinâmicos</p>
        <p>Escreva <code>{'{{campo}}'}</code> no texto; ao gerar o contrato, o sistema preenche com os dados do cadastro. Toque para copiar:</p>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {CONTRACT_PLACEHOLDERS.map((p) => (
            <button key={p.key} type="button" title={p.label} className="px-2 py-1 rounded-lg bg-white border border-[#0B3B5A]/15 font-mono text-[11px] cursor-pointer" onClick={() => void navigator.clipboard?.writeText(`{{${p.key}}}`)}>
              {`{{${p.key}}}`}
            </button>
          ))}
        </div>
      </div>
      {clauses.map((cl, i) => (
        <div key={i} className={`${cardClass} space-y-2`}>
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-[#0B3B5A] shrink-0">{i + 1}.</span>
            <input className={inputClass} value={cl.title} maxLength={160} aria-label={`Título da cláusula ${i + 1}`} onChange={(e) => setClauses(clauses.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />
            <button type="button" aria-label="Subir" disabled={i === 0} className="p-2 cursor-pointer disabled:opacity-30" onClick={() => move(i, -1)}><ArrowUp className="w-4 h-4" /></button>
            <button type="button" aria-label="Descer" disabled={i === clauses.length - 1} className="p-2 cursor-pointer disabled:opacity-30" onClick={() => move(i, 1)}><ArrowDown className="w-4 h-4" /></button>
            <button type="button" aria-label="Remover cláusula" className="p-2 text-red-700 cursor-pointer" onClick={() => setClauses(clauses.filter((_, j) => j !== i))}><Trash2 className="w-4 h-4" /></button>
          </div>
          <textarea rows={5} className={`${inputClass} py-2.5 font-mono text-xs`} value={cl.body} aria-label={`Texto da cláusula ${i + 1}`} onChange={(e) => setClauses(clauses.map((x, j) => (j === i ? { ...x, body: e.target.value } : x)))} />
        </div>
      ))}
      <button type="button" className={btnSecondary} onClick={() => setClauses([...clauses, { title: 'Nova cláusula', body: '' }])}><Plus className="w-4 h-4" /> Adicionar cláusula</button>

      {error && <ErrorBox text={error} />}
      {notice && <p role="status" className="rounded-xl bg-[#E3EFE3] p-3 text-sm text-[#1F5A18]">{notice}</p>}

      <div className={`${cardClass} space-y-3`}>
        <Field label="O que mudou (fica no registro)">
          <input className={inputClass} maxLength={300} value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Ex.: ajuste na cláusula de inadimplência" />
        </Field>
        <button type="button" className={btnPrimary} disabled={busy || !dirty} onClick={() => run(() => contractsApi.saveTemplate(tenantId, tpl.templateId, { name: tpl.name, clauses, summary }), 'Modelo salvo como nova versão (rascunho). Aprove para usar.')}>
          Salvar nova versão
        </button>
        {tpl.status !== 'approved' && !dirty && (
          <div className="pt-2 border-t border-[#0B3B5A]/10 space-y-2">
            <label className="flex items-start gap-2 text-sm text-[#0B3B5A]">
              <input type="checkbox" className="w-4 h-4 mt-0.5" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} />
              Confirmo que este texto foi revisado juridicamente e pode ser usado nos contratos.
            </label>
            <button type="button" className={btnPrimary} disabled={busy || !reviewed} onClick={() => run(() => contractsApi.approveTemplate(tenantId, tpl.templateId), 'Modelo aprovado.')}>
              <CheckCircle2 className="w-4 h-4" /> Aprovar modelo
            </button>
          </div>
        )}
      </div>

      <div className={cardClass}>
        <h4 className="text-sm font-semibold text-[#0B3B5A] mb-2">Versões</h4>
        <ul className="space-y-1 text-xs text-[#16232D]/75">
          {[...tpl.changeLog].reverse().map((l, i) => (
            <li key={i}>v{l.version} · {new Date(l.at).toLocaleString('pt-BR')} — {l.summary}</li>
          ))}
        </ul>
      </div>
    </div>
  );
};

// ---------------------------------------------------------------------------
// Lista
// ---------------------------------------------------------------------------

export const SponsorshipContracts: React.FC<{ tenantId: string; initialContractId?: string }> = ({ tenantId, initialContractId }) => {
  const [view, setView] = useState<'list' | 'template'>('list');
  const [openId, setOpenId] = useState<string | null>(initialContractId ?? null);
  const [contracts, setContracts] = useState<ContractView[] | null>(null);
  const [sponsors, setSponsors] = useState<SponsorListItem[]>([]);
  const [newSponsor, setNewSponsor] = useState('');
  const [status, setStatus] = useState<'all' | ContractStatus>('all');
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setError('');
    try {
      const [cs, sps] = await Promise.all([contractsApi.listContracts(tenantId), sponsorshipApi.listSponsors(tenantId)]);
      setContracts(cs);
      setSponsors(sps);
    } catch (e) {
      setError(errMsg(e));
    }
  }, [tenantId]);
  useEffect(() => {
    if (!openId) void load();
  }, [load, openId]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (contracts ?? []).filter((c) => (status === 'all' || c.status === status) && (!q || c.number.toLowerCase().includes(q) || c.sponsorName.toLowerCase().includes(q)));
  }, [contracts, query, status]);

  if (openId) return <ContractDetailView key={openId} tenantId={tenantId} contractId={openId} onBack={() => setOpenId(null)} onOpen={setOpenId} />;

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        {([['list', 'Contratos'], ['template', 'Modelo de contrato']] as const).map(([id, label]) => (
          <button key={id} type="button" onClick={() => setView(id)} className={`min-h-[40px] px-3.5 rounded-xl text-xs font-semibold cursor-pointer ${view === id ? 'bg-[#0B3B5A] text-white' : 'bg-white border border-[#0B3B5A]/15 text-[#0B3B5A]'}`}>
            {label}
          </button>
        ))}
      </div>

      {view === 'template' ? (
        <TemplateEditor tenantId={tenantId} />
      ) : (
        <>
          <div className={`${cardClass} flex flex-col sm:flex-row gap-2 sm:items-end`}>
            <div className="flex-1">
              <Field label="Novo contrato para">
                <select className={inputClass} value={newSponsor} onChange={(e) => setNewSponsor(e.target.value)}>
                  <option value="">Escolha o patrocinador</option>
                  {sponsors.map((s) => <option key={s.sponsorId} value={s.sponsorId}>{s.companyName}</option>)}
                </select>
              </Field>
            </div>
            <button
              type="button"
              className={btnPrimary}
              disabled={!newSponsor || busy}
              onClick={async () => {
                setBusy(true);
                setError('');
                try {
                  setOpenId((await contractsApi.createContract(tenantId, newSponsor)).contractId);
                } catch (e) {
                  setError(errMsg(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              <Plus className="w-4 h-4" /> Criar rascunho
            </button>
          </div>
          {error && <ErrorBox text={error} />}

          <div className="flex flex-col sm:flex-row gap-2">
            <div className="relative flex-1">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#0B3B5A]/45" />
              <input className={`${inputClass} pl-9`} placeholder="Buscar por número ou empresa" value={query} onChange={(e) => setQuery(e.target.value)} />
            </div>
            <select className={`${inputClass} sm:w-56`} value={status} onChange={(e) => setStatus(e.target.value as 'all' | ContractStatus)} aria-label="Filtrar por situação">
              <option value="all">Todas as situações</option>
              {Object.entries(CONTRACT_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <button type="button" className={btnSecondary} onClick={() => void load()}><RefreshCw className="w-4 h-4" /> Atualizar</button>
          </div>

          {!contracts ? (
            <Spinner />
          ) : filtered.length === 0 ? (
            <div className={`${cardClass} text-sm text-[#16232D]/70 text-center py-8`}>
              {contracts.length === 0 ? 'Nenhum contrato ainda. Escolha um patrocinador acima para criar o primeiro rascunho.' : 'Nenhum contrato com esses filtros.'}
            </div>
          ) : (
            <ul className="space-y-2">
              {filtered.map((c) => (
                <li key={c.contractId}>
                  <button type="button" onClick={() => setOpenId(c.contractId)} className={`${cardClass} w-full text-left hover:border-[#2F7D24]/50 cursor-pointer flex flex-wrap items-center justify-between gap-2`}>
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold text-[#0B3B5A]">{c.number} · {c.sponsorName}</span>
                      <span className="block text-xs text-[#16232D]/65">
                        {c.terms.categoryName || 'sem categoria'} {c.terms.referenceYear} · {formatCentsBrl(c.terms.totalValueCents)}
                        {c.kind !== 'contract' && ` · ${CONTRACT_KIND_LABELS[c.kind]}`}
                      </span>
                    </span>
                    <Badge tone={CONTRACT_TONE[c.status]}>{CONTRACT_STATUS_LABELS[c.status]}</Badge>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
};
