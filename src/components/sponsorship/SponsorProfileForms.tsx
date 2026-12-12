/**
 * CHÁCARA CONECTA — FORMULÁRIOS DO CADASTRO DE PATROCINADOR
 * Usados pela página pública do convite e pelo editor do super admin (mesmos campos, sem duplicar).
 */

import React, { useEffect, useRef, useState } from 'react';
import { FileText, ImagePlus, Loader2, Lock, Plus, Trash2, Video } from 'lucide-react';
import {
  BRAZIL_UFS,
  MAX_GALLERY_ITEMS,
  MAX_OTHER_FILES,
  MAX_VIDEO_LINKS,
  parseVideoUrl,
  type SponsorBenefitProposal,
  type SponsorCompanyData,
  type SponsorContacts,
  type SponsorRepresentative,
  type SponsorVisual,
} from '../../../shared/sponsorship';

export const inputClass =
  'w-full min-h-[44px] rounded-xl border border-[#0B3B5A]/20 bg-white px-3.5 text-sm text-[#0B3B5A] focus:outline-none focus:ring-2 focus:ring-[#2F7D24]/40 disabled:bg-[#F1F6F6]';
export const labelClass = 'block text-xs font-semibold text-[#0B3B5A] mb-1';
const textareaClass = `${inputClass} py-2.5 min-h-[96px]`;

export const Field: React.FC<{ label: string; hint?: string; children: React.ReactNode; className?: string }> = ({
  label,
  hint,
  children,
  className,
}) => (
  <label className={`block ${className || ''}`}>
    <span className={labelClass}>{label}</span>
    {children}
    {hint && <span className="block mt-1 text-[11px] text-[#16232D]/60">{hint}</span>}
  </label>
);

type Patch<T> = (patch: Partial<T>) => void;

function text<T>(value: T, onChange: Patch<T>, key: keyof T, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) {
  return (
    <input
      className={inputClass}
      value={String(value[key] ?? '')}
      onChange={(e) => onChange({ [key]: e.target.value } as Partial<T>)}
      {...extra}
    />
  );
}

export const CompanyFields: React.FC<{ value: SponsorCompanyData; onChange: Patch<SponsorCompanyData> }> = ({ value, onChange }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
    <Field label="Razão social *">{text(value, onChange, 'legalName', { autoComplete: 'organization' })}</Field>
    <Field label="Nome fantasia *" hint="É o nome exibido aos moradores.">{text(value, onChange, 'tradeName')}</Field>
    <Field label="Tipo de documento">
      <select
        className={inputClass}
        value={value.documentType}
        onChange={(e) => onChange({ documentType: e.target.value === 'cpf' ? 'cpf' : 'cnpj' })}
      >
        <option value="cnpj">CNPJ</option>
        <option value="cpf">CPF (profissional autônomo)</option>
      </select>
    </Field>
    <Field label={value.documentType === 'cpf' ? 'CPF *' : 'CNPJ *'}>
      {text(value, onChange, 'document', { inputMode: value.documentType === 'cpf' ? 'numeric' : 'text', placeholder: value.documentType === 'cpf' ? '000.000.000-00' : '00.000.000/0000-00' })}
    </Field>
    <Field label="Segmento de atuação *">{text(value, onChange, 'segment', { placeholder: 'Ex.: Alimentação, Saúde, Construção' })}</Field>
    <Field label="Inscrição estadual" hint="Opcional.">{text(value, onChange, 'stateRegistration')}</Field>
    <Field label="Endereço comercial *" className="sm:col-span-2">{text(value, onChange, 'street', { autoComplete: 'address-line1' })}</Field>
    <Field label="Número *">{text(value, onChange, 'number')}</Field>
    <Field label="Complemento">{text(value, onChange, 'complement')}</Field>
    <Field label="Bairro *">{text(value, onChange, 'district')}</Field>
    <Field label="Cidade *">{text(value, onChange, 'city', { autoComplete: 'address-level2' })}</Field>
    <Field label="Estado *">
      <select className={inputClass} value={value.state} onChange={(e) => onChange({ state: e.target.value })}>
        <option value="">Selecione</option>
        {BRAZIL_UFS.map((uf) => (
          <option key={uf} value={uf}>{uf}</option>
        ))}
      </select>
    </Field>
    <Field label="CEP *">{text(value, onChange, 'zip', { inputMode: 'numeric', placeholder: '00000-000', autoComplete: 'postal-code' })}</Field>
    <Field label="Descrição institucional *" className="sm:col-span-2" hint="Exibida na vitrine. Mínimo de 20 caracteres.">
      <textarea className={textareaClass} maxLength={800} value={value.description} onChange={(e) => onChange({ description: e.target.value })} />
    </Field>
    <Field label="Produtos e serviços oferecidos" className="sm:col-span-2">
      <textarea className={textareaClass} maxLength={800} value={value.productsServices} onChange={(e) => onChange({ productsServices: e.target.value })} />
    </Field>
  </div>
);

