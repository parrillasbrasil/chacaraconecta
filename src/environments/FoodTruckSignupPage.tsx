/**
 * CHÁCARA CONECTA — CADASTRO PÚBLICO DE FOOD TRUCK
 * Rota: /cadastro-foodtruck (sem login)
 *
 * O food truck envia nome, tipo de comida (texto livre), logo e cardápio (PDF ou foto).
 * Cada arquivo sobe assim que é escolhido. O cadastro entra numa fila e só aparece no app
 * depois que o Master aprova. Depois de enviado, só o Master edita.
 */

import React, { useRef, useState } from 'react';
import { AlertCircle, Camera, CheckCircle2, FileText, ImageIcon, Loader2, Truck, Upload } from 'lucide-react';
import { BrandSymbol } from '../components/ui/DesignSystem';
import {
  SIGNUP_IMAGE_MAX_BYTES,
  SIGNUP_PDF_MAX_BYTES,
  submitFoodTruckSignup,
  uploadSignupFile,
} from '../services/foodTruckSignupService';
import { shrinkImageIfNeeded } from '../services/imageResize';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

interface UploadState {
  status: 'idle' | 'uploading' | 'done' | 'error';
  /** Nome do arquivo guardado no servidor. */
  file?: string;
  /** Nome original, para mostrar. */
  label?: string;
  /** Prévia local (somente imagens). */
  preview?: string;
  isPdf?: boolean;
  error?: string;
}

function checkFile(file: File, kind: 'logo' | 'menu'): string | null {
  const isImage = IMAGE_TYPES.includes(file.type);
  const isPdf = file.type === 'application/pdf';
  if (kind === 'logo' && !isImage) return 'O logo precisa ser uma imagem (JPG, PNG ou WebP).';
  if (kind === 'menu' && !isImage && !isPdf) return 'O cardápio precisa ser PDF ou foto (JPG, PNG ou WebP).';
  if (isImage && file.size > SIGNUP_IMAGE_MAX_BYTES) return 'A imagem é grande demais, mesmo depois de reduzida. Tente outra foto.';
  if (isPdf && file.size > SIGNUP_PDF_MAX_BYTES) return 'O PDF passa de 10 MB.';
  return null;
}

const inputClass =
  'w-full min-h-[48px] rounded-2xl border border-[#0B3B5A]/20 bg-white px-4 text-sm text-[#0B3B5A] focus:outline-none focus:ring-2 focus:ring-[#2F7D24]/40';
const labelClass = 'block text-sm font-semibold text-[#0B3B5A] mb-1.5';
const uploadButtonClass =
  'flex-1 min-h-[48px] rounded-2xl border-2 border-dashed border-[#2F7D24]/50 bg-[#F1F6F6] hover:bg-[#E3EFE3] text-[#2F7D24] text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60';

