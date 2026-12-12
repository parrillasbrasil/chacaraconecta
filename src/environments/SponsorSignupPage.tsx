/**
 * CHÁCARA CONECTA — CADASTRO DE PATROCINADOR POR CONVITE
 * Rota: /patrocinadores/cadastro#c=<token>  (sem conta de morador)
 *
 * O token fica no fragmento (#), que o navegador nunca envia ao servidor nem a outros sites;
 * a página o repassa só no cabeçalho X-Invite-Token. O progresso é salvo no servidor, preso
 * ao convite, e nada é publicado sem a análise do administrador.
 */

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, Clock, Loader2, Save, ShieldCheck } from 'lucide-react';
import { BrandSymbol } from '../components/ui/DesignSystem';
import {
  BenefitFields,
  CompanyFields,
  ContactsFields,
  RepresentativeFields,
  VisualFields,
  type MaterialAdapter,
} from '../components/sponsorship/SponsorProfileForms';
import {
  emptySignupData,
  normalizeSignupData,
  validateSignupData,
  type SponsorSignupData,
} from '../../shared/sponsorship';
import { publicInviteApi, type PublicInviteView } from '../services/sponsorshipService';
import { IMAGE_PROFILES, prepareImage, validateImageFile } from '../services/imageUpload';

const STEPS = [
  'Dados empresariais',
  'Contatos comerciais',
  'Representante legal',
  'Identidade visual',
  'Clube de Benefícios',
  'Revisão e confirmação',
];

