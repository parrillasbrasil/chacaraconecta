/**
 * CHÁCARA CONECTA — IMPORTAÇÃO DE EQUIPAMENTOS DA ACADEMIA (FICHA TÉCNICA EM TEXTO)
 * Desenvolvido por MODTRAX
 *
 * Cole a ficha técnica (ou carregue um .txt), revise a prévia e importe tudo de uma vez.
 * Fotos e vídeos podem ser adicionados depois, equipamento por equipamento.
 */

import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, Loader2, Upload, X } from 'lucide-react';
import { GymEquipment, GymEquipmentStatus } from '../../domain/models';
import {
  buildGymImportPlan,
  GymImportPlanItem,
  parseGymEquipmentSheet,
} from '../../domain/gymEquipmentImport';
import { importGymEquipmentBatchInFirestore } from '../../services/gymService';
import { logTechnicalError, toFriendlyErrorMessage } from '../../services/errorMessages';

interface Props {
  tenantId: string;
  existingEquipment: GymEquipment[];
  actorDisplayName?: string;
  onClose: () => void;
  onImported: () => Promise<void> | void;
}

export const GymEquipmentImportModal: React.FC<Props> = ({
  tenantId,
  existingEquipment,
  actorDisplayName,
  onClose,
  onImported,
}) => {
  const [text, setText] = useState('');
  const [plan, setPlan] = useState<GymImportPlanItem[] | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [status, setStatus] = useState<GymEquipmentStatus>('published');
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = useState<{
    created: string[];
    skipped: string[];
    failed: Array<{ name: string; error: string }>;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const importable = useMemo(
    () => (plan || []).filter((p) => !p.duplicateOf && p.errors.length === 0),
    [plan],
  );
  const selectedCount = importable.filter((p) => selected.has(p.equipmentId)).length;

  const analyze = () => {
    setError(null);
    setResult(null);
    const items = parseGymEquipmentSheet(text);
    if (items.length === 0) {
      setPlan(null);
      setError(
        'Nenhum equipamento encontrado. Cada equipamento deve começar com um título numerado (ex.: "01. Leg Press") seguido das linhas "Categoria:", "Descrição:" e "Grupos musculares:".',
      );
      return;
    }
    const built = buildGymImportPlan(items, existingEquipment);
    setPlan(built);
    setSelected(new Set(built.filter((p) => !p.duplicateOf && p.errors.length === 0).map((p) => p.equipmentId)));
  };

  const loadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Arquivo muito grande (máximo 2 MB).');
      return;
    }
    setText(await file.text());
    setPlan(null);
    setResult(null);
  };

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const runImport = async () => {
    if (!plan) return;
    setImporting(true);
    setError(null);
    try {
      const items = plan.filter((p) => !p.duplicateOf && p.errors.length === 0 && selected.has(p.equipmentId));
      const res = await importGymEquipmentBatchInFirestore({
        tenantId,
        items,
        status,
        actorDisplayName,
        onProgress: (done, total) => setProgress({ done, total }),
      });
      setResult(res);
      await onImported();
    } catch (err) {
      logTechnicalError('gym.importEquipment', err);
      setError(toFriendlyErrorMessage(err));
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#072B42]/60 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gym-import-title"
    >
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl bg-white p-6 sm:p-8 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="gym-import-title" className="font-editorial text-2xl font-extrabold text-[#0B3B5A]">
              Importar lista de equipamentos
            </h2>
            <p className="text-sm text-[#16232D]/70 mt-1">
              Cole a ficha técnica com todos os equipamentos. Depois, é só completar fotos e vídeos de cada um.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={importing}
            aria-label="Fechar"
            className="min-w-[40px] min-h-[40px] rounded-lg flex items-center justify-center text-[#16232D]/60 hover:bg-black/5 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {!result && (
          <>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="gym-import-text" className="text-sm font-bold text-[#0B3B5A]">
                  Ficha técnica
                </label>
                <label className="text-xs font-semibold text-[#2F7D24] inline-flex items-center gap-1.5 cursor-pointer hover:underline">
                  <FileText className="w-3.5 h-3.5" />
                  Carregar arquivo .txt
                  <input type="file" accept=".txt,text/plain" onChange={(e) => void loadFile(e)} className="hidden" />
                </label>
              </div>
              <textarea
                id="gym-import-text"
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  setPlan(null);
                }}
                rows={plan ? 5 : 12}
                placeholder={'01. Leg Press\nCategoria: Musculação\nQuantidade: 1 unidade\nDescrição: ...\nGrupos musculares: Quadríceps, glúteos e posteriores de coxa.\nInstruções de utilização: ...\nInstruções de regulagem: ...\nSegurança: ...\nFonte: ...'}
                className="w-full rounded-xl border border-[#0B3B5A]/20 bg-[#F8FBFB] px-3.5 py-3 text-xs font-mono text-[#16232D]"
              />
              <button
                type="button"
                onClick={analyze}
                disabled={!text.trim() || importing}
                className="px-4 py-2.5 rounded-xl bg-[#0B3B5A] text-white text-sm font-bold hover:bg-[#134E73] disabled:opacity-50 cursor-pointer"
              >
                Analisar texto
              </button>
            </div>

            {error && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-sm text-red-800 flex gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {plan && (
              <div className="space-y-3">
                <p className="text-sm text-[#16232D]/80">
                  <strong className="text-[#0B3B5A]">{plan.length}</strong> equipamento(s) encontrado(s) ·{' '}
                  <strong className="text-[#0B3B5A]">{selectedCount}</strong> selecionado(s) para importar
                </p>
                <ul className="divide-y divide-[#0B3B5A]/10 rounded-2xl border border-[#0B3B5A]/10">
                  {plan.map((p) => {
                    const blocked = Boolean(p.duplicateOf) || p.errors.length > 0;
                    return (
                      <li key={`${p.order}-${p.equipmentId}`} className={`p-3 sm:p-4 flex gap-3 ${blocked ? 'bg-[#F1F6F6]' : ''}`}>
                        <input
                          type="checkbox"
                          checked={!blocked && selected.has(p.equipmentId)}
                          disabled={blocked || importing}
                          onChange={() => toggle(p.equipmentId)}
                          aria-label={`Importar ${p.name}`}
                          className="mt-1 w-4 h-4 accent-[#2F7D24]"
                        />
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-baseline gap-x-2">
                            <span className="font-bold text-[#0B3B5A]">{p.name}</span>
                            <span className="text-xs text-[#16232D]/65">
                              {p.categoryName} · {p.quantity} {p.quantity === 1 ? 'unidade' : 'unidades'}
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-1">
                            {p.muscleGroupNames.map((m) => (
                              <span key={m} className="px-2 py-0.5 rounded-md bg-[#E1ECEC] text-[11px] font-semibold text-[#0B3B5A]">
                                {m}
                              </span>
                            ))}
                          </div>
                          {p.duplicateOf && (
                            <p className="text-xs font-semibold text-[#1B7F8C]">
                              Já cadastrado ("{p.duplicateOf}") — não será importado de novo.
                            </p>
                          )}
                          {p.errors.map((er) => (
                            <p key={er} className="text-xs font-semibold text-red-700">{er}</p>
                          ))}
                          {p.warnings.map((w) => (
                            <p key={w} className="text-xs text-amber-800">{w}</p>
                          ))}
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <fieldset className="rounded-2xl border border-[#0B3B5A]/10 p-4 space-y-2">
                  <legend className="px-1 text-sm font-bold text-[#0B3B5A]">Depois de importar</legend>
                  <label className="flex items-start gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      name="gym-import-status"
                      checked={status === 'published'}
                      onChange={() => setStatus('published')}
                      className="mt-1 accent-[#2F7D24]"
                    />
                    <span>
                      <strong className="text-[#0B3B5A]">Publicar já</strong> — os moradores veem a ficha técnica
                      na hora. Fotos e vídeos podem ser adicionados depois.
                    </span>
                  </label>
                  <label className="flex items-start gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      name="gym-import-status"
                      checked={status === 'disabled'}
                      onChange={() => setStatus('disabled')}
                      className="mt-1 accent-[#2F7D24]"
                    />
                    <span>
                      <strong className="text-[#0B3B5A]">Salvar desativado</strong> — ficam visíveis só no painel até
                      você publicar cada um.
                    </span>
                  </label>
                </fieldset>

                <div className="flex flex-wrap items-center justify-end gap-3">
                  {importing && progress && (
                    <span className="text-sm text-[#16232D]/75 inline-flex items-center gap-2" aria-live="polite">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Importando {progress.done} de {progress.total}…
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={() => void runImport()}
                    disabled={importing || selectedCount === 0}
                    className="px-5 py-3 rounded-xl bg-[#2F7D24] text-white text-sm font-bold hover:bg-[#276a1e] disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Upload className="w-4 h-4" />
                    Importar {selectedCount} equipamento(s)
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {result && (
          <div className="space-y-4" aria-live="polite">
            <div className="rounded-2xl bg-emerald-900/10 p-4 flex gap-3 text-[#0B3B5A]">
              <CheckCircle2 className="w-5 h-5 text-[#2F7D24] shrink-0 mt-0.5" />
              <div className="space-y-1 text-sm">
                <p className="font-bold">
                  {result.created.length} equipamento(s) importado(s)
                  {status === 'published' ? ' e publicados.' : ' como desativados.'}
                </p>
                {result.skipped.length > 0 && (
                  <p>{result.skipped.length} não importado(s) por já existirem ou terem erro.</p>
                )}
                <p className="text-[#16232D]/75">
                  Agora abra cada equipamento para adicionar foto e vídeo, quando quiser.
                </p>
              </div>
            </div>
            {result.failed.length > 0 && (
              <div className="rounded-2xl bg-red-50 border border-red-200 p-4 text-sm text-red-800 space-y-1">
                <p className="font-bold">Não foi possível importar:</p>
                {result.failed.map((f) => (
                  <p key={f.name}>
                    {f.name}: {f.error}
                  </p>
                ))}
              </div>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="px-5 py-2.5 rounded-xl bg-[#0B3B5A] text-white text-sm font-bold hover:bg-[#134E73] cursor-pointer"
              >
                Concluir
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