const UploadStatus: React.FC<{ state: UploadState; onClear: () => void }> = ({ state, onClear }) => {
  if (state.status === 'idle') return null;
  if (state.status === 'uploading') {
    return (
      <p className="mt-2 text-xs text-[#16232D]/70 inline-flex items-center gap-1.5">
        <Loader2 className="w-3.5 h-3.5 animate-spin" /> Enviando…
      </p>
    );
  }
  if (state.status === 'error') {
    return <p className="mt-2 text-xs text-red-700">{state.error}</p>;
  }
  return (
    <div className="mt-2 flex items-center gap-3 rounded-2xl border border-[#2F7D24]/30 bg-white p-2">
      {state.preview ? (
        <img src={state.preview} alt="" className="w-12 h-12 rounded-xl object-cover border border-[#0B3B5A]/10" />
      ) : (
        <div className="w-12 h-12 rounded-xl bg-[#F1F6F6] flex items-center justify-center">
          <FileText className="w-6 h-6 text-[#2F7D24]" />
        </div>
      )}
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold text-[#2F7D24] inline-flex items-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5" /> Enviado
        </p>
        <p className="text-xs text-[#16232D]/70 truncate">{state.label}</p>
      </div>
      <button type="button" onClick={onClear} className="text-xs font-semibold text-[#0B3B5A] underline px-2 cursor-pointer">
        Trocar
      </button>
    </div>
  );
};

export const FoodTruckSignupPage: React.FC = () => {
  const [name, setName] = useState('');
  const [foodType, setFoodType] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [website, setWebsite] = useState(''); // honeypot
  const [logo, setLogo] = useState<UploadState>({ status: 'idle' });
  const [menu, setMenu] = useState<UploadState>({ status: 'idle' });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const logoInput = useRef<HTMLInputElement>(null);
  const menuPdfInput = useRef<HTMLInputElement>(null);
  const menuPhotoInput = useRef<HTMLInputElement>(null);

  const handlePick = async (
    kind: 'logo' | 'menu',
    picked: File | undefined,
    setState: React.Dispatch<React.SetStateAction<UploadState>>,
  ) => {
    if (!picked) return;
    setError(null);
    setState({ status: 'uploading', label: picked.name });
    try {
      const ready = await shrinkImageIfNeeded(picked, SIGNUP_IMAGE_MAX_BYTES);
      const problem = checkFile(ready, kind);
      if (problem) {
        setState({ status: 'error', error: problem });
        return;
      }
      const file = await uploadSignupFile(kind, ready);
      const isPdf = ready.type === 'application/pdf';
      setState({
        status: 'done',
        file,
        label: picked.name,
        isPdf,
        preview: isPdf ? undefined : URL.createObjectURL(ready),
      });
    } catch (err) {
      setState({ status: 'error', error: err instanceof Error ? err.message : 'Não foi possível enviar o arquivo.' });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) return setError('Informe o nome do negócio.');
    if (foodType.trim().length < 2) return setError('Informe o tipo de comida.');
    if (logo.status !== 'done' || !logo.file) return setError('Envie o logo.');
    if (menu.status !== 'done' || !menu.file) return setError('Envie o cardápio (PDF ou foto).');

    setSending(true);
    try {
      await submitFoodTruckSignup({
        name: name.trim(),
        foodType: foodType.trim(),
        whatsapp: whatsapp.trim(),
        logoFile: logo.file,
        menuFile: menu.file,
        website,
      });
      setDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar. Tente novamente.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F1F6F6] text-[#0B3B5A] flex flex-col">
      <header className="bg-[#0B3B5A] text-white">
        <div className="max-w-xl mx-auto px-4 h-16 flex items-center gap-3">
          <BrandSymbol size={36} onDark />
          <div className="min-w-0">
            <p className="text-xs text-[#8BC34A] font-semibold">Chácara Conecta</p>
            <h1 className="text-base font-semibold truncate">Cadastro de Food Truck</h1>
          </div>
        </div>
      </header>

      <main className="flex-1 w-full max-w-xl mx-auto px-4 py-8">
        {done ? (
          <div className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-8 text-center space-y-3">
            <CheckCircle2 className="w-12 h-12 text-[#2F7D24] mx-auto" />
            <h2 className="font-editorial text-2xl font-semibold">Recebido!</h2>
            <p className="text-sm text-[#16232D]/80">
              Seu cadastro será analisado pela administração do Chácara Conecta. Assim que for aprovado, seu
              food truck aparece no app para os moradores.
            </p>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="rounded-3xl bg-white border border-[#0B3B5A]/10 p-6 sm:p-8 space-y-5">
            <div className="flex items-start gap-3">
              <Truck className="w-7 h-7 text-[#2F7D24] shrink-0 mt-1" />
              <div>
                <h2 className="font-editorial text-2xl font-semibold">Cadastre seu Food Truck</h2>
                <p className="text-sm text-[#16232D]/70 mt-1">
                  Leva 1 minuto. Depois de aprovado, seu negócio aparece para os moradores.
                </p>
              </div>
            </div>

            <div>
              <label htmlFor="ft-name" className={labelClass}>Nome do negócio</label>
              <input id="ft-name" className={inputClass} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
            </div>

            <div>
              <label htmlFor="ft-food" className={labelClass}>Tipo de comida</label>
              <input
                id="ft-food"
                className={inputClass}
                placeholder="Ex.: hambúrguer artesanal, pastel, açaí"
                value={foodType}
                maxLength={60}
                onChange={(e) => setFoodType(e.target.value)}
              />
            </div>

            {/* Logo */}
            <div>
              <span className={labelClass}>Logo</span>
              <input
                ref={logoInput}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  void handlePick('logo', e.target.files?.[0], setLogo);
                  e.target.value = '';
                }}
              />
              {logo.status !== 'done' && (
                <button
                  type="button"
                  disabled={logo.status === 'uploading'}
                  onClick={() => logoInput.current?.click()}
                  className={`${uploadButtonClass} w-full`}
                >
                  <ImageIcon className="w-5 h-5" /> Enviar logo
                </button>
              )}
              <UploadStatus
                state={logo}
                onClear={() => {
                  setLogo({ status: 'idle' });
                  logoInput.current?.click();
                }}
              />
            </div>

            {/* Cardápio: PDF ou foto */}
            <div>
              <span className={labelClass}>Cardápio (PDF ou foto)</span>
              <input
                ref={menuPdfInput}
                type="file"
                accept="application/pdf,.pdf"
                className="hidden"
                onChange={(e) => {
                  void handlePick('menu', e.target.files?.[0], setMenu);
                  e.target.value = '';
                }}
              />
              <input
                ref={menuPhotoInput}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => {
                  void handlePick('menu', e.target.files?.[0], setMenu);
                  e.target.value = '';
                }}
              />
              {menu.status !== 'done' && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={menu.status === 'uploading'}
                    onClick={() => menuPdfInput.current?.click()}
                    className={uploadButtonClass}
                  >
                    <Upload className="w-5 h-5" /> Enviar PDF
                  </button>
                  <button
                    type="button"
                    disabled={menu.status === 'uploading'}
                    onClick={() => menuPhotoInput.current?.click()}
                    className={uploadButtonClass}
                  >
                    <Camera className="w-5 h-5" /> Enviar foto
                  </button>
                </div>
              )}
              <UploadStatus state={menu} onClear={() => setMenu({ status: 'idle' })} />
              <p className="text-xs text-[#16232D]/60 mt-1">PDF até 10 MB. Fotos grandes são reduzidas automaticamente.</p>
            </div>

            <div>
              <label htmlFor="ft-whatsapp" className={labelClass}>
                WhatsApp <span className="font-normal text-[#16232D]/60">(opcional)</span>
              </label>
              <input
                id="ft-whatsapp"
                type="tel"
                inputMode="tel"
                placeholder="(11) 98888-7777"
                className={inputClass}
                value={whatsapp}
                maxLength={20}
                onChange={(e) => setWhatsapp(e.target.value)}
              />
            </div>

            {/* Campo anti-robô: invisível para pessoas */}
            <div aria-hidden="true" style={{ position: 'absolute', left: '-10000px', width: 1, height: 1, overflow: 'hidden' }}>
              <label htmlFor="ft-website">Site</label>
              <input id="ft-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
            </div>

            {error && (
              <div role="alert" className="flex items-start gap-2 rounded-2xl bg-red-50 border border-red-200 p-3 text-sm text-red-800">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={sending || logo.status === 'uploading' || menu.status === 'uploading'}
              className="w-full min-h-[52px] rounded-2xl bg-[#2F7D24] hover:bg-[#256A1C] disabled:opacity-60 text-white font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {sending && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{sending ? 'Enviando…' : 'Enviar cadastro'}</span>
            </button>
          </form>
        )}
      </main>
    </div>
  );
};
