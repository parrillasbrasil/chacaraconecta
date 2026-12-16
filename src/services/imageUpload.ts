/**
 * CHÁCARA CONECTA — ENVIO DE IMAGENS (CARD DE EVENTOS, LOGOTIPO E BANNER DE PATROCINADORES)
 * Desenvolvido por MODTRAX
 *
 * Fluxo: o gestor escolhe uma imagem (inclusive direto da câmera do celular) →
 * o navegador reduz e converte conforme o perfil → envia para o servidor →
 * o servidor confere a imagem, salva no volume persistente e devolve a URL curta
 * (/uploads/...) que é gravada no Firestore (nunca a imagem em base64).
 */

import { auth } from './firebase';
import { logTechnicalError } from './errorMessages';

export type ManagedImageProfileId = 'eventCover' | 'sponsorLogo' | 'sponsorBanner' | 'foodTruckLogo' | 'pollPhoto';

export interface ManagedImageProfile {
  id: ManagedImageProfileId;
  /** Rota do servidor: /api/v1/uploads/<route> */
  route: 'event-cover' | 'sponsor-image' | 'food-logo' | 'poll-media';
  maxWidth: number;
  maxHeight: number;
  /** PNG preserva transparência (logotipos); JPEG para fotos e banners. */
  output: 'image/png' | 'image/jpeg';
  acceptsSvg: boolean;
}

export const IMAGE_PROFILES: Record<ManagedImageProfileId, ManagedImageProfile> = {
  eventCover: { id: 'eventCover', route: 'event-cover', maxWidth: 1600, maxHeight: 1600, output: 'image/jpeg', acceptsSvg: false },
  sponsorBanner: { id: 'sponsorBanner', route: 'sponsor-image', maxWidth: 1600, maxHeight: 1600, output: 'image/jpeg', acceptsSvg: false },
  sponsorLogo: { id: 'sponsorLogo', route: 'sponsor-image', maxWidth: 800, maxHeight: 800, output: 'image/png', acceptsSvg: true },
  foodTruckLogo: { id: 'foodTruckLogo', route: 'food-logo', maxWidth: 800, maxHeight: 800, output: 'image/png', acceptsSvg: true },
  pollPhoto: { id: 'pollPhoto', route: 'poll-media', maxWidth: 1600, maxHeight: 1600, output: 'image/jpeg', acceptsSvg: false },
};

export const IMAGE_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Tamanho máximo do arquivo ORIGINAL escolhido (antes da redução no navegador). */
export const IMAGE_MAX_INPUT_BYTES = 15 * 1024 * 1024;
/** Limite aceito pelo servidor após a redução. */
export const IMAGE_MAX_UPLOAD_BYTES = 3 * 1024 * 1024;

/** Valida o arquivo escolhido. Retorna a mensagem em português, ou `null` se estiver ok. */
export function validateImageFile(
  file: { type: string; size: number; name?: string },
  profile: ManagedImageProfile = IMAGE_PROFILES.eventCover,
): string | null {
  const type = (file.type || '').toLowerCase();
  if (/heic|heif/.test(type) || /\.(heic|heif)$/i.test(file.name || '')) {
    return 'Fotos no formato HEIC (iPhone) não são suportadas. No iPhone, vá em Ajustes › Câmera › Formatos e escolha "Mais Compatível", ou envie a imagem em JPG ou PNG.';
  }
  const accepted: string[] = [...IMAGE_ACCEPTED_TYPES, ...(profile.acceptsSvg ? ['image/svg+xml'] : [])];
  if (!accepted.includes(type)) {
    return profile.acceptsSvg
      ? 'Formato não suportado. Envie uma imagem PNG, JPG, WebP ou SVG.'
      : 'Formato não suportado. Envie uma imagem JPG, PNG ou WebP.';
  }
  if (file.size <= 0) return 'O arquivo está vazio. Escolha outra imagem.';
  if (file.size > IMAGE_MAX_INPUT_BYTES) {
    return 'A imagem é muito grande (máximo 15 MB). Escolha uma imagem menor.';
  }
  return null;
}