export const ContactsFields: React.FC<{ value: SponsorContacts; onChange: Patch<SponsorContacts> }> = ({ value, onChange }) => (
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
    <Field label="Telefone comercial">{text(value, onChange, 'phone', { inputMode: 'tel', placeholder: '(51) 3333-4444' })}</Field>
    <Field label="WhatsApp comercial" hint="Informe ao menos um telefone ou WhatsApp.">
      {text(value, onChange, 'whatsapp', { inputMode: 'tel', placeholder: '(51) 99999-9999' })}
    </Field>
    <Field label="E-mail comercial *">{text(value, onChange, 'email', { type: 'email', inputMode: 'email', autoComplete: 'email' })}</Field>
    <Field label="Instagram">{text(value, onChange, 'instagram', { placeholder: '@suaempresa' })}</Field>
    <Field label="Facebook">{text(value, onChange, 'facebook', { placeholder: 'https://facebook.com/…' })}</Field>
    <Field label="Website">{text(value, onChange, 'website', { placeholder: 'https://…' })}</Field>
    <Field label="Horário de atendimento" className="sm:col-span-2">
      {text(value, onChange, 'businessHours', { placeholder: 'Seg. a sex., 8h às 18h; sáb., 8h às 12h' })}
    </Field>
  </div>
);

export const RepresentativeFields: React.FC<{ value: SponsorRepresentative; onChange: Patch<SponsorRepresentative> }> = ({
  value,
  onChange,
}) => (
  <div className="space-y-3">
    <p className="rounded-xl bg-[#F1F6F6] border border-[#0B3B5A]/10 p-3 text-xs text-[#16232D]/80 inline-flex gap-2">
      <Lock className="w-4 h-4 text-[#2F7D24] shrink-0" />
      Dados privados: usados só para formalizar e gerir a parceria. Não aparecem no aplicativo.
    </p>
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Field label="Nome completo *" className="sm:col-span-2">{text(value, onChange, 'fullName', { autoComplete: 'name' })}</Field>
      <Field label="CPF *">{text(value, onChange, 'cpf', { inputMode: 'numeric', placeholder: '000.000.000-00' })}</Field>
      <Field label="Cargo *">{text(value, onChange, 'role', { placeholder: 'Ex.: Sócio-administrador' })}</Field>
      <Field label="Telefone">{text(value, onChange, 'phone', { inputMode: 'tel', autoComplete: 'tel' })}</Field>
      <Field label="E-mail *">{text(value, onChange, 'email', { type: 'email', inputMode: 'email' })}</Field>
    </div>
  </div>
);

// ---------------------------------------------------------------------------
// Identidade visual
// ---------------------------------------------------------------------------

export type ImageSlot = 'logo' | 'logoTransparent' | 'banner' | 'gallery' | 'benefit';

export interface MaterialAdapter {
  /** Envia a imagem/arquivo e devolve a referência a guardar (nome privado ou URL pública). */
  upload: (slot: ImageSlot | 'document', file: File) => Promise<string>;
  /** Converte a referência em algo que um <img> consegue mostrar. */
  preview: (ref: string) => Promise<string> | string;
  /** O admin não envia "outros materiais" (ficam no cadastro original). */
  allowDocuments: boolean;
}

