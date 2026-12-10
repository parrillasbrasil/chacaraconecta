/**
 * Reduz fotos grandes no navegador antes do envio (fotos de celular costumam ter 2–6 MB).
 */

/** Dimensões que cabem em `maxSide` mantendo a proporção (nunca amplia). */
export function fitWithin(width: number, height: number, maxSide: number): { width: number; height: number } {
  const longest = Math.max(width, height);
  if (longest <= maxSide) return { width, height };
  const scale = maxSide / longest;
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/**
 * Se a imagem passar de `maxBytes` ou não for PNG/JPEG/WebP, redesenha em JPEG (lado maior até 2000 px).
 * PDFs e imagens pequenas voltam sem alteração. Em caso de falha, devolve o original.
 */
export async function shrinkImageIfNeeded(file: File, maxBytes: number, maxSide = 2000): Promise<File> {
  if (!file.type.startsWith('image/')) return file;
  // Formatos aceitos e já pequenos seguem como estão; outros (ex.: HEIC) são convertidos para JPEG
  if (IMAGE_TYPES.includes(file.type) && file.size <= maxBytes) return file;
  try {
    const bitmap = await createImageBitmap(file);
    const { width, height } = fitWithin(bitmap.width, bitmap.height, maxSide);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;
    ctx.fillStyle = '#ffffff'; // PNG transparente vira fundo branco no JPEG
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    for (const quality of [0.85, 0.7, 0.55]) {
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= maxBytes) {
        return new File([blob], file.name.replace(/\.[^.]+$/, '') + '.jpg', { type: 'image/jpeg' });
      }
    }
    return file;
  } catch {
    return file;
  }
}
