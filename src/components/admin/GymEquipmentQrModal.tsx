/**
 * CHÁCARA CONECTA — MODAL DE QR CODE & ETIQUETAS IMPRIMÍVEIS (ACADEMIA CONECTA — CICLO C22)
 * Desenvolvido por MODTRAX | Versão 1.1.0
 *
 * Gera QR Codes persistentes (zero PII) por equipamento individual ou em lote:
 * - Exportação em PNG (etiqueta de alta resolução pronta para impressão)
 * - Exportação em SVG vetorial
 * - Impressão individual ou folha de etiquetas de múltiplos equipamentos
 * - Identidade visual Chácara Conecta + texto "Escaneie e conheça este equipamento"
 */

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  FileCode2,
  Info,
  Printer,
  QrCode,
  X,
} from 'lucide-react';
import { buildGymEquipmentQrUrl, GymEquipment } from '../../domain/models';

interface GymEquipmentQrModalProps {
  tenantId: string;
  tenantName: string;
  equipments: GymEquipment[];
  onClose: () => void;
}

interface GeneratedQrItem {
  equipment: GymEquipment;
  url: string;
  qrDataUrl: string;
  qrSvgBody: string;
}

export const GymEquipmentQrModal: React.FC<GymEquipmentQrModalProps> = ({
  tenantId,
  tenantName,
  equipments,
  onClose,
}) => {
  const [items, setItems] = useState<GeneratedQrItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const isBatch = equipments.length > 1;
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://chacaraconecta.app';

  useEffect(() => {
    let active = true;
    const run = async () => {
      setLoading(true);
      const generated: GeneratedQrItem[] = [];
      for (const eq of equipments) {
        const url = buildGymEquipmentQrUrl(origin, tenantId, eq.equipmentId);
        try {
          const [qrDataUrl, qrSvgBody] = await Promise.all([
            QRCode.toDataURL(url, {
              width: 560,
              margin: 2,
              errorCorrectionLevel: 'H',
              color: { dark: '#143D30', light: '#FFFFFF' },
            }),
            QRCode.toString(url, {
              type: 'svg',
              margin: 2,
              errorCorrectionLevel: 'H',
              color: { dark: '#143D30', light: '#FFFFFF' },
            }),
          ]);
          generated.push({ equipment: eq, url, qrDataUrl, qrSvgBody });
        } catch {
          // Ignora item se falhar
        }
      }
      if (active) {
        setItems(generated);
        setLoading(false);
      }
    };
    void run();
    return () => {
      active = false;
    };
  }, [equipments, origin, tenantId]);

  const handleCopyUrl = async (item: GeneratedQrItem) => {
    try {
      await navigator.clipboard.writeText(item.url);
      setCopiedId(item.equipment.equipmentId);
      setFeedback(`Link direto de "${item.equipment.name}" copiado.`);
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      setFeedback('Não foi possível copiar automaticamente. Copie o endereço exibido.');
    }
  };

  const handleDownloadPngLabel = async (item: GeneratedQrItem) => {
    const canvas = document.createElement('canvas');
    const W = 900;
    const H = 1180;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Fundo creme suave + borda floresta
    ctx.fillStyle = '#F5F2E9';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#143D30';
    ctx.lineWidth = 18;
    ctx.strokeRect(24, 24, W - 48, H - 48);

    // Cabeçalho institucional Chácara Conecta
    ctx.fillStyle = '#143D30';
    ctx.fillRect(33, 33, W - 66, 175);

    ctx.fillStyle = '#C8AD77';
    ctx.font = 'bold 26px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('ACADEMIA CONECTA · CHÁCARA CONECTA', W / 2, 98);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '600 22px system-ui, -apple-system, sans-serif';
    ctx.fillText(tenantName.toUpperCase(), W / 2, 148);

    // Nome do equipamento
    ctx.fillStyle = '#143D30';
    ctx.font = 'bold 42px system-ui, -apple-system, sans-serif';
    const eqName = item.equipment.name.slice(0, 36);
    ctx.fillText(eqName, W / 2, 285);

    ctx.fillStyle = '#39775B';
    ctx.font = '600 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(item.equipment.categoryName.toUpperCase(), W / 2, 330);

    // Moldura branca do QR Code
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(160, 370, 580, 580);
    ctx.strokeStyle = '#C8AD77';
    ctx.lineWidth = 6;
    ctx.strokeRect(160, 370, 580, 580);

    const qrImg = new Image();
    await new Promise<void>((resolve) => {
      qrImg.onload = () => {
        ctx.drawImage(qrImg, 185, 395, 530, 530);
        resolve();
      };
      qrImg.onerror = () => resolve();
      qrImg.src = item.qrDataUrl;
    });

    // Chamada obrigatória
    ctx.fillStyle = '#143D30';
    ctx.font = 'bold 30px system-ui, -apple-system, sans-serif';
    ctx.fillText('Escaneie e conheça este equipamento', W / 2, 1025);

    // Rodapé identificador (sem PII)
    ctx.fillStyle = '#5C6F65';
    ctx.font = '500 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(
      `ID: ${item.equipment.equipmentId}  ·  Desenvolvido por MODTRAX`,
      W / 2,
      1090,
    );

    const pngUrl = canvas.toDataURL('image/png');
    const a = document.createElement('a');
    a.href = pngUrl;
    a.download = `etiqueta-qr-${item.equipment.equipmentId}.png`;
    a.click();
    setFeedback(`Etiqueta PNG de "${item.equipment.name}" baixada.`);
  };

  const handleDownloadSvgLabel = (item: GeneratedQrItem) => {
    const safeName = item.equipment.name
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
    const safeCat = item.equipment.categoryName
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    // Extrai inner content e viewBox do SVG do qrcode
    const viewBoxMatch = item.qrSvgBody.match(/viewBox="([^"]+)"/);
    const qrViewBox = viewBoxMatch ? viewBoxMatch[1] : '0 0 41 41';
    const innerQr = item.qrSvgBody
      .replace(/^[\s\S]*?<svg[^>]*>/i, '')
      .replace(/<\/svg>\s*$/i, '');

    const fullSvg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="600" height="780" viewBox="0 0 600 780">
  <rect x="0" y="0" width="600" height="780" fill="#F5F2E9" />
  <rect x="16" y="16" width="568" height="748" fill="none" stroke="#143D30" stroke-width="10" rx="16" />
  <rect x="22" y="22" width="556" height="112" fill="#143D30" rx="10" />
  <text x="300" y="66" text-anchor="middle" fill="#C8AD77" font-family="system-ui, sans-serif" font-size="18" font-weight="700">ACADEMIA CONECTA · CHÁCARA CONECTA</text>
  <text x="300" y="102" text-anchor="middle" fill="#FFFFFF" font-family="system-ui, sans-serif" font-size="14" font-weight="600">${tenantName.toUpperCase()}</text>
  <text x="300" y="186" text-anchor="middle" fill="#143D30" font-family="system-ui, sans-serif" font-size="26" font-weight="700">${safeName}</text>
  <text x="300" y="216" text-anchor="middle" fill="#39775B" font-family="system-ui, sans-serif" font-size="15" font-weight="600">${safeCat.toUpperCase()}</text>
  <rect x="110" y="242" width="380" height="380" fill="#FFFFFF" stroke="#C8AD77" stroke-width="4" rx="12" />
  <svg x="130" y="262" width="340" height="340" viewBox="${qrViewBox}">${innerQr}</svg>
  <text x="300" y="676" text-anchor="middle" fill="#143D30" font-family="system-ui, sans-serif" font-size="20" font-weight="700">Escaneie e conheça este equipamento</text>
  <text x="300" y="724" text-anchor="middle" fill="#5C6F65" font-family="system-ui, sans-serif" font-size="13">ID: ${item.equipment.equipmentId} · Desenvolvido por MODTRAX</text>