const Preview: React.FC<{ refValue: string; adapter: MaterialAdapter; className: string; alt: string; isDocument?: boolean }> = ({
  refValue,
  adapter,
  className,
  alt,
  isDocument,
}) => {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let alive = true;
    let created = '';
    if (!refValue || isDocument) return;
    Promise.resolve(adapter.preview(refValue))
      .then((url) => {
        created = url.startsWith('blob:') ? url : '';
        if (alive) setSrc(url);
      })
      .catch(() => alive && setSrc(''));
    return () => {
      alive = false;
      if (created) URL.revokeObjectURL(created);
    };
  }, [refValue, adapter, isDocument]);
  if (isDocument || refValue.endsWith('.pdf')) {
    return (
      <div className={`${className} flex items-center justify-center bg-[#F1F6F6]`}>
        <FileText className="w-7 h-7 text-[#2F7D24]" />
      </div>
    );
  }
  return src ? <img src={src} alt={alt} className={`${className} object-contain bg-[#F8FBFB]`} /> : <div className={`${className} bg-[#F1F6F6] animate-pulse`} />;
};

const UploadButton: React.FC<{ label: string; accept: string; busy: boolean; onFile: (f: File) => void; disabled?: boolean }> = ({
  label,
  accept,
  busy,
  onFile,
  disabled,
}) => {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={ref}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onFile(f);
        }}
      />
      <button
        type="button"
        disabled={busy || disabled}
        onClick={() => ref.current?.click()}
        className="min-h-[40px] px-3.5 rounded-xl border-2 border-dashed border-[#2F7D24]/50 bg-[#F1F6F6] hover:bg-[#E3EFE3] text-[#2F7D24] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
      >
        {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />}
        {label}
      </button>
    </>
  );
};

const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp';