function readToken(): string {
  const m = window.location.hash.match(/[#&]c=([A-Za-z0-9_-]{43})/);
  return m ? m[1] : '';
}

const Shell: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="min-h-screen bg-[#F1F6F6] text-[#16232D]">
    <header className="bg-[#0B3B5A] text-white">
      <div className="max-w-3xl mx-auto px-4 py-4 flex items-center gap-3">
        <BrandSymbol size={36} onDark />
        <div>
          <p className="font-editorial text-lg font-semibold leading-tight">Chácara Conecta</p>
          <p className="text-xs text-white/75">Cadastro de patrocinador</p>
        </div>
      </div>
    </header>
    <main className="max-w-3xl mx-auto px-4 py-6 space-y-4">{children}</main>
  </div>
);

const Notice: React.FC<{ icon: React.ReactNode; title: string; children: React.ReactNode }> = ({ icon, title, children }) => (
  <div className="rounded-3xl bg-white border border-[#0B3B5A]/12 p-6 text-center space-y-3">
    <div className="flex justify-center">{icon}</div>
    <h1 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">{title}</h1>
    <div className="text-sm text-[#16232D]/80 leading-relaxed space-y-2">{children}</div>
  </div>
);

export const SponsorSignupPage: React.FC = () => {
  const token = useMemo(readToken, []);
  const [view, setView] = useState<PublicInviteView | null>(null);
  const [loadError, setLoadError] = useState('');
  const [data, setData] = useState<SponsorSignupData>(emptySignupData);
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState('');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [privacyOk, setPrivacyOk] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    document.title = 'Cadastro de patrocinador — Chácara Conecta';
    if (!token) {
      setLoadError('Link incompleto. Abra o link exatamente como recebeu no WhatsApp.');
      return;
    }
    publicInviteApi
      .open(token)
      .then((v) => {
        setView(v);
        const base = normalizeSignupData(v.draft || {});
        if (!v.draft) base.company.tradeName = v.companyName;
        setData(base);
      })
      .catch((err: Error) => setLoadError(err.message));
  }, [token]);

  const adapter: MaterialAdapter = useMemo(
    () => ({
      allowDocuments: true,
      async upload(slot, file) {
        if (slot === 'document' && file.type === 'application/pdf') {
          if (file.size > 10 * 1024 * 1024) throw new Error('O PDF passa de 10 MB.');
          return publicInviteApi.uploadFile(token, 'document', file);
        }
        const profile = slot === 'logo' || slot === 'logoTransparent' ? IMAGE_PROFILES.sponsorLogo : IMAGE_PROFILES.sponsorBanner;
        const problem = validateImageFile(file, profile);
        if (problem) throw new Error(problem);
        let blob: Blob;
        try {
          blob = await prepareImage(file, profile);
        } catch {
          throw new Error('Não foi possível ler esta imagem. Tente outra em JPG ou PNG.');
        }
        return publicInviteApi.uploadFile(token, slot === 'document' ? 'document' : 'image', blob);
      },
      preview: (ref) => publicInviteApi.fileUrl(token, ref),
    }),
    [token],
  );

  const save = useCallback(
    async (quiet = false) => {
      setSaving(true);
      try {
        const r = await publicInviteApi.saveDraft(token, data);
        setSavedAt(new Date(r.savedAt).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
        if (!quiet) setMessage({ ok: true, text: 'Progresso salvo. Você pode fechar e voltar pelo mesmo link.' });
        return true;
      } catch (err) {
        setMessage({ ok: false, text: err instanceof Error ? err.message : 'Não foi possível salvar.' });
        return false;
      } finally {
        setSaving(false);
      }
    },
    [token, data],
  );

  const go = async (next: number) => {
    setMessage(null);
    if (await save(true)) {
      setStep(next);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const submitCheck = validateSignupData(data, 'submit');

  const handleSubmit = async () => {
    setSubmitting(true);
    setMessage(null);
    try {
      await publicInviteApi.submit(token, data);
      setSubmitted(true);
    } catch (err) {
      setMessage({ ok: false, text: err instanceof Error ? err.message : 'Não foi possível enviar.' });
    } finally {
      setSubmitting(false);
    }
  };

  if (loadError) {
    return (
      <Shell>
        <Notice icon={<AlertCircle className="w-10 h-10 text-red-700" />} title="Link indisponível">
          <p>{loadError}</p>
        </Notice>
      </Shell>
    );
  }
  if (!view) {
    return (
      <Shell>
        <div className="flex justify-center py-16">
          <Loader2 className="w-8 h-8 animate-spin text-[#2F7D24]" />
        </div>
      </Shell>
    );
  }
  if (submitted || view.status === 'submitted') {
    return (
      <Shell>
        <Notice icon={<CheckCircle2 className="w-10 h-10 text-[#2F7D24]" />} title="Cadastro recebido!">
          <p>Obrigado. O cadastro está <strong>aguardando análise</strong> do responsável pelo Chácara Conecta.</p>
          <p>Nada é publicado antes da aprovação. Se for preciso corrigir algo, você receberá o aviso e poderá usar este mesmo link.</p>
        </Notice>
      </Shell>
    );
  }
  if (view.status === 'approved') {
    return (
      <Shell>
        <Notice icon={<ShieldCheck className="w-10 h-10 text-[#2F7D24]" />} title="Cadastro aprovado">
          <p>Este cadastro já foi analisado e aprovado. Para alterações, fale com o responsável pelo Chácara Conecta.</p>
        </Notice>
      </Shell>
    );
  }

  const patch = <K extends keyof SponsorSignupData>(key: K) => (p: Partial<SponsorSignupData[K]>) =>
    setData((d) => ({ ...d, [key]: { ...d[key], ...p } }));

  return (
    <Shell>
      <section className="rounded-3xl bg-white border border-[#0B3B5A]/12 p-5 space-y-2">
        <h1 className="font-editorial text-2xl font-semibold text-[#0B3B5A]">Olá, {view.companyName}!</h1>
        <p className="text-sm text-[#16232D]/80">
          Preencha os dados para a parceria como <strong>{view.categoryName}</strong>. Leva uns 10 minutos e o progresso fica salvo.
        </p>
        <p className="text-xs text-[#16232D]/60 inline-flex items-center gap-1.5">
          <Clock className="w-3.5 h-3.5" /> Link válido até {new Date(view.expiresAt).toLocaleDateString('pt-BR')}.
        </p>
        {view.correctionMessage && (
          <div className="rounded-2xl bg-amber-50 border border-amber-300 p-3 text-sm text-amber-900">
            <strong>Correção solicitada:</strong> {view.correctionMessage}
          </div>
        )}
      </section>

      <nav aria-label="Etapas" className="flex gap-1.5 overflow-x-auto pb-1">
        {STEPS.map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() => go(i)}
            className={`shrink-0 px-3 py-2 rounded-xl text-xs font-semibold cursor-pointer ${
              i === step ? 'bg-[#0B3B5A] text-white' : 'bg-white border border-[#0B3B5A]/15 text-[#0B3B5A]'
            }`}
            aria-current={i === step ? 'step' : undefined}
          >
            {i + 1}. {label}
          </button>
        ))}
      </nav>

      <section className="rounded-3xl bg-white border border-[#0B3B5A]/12 p-5 space-y-4">
        <h2 className="font-editorial text-xl font-semibold text-[#0B3B5A]">
          {step + 1}. {STEPS[step]}
        </h2>
        {step === 0 && <CompanyFields value={data.company} onChange={patch('company')} />}
        {step === 1 && <ContactsFields value={data.contacts} onChange={patch('contacts')} />}
        {step === 2 && <RepresentativeFields value={data.representative} onChange={patch('representative')} />}
        {step === 3 && <VisualFields value={data.visual} onChange={patch('visual')} adapter={adapter} />}
        {step === 4 && <BenefitFields value={data.benefit} onChange={patch('benefit')} adapter={adapter} canSetStatus={false} />}
        {step === 5 && (
          <div className="space-y-4">
            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-sm">
              {[
                ['Nome fantasia', data.company.tradeName],
                ['Razão social', data.company.legalName],
                [data.company.documentType === 'cpf' ? 'CPF' : 'CNPJ', data.company.document],
                ['Segmento', data.company.segment],
                ['Cidade/UF', [data.company.city, data.company.state].filter(Boolean).join('/')],
                ['E-mail comercial', data.contacts.email],
                ['WhatsApp', data.contacts.whatsapp || data.contacts.phone],
                ['Representante', data.representative.fullName],
                ['Logotipo', data.visual.logo ? 'Enviado' : 'Pendente'],
                ['Vídeos', String(data.visual.videoUrls.length)],
                ['Benefício', data.benefit.participates ? data.benefit.title || 'Sem título' : 'Não participa'],
              ].map(([k, v]) => (
                <div key={k} className="rounded-xl bg-[#F8FBFB] border border-[#0B3B5A]/10 p-2.5">
                  <dt className="text-[11px] text-[#16232D]/60">{k}</dt>
                  <dd className="font-semibold text-[#0B3B5A] break-words">{v || '—'}</dd>
                </div>
              ))}
            </dl>
            {!submitCheck.valid && (
              <div className="rounded-2xl bg-amber-50 border border-amber-300 p-3 text-sm text-amber-900">
                <p className="font-semibold mb-1">Falta completar:</p>
                <ul className="list-disc pl-5 space-y-0.5">
                  {submitCheck.errors.map((e) => (
                    <li key={e}>{e}</li>
                  ))}
                </ul>
              </div>
            )}
            <div className="rounded-2xl bg-[#F1F6F6] border border-[#0B3B5A]/12 p-4 space-y-3">
              <p className="text-xs font-semibold text-[#0B3B5A] inline-flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-[#2F7D24]" /> Aviso de privacidade e finalidade do tratamento dos dados
              </p>
              <p className="text-xs text-[#16232D]/80 leading-relaxed">{view.privacyNotice}</p>
              <label className="flex items-start gap-2.5 text-sm text-[#0B3B5A] cursor-pointer">
                <input type="checkbox" className="mt-1 w-4 h-4 accent-[#2F7D24]" checked={privacyOk} onChange={(e) => setPrivacyOk(e.target.checked)} />
                Li o aviso de privacidade e confirmo que as informações são verdadeiras.
              </label>
            </div>
          </div>
        )}

        {message && (
          <p className={`rounded-xl p-3 text-sm ${message.ok ? 'bg-[#E3EFE3] text-[#1F5A18]' : 'bg-red-50 text-red-800 border border-red-200'}`}>
            {message.text}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[#0B3B5A]/10">
          {step > 0 && (
            <button type="button" onClick={() => go(step - 1)} className="min-h-[44px] px-4 rounded-xl border border-[#0B3B5A]/20 text-[#0B3B5A] text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer">
              <ArrowLeft className="w-4 h-4" /> Voltar
            </button>
          )}
          <button type="button" onClick={() => save(false)} disabled={saving} className="min-h-[44px] px-4 rounded-xl border border-[#0B3B5A]/20 text-[#0B3B5A] text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Salvar progresso
          </button>
          <span className="flex-1 text-[11px] text-[#16232D]/60">{savedAt && `Salvo às ${savedAt}`}</span>
          {step < STEPS.length - 1 ? (
            <button type="button" onClick={() => go(step + 1)} disabled={saving} className="min-h-[44px] px-5 rounded-xl bg-[#2F7D24] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60">
              Continuar <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleSubmit}
              disabled={!privacyOk || !submitCheck.valid || submitting}
              className="min-h-[44px] px-5 rounded-xl bg-[#2F7D24] text-white text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle2 className="w-4 h-4" />} Enviar para análise
            </button>
          )}
        </div>
      </section>
      <p className="text-center text-[11px] text-[#16232D]/55 px-4">
        O Chácara Conecta é uma plataforma independente, mantida por um morador. Não é um canal oficial da AMBCN.
      </p>
    </Shell>
  );
};
