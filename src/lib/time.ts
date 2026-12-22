// Local-timezone date helpers. Never use toISOString for date keys.

export const pad = (n: number) => String(n).padStart(2, '0');

export function dateKey(d: Date | number = new Date()): string {
  const x = typeof d === 'number' ? new Date(d) : d;
  return `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
}

/** Parse YYYY-MM-DD as a LOCAL date (not UTC). */
export function parseKey(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(key: string, n: number): string {
  const d = parseKey(key);
  d.setDate(d.getDate() + n);
  return dateKey(d);
}

export const todayKey = () => dateKey(new Date());

/** Combine a date key and HH:MM into epoch ms (local). */
export function combine(key: string, hhmm: string): number {
  const d = parseKey(key);
  const [h, m] = hhmm.split(':').map(Number);
  d.setHours(h || 0, m || 0, 0, 0);
  return d.getTime();
}

export function hhmm(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fmtClock(ts: number, format: '12' | '24'): string {
  const d = new Date(ts);
  if (format === '24') return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const h = d.getHours();
  const ampm = h >= 12 ? 'PM' : 'AM';
  return `${h % 12 === 0 ? 12 : h % 12}:${pad(d.getMinutes())} ${ampm}`;
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const monthName = (m: number) => MONTHS[m];
export const dayName = (d: number) => DAYS[d];

export function fmtDate(key: string): string {
  const d = parseKey(key);
  return `${pad(d.getDate())}-${MONTHS[d.getMonth()]}-${d.getFullYear()}`;
}
export function fmtDateShort(key: string): string {
  const d = parseKey(key);
  return `${MONTHS[d.getMonth()]}-${pad(d.getDate())} (${DAYS[d.getDay()]})`;
}
export function fmtDateLong(key: string): string {
  const d = parseKey(key);
  return d.toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

/** Minutes → "1h 25m" */
export function fmtDuration(min: number): string {
  const m = Math.round(min);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r ? `${h}h ${r}m` : `${h}h`;
}
/** Minutes → "HH:MM" */
export function fmtHM(min: number): string {
  const m = Math.round(min);
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}
export const toHours = (min: number, digits = 1) => Math.round((min / 60) * 10 ** digits) / 10 ** digits;

export function fmtCountdown(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${pad(Math.floor(total / 60))}:${pad(total % 60)}`;
}

// ───── periods ─────
export type PeriodKind = 'day' | 'week' | 'month' | 'year';
export interface Period { kind: PeriodKind; from: string; to: string; label: string; keys: string[] }

export function weekStartOf(key: string, weekStart: 'monday' | 'sunday'): string {
  const d = parseKey(key);
  const dow = d.getDay();
  const diff = weekStart === 'monday' ? (dow + 6) % 7 : dow;
  return addDays(key, -diff);
}

export function rangeKeys(from: string, to: string): string[] {
  const out: string[] = [];
  let k = from;
  let guard = 0;
  while (k <= to && guard++ < 400) {
    out.push(k);
    k = addDays(k, 1);
  }
  return out;
}

/** offset: 0 = current period, -1 = previous, … */
export function getPeriod(kind: PeriodKind, offset: number, weekStart: 'monday' | 'sunday', base = todayKey()): Period {
  if (kind === 'day') {
    const k = addDays(base, offset);
    return { kind, from: k, to: k, keys: [k], label: offset === 0 ? 'Today' : offset === -1 ? 'Yesterday' : fmtDate(k) };
  }
  if (kind === 'week') {
    const from = addDays(weekStartOf(base, weekStart), offset * 7);
    const to = addDays(from, 6);
    return { kind, from, to, keys: rangeKeys(from, to), label: offset === 0 ? 'This Week' : offset === -1 ? 'Last Week' : `${fmtDate(from)} – ${fmtDate(to)}` };
  }
  if (kind === 'month') {
    const b = parseKey(base);
    const first = new Date(b.getFullYear(), b.getMonth() + offset, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0);
    const from = dateKey(first);
    const to = dateKey(last);
    return { kind, from, to, keys: rangeKeys(from, to), label: offset === 0 ? 'This Month' : `${MONTHS[first.getMonth()]} ${first.getFullYear()}` };
  }
  const y = parseKey(base).getFullYear() + offset;
  const from = `${y}-01-01`;
  const to = `${y}-12-31`;
  return { kind, from, to, keys: rangeKeys(from, to), label: offset === 0 ? 'This Year' : String(y) };
}

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 9);
