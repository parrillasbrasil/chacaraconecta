/**
 * CHÁCARA CONECTA — FEIRA ORGÂNICA NA ENTRADA DO CHÁCARA
 * Feira semanal programada pelo Master. O aviso aparece na home só no dia, até o fim do horário.
 *   tenants/{tenantId}/settings/organicFair
 */

export interface OrganicFairConfig {
  enabled: boolean;
  /** 0 = domingo … 6 = sábado */
  weekday: number;
  /** "HH:MM" */
  startTime: string;
  endTime: string;
  /** Datas (YYYY-MM-DD) em que não haverá feira. */
  skipDates: string[];
}

/** Já vem cadastrada: toda quinta-feira, das 16h às 20h. */
export const DEFAULT_ORGANIC_FAIR: OrganicFairConfig = {
  enabled: true,
  weekday: 4,
  startTime: '16:00',
  endTime: '20:00',
  skipDates: [],
};

export const WEEKDAY_LABELS = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];

const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

const pad = (n: number) => String(n).padStart(2, '0');

export function localDateKey(d: Date): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function toMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export function validateOrganicFairConfig(c: OrganicFairConfig): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (typeof c.enabled !== 'boolean') errors.push('Informe se a feira está ativa.');
  if (!Number.isInteger(c.weekday) || c.weekday < 0 || c.weekday > 6) errors.push('Dia da semana inválido.');
  if (!TIME_REGEX.test(c.startTime) || !TIME_REGEX.test(c.endTime)) {
    errors.push('Horário inválido. Use o formato 17:00.');
  } else if (toMinutes(c.endTime) <= toMinutes(c.startTime)) {
    errors.push('O horário de término precisa ser depois do início.');
  }
  if (!Array.isArray(c.skipDates) || c.skipDates.length > 60 || c.skipDates.some((d) => !DATE_REGEX.test(d))) {
    errors.push('Lista de datas canceladas inválida.');
  }
  return { valid: errors.length === 0, errors };
}

/** Dia de feira e ainda antes do fim do horário. */
export function isOrganicFairToday(c: OrganicFairConfig, now: Date): boolean {
  if (!c.enabled || now.getDay() !== c.weekday) return false;
  if (c.skipDates.includes(localDateKey(now))) return false;
  return now.getHours() * 60 + now.getMinutes() < toMinutes(c.endTime);
}

/** "17:00","20:00" → "17h às 20h"; "08:30" → "8h30". */
export function formatFairHours(start: string, end: string): string {
  const f = (t: string) => {
    const [h, m] = t.split(':').map(Number);
    return m ? `${h}h${pad(m)}` : `${h}h`;
  };
  return `${f(start)} às ${f(end)}`;
}

/** Próximas datas da feira (sem considerar cancelamentos), a partir de hoje se ainda não acabou. */
export function upcomingFairDates(c: OrganicFairConfig, now: Date, count: number): string[] {
  const dates: string[] = [];
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayStillOn =
    now.getDay() === c.weekday && now.getHours() * 60 + now.getMinutes() < toMinutes(c.endTime);
  if (!todayStillOn) d.setDate(d.getDate() + 1);
  while (dates.length < count) {
    if (d.getDay() === c.weekday) dates.push(localDateKey(d));
    d.setDate(d.getDate() + 1);
  }
  return dates;
}
