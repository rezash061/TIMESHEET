/** Persian (Jalali) display helpers built on Intl with the persian calendar. Display only; APIs use ISO dates. */
const FA = "۰۱۲۳۴۵۶۷۸۹";
export const faDigits = (v: string | number) => String(v).replace(/\d/g, (d) => FA[Number(d)]);
export const toLatinDigits = (s: string) =>
  s.replace(/[۰-۹]/g, (d) => String(FA.indexOf(d))).replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d)));

export const WEEKDAYS = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];

function isoToDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12));
}

/** '1405 آذر 28' style, from an ISO local date */
export function faDay(iso: string, opts: { weekday?: boolean; year?: boolean } = {}) {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone: "UTC",
    day: "numeric",
    month: "long",
    ...(opts.year ? { year: "numeric" } : {}),
    ...(opts.weekday ? { weekday: "long" } : {}),
  }).format(isoToDate(iso));
}

export function faDayShort(iso: string) {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  }).format(isoToDate(iso));
}

export function faDateTime(instant: string | Date, zone: string) {
  return new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
    timeZone: zone,
    dateStyle: "medium",
    timeStyle: "short",
    hourCycle: "h23",
  }).format(new Date(instant));
}

export function faTime(instant: string | Date, zone: string) {
  return new Intl.DateTimeFormat("fa-IR", {
    timeZone: zone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(instant));
}

export function faHm(minute: number) {
  const v = ((minute % 1440) + 1440) % 1440;
  return faDigits(`${String(Math.floor(v / 60)).padStart(2, "0")}:${String(v % 60).padStart(2, "0")}`);
}

/** Duration in minutes → "۶ ساعت و ۴۰ دقیقه" */
export function faDuration(min: number) {
  const neg = min < 0;
  const m = Math.abs(Math.round(min));
  const h = Math.floor(m / 60),
    r = m % 60;
  const parts = [];
  if (h) parts.push(`${faDigits(h)} ساعت`);
  if (r || !h) parts.push(`${faDigits(r)} دقیقه`);
  return (neg ? "منفی " : "") + parts.join(" و ");
}

export const faHours = (min: number) =>
  faDigits(Number.isInteger(min / 60) ? String(min / 60) : (min / 60).toFixed(1)).replace(".", "٫");
