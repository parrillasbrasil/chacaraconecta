/**
 * CHÁCARA CONECTA — ENVIO DA IMAGEM DO CARD (CAPA) DO EVENTO
 * Desenvolvido por MODTRAX
 *
 * Fluxo: o gestor escolhe uma foto (inclusive direto da câmera do celular) →
 * o navegador reduz para no máximo 1600 px de largura e converte para JPEG →
 * envia para POST /api/v1/uploads/event-cover → o servidor confere a imagem,
 * salva no volume persistente e devolve a URL (/uploads/events/...) que vai
 * para o campo `coverImage` do evento.
 */

import { auth } from './firebase';
import { logTechnicalError } from './errorMessages';

export const EVENT_COVER_ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
/** Tamanho máximo do arquivo ORIGINAL escolhido (antes da redução no navegador). */
export const EVENT_COVER_MAX_INPUT_BYTES = 15 * 1024 * 1024;
/** Limite aceito pelo servidor após a redução. */
export const EVENT_COVER_MAX_UPLOAD_BYTES = 3 * 1024 * 1024;
export const EVENT_COVER_MAX_WIDTH = 1600;
export const EVENT_COVER_MAX_HEIGHT = 1600;

/** Valida o arquivo escolhido. Retorna a mensagem em português, ou `null` se estiver ok. */
export function validateEventCoverFile(file: { type: string; size: number; name?: string }): string | null {
  const type = (file.type || '').toLowerCase();
  if (/heic|heif/.test(type) || /\.(heic|heif)$/i.test(file.name || '')) {
    return 'Fotos no formato HEIC (iPhone) não são suportadas. No iPhone, vá em Ajustes › Câmera › Formatos e escolha "Mais Compatível", ou envie a imagem em JPG ou PNG.';
  }
  if (!(EVENT_COVER_ACCEPTED_TYPES as readonly string[]).includes(type)) {
    return 'Formato não suportado. Envie uma imagem JPG, PNG ou WebP.';
  }
  if (file.size <= 0) return 'O arquivo está vazio. Escolha outra imagem.';
  if (file.size > EVENT_COVER_MAX_INPUT_BYTES) {
    return 'A imagem é muito grande (máximo 15 MB). Escolha uma foto menor.';
  }
  return null;
}

/** Calcula o tamanho final mantendo a proporção, sem ampliar imagens pequenas. */
export function computeCoverTargetSize(
  width: number,
  height: number,
  maxWidth = EVENT_COVER_MAX_WIDTH,
  maxHeight = EVENT_COVER_MAX_HEIGHT,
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

/** Reduz e converte para JPEG (fundo branco para PNG transparente). */
export async function prepareEventCoverImage(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  const canvas = document.createElement('canvas');
  try {
    const img = await loadImage(url);
    const { width, height } = computeCoverTargetSize(img.naturalWidth, img.naturalHeight);
    if (!width || !height) throw new Error('decode_failed');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas_unavailable');
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, width, height);
  } finally {
    URL.revokeObjectURL(url);
  }

  for (const quality of [0.86, 0.76, 0.64]) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', quality),
    );
    if (blob && blob.size <= EVENT_COVER_MAX_UPLOAD_BYTES) return blob;
  }
  throw new Error('too_large_after_compress');
}

/**
 * Prepara e envia a imagem do card. Retorna a URL salva (para `coverImage`).
 * Erros já chegam com mensagem em português; a causa técnica vai para o console.
 */
export async function uploadEventCoverImage(tenantId: string, file: File): Promise<string> {
  const invalid = validateEventCoverFile(file);
  if (invalid) throw new Error(invalid);

  const user = auth.currentUser;
  if (!user) throw new Error('Sua sessão expirou. Entre novamente para enviar a imagem.');

  let prepared: Blob;
  try {
    prepared = await prepareEventCoverImage(file);
  } catch (err) {
    logTechnicalError('eventCover.prepare', err, { type: file.type, size: file.size });
    throw new Error(
      'Não foi possível processar esta imagem. Tente outra foto em JPG ou PNG.',
    );
  }

  let resp: Response;
  try {
    resp = await fetch(`/api/v1/uploads/event-cover?tenantId=${encodeURIComponent(tenantId)}`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await user.getIdToken()}`,
        'Content-Type': 'image/jpeg',
      },
      body: prepared,
    });
  } catch (err) {
    logTechnicalError('eventCover.upload', err);
    throw new Error('Não foi possível enviar a imagem. Verifique sua internet e tente novamente.');
  }

  const data = (await resp.json().catch(() => ({}))) as { url?: string; error?: string; code?: string };
  if (!resp.ok || !data.url) {
    logTechnicalError('eventCover.upload', { code: data.code || `http-${resp.status}`, message: data.error });
    if (resp.status === 403) {
      throw new Error('Seu perfil não tem permissão para enviar imagens de eventos.');
    }
    if (resp.status === 401) {
      throw new Error('Sua sessão expirou. Entre novamente para enviar a imagem.');
    }
    throw new Error(data.error || 'Não foi possível salvar a imagem. Tente novamente.');
  }
  return data.url;
}
