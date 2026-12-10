/**
 * CHÁCARA CONECTA — CADASTRO PÚBLICO DE FOOD TRUCK
 * Rota: /cadastro-foodtruck (sem login)
 *
 * O food truck envia nome, tipo de comida, logo e cardápio. O cadastro entra numa fila
 * e só aparece no app depois que o Master aprova. Depois de enviado, só o Master edita.
 */

import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, FileText, ImageIcon, Loader2, Truck } from 'lucide-react';
import { BrandSymbol } from '../components/ui/DesignSystem';
import { FOOD_PARTNER_CATEGORY_LABELS, type FoodPartnerCategory } from '../domain/models';
import {
  SIGNUP_IMAGE_MAX_BYTES,
  SIGNUP_PDF_MAX_BYTES,
  submitFoodTruckSignup,
  uploadSignupFile,
} from '../services/foodTruckSignupService';
import { shrinkImageIfNeeded } from '../services/imageResize';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const CATEGORY_OPTIONS = Object.keys(FOOD_PARTNER_CATEGORY_LABELS) as FoodPartnerCategory[];

function checkFile(file: File | null, kind: 'logo' | 'menu'): string | null {
  if (!file) return kind === 'logo' ? 'Escolha o logo.' : 'Escolha o cardápio.';
  const isImage = IMAGE_TYPES.includes(file.type);
  const isPdf = file.type === 'application/pdf';
  if (kind === 'logo' && !isImage) return 'O logo precisa ser uma imagem JPG, PNG ou WebP.';
  if (kind === 'menu' && !isImage && !isPdf) return 'O cardápio precisa ser PDF ou foto (JPG, PNG, WebP).';
  if (isImage && file.size > SIGNUP_IMAGE_MAX_BYTES) {
    return `${kind === 'logo' ? 'O logo' : 'A foto do cardápio'} passa de 2 MB.`;
  }
  if (isPdf && file.size > SIGNUP_PDF_MAX_BYTES) return 'O PDF do cardápio passa de 10 MB.';
  return null;
}

const inputClass =
  'w-full min-h-[48px] rounded-2xl border border-[#0B3B5A]/20 bg-white px-4 text-sm text-[#0B3B5A] focus:outline-none focus:ring-2 focus:ring-[#2F7D24]/40';
const labelClass = 'block text-sm font-semibold text-[#0B3B5A] mb-1.5';

export const FoodTruckSignupPage: React.FC = () => {
  const [name, setName] = useState('');
  const [category, setCategory] = useState<FoodPartnerCategory>('food_truck');
  const [categoryOther, setCategoryOther] = useState('');
  const [whatsapp, setWhatsapp] = useState('');
  const [website, setWebsite] = useState(''); // honeypot
  const [logo, setLogo] = useState<File | null>(null);
  const [menu, setMenu] = useState<File | null>(null);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) return setError('Informe o nome do negócio.');
    if (category === 'other' && categoryOther.trim().length < 2) return setError('Informe qual é o tipo de comida.');
    setSending(true);
    try {
      // Fotos grandes do celular são reduzidas aqui antes de conferir o tamanho
      const logoReady = logo ? await shrinkImageIfNeeded(logo, SIGNUP_IMAGE_MAX_BYTES) : null;
      const menuReady = menu ? await shrinkImageIfNeeded(menu, SIGNUP_IMAGE_MAX_BYTES) : null;
      const fileError = checkFile(logoReady, 'logo') || checkFile(menuReady, 'menu');
      if (fileError) {
        setError(fileError);
        return;
      }
      const logoFile = await uploadSignupFile('logo', logoReady!);
      const menuFile = await uploadSignupFile('menu', menuReady!);
      await submitFoodTruckSignup({
        name: name.trim(),
        category,
        ...(category === 'other' ? { categoryOther: categoryOther.trim() } : {}),
        whatsapp: whatsapp.trim(),
        logoFile,
        menuFile,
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
              <label htmlFor="ft-category" className={labelClass}>Tipo de comida</label>
              <select
                id="ft-category"
                className={inputClass}
                value={category}
                onChange={(e) => setCategory(e.target.value as FoodPartnerCategory)}
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {c === 'other' ? 'Outro' : FOOD_PARTNER_CATEGORY_LABELS[c]}
                  </option>
                ))}
              </select>
              {category === 'other' && (
                <input
                  aria-label="Qual tipo de comida?"
                  placeholder="Qual? Ex.: pastel, açaí, comida japonesa"
                  className={`${inputClass} mt-2`}
                  value={categoryOther}
                  maxLength={60}
                  onChange={(e) => setCategoryOther(e.target.value)}
                />
              )}
            </div>

            <div>
              <label htmlFor="ft-logo" className={labelClass}>
                <ImageIcon className="w-4 h-4 inline mr-1 -mt-0.5" /> Logo
              </label>
              <input
                id="ft-logo"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="block w-full text-sm"
                onChange={(e) => setLogo(e.target.files?.[0] ?? null)}
              />
              <p className="text-xs text-[#16232D]/60 mt-1">JPG, PNG ou WebP. Fotos grandes são reduzidas automaticamente.</p>
            </div>

            <div>
              <label htmlFor="ft-menu" className={labelClass}>
                <FileText className="w-4 h-4 inline mr-1 -mt-0.5" /> Cardápio
              </label>
              <input
                id="ft-menu"
                type="file"
                accept="application/pdf,image/png,image/jpeg,image/webp"
                className="block w-full text-sm"
                onChange={(e) => setMenu(e.target.files?.[0] ?? null)}
              />
              <p className="text-xs text-[#16232D]/60 mt-1">PDF (até 10 MB) ou foto. Fotos grandes são reduzidas automaticamente.</p>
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
              disabled={sending}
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
