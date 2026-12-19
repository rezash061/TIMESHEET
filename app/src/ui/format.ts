import {
  faDigits,
  faDay,
  faTime,
  faDuration,
  faHours,
  faHm,
  faDateTime,
  faDayShort,
  faDayNumber,
  WEEKDAYS,
} from "@/shared/time/persian";
import { formatToman } from "@/shared/money/amount";

export {
  faDigits,
  faDay,
  faTime,
  faDuration,
  faHours,
  faHm,
  faDateTime,
  faDayShort,
  faDayNumber,
  WEEKDAYS,
  formatToman,
};

export const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0])
    .join("‌");

const TONES = ["", "purple", "blue", "orange", "rose"];
export function toneFor(id: string) {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return TONES[h % TONES.length];
}

export const ORDER_STATE_FA: Record<string, [string, string]> = {
  awaiting_payment: ["در انتظار پرداخت", "gray"],
  new: ["جدید", "orange"],
  accepted: ["پذیرفته شده", "blue"],
  preparing: ["در حال آماده‌سازی", "purple"],
  ready: ["آماده", "green"],
  served: ["تحویل شده", "gray"],
  cancelled: ["لغو شده", "rose"],
};

export const PAYMENT_STATE_FA: Record<string, [string, string]> = {
  created: ["ایجاد شده", "gray"],
  pending: ["در انتظار درگاه", "orange"],
  unknown: ["نامشخص", "orange"],
  paid: ["پرداخت شده", "green"],
  failed: ["ناموفق", "rose"],
  expired: ["منقضی", "gray"],
  refunded: ["مسترد شده", "blue"],
};

export const LEAVE_STATE_FA: Record<string, [string, string]> = {
  pending: ["در انتظار", "orange"],
  approved: ["تأیید شده", "green"],
  rejected: ["رد شده", "rose"],
  cancelled: ["لغو شده", "gray"],
};

export const SCHEDULE_STATE_FA: Record<string, [string, string]> = {
  draft: ["پیش‌نویس", "orange"],
  published: ["منتشر شده", "green"],
  archived: ["بایگانی", "gray"],
};

export const STATUS_FA: Record<string, string> = {
  optimal: "بهینهٔ اثبات‌شده",
  feasible: "معتبر، بدون اثبات بهینگی",
  unknown: "نامشخص",
  infeasible: "ناممکن با قیود فعلی",
};

export const toman = (irr: number | string) => formatToman(Number(irr));
export const iso = (d: Date | string) => (typeof d === "string" ? d : d.toISOString());
