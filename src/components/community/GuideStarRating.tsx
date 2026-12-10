/**
 * Estrelas (1 a 5) de um item "De Fora" do Guia Comercial. Sem comentários: só a nota.
 * Mostra a média e quantas avaliações; tocar numa estrela dá ou troca a nota do morador.
 */

import React, { useEffect, useState } from 'react';
import { Star } from 'lucide-react';
import { formatGuideRatingAverage } from '../../domain/models';
import {
  loadGuideRating,
  saveMyGuideRating,
  type GuideRatingSummary,
} from '../../services/commercialGuideRatingService';

interface Props {
  tenantId: string;
  businessId: string;
  uid: string | null;
}

export const GuideStarRating: React.FC<Props> = ({ tenantId, businessId, uid }) => {
  const [summary, setSummary] = useState<GuideRatingSummary | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    loadGuideRating(tenantId, businessId, uid)
      .then((s) => alive && setSummary(s))
      .catch(() => alive && setSummary({ average: null, count: 0, mine: null }));
    return () => {
      alive = false;
    };
  }, [tenantId, businessId, uid]);

  const rate = async (stars: number) => {
    if (!uid || saving || !summary) return;
    setSaving(true);
    setError(null);
    try {
      await saveMyGuideRating(tenantId, businessId, uid, stars, summary.mine !== null);
      setSummary(await loadGuideRating(tenantId, businessId, uid));
    } catch {
      setError('Não foi possível salvar sua nota.');
    } finally {
      setSaving(false);
    }
  };

  const shown = hover ?? summary?.mine ?? Math.round(summary?.average ?? 0);

  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <div className="flex items-center" onMouseLeave={() => setHover(null)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              disabled={!uid || saving || !summary}
              aria-label={`Dar ${n} ${n === 1 ? 'estrela' : 'estrelas'}`}
              aria-pressed={summary?.mine === n}
              onMouseEnter={() => setHover(n)}
              onClick={() => void rate(n)}
              className="p-1 -m-0.5 cursor-pointer disabled:cursor-default"
            >
              <Star
                className={`w-5 h-5 ${n <= shown ? 'fill-[#F5B301] text-[#F5B301]' : 'text-[#0B3B5A]/25'}`}
              />
            </button>
          ))}
        </div>
        <span className="text-[11px] font-semibold text-[#0B3B5A]">
          {summary ? formatGuideRatingAverage(summary.average, summary.count) : '…'}
        </span>
      </div>
      <p className="text-[10px] text-[#16232D]/60">
        {error ??
          (summary?.mine
            ? `Sua nota: ${summary.mine} ${summary.mine === 1 ? 'estrela' : 'estrelas'} · toque para trocar`
            : 'Toque nas estrelas para avaliar')}
      </p>
    </div>
  );
};