</svg>`;

    const blob = new Blob([fullSvg], { type: 'image/svg+xml;charset=utf-8' });
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = blobUrl;
    a.download = `etiqueta-qr-${item.equipment.equipmentId}.svg`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1500);
    setFeedback(`Etiqueta vetorial SVG de "${item.equipment.name}" baixada.`);
  };

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto print:static print:bg-white print:p-0">
      <div className="bg-white rounded-2xl max-w-4xl w-full max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-[#143D30]/15 print:max-w-none print:max-h-none print:shadow-none print:border-0">
        {/* Cabeçalho do modal (oculto na impressão) */}
        <div className="px-6 py-4 bg-[#143D30] text-white flex items-center justify-between gap-4 print:hidden">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#C8AD77]/20 border border-[#C8AD77]/40 flex items-center justify-center text-[#C8AD77]">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-bold text-base">
                {isBatch
                  ? `Etiquetas QR Code em Lote (${equipments.length} equipamentos)`
                  : `QR Code & Etiqueta — ${equipments[0]?.name || 'Equipamento'}`}
              </h3>
              <p className="text-xs text-white/75">
                Código persistente, sem PII, pronto para impressão ou exportação PNG/SVG
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handlePrint}
              className="px-3.5 py-2 rounded-xl bg-[#C8AD77] text-[#143D30] text-xs font-bold hover:brightness-105 transition flex items-center gap-1.5"
            >
              <Printer className="w-4 h-4" />
              {isBatch ? 'Imprimir folha' : 'Imprimir etiqueta'}
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Fechar modal de QR Code"
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Corpo rolável */}
        <div className="p-6 overflow-y-auto space-y-5 bg-[#F5F2E9]/50 print:bg-white print:p-0">
          {/* Aviso sobre autorização física em áreas comuns */}
          <div className="rounded-xl border border-[#C8AD77]/50 bg-[#F5F2E9] p-3.5 text-xs text-[#143D30] flex items-start gap-2.5 print:hidden">
            <Info className="w-4 h-4 text-[#8C6E36] shrink-0 mt-0.5" />
            <div>
              <strong className="font-semibold">Orientação de aplicação física:</strong> o QR Code
              gerado é único e persistente por equipamento, não contém dados pessoais (zero PII) e
              direciona diretamente para a página do aparelho no Chácara Conecta. A fixação física
              das etiquetas depende de autorização prévia para uso em áreas comuns.
            </div>
          </div>

          {feedback && (
            <div className="rounded-xl bg-[#39775B]/15 border border-[#39775B]/30 px-4 py-2.5 text-xs font-semibold text-[#143D30] print:hidden">
              {feedback}
            </div>
          )}

          {loading ? (
            <div className="py-12 text-center text-sm text-[#143D30]/70">
              Gerando QR Codes em alta resolução...
            </div>
          ) : (
            <div
              className={`grid gap-6 ${
                isBatch ? 'grid-cols-1 md:grid-cols-2 print:grid-cols-2' : 'grid-cols-1 max-w-md mx-auto'
              }`}
            >
              {items.map((item) => (
                <div
                  key={item.equipment.equipmentId}
                  className="bg-[#F5F2E9] rounded-2xl border-4 border-[#143D30] overflow-hidden shadow-md break-inside-avoid print:shadow-none"
                >
                  {/* Topo visual Chácara Conecta */}
                  <div className="bg-[#143D30] px-4 py-3 text-center">
                    <p className="text-[11px] font-bold tracking-widest uppercase text-[#C8AD77]">
                      Academia Conecta · Chácara Conecta
                    </p>
                    <p className="text-[10px] text-white/80 uppercase tracking-wider mt-0.5">
                      {tenantName}
                    </p>
                  </div>

                  {/* Conteúdo da etiqueta */}
                  <div className="p-5 flex flex-col items-center text-center">
                    <h4 className="text-lg font-extrabold text-[#143D30] leading-tight">
                      {item.equipment.name}
                    </h4>
                    <p className="text-xs font-semibold uppercase tracking-wider text-[#39775B] mt-1">
                      {item.equipment.categoryName}
                    </p>

                    <div className="my-4 p-3 bg-white rounded-2xl border-2 border-[#C8AD77] shadow-xs">
                      <img
                        src={item.qrDataUrl}
                        alt={`QR Code do equipamento ${item.equipment.name}`}
                        className="w-52 h-52 object-contain"
                      />
                    </div>

                    <p className="text-sm font-bold text-[#143D30]">
                      Escaneie e conheça este equipamento
                    </p>
                    <p className="text-[10px] text-[#143D30]/60 mt-1 font-mono">
                      ID: {item.equipment.equipmentId} · Desenvolvido por MODTRAX
                    </p>

                    {/* Controles de exportação (ocultos na impressão) */}
                    <div className="mt-4 pt-3 border-t border-[#143D30]/10 w-full flex flex-wrap items-center justify-center gap-2 print:hidden">
                      <button
                        type="button"
                        onClick={() => void handleDownloadPngLabel(item)}
                        className="px-3 py-1.5 rounded-lg bg-[#143D30] text-white text-xs font-semibold hover:bg-[#1E5241] transition flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        PNG
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDownloadSvgLabel(item)}
                        className="px-3 py-1.5 rounded-lg bg-white border border-[#143D30]/20 text-[#143D30] text-xs font-semibold hover:bg-[#143D30]/5 transition flex items-center gap-1.5"
                      >
                        <FileCode2 className="w-3.5 h-3.5" />
                        SVG
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopyUrl(item)}
                        className="px-3 py-1.5 rounded-lg bg-white border border-[#143D30]/20 text-[#143D30] text-xs font-semibold hover:bg-[#143D30]/5 transition flex items-center gap-1.5"
                      >
                        {copiedId === item.equipment.equipmentId ? (
                          <Check className="w-3.5 h-3.5 text-[#39775B]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        Copiar link
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
