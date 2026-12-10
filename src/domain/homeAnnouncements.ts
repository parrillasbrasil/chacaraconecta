/**
 * Comunicados exibidos na tela inicial do morador: urgentes/alta prioridade primeiro,
 * depois os mais recentes. Só publicados.
 */
import type { Announcement } from './models';

const PRIORITY_RANK: Record<Announcement['priority'], number> = { urgent: 0, high: 1, normal: 2 };

/** "09/12/2026" ou "09/12/2026, 10:30" → número ordenável (0 se não reconhecer). */
function dateValue(publishedAt: string): number {
  const m = String(publishedAt || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})(?:\D+(\d{1,2}):(\d{2}))?/);
  if (!m) return 0;
  const [, d, mo, y, h = '0', mi = '0'] = m;
  return Number(y) * 1e8 + Number(mo) * 1e6 + Number(d) * 1e4 + Number(h) * 100 + Number(mi);
}

export function pickHomeAnnouncements(list: Announcement[], max = 3): Announcement[] {
  return list
    .filter((a) => a.status === 'published')
    .map((a, i) => ({ a, i }))
    .sort(
      (x, y) =>
        PRIORITY_RANK[x.a.priority] - PRIORITY_RANK[y.a.priority] ||
        dateValue(y.a.publishedAt) - dateValue(x.a.publishedAt) ||
        x.i - y.i,
    )
    .slice(0, max)
    .map(({ a }) => a);
}
