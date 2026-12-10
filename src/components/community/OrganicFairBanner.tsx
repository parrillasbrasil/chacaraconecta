/**
 * Aviso da Feira Orgânica na home do morador — aparece só no dia da feira, até o fim do horário.
 */

import React, { useEffect, useState } from 'react';
import { Leaf, MapPin } from 'lucide-react';
import { formatFairHours, isOrganicFairToday, type OrganicFairConfig } from '../../domain/organicFair';
import { loadOrganicFair } from '../../services/organicFairService';

export const OrganicFairBanner: React.FC<{ tenantId: string }> = ({ tenantId }) => {
  const [config, setConfig] = useState<OrganicFairConfig | null>(null);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    let alive = true;
    void loadOrganicFair(tenantId).then((c) => alive && setConfig(c));
    return () => {
      alive = false;
    };
  }, [tenantId]);

  // Reavalia a cada minuto para sumir sozinho no fim do horário
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  if (!config || !isOrganicFairToday(config, now)) return null;

  return (
    <div className="rounded-3xl bg-gradient-to-r from-[#2F7D24] to-[#5B9E2D] text-white p-5 sm:p-6 flex items-center gap-4 shadow-sm">
      <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center shrink-0">
        <Leaf className="w-7 h-7" />
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold uppercase tracking-wide text-[#DCF2C8]">Hoje</p>
        <h2 className="font-editorial text-xl sm:text-2xl font-semibold leading-tight">Tem Feira Orgânica!</h2>
        <p className="text-sm text-white/90 mt-1 inline-flex flex-wrap items-center gap-x-2">
          <span className="inline-flex items-center gap-1">
            <MapPin className="w-4 h-4" /> Na entrada do Chácara
          </span>
          <span>· {formatFairHours(config.startTime, config.endTime)}</span>
        </p>
      </div>
    </div>
  );
};
