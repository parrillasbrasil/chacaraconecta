/**
 * CHÁCARA CONECTA — PATROCÍNIOS › DOCUMENTOS e dados privados do contratado (Fase 2)
 * Os arquivos ficam em pasta privada do servidor e só abrem com o login do administrador
 * (o navegador recebe um endereço temporário, válido só nesta aba).
 */

import React, { useEffect, useMemo, useState } from 'react';
import { FileText, Lock, Search } from 'lucide-react';
import { formatDateBr } from '../../../../shared/sponsorshipContracts';
import {
  contractsApi,
  openBlobUrl,
  type ContractorView,
  type SponsorDocument,
} from '../../../services/sponsorshipContractsService';
import { Field, inputClass } from '../../sponsorship/SponsorProfileForms';
import { Badge, btnPrimary, cardClass, ErrorBox, Spinner } from './ui';

const KIND_LABEL: Record<SponsorDocument['kind'], string> = {
  contract: 'Contrato',
  signed: 'Assinado',
  receipt: 'Recibo',
  proof: 'Comprovante',
};

export const SponsorshipDocuments: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const [docs, setDocs] = useState<SponsorDocument[] | null>(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<'all' | SponsorDocument['kind']>('all');
  useEffect(() => {
    contractsApi.documents(tenantId).then(setDocs).catch((e: Error) => setError(e.message));
  }, [tenantId]);
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (docs ?? []).filter((d) => (kind === 'all' || d.kind === kind) && (!q || `${d.label} ${d.sponsorName} ${d.reference}`.toLowerCase().includes(q)));
  }, [docs, kind, query]);

  if (error && !docs) return <ErrorBox text={error} />;
  if (!docs) return <Spinner />;
  return (
    <div className="space-y-3">
      <p className="text-xs text-[#16232D]/65 inline-flex items-center gap-1.5"><Lock className="w-3.5 h-3.5" /> Documentos privados: abrem só com o seu login, por um endereço temporário.</p>
      <div className="flex flex-col sm:flex-row gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[#0B3B5A]/45" />
          <input className={`${inputClass} pl-9`} placeholder="Buscar por empresa ou número" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <select className={`${inputClass} sm:w-48`} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} aria-label="Tipo de documento">
          <option value="all">Todos os tipos</option>
          {Object.entries(KIND_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      {error && <ErrorBox text={error} />}
      {list.length === 0 ? (
        <div className={`${cardClass} text-sm text-center text-[#16232D]/65 py-8`}>
          {docs.length === 0 ? 'Nenhum documento ainda. Contratos aparecem aqui quando o contrato final é gerado; recibos, quando um pagamento é registrado.' : 'Nada com esses filtros.'}
        </div>
      ) : (
        <ul className="space-y-2">
          {list.map((d) => (
            <li key={`${d.kind}-${d.path}`}>
              <button
                type="button"
                className={`${cardClass} w-full text-left flex flex-wrap items-center justify-between gap-2 cursor-pointer hover:border-[#2F7D24]/50`}
                onClick={async () => {
                  setError('');
                  try {
                    openBlobUrl(await contractsApi.documentUrl(tenantId, d.path), `${d.label}.pdf`);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Arquivo indisponível.');
                  }
                }}
              >
                <span className="min-w-0 inline-flex items-center gap-2">
                  <FileText className="w-4 h-4 text-[#2F7D24] shrink-0" />
                  <span>
                    <span className="block text-sm font-semibold text-[#0B3B5A]">{d.label}</span>
                    <span className="block text-xs text-[#16232D]/65">{d.sponsorName}{d.date && ` · ${formatDateBr(d.date.slice(0, 10))}`}</span>
                  </span>
                </span>
                <Badge tone={d.kind === 'signed' ? 'green' : d.kind === 'contract' ? 'blue' : 'gray'}>{KIND_LABEL[d.kind]}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

/** Dados privados do contratado (CPF nunca volta inteiro para a tela). */
export const ContractorSettingsPanel: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const [c, setC] = useState<ContractorView | null>(null);
  const [cpf, setCpf] = useState('');
  const [days, setDays] = useState('');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    contractsApi
      .getContractor(tenantId)
      .then((v) => {
        setC(v);
        setDays(v.renewalAlertDays.join(', '));
      })
      .catch((e: Error) => setError(e.message));
  }, [tenantId]);
  if (error && !c) return <ErrorBox text={error} />;
  if (!c) return <Spinner />;
  const set = <K extends keyof ContractorView>(k: K, v: ContractorView[K]) => setC({ ...c, [k]: v });

  return (
    <div className={`${cardClass} space-y-4 max-w-2xl`}>
      <div>
        <h3 className="text-sm font-semibold text-[#0B3B5A]">Contratado e contratos</h3>
        <p className="text-xs text-[#16232D]/65 mt-0.5">
          Usados para preencher os contratos e os recibos. Ficam só no servidor (nunca no código nem no aplicativo dos moradores).
        </p>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Nome completo do contratado"><input className={inputClass} maxLength={120} value={c.name} onChange={(e) => set('name', e.target.value)} /></Field>
        <Field label="CPF do contratado" hint={c.cpfSet ? `Salvo: ${c.cpfMasked}. Deixe em branco para manter.` : 'Ainda não informado.'}>
          <input className={inputClass} inputMode="numeric" autoComplete="off" maxLength={14} value={cpf} onChange={(e) => setCpf(e.target.value)} placeholder={c.cpfSet ? c.cpfMasked : '000.000.000-00'} />
        </Field>
        <div className="sm:col-span-2">
          <Field label="Endereço completo do contratado"><input className={inputClass} maxLength={300} value={c.address} onChange={(e) => set('address', e.target.value)} /></Field>
        </div>
        <Field label="E-mail (opcional)"><input type="email" className={inputClass} maxLength={160} value={c.email} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label="Telefone (opcional)"><input className={inputClass} maxLength={40} value={c.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
        <div className="sm:col-span-2">
          <Field label="Dados para pagamento" hint="Ex.: chave PIX ou banco/agência/conta. Aparece no contrato.">
            <input className={inputClass} maxLength={600} value={c.paymentInstructions} onChange={(e) => set('paymentInstructions', e.target.value)} />
          </Field>
        </div>
        <Field label="Foro" hint="Ex.: Porto Alegre/RS"><input className={inputClass} maxLength={120} value={c.forum} onChange={(e) => set('forum', e.target.value)} /></Field>
        <Field label="Cidade da assinatura"><input className={inputClass} maxLength={120} value={c.signatureCity} onChange={(e) => set('signatureCity', e.target.value)} /></Field>
        <Field label="Prefixo da numeração" hint="CC → CC-2027-001"><input className={inputClass} maxLength={8} value={c.numberPrefix} onChange={(e) => set('numberPrefix', e.target.value)} /></Field>
        <Field label="Avisar parcelas a vencer (dias antes)"><input type="number" min={0} max={60} className={inputClass} value={c.dueAlertDays} onChange={(e) => set('dueAlertDays', Number(e.target.value))} /></Field>
        <div className="sm:col-span-2">
          <Field label="Avisar contratos perto do fim (dias antes)" hint="Separe por vírgula. Ex.: 60, 30, 15">
            <input className={inputClass} value={days} onChange={(e) => setDays(e.target.value)} />
          </Field>
        </div>
      </div>
      {error && <ErrorBox text={error} />}
      {saved && <p className="text-sm text-[#2F7D24]">Dados salvos.</p>}
      <button
        type="button"
        className={btnPrimary}
        disabled={saving}
        onClick={async () => {
          setSaving(true);
          setError('');
          setSaved(false);
          try {
            const renewalAlertDays = days.split(/[,;\s]+/).map(Number).filter((n) => n > 0);
            const next = await contractsApi.saveContractor(tenantId, { ...c, cpf: cpf.replace(/\D/g, ''), renewalAlertDays });
            setC(next);
            setDays(next.renewalAlertDays.join(', '));
            setCpf('');
            setSaved(true);
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Falha ao salvar.');
          } finally {
            setSaving(false);
          }
        }}
      >
        Salvar dados do contratado
      </button>
    </div>
  );
};
