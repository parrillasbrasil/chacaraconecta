/**
 * CHÁCARA CONECTA — PATROCÍNIOS (FASE 2): GERAÇÃO DE PDF (contrato e recibo)
 * pdf-lib com fontes padrão (Helvetica, codificação WinAnsi: cobre acentos do português).
 * Caracteres fora dessa codificação são trocados por equivalentes simples.
 */

import { degrees, PDFDocument, rgb, StandardFonts, type PDFFont, type PDFPage } from 'pdf-lib';
import type { ContractClause } from '../../shared/sponsorshipContracts';

const A4: [number, number] = [595.28, 841.89];
const MARGIN = 56;
const NAVY = rgb(0.043, 0.231, 0.353);
const GRAY = rgb(0.35, 0.38, 0.4);

const REPLACEMENTS: Record<string, string> = {
  '→': '->', '←': '<-', '≤': '<=', '≥': '>=', '≠': '!=', ' ': ' ',
  ' ': ' ', ' ': ' ', '−': '-', '✓': 'v', '✕': 'x',
};

/** Deixa o texto só com caracteres que a fonte padrão consegue desenhar. */
export function pdfSafeText(text: string, font: PDFFont): string {
  let out = '';
  for (const ch of text.normalize('NFC')) {
    if (ch === '\n') {
      out += ch;
      continue;
    }
    if (ch === '\t' || ch === '\r') {
      out += ch === '\t' ? ' ' : '';
      continue;
    }
    const candidate = REPLACEMENTS[ch] ?? ch;
    try {
      font.encodeText(candidate);
      out += candidate;
    } catch {
      const base = ch.normalize('NFD').replace(/[̀-ͯ]/g, '');
      try {
        font.encodeText(base);
        out += base;
      } catch {
        out += '?';
      }
    }
  }
  return out;
}

function wrap(text: string, font: PDFFont, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split('\n')) {
    if (!paragraph.trim()) {
      lines.push('');
      continue;
    }
    let line = '';
    for (const word of paragraph.split(/\s+/)) {
      const next = line ? `${line} ${word}` : word;
      if (font.widthOfTextAtSize(next, size) <= width) {
        line = next;
        continue;
      }
      if (line) lines.push(line);
      // Palavra maior que a linha: quebra no meio.
      let rest = word;
      while (font.widthOfTextAtSize(rest, size) > width) {
        let cut = rest.length;
        while (cut > 1 && font.widthOfTextAtSize(rest.slice(0, cut), size) > width) cut--;
        lines.push(rest.slice(0, cut));
        rest = rest.slice(cut);
      }
      line = rest;
    }
    lines.push(line);
  }
  return lines;
}

class Writer {
  page!: PDFPage;
  y = 0;
  pages: PDFPage[] = [];
  constructor(
    private readonly doc: PDFDocument,
    readonly regular: PDFFont,
    readonly bold: PDFFont,
    private readonly footer: string,
    private readonly watermark: string,
  ) {
    this.newPage();
  }

  newPage() {
    this.page = this.doc.addPage(A4);
    this.pages.push(this.page);
    this.y = A4[1] - MARGIN;
    if (this.watermark) {
      this.page.drawText(pdfSafeText(this.watermark, this.bold), {
        x: 120, y: 300, size: 64, font: this.bold, color: rgb(0.88, 0.88, 0.88), rotate: degrees(35),
      });
    }
  }

  ensure(height: number) {
    if (this.y - height < MARGIN + 24) this.newPage();
  }

  text(raw: string, opts: { size?: number; bold?: boolean; color?: ReturnType<typeof rgb>; gap?: number; indent?: number } = {}) {
    const size = opts.size ?? 10.5;
    const font = opts.bold ? this.bold : this.regular;
    const indent = opts.indent ?? 0;
    const lineHeight = size * 1.42;
    for (const line of wrap(pdfSafeText(raw, font), font, size, A4[0] - MARGIN * 2 - indent)) {
      this.ensure(lineHeight);
      if (line) {
        this.page.drawText(line, { x: MARGIN + indent, y: this.y - size, size, font, color: opts.color ?? rgb(0.09, 0.14, 0.18) });
      }
      this.y -= lineHeight;
    }
    this.y -= opts.gap ?? 0;
  }

