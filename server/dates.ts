/** Days as YYYY-MM-DD, and repeating items.  The same rules as `D` and `Recur` in js/core.js and js/tasks.js. */
import type { Rec } from './library.ts';

const DAY = 86_400_000;
const parse = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const text = (t: number) => new Date(t).toISOString().slice(0, 10);

/** A real day: 2026-02-30 isn't one. */
export const isDay = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && !Number.isNaN(parse(s)) && text(parse(s)) === s;
const diff = (a: string, b: string) => Math.round((parse(a) - parse(b)) / DAY);
const weekday = (s: string) => new Date(parse(s)).getUTCDay();
const weekStart = (s: string) => text(parse(s) - ((weekday(s) + 6) % 7) * DAY);

/** Today for someone in this time zone. */
export function dayIn(tz: string, at: Date = new Date()): string {
  const day = (timeZone: string) =>
    new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at);
  try {
    return day(tz || 'UTC');
  } catch {
    return day('UTC'); // the time zone box in Settings takes any text
  }
}

export const repeats = (r: Rec): boolean => !!r.recur?.freq;

/** Whether a series that starts on its planned date falls on this day, before one-off changes. */
function falls(t: Rec, date: string): boolean {
  const start = t.plannedDate;
  if (!isDay(start) || date < start) return false;
  const { freq, interval, until, days } = t.recur;
  if (until && date > until) return false;
  const every = Math.max(1, interval || 1);
  const months = (+date.slice(0, 4) - +start.slice(0, 4)) * 12 + (+date.slice(5, 7) - +start.slice(5, 7));
  if (freq === 'daily') return diff(date, start) % every === 0;
  if (freq === 'weekly') {
    if (!(days?.length ? days : [weekday(start)]).includes(weekday(date))) return false;
    return Math.floor(diff(weekStart(date), weekStart(start)) / 7) % every === 0;
  }
  if (freq === 'monthly') return date.slice(8) === start.slice(8) && months % every === 0;
  if (freq === 'yearly') return date.slice(5) === start.slice(5) && (months / 12) % every === 0;
  return false;
}

/** The occurrences of a repeating task shown on a day.  Each is named by the day it was first due, as `doneDates` is. */
export function occurrences(t: Rec, date: string): string[] {
  const changed: Record<string, { skip?: boolean; date?: string } | null> = t.ex ?? {};
  const here = changed[date];
  const out = falls(t, date) && !here?.skip && !(here?.date && here.date !== date) ? [date] : [];
  for (const [first, c] of Object.entries(changed)) {
    if (c && !c.skip && c.date === date && first !== date && (!t.recur.until || first <= t.recur.until)) {
      out.push(first);
    }
  }
  return out;
}

const NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export function describeRepeat(t: Rec): string | undefined {
  if (!repeats(t)) return undefined;
  const { freq, interval, until, days } = t.recur;
  const unit = { daily: 'day', weekly: 'week', monthly: 'month', yearly: 'year' }[freq as string] ?? freq;
  const on = freq === 'weekly' && days?.length ? ' on ' + days.map((d: number) => NAMES[d]).join(', ') : '';
  return (interval > 1 ? `every ${interval} ${unit}s` : `every ${unit}`) + on + (until ? ` until ${until}` : '');
}
