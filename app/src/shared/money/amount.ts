/** Money is stored as integer IRR (rial). Display is toman (= IRR / 10) with Persian digits. */
export type Irr = number;

export function assertIrr(v: number): Irr {
  if (!Number.isSafeInteger(v) || v < 0) throw new RangeError("amount must be a non-negative integer IRR");
  return v;
}

export const toToman = (irr: Irr) => Math.round(irr / 10);

export function formatToman(irr: Irr, withUnit = true) {
  const s = new Intl.NumberFormat("fa-IR").format(toToman(irr));
  return withUnit ? `${s} تومان` : s;
}

/** Convert to a provider's unit at the integration boundary only. */
export function toProviderUnit(irr: Irr, unit: "IRR" | "IRT"): number {
  return unit === "IRR" ? irr : irr / 10;
}