export const VisualFields: React.FC<{
  value: SponsorVisual;
  onChange: Patch<SponsorVisual>;
  adapter: MaterialAdapter;
}> = ({ value, onChange, adapter }) => {
  const [busy, setBusy] = useState<string>('');
  const [error, setError] = useState('');
  const [videoDraft, setVideoDraft] = useState('');

  const run = async (key: string, slot: ImageSlot | 'document', file: File, apply: (ref: string) => void) => {
    setError('');
    setBusy(key);
    try {
      apply(await adapter.upload(slot, file));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha no envio.');
    } finally {
      setBusy('');
    }
  };

  const single = (key: 'logo' | 'logoTransparent' | 'banner', label: string, hint: string, previewClass: string) => (
    <div className="rounded-2xl border border-[#0B3B5A]/12 p-3 space-y-2">
      <div>
        <p className="text-xs font-semibold text-[#0B3B5A]">{label}</p>
        <p className="text-[11px] text-[#16232D]/60">{hint}</p>
      </div>
      {value[key] && <Preview refValue={value[key]} adapter={adapter} className={previewClass} alt={label} />}
      <div className="flex flex-wrap gap-2">
        <UploadButton
          label={value[key] ? 'Trocar' : 'Enviar imagem'}
          accept={key === 'banner' ? IMAGE_ACCEPT : `${IMAGE_ACCEPT},image/svg+xml`}
          busy={busy === key}
          onFile={(f) => run(key, key, f, (ref) => onChange({ [key]: ref } as Partial<SponsorVisual>))}
        />
        {value[key] && (
          <button type="button" onClick={() => onChange({ [key]: '' } as Partial<SponsorVisual>)} className="text-xs font-semibold text-red-700 px-2 cursor-pointer">
            Remover
          </button>
        )}
      </div>
    </div>
  );

  const list = (key: 'promoImages' | 'photos', label: string) => (
    <div className="rounded-2xl border border-[#0B3B5A]/12 p-3 space-y-2">
      <p className="text-xs font-semibold text-[#0B3B5A]">{label} <span className="font-normal text-[#16232D]/60">(até {MAX_GALLERY_ITEMS})</span></p>
      {value[key].length > 0 && (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {value[key].map((ref) => (
            <div key={ref} className="relative">
              <Preview refValue={ref} adapter={adapter} className="w-full aspect-square rounded-xl border border-[#0B3B5A]/10" alt={label} />
              <button
                type="button"
                aria-label="Remover imagem"
                onClick={() => onChange({ [key]: value[key].filter((r) => r !== ref) } as Partial<SponsorVisual>)}
                className="absolute top-1 right-1 p-1 rounded-lg bg-white/90 text-red-700 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
      <UploadButton
        label="Adicionar imagem"
        accept={IMAGE_ACCEPT}
        busy={busy === key}
        disabled={value[key].length >= MAX_GALLERY_ITEMS}
        onFile={(f) => run(key, 'gallery', f, (ref) => onChange({ [key]: [...value[key], ref] } as Partial<SponsorVisual>))}
      />
    </div>
  );

  const addVideo = () => {
    const url = videoDraft.trim();
    if (!parseVideoUrl(url)) {
      setError('Use um link do YouTube ou do Vimeo (https://…).');
      return;
    }
    setError('');
    onChange({ videoUrls: [...value.videoUrls, url].slice(0, MAX_VIDEO_LINKS) });
    setVideoDraft('');
  };

  return (
    <div className="space-y-3">
      {error && <p className="rounded-xl bg-red-50 border border-red-200 p-2.5 text-xs text-red-800">{error}</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {single('logo', 'Logotipo principal *', 'PNG, JPG, WebP ou SVG. Fundo claro.', 'w-full h-28 rounded-xl border border-[#0B3B5A]/10')}
        {single('logoTransparent', 'Logotipo com fundo transparente', 'PNG ou SVG, para aplicar sobre fotos e cores.', 'w-full h-28 rounded-xl border border-[#0B3B5A]/10 bg-[repeating-conic-gradient(#eee_0%_25%,#fff_0%_50%)] [background-size:16px_16px]')}
      </div>
      {single('banner', 'Banner institucional (16:9)', 'Proporção 16:9, de preferência 1200 × 675 pixels.', 'w-full aspect-video rounded-xl border border-[#0B3B5A]/10 object-cover')}
      {list('promoImages', 'Imagens promocionais')}
      {list('photos', 'Fotografias da empresa')}

      <div className="rounded-2xl border border-[#0B3B5A]/12 p-3 space-y-2">
        <p className="text-xs font-semibold text-[#0B3B5A] inline-flex items-center gap-1.5">
          <Video className="w-4 h-4 text-[#2F7D24]" /> Vídeos institucionais e publicitários
        </p>
        <p className="text-[11px] text-[#16232D]/60">Publique o vídeo no YouTube ou no Vimeo e cole o link aqui (até {MAX_VIDEO_LINKS}).</p>
        {value.videoUrls.map((url) => (
          <div key={url} className="flex items-center gap-2 text-xs">
            <span className="flex-1 truncate text-[#0B3B5A]">{url}</span>
            <button type="button" onClick={() => onChange({ videoUrls: value.videoUrls.filter((u) => u !== url) })} className="text-red-700 font-semibold cursor-pointer">
              Remover
            </button>
          </div>
        ))}
        {value.videoUrls.length < MAX_VIDEO_LINKS && (
          <div className="flex gap-2">
            <input className={inputClass} value={videoDraft} placeholder="https://www.youtube.com/watch?v=…" onChange={(e) => setVideoDraft(e.target.value)} />
            <button type="button" onClick={addVideo} className="px-3 rounded-xl bg-[#0B3B5A] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer">
              <Plus className="w-4 h-4" /> Adicionar
            </button>
          </div>
        )}
      </div>

      {(adapter.allowDocuments || value.otherFiles.length > 0) && (
        <div className="rounded-2xl border border-[#0B3B5A]/12 p-3 space-y-2">
          <p className="text-xs font-semibold text-[#0B3B5A]">Outros materiais <span className="font-normal text-[#16232D]/60">(PDF ou imagem, até {MAX_OTHER_FILES}; não são publicados)</span></p>
          {value.otherFiles.map((f) => (
            <div key={f} className="flex items-center gap-2 text-xs">
              <FileText className="w-4 h-4 text-[#2F7D24]" />
              <span className="flex-1 truncate">{f}</span>
              {adapter.allowDocuments && (
                <button type="button" onClick={() => onChange({ otherFiles: value.otherFiles.filter((x) => x !== f) })} className="text-red-700 font-semibold cursor-pointer">
                  Remover
                </button>
              )}
            </div>
          ))}
          {adapter.allowDocuments && (
            <UploadButton
              label="Adicionar arquivo"
              accept={`${IMAGE_ACCEPT},application/pdf`}
              busy={busy === 'other'}
              disabled={value.otherFiles.length >= MAX_OTHER_FILES}
              onFile={(f) => run('other', 'document', f, (ref) => onChange({ otherFiles: [...value.otherFiles, ref] }))}
            />
          )}
        </div>
      )}
    </div>
  );
};

// ---------------------------------------------------------------------------
// Clube de Benefícios
// ---------------------------------------------------------------------------

export const BenefitFields: React.FC<{
  value: SponsorBenefitProposal;
  onChange: Patch<SponsorBenefitProposal>;
  adapter: MaterialAdapter;
  /** Só o administrador ativa o benefício. */
  canSetStatus: boolean;
}> = ({ value, onChange, adapter, canSetStatus }) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return (
    <div className="space-y-3">
      <label className="flex items-start gap-3 rounded-2xl border border-[#0B3B5A]/12 p-3 cursor-pointer">
        <input
          type="checkbox"
          className="mt-1 w-4 h-4 accent-[#2F7D24]"
          checked={value.participates}
          onChange={(e) => onChange({ participates: e.target.checked })}
        />
        <span className="text-sm text-[#0B3B5A]">
          <strong>Quero oferecer um benefício aos moradores</strong>
          <span className="block text-xs text-[#16232D]/70">Desconto ou vantagem exclusiva. Só é divulgado depois da aprovação.</span>
        </span>
      </label>
      {value.participates && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label="Título do benefício *" className="sm:col-span-2">{text(value, onChange, 'title', { placeholder: 'Ex.: 10% de desconto em todo o cardápio' })}</Field>
          <Field label="Descrição *" className="sm:col-span-2">
            <textarea className={textareaClass} maxLength={600} value={value.description} onChange={(e) => onChange({ description: e.target.value })} />
          </Field>
          <Field label="Tipo de desconto">
            <select className={inputClass} value={value.discountType} onChange={(e) => onChange({ discountType: e.target.value as SponsorBenefitProposal['discountType'] })}>
              <option value="percent">Percentual (%)</option>
              <option value="amount">Valor (R$)</option>
              <option value="other">Outro tipo de vantagem</option>
            </select>
          </Field>
          <Field label={value.discountType === 'percent' ? 'Percentual' : value.discountType === 'amount' ? 'Valor em R$' : 'Vantagem'}>
            {text(value, onChange, 'discountValue', { placeholder: value.discountType === 'percent' ? '10' : value.discountType === 'amount' ? '20,00' : 'Frete grátis' })}
          </Field>
          <Field label="Código promocional">{text(value, onChange, 'promoCode')}</Field>
          <Field label="Limite de utilizações" hint="Quando aplicável. Ex.: 1 por morador.">{text(value, onChange, 'usageLimit')}</Field>
          <Field label="Data inicial">{text(value, onChange, 'startDate', { type: 'date' })}</Field>
          <Field label="Data final">{text(value, onChange, 'endDate', { type: 'date' })}</Field>
          <Field label="Regras de utilização" className="sm:col-span-2">
            <textarea className={textareaClass} maxLength={600} value={value.rules} onChange={(e) => onChange({ rules: e.target.value })} />
          </Field>
          {canSetStatus && (
            <Field label="Situação do benefício" hint="Ativo aparece na vitrine do patrocinador.">
              <select className={inputClass} value={value.status} onChange={(e) => onChange({ status: e.target.value as SponsorBenefitProposal['status'] })}>
                <option value="proposed">Proposto (aguardando)</option>
                <option value="active">Ativo</option>
                <option value="inactive">Inativo</option>
              </select>
            </Field>
          )}
          <div className="sm:col-span-2 rounded-2xl border border-[#0B3B5A]/12 p-3 space-y-2">
            <p className="text-xs font-semibold text-[#0B3B5A]">Imagem promocional do benefício</p>
            {error && <p className="text-xs text-red-700">{error}</p>}
            {value.image && <Preview refValue={value.image} adapter={adapter} className="w-full aspect-video rounded-xl border border-[#0B3B5A]/10" alt="Imagem do benefício" />}
            <UploadButton
              label={value.image ? 'Trocar imagem' : 'Enviar imagem'}
              accept={IMAGE_ACCEPT}
              busy={busy}
              onFile={async (f) => {
                setBusy(true);
                setError('');
                try {
                  onChange({ image: await adapter.upload('benefit', f) });
                } catch (err) {
                  setError(err instanceof Error ? err.message : 'Falha no envio.');
                } finally {
                  setBusy(false);
                }
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
};
