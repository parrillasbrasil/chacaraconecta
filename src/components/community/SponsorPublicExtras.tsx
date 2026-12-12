/**
 * CHÁCARA CONECTA — VITRINE DO PATROCINADOR: produtos e serviços, horário, Facebook,
 * vídeos (somente YouTube/Vimeo) e galeria. Só exibe campos públicos do documento `sponsors`.
 */

import React from 'react';
import { Clock, ExternalLink, Facebook, PlayCircle, ShoppingBag } from 'lucide-react';
import { videoEmbedUrl } from '../../../shared/sponsorship';
import type { Sponsor } from '../../domain/models';

function safeHttpsUrl(url?: string): string {
  if (!url) return '';
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' ? u.toString() : '';
  } catch {
    return '';
  }
}

export const SponsorPublicExtras: React.FC<{ sponsor: Sponsor }> = ({ sponsor }) => {
  const facebook = safeHttpsUrl(sponsor.facebook);
  const videos = (sponsor.videoUrls || []).map((u) => videoEmbedUrl(u)).filter((u): u is string => Boolean(u));
  const gallery = (sponsor.galleryUrls || []).filter((u) => u.startsWith('/uploads/') || u.startsWith('https://')).slice(0, 8);
  if (!sponsor.productsServices && !sponsor.businessHours && !sponsor.segment && !facebook && !videos.length && !gallery.length) {
    return null;
  }
  return (
    <div className="space-y-4">
      {(sponsor.productsServices || sponsor.segment) && (
        <div className="rounded-2xl border border-[#0B3B5A]/12 bg-white p-4 space-y-1.5">
          <div className="text-xs font-semibold text-[#0B3B5A] inline-flex items-center gap-1.5">
            <ShoppingBag className="w-4 h-4 text-[#2F7D24]" />
            <span>Produtos e serviços{sponsor.segment ? ` · ${sponsor.segment}` : ''}</span>
          </div>
          {sponsor.productsServices && (
            <p className="text-sm text-[#16232D]/85 leading-relaxed whitespace-pre-line">{sponsor.productsServices}</p>
          )}
        </div>
      )}

      {(sponsor.businessHours || facebook) && (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          {sponsor.businessHours && (
            <span className="px-3 py-2 rounded-xl bg-[#F8FBFB] border border-[#0B3B5A]/12 text-[#16232D]/80 inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-[#2F7D24]" />
              {sponsor.businessHours}
            </span>
          )}
          {facebook && (
            <a
              href={facebook}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-2 rounded-xl bg-white border border-[#0B3B5A]/15 text-[#0B3B5A] font-semibold hover:bg-[#F1F6F6] inline-flex items-center gap-1.5"
            >
              <Facebook className="w-3.5 h-3.5 text-[#2F7D24]" />
              <span>Facebook</span>
              <ExternalLink className="w-3 h-3 opacity-60" />
            </a>
          )}
        </div>
      )}

      {videos.length > 0 && (
        <div className="space-y-2">
          <div className="text-xs font-semibold text-[#0B3B5A] inline-flex items-center gap-1.5">
            <PlayCircle className="w-4 h-4 text-[#2F7D24]" />
            <span>Vídeos</span>
          </div>
          {videos.map((src) => (
            <div key={src} className="rounded-2xl overflow-hidden border border-[#0B3B5A]/12 bg-black aspect-video">
              <iframe
                src={src}
                title={`Vídeo de ${sponsor.companyName}`}
                className="w-full h-full"
                loading="lazy"
                allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                referrerPolicy="strict-origin-when-cross-origin"
                sandbox="allow-scripts allow-same-origin allow-presentation"
              />
            </div>
          ))}
        </div>
      )}

      {gallery.length > 0 && (
        <div className="grid grid-cols-3 gap-2">
          {gallery.map((src) => (
            <a key={src} href={src} target="_blank" rel="noopener noreferrer" className="block rounded-xl overflow-hidden border border-[#0B3B5A]/12 aspect-square bg-[#F8FBFB]">
              <img src={src} alt={`Imagem de ${sponsor.companyName}`} loading="lazy" className="w-full h-full object-cover" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
};