  rule() {
    this.ensure(10);
    this.page.drawLine({ start: { x: MARGIN, y: this.y }, end: { x: A4[0] - MARGIN, y: this.y }, thickness: 0.6, color: rgb(0.8, 0.84, 0.86) });
    this.y -= 12;
  }

  finish() {
    const total = this.pages.length;
    this.pages.forEach((p, i) => {
      const label = pdfSafeText(`${this.footer} · Página ${i + 1} de ${total}`, this.regular);
      p.drawText(label, { x: MARGIN, y: MARGIN - 20, size: 8, font: this.regular, color: GRAY });
    });
  }
}

export interface ContractPdfInput {
  number: string;
  title: string;
  subtitle: string;
  clauses: ContractClause[];
  /** "MINUTA" para rascunhos (não formalizados). */
  watermark?: string;
  generatedAtIso: string;
}

export async function renderContractPdf(input: ContractPdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`${input.title} ${input.number}`);
  doc.setProducer('Chácara Conecta');
  doc.setCreationDate(new Date(input.generatedAtIso));
  doc.setModificationDate(new Date(input.generatedAtIso));
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const w = new Writer(doc, regular, bold, `Contrato ${input.number}`, input.watermark || '');

  w.text(input.title.toUpperCase(), { size: 15, bold: true, color: NAVY, gap: 2 });
  w.text(input.subtitle, { size: 10, color: GRAY, gap: 2 });
  w.text(`Contrato nº ${input.number}`, { size: 10, bold: true, color: GRAY, gap: 6 });
  w.rule();

  input.clauses.forEach((cl, i) => {
    w.ensure(40);
    w.text(`CLÁUSULA ${i + 1} — ${cl.title.toUpperCase()}`, { size: 10.5, bold: true, color: NAVY, gap: 3 });
    w.text(cl.body, { size: 10.5, gap: 10 });
  });

  w.finish();
  return doc.save();
}

export interface ReceiptPdfInput {
  receiptNumber: string;
  payerName: string;
  payerDocument: string;
  receiverName: string;
  receiverDocument: string;
  amountLabel: string;
  dateLabel: string;
  methodLabel: string;
  reference: string;
  city: string;
  disclaimer: string;
  generatedAtIso: string;
}

export async function renderReceiptPdf(input: ReceiptPdfInput): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  doc.setTitle(`Recibo ${input.receiptNumber}`);
  doc.setProducer('Chácara Conecta');
  doc.setCreationDate(new Date(input.generatedAtIso));
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const w = new Writer(doc, regular, bold, `Recibo ${input.receiptNumber}`, '');

  w.text('RECIBO DE PAGAMENTO', { size: 16, bold: true, color: NAVY, gap: 2 });
  w.text(`Nº ${input.receiptNumber}`, { size: 10, color: GRAY, gap: 8 });
  w.rule();
  w.text(`Valor recebido: ${input.amountLabel}`, { size: 13, bold: true, gap: 10 });
  w.text(
    `Recebi de ${input.payerName}${input.payerDocument ? `, ${input.payerDocument}` : ''}, a importância de ${input.amountLabel}, ` +
      `paga em ${input.dateLabel} por ${input.methodLabel}, referente a ${input.reference}.`,
    { gap: 18 },
  );
  w.text(`${input.city ? `${input.city}, ` : ''}${input.dateLabel}.`, { gap: 36 });
  w.text('_______________________________________');
  w.text(input.receiverName, { bold: true });
  if (input.receiverDocument) w.text(input.receiverDocument, { color: GRAY, gap: 24 });
  w.rule();
  w.text(input.disclaimer, { size: 9, color: GRAY });
  w.finish();
  return doc.save();
}
