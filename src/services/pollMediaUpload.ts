/**
 * CHÁCARA CONECTA — ENVIO DE FOTOS DAS ENQUETES-CONCURSO (navegador)
 * Fotos reduzidas no celular e enviadas como as imagens de eventos.
 * Vídeos: somente link do YouTube (sem envio de arquivo).
 */

import { uploadManagedImage } from './imageUpload';

export const uploadPollPhoto = (tenantId: string, file: File) =>
  uploadManagedImage('pollPhoto', tenantId, file);
