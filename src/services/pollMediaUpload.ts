/**
 * CHÁCARA CONECTA — ENVIO DE FOTOS E VÍDEOS DAS ENQUETES-CONCURSO (navegador)
 * Fotos: reduzidas no celular e enviadas como as imagens de eventos.
 * Vídeos: enviados em partes de 8 MB, com progresso e nova tentativa automática por parte.
 */

import {
  makeShortId,
  POLL_VIDEO_ACCEPTED_TYPES,
  POLL_VIDEO_CHUNK_BYTES,
  POLL_VIDEO_MAX_BYTES,
} from '../../shared/pollContest';
import { auth } from './firebase';
import { logTechnicalError } from './errorMessages';
import { uploadManagedImage } from './imageUpload';

export const uploadPollPhoto = (tenantId: string, file: File) =>
  uploadManagedImage('pollPhoto', tenantId, file);

export function validatePollVideoFile(file: { type: string; size: number; name?: string }): string | null {
  const type = (file.type || '').toLowerCase();
  const name = (file.name || '').toLowerCase();
  const byExt = /\.(mp4|m4v|mov|webm)$/.test(name);
  if (!(POLL_VIDEO_ACCEPTED_TYPES as readonly string[]).includes(type) && !byExt) {
    return 'Formato de vídeo não suportado. Envie MP4, MOV ou WebM.';
  }
  if (file.size <= 0) return 'O vídeo está vazio.';
  if (file.size > POLL_VIDEO_MAX_BYTES) {
    return 'O vídeo passa de 500 MB. Corte ou exporte em qualidade menor (1080p) e tente de novo.';
  }
  return null;
}

function sendChunk(
  url: string,
  token: string,
  blob: Blob,
  onProgress: (loaded: number) => void,
): Promise<{ status: number; data: { url?: string; error?: string } }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', url);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => {
      let data: { url?: string; error?: string } = {};
      try {
        data = JSON.parse(xhr.responseText || '{}');
      } catch {
        data = {};
      }
      resolve({ status: xhr.status, data });
    };
    xhr.onerror = () => reject(new Error('network'));
    xhr.ontimeout = () => reject(new Error('timeout'));
    xhr.send(blob);
  });
}

/**
 * Envia o vídeo em partes. `onProgress` recebe de 0 a 100.
 * Retorna a URL curta (/uploads/poll-videos/...) para gravar no Firestore.
 */
export async function uploadPollVideo(
  tenantId: string,
  file: File,
  onProgress?: (percent: number) => void,
): Promise<string> {
  const invalid = validatePollVideoFile(file);
  if (invalid) throw new Error(invalid);
  const user = auth.currentUser;
  if (!user) throw new Error('Sua sessão expirou. Entre novamente para enviar o vídeo.');

  const uploadId = makeShortId('', 24);
  const total = Math.max(1, Math.ceil(file.size / POLL_VIDEO_CHUNK_BYTES));
  let finalUrl = '';

  for (let index = 0; index < total; index += 1) {
    const start = index * POLL_VIDEO_CHUNK_BYTES;
    const blob = file.slice(start, Math.min(file.size, start + POLL_VIDEO_CHUNK_BYTES));
    const url = `/api/v1/uploads/poll-video/chunk?${new URLSearchParams({
      tenantId,
      uploadId,
      index: String(index),
      total: String(total),
    })}`;

    let attempt = 0;
    for (;;) {
      attempt += 1;
      try {
        // Renova o token a cada parte (envios longos passam de 1 hora)
        const token = await user.getIdToken();
        const resp = await sendChunk(url, token, blob, (loaded) =>
          onProgress?.(Math.min(99, Math.round(((start + loaded) / file.size) * 100))),
        );
        if (resp.status === 201 || resp.status === 202) {
          if (resp.data.url) finalUrl = resp.data.url;
          break;
        }
        logTechnicalError('pollVideo.upload', { status: resp.status, message: resp.data.error });
        if (resp.status === 401) throw new Error('Sua sessão expirou. Entre novamente para enviar o vídeo.');
        if (resp.status === 403) throw new Error('Seu perfil não tem permissão para enviar vídeos.');
        if (resp.status >= 400 && resp.status < 500) {
          throw new Error(resp.data.error || 'Não foi possível enviar o vídeo.');
        }
        throw new Error('retry');
      } catch (err) {
        const message = err instanceof Error ? err.message : '';
        const retriable = message === 'retry' || message === 'network' || message === 'timeout';
        if (!retriable) throw err;
        if (attempt >= 4) {
          throw new Error('A conexão caiu durante o envio do vídeo. Verifique a internet e tente de novo.');
        }
        await new Promise((r) => setTimeout(r, 1500 * attempt));
      }
    }
  }

  if (!finalUrl) throw new Error('Não foi possível concluir o envio do vídeo.');
  onProgress?.(100);
  return finalUrl;
}
