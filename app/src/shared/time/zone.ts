/**
 * Time-zone helpers. All persisted instants are UTC (timestamptz). Local business dates are ISO 'YYYY-MM-DD'.
 * Weekday indexes follow the spec: Saturday = 0 … Friday = 6.
 */
const dtfCache = new Map<string, Intl.DateTimeFormat>();
function dtf(zone: string) {
  let f = dtfCache.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    dtfCache.set(zone, f);
  }
  return f;
}

export function isValidZone(zone: string): boolean {
  try {
    dtf(zone);
    return true;
  } catch {
    return false;
  }
}

/** Wall-clock parts of an instant in a zone. */
export function wallParts(instant: Date | number, zone: string) {
  const parts = dtf(zone).formatToParts(new Date(instant));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return {
    y: get("year"),
    m: get("month"),
    d: get("day"),
    h: get("hour"),
    min: get("minute"),
    s: get("second"),
  };
}

/** Offset (minutes) of zone at an instant: local = utc + offset. */
export function offsetMin(instant: Date | number, zone: string): number {
  const t = new Date(instant).getTime();
  const p = wallParts(t, zone);
  const asUtc = Date.UTC(p.y, p.m - 1, p.d, p.h, p.min, p.s);
  return Math.round((asUtc - Math.floor(t / 1000) * 1000) / 60000);
}

export function parseIsoDate(iso: string): { y: number; m: number; d: number } {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!m) throw new RangeError(`invalid date ${iso}`);
  const y = Number(m[1]),
    mo = Number(m[2]),
    d = Number(m[3]);
  const t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d)
    throw new RangeError(`invalid date ${iso}`);
  return { y, m: mo, d };
}

export function addDays(iso: string, n: number): string {
  const { y, m, d } = parseIsoDate(iso);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

export function diffDays(a: string, b: string): number {
  const A = parseIsoDate(a),
    B = parseIsoDate(b);
  return Math.round((Date.UTC(A.y, A.m - 1, A.d) - Date.UTC(B.y, B.m - 1, B.d)) / 86400000);
}

/** Saturday = 0 … Friday = 6 */
export function weekdayOf(iso: string): number {
  const { y, m, d } = parseIsoDate(iso);
  const js = new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // Sunday=0
  return (js + 1) % 7;
}

/** First local day of the week containing iso, for a week that starts on weekday `start` (Saturday=0). */
export function weekStartOf(iso: string, start = 0): string {
  const wd = weekdayOf(iso);
  return addDays(iso, -((wd - start + 7) % 7));
}

export class AmbiguousLocalTime extends RangeError {}

/**
 * Convert a local date + minute-of-day (may exceed 1440 for next-day ends) into a UTC instant.
 * Rejects non-existent (spring-forward gap) and ambiguous (fall-back overlap) wall times.
 */
export function localToUtc(iso: string, minute: number, zone: string): Date {
  const day = addDays(iso, Math.floor(minute / 1440));
  const mm = ((minute % 1440) + 1440) % 1440;
  const { y, m, d } = parseIsoDate(day);
  const naive = Date.UTC(y, m - 1, d, Math.floor(mm / 60), mm % 60);
  const candidates = new Set<number>();
  for (const probe of [naive - 36 * 3600e3, naive, naive + 36 * 3600e3]) {
    const off = offsetMin(probe, zone);
    const t = naive - off * 60000;
    const p = wallParts(t, zone);
    if (Date.UTC(p.y, p.m - 1, p.d, p.h, p.min) === naive) candidates.add(t);
  }
  if (candidates.size === 0) throw new AmbiguousLocalTime(`non-existent local time ${day} ${mm} in ${zone}`);
  if (candidates.size > 1) throw new AmbiguousLocalTime(`ambiguous local time ${day} ${mm} in ${zone}`);
  return new Date([...candidates][0]);
}

/** Local ISO date of an instant in zone. */
export function localDate(instant: Date | number, zone: string): string {
  const p = wallParts(instant, zone);
  return `${String(p.y).padStart(4, "0")}-${String(p.m).padStart(2, "0")}-${String(p.d).padStart(2, "0")}`;
}

/** Minute-of-day of an instant in zone. */
export function localMinute(instant: Date | number, zone: string): number {
  const p = wallParts(instant, zone);
  return p.h * 60 + p.min;
}

/** Business day for sales: local date after subtracting cutoff minutes (e.g. 240 → orders before 04:00 belong to previous day). */
export function businessDay(instant: Date | number, zone: string, cutoffMin: number): string {
  return localDate(new Date(instant).getTime() - cutoffMin * 60000, zone);
}

export function todayIn(zone: string, now: Date = new Date()): string {
  return localDate(now, zone);
}

export function hhmmToMin(s: string): number {
  const m = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(s);
  if (!m) throw new RangeError(`invalid time ${s}`);
  const h = Number(m[1]),
    mi = Number(m[2]);
  if (h > 23 || mi > 59) throw new RangeError(`invalid time ${s}`);
  return h * 60 + mi;
}

export function minToHhmm(n: number): string {
  const v = ((n % 1440) + 1440) % 1440;
  return `${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`;
}
