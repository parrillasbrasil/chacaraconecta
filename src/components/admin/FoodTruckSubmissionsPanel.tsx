/**
 * CHÁCARA CONECTA — "CADASTROS RECEBIDOS" (fila do link público de food trucks)
 * Só o Master vê. Aprovar cria o food truck; recusar descarta o envio.
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Check, Copy, FileText, Inbox, Loader2, MessageCircle, RefreshCw, X } from 'lucide-react';
import { FOOD_PARTNER_CATEGORY_LABELS, type FoodTruckSubmission } from '../../domain/models';
import {
  approveSubmission,
  listPendingSubmissions,
  rejectSubmission,
} from '../../services/foodTruckSignupService';
import { FoodTruckLogo } from '../ui/DesignSystem';
import { buildFoodTruckApprovedWhatsappLink } from '../../../shared/approvalNotice';

interface Props {
  tenantId: string;
  /** Chamado após aprovar, para recarregar a lista de food trucks. */
  onApproved: () => void | Promise<void>;
}

export const FoodTruckSubmissionsPanel: React.FC<Props> = ({ tenantId, onApproved }) => {
  const [items, setItems] = useState<FoodTruckSubmission[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmRejectId, setConfirmRejectId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [approvedWhatsapp, setApprovedWhatsapp] = useState<{ name: string; link: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await listPendingSubmissions(tenantId));
    } catch {
      setMessage({ ok: false, text: 'Não foi possível carregar os cadastros recebidos.' });
    } finally {
      setLoading(false);
    }
  }, [tenantId]);

  useEffect(() => {
    void load();
  }, [load]);

  const signupLink = `${window.location.origin}/cadastro-foodtruck`;

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(signupLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setMessage({ ok: false, text: `Copie o link manualmente: ${signupLink}` });
    }
  };

  const approve = async (s: FoodTruckSubmission) => {
    setBusyId(s.submissionId);
    setMessage(null);
    try {
      await approveSubmission(tenantId, s.submissionId);
      setItems((prev) => prev.filter((i) => i.submissionId !== s.submissionId));
      setMessage({ ok: true, text: `${s.name} aprovado e publicado no app.` });
      const link = buildFoodTruckApprovedWhatsappLink(s.whatsapp || '', s.name, window.location.origin);
      setApprovedWhatsapp(link ? { name: s.name, link } : null);
      await onApproved();
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Falha ao aprovar.' });
      void load();
    } finally {
      setBusyId(null);
    }
  };

  const reject = async (s: FoodTruckSubmission) => {
    setBusyId(s.submissionId);
    setMessage(null);
    try {
      await rejectSubmission(tenantId, s.submissionId);
      setItems((prev) => prev.filter((i) => i.submissionId !== s.submissionId));
      setMessage({ ok: true, text: `Cadastro de ${s.name} recusado.` });
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Falha ao recusar.' });
      void load();
    } finally {
      setBusyId(null);
      setConfirmRejectId(null);
    }
  };

  return (
    <section className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Inbox className="w-5 h-5 text-[#2F7D24]" />
          <h3 className="font-editorial text-lg font-semibold text-[#0B3B5A]">
            Cadastros recebidos ({items.length})
          </h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#0B3B5A]/15 text-[#0B3B5A] hover:bg-[#F1F6F6] inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Atualizar</span>
          </button>
          <button
            type="button"
            onClick={() => void copyLink()}
            className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#2F7D24] text-white hover:bg-[#256A1C] inline-flex items-center gap-1.5 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Link copiado!' : 'Copiar link de cadastro'}</span>
          </button>
        </div>
      </div>

      {message && (
        <p
          role="status"
          className={`text-xs rounded-xl px-3 py-2 ${message.ok ? 'bg-green-50 text-green-900' : 'bg-red-50 text-red-800'}`}
        >
          {message.text}
        </p>
      )}

      {approvedWhatsapp && (
        <a
          href={approvedWhatsapp.link}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold px-3 py-2"
        >
          <MessageCircle className="w-3.5 h-3.5" /> Avisar {approvedWhatsapp.name} no WhatsApp
        </a>
      )}

      {loading && items.length === 0 ? (
        <p className="text-xs text-[#16232D]/60">Carregando…</p>
      ) : items.length === 0 ? (
        <p className="text-xs text-[#16232D]/70">Nenhum cadastro aguardando aprovação.</p>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {items.map((s) => {
            const busy = busyId === s.submissionId;
            const type =
              s.foodType || FOOD_PARTNER_CATEGORY_LABELS[s.category];
            return (
              <li key={s.submissionId} className="rounded-2xl border border-[#0B3B5A]/10 p-4 flex gap-3">
                <div className="w-16 h-16 shrink-0 rounded-xl border border-[#0B3B5A]/10 overflow-hidden bg-white">
                  <FoodTruckLogo src={s.logoUrl} name={s.name} className="w-full h-full p-1" initialsClassName="text-lg" />
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="font-semibold text-sm text-[#0B3B5A] truncate">{s.name}</div>
                  <div className="text-xs text-[#16232D]/70">{type}</div>
                  <div className="flex flex-wrap gap-3 text-xs">
                    <a href={s.menuUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[#2F7D24] font-semibold">
                      <FileText className="w-3.5 h-3.5" /> Ver cardápio
                    </a>
                    {s.whatsapp && (
                      <a
                        href={`https://wa.me/${s.whatsapp.length <= 11 ? `55${s.whatsapp}` : s.whatsapp}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-[#2F7D24] font-semibold"
                      >
                        <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                      </a>
                    )}
                  </div>
                  {confirmRejectId === s.submissionId ? (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-xs text-red-800">Recusar e apagar este envio?</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void reject(s)}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-red-600 text-white disabled:opacity-60 cursor-pointer"
                      >
                        Sim, recusar
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmRejectId(null)}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-[#0B3B5A]/15 cursor-pointer"
                      >
                        Cancelar
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void approve(s)}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#2F7D24] text-white disabled:opacity-60 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                        Aprovar
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setConfirmRejectId(s.submissionId)}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold border border-red-200 text-red-700 disabled:opacity-60 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <X className="w-3.5 h-3.5" /> Recusar
                      </button>
                    </div>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
};
