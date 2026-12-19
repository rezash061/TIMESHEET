import { addDays, localDate, localMinute, localToUtc, weekdayOf } from "./zone";

export type Window = { weekday: number; start: number; end: number };

/** Is `now` inside any local weekly window (ends up to 2880 cross midnight)? */
export function isOpen(windows: Window[], zone: string, now: Date = new Date()) {
  if (!windows.length) return false;
  const day = localDate(now, zone);
  const min = localMinute(now, zone);
  const wd = weekdayOf(day);
  const yd = (wd + 6) % 7;
  return windows.some(
    (w) =>
      (w.weekday === wd && w.start <= min && min < w.end) ||
      (w.weekday === yd && w.end > 1440 && min < w.end - 1440),
  );
}

/** Next opening instant within 8 days, or null. */
export function nextOpening(windows: Window[], zone: string, now: Date = new Date()): Date | null {
  const today = localDate(now, zone);
  let best: Date | null = null;
  for (let d = 0; d < 8; d++) {
    const day = addDays(today, d);
    for (const w of windows) {
      if (w.weekday !== weekdayOf(day)) continue;
      const t = localToUtc(day, w.start, zone);
      if (t > now && (!best || t < best)) best = t;
    }
    if (best) break;
  }
  return best;
}
