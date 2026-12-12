/** Peças visuais comuns do módulo Patrocínios. */
import React from 'react';
import { AlertCircle, Loader2 } from 'lucide-react';

export const ErrorBox: React.FC<{ text: string }> = ({ text }) => (
  <p role="alert" className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-800 flex gap-2 w-full">
    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" /> <span>{text}</span>
  </p>
);

export const Spinner: React.FC = () => (
  <div className="flex justify-center py-10" aria-label="Carregando">
    <Loader2 className="w-6 h-6 animate-spin text-[#2F7D24]" />
  </div>
);

export const btnPrimary =
  'min-h-[40px] px-4 rounded-xl bg-[#2F7D24] hover:bg-[#276B1E] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50';
export const btnSecondary =
  'min-h-[40px] px-4 rounded-xl border border-[#0B3B5A]/20 bg-white text-[#0B3B5A] text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[#F1F6F6] disabled:opacity-50';
export const btnDanger =
  'min-h-[40px] px-4 rounded-xl border border-red-300 bg-white text-red-700 text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer hover:bg-red-50 disabled:opacity-50';
export const cardClass = 'rounded-2xl bg-white border border-[#0B3B5A]/12 p-4';

const STATUS_TONES: Record<string, string> = {
  green: 'bg-[#E3EFE3] text-[#1F5A18]',
  amber: 'bg-amber-100 text-amber-900',
  red: 'bg-red-100 text-red-800',
  gray: 'bg-[#F1F6F6] text-[#16232D]/70',
  blue: 'bg-[#0B3B5A]/10 text-[#0B3B5A]',
};

export const Badge: React.FC<{ tone: keyof typeof STATUS_TONES; children: React.ReactNode }> = ({ tone, children }) => (
  <span className={`px-2 py-0.5 rounded-lg text-[11px] font-semibold ${STATUS_TONES[tone]}`}>{children}</span>
);
