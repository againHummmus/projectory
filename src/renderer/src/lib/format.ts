const rtf = new Intl.RelativeTimeFormat('ru', { numeric: 'auto' });
const dateFmt = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short' });
const dateFmtYear = new Intl.DateTimeFormat('ru', { day: 'numeric', month: 'short', year: 'numeric' });

/** "только что", "5 мин назад", "вчера", "3 недели назад". */
export function relativeTime(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const sec = Math.round((t - now) / 1000);
  const abs = Math.abs(sec);
  if (abs < 60) return 'только что';
  if (abs < 3600) return rtf.format(Math.round(sec / 60), 'minute');
  if (abs < 86400) return rtf.format(Math.round(sec / 3600), 'hour');
  if (abs < 86400 * 7) return rtf.format(Math.round(sec / 86400), 'day');
  if (abs < 86400 * 30) return rtf.format(Math.round(sec / (86400 * 7)), 'week');
  if (abs < 86400 * 365) return rtf.format(Math.round(sec / (86400 * 30)), 'month');
  return rtf.format(Math.round(sec / (86400 * 365)), 'year');
}

export function shortDate(isoOrDay: string): string {
  const t = Date.parse(isoOrDay.length === 10 ? `${isoOrDay}T12:00:00` : isoOrDay);
  if (Number.isNaN(t)) return isoOrDay;
  return new Date(t).getFullYear() === new Date().getFullYear() ? dateFmt.format(t) : dateFmtYear.format(t);
}

/** Days since a timestamp, Infinity when unknown. */
export function daysSince(iso: string | null | undefined): number {
  if (!iso) return Infinity;
  return (Date.now() - Date.parse(iso)) / 86400000;
}

/** 1 файл, 2 файла, 5 файлов */
export function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10;
  const m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

/** C:\Users\me\Projects\glisk -> ~\Projects\glisk is not possible in the renderer; shorten the middle instead. */
export function shortPath(p: string, max = 48): string {
  if (p.length <= max) return p;
  const parts = p.split(/([\\/])/);
  const tail = parts.slice(-3).join('');
  return `${p.slice(0, Math.max(3, max - tail.length - 1))}…${tail}`;
}