/** Calcula o tamanho final mantendo a proporção, sem ampliar imagens pequenas. */
export function computeCoverTargetSize(
  width: number,
  height: number,
  maxWidth = 1600,
  maxHeight = 1600,
): { width: number; height: number } {
  if (width <= 0 || height <= 0) return { width: 0, height: 0 };
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

async function loadImage(url: string): Promise<HTMLImageElement> {
  const img = new Image();
  img.decoding = 'async';
  await new Promise<void>((resolve, reject) => {
    img.onload = () => resolve();
    img.onerror = () => reject(new Error('decode_failed'));
    img.src = url;
  });
  return img;
}

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality?: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
}

/** Reduz e converte a imagem conforme o perfil. */
export async function prepareImage(file: File, profile: ManagedImageProfile): Promise<Blob> {
  const url = URL.createObjectURL(file);
  const canvas = document.createElement('canvas');
  try {
    const img = await loadImage(url);
    const { width, height } = computeCoverTargetSize(
      img.naturalWidth,
      img.naturalHeight,
      profile.maxWidth,
      profile.maxHeight,
    );
    if (!width || !height) throw new Error('decode_failed');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas_unavailable');
    if (profile.output === 'image/jpeg') {
      // JPEG não tem transparência: fundo branco evita áreas pretas em PNGs transparentes
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
    }
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
  } finally {
    URL.revokeObjectURL(url);
  }

  if (profile.output === 'image/png') {
    const png = await canvasToBlob(canvas, 'image/png');
    if (png && png.size <= IMAGE_MAX_UPLOAD_BYTES) return png;
    // Logotipo muito detalhado: WebP mantém a transparência com arquivo menor
    const webp = await canvasToBlob(canvas, 'image/webp', 0.92);
    if (webp && webp.type === 'image/webp' && webp.size <= IMAGE_MAX_UPLOAD_BYTES) return webp;
    throw new Error('too_large_after_compress');
  }

  for (const quality of [0.86, 0.76, 0.64]) {
    const blob = await canvasToBlob(canvas, 'image/jpeg', quality);
    if (blob && blob.size <= IMAGE_MAX_UPLOAD_BYTES) return blob;
  }
  throw new Error('too_large_after_compress');
}

/**
 * Prepara e envia a imagem. Retorna a URL salva (para gravar no Firestore).
 * Erros já chegam com mensagem em português; a causa técnica vai para o console.
 */
export async function uploadManagedImage(
  profileId: ManagedImageProfileId,
  tenantId: string,
  file: File,
): Promise<string> {
  const profile = IMAGE_PROFILES[profileId];
  const invalid = validateImageFile(file, profile);
  if (invalid) throw new Error(invalid);

  const user = auth.currentUser;
  if (!user) throw new Error('Sua sessão expirou. Entre novamente para enviar a imagem.');

  let prepared: Blob;
  try {
    prepared = await prepareImage(file, profile);
  } catch (err) {
    logTechnicalError(`image.prepare.${profileId}`, err, { type: file.type, size: file.size });
    throw new Error(
      file.type === 'image/svg+xml'
        ? 'Não foi possível processar este SVG. Exporte o logotipo em PNG e tente novamente.'
        : 'Não foi possível processar esta imagem. Tente outra em JPG ou PNG.',
    );
  }

  let resp: Response;
  try {
    resp = await fetch(`/api/v1/uploads/${profile.route}?tenantId=${encodeURIComponent(tenantId)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await user.getIdToken()}`,
        'Content-Type': prepared.type || profile.output,
      },
      body: prepared,
    });
  } catch (err) {
    logTechnicalError(`image.upload.${profileId}`, err);
    throw new Error('Não foi possível enviar a imagem. Verifique sua internet e tente novamente.');
  }

  const data = (await resp.json().catch(() => ({}))) as { url?: string; error?: string; code?: string };
  if (!resp.ok || !data.url) {
    logTechnicalError(`image.upload.${profileId}`, {
      code: data.code || `http-${resp.status}`,
      message: data.error,
    });
    if (resp.status === 403) {
      throw new Error('Seu perfil não tem permissão para enviar esta imagem.');
    }
    if (resp.status === 401) {
      throw new Error('Sua sessão expirou. Entre novamente para enviar a imagem.');
    }
    throw new Error(data.error || 'Não foi possível salvar a imagem. Tente novamente.');
  }
  return data.url;
}

/** Imagem do card (capa) do evento. */
export const uploadEventCoverImage = (tenantId: string, file: File) =>
  uploadManagedImage('eventCover', tenantId, file);
