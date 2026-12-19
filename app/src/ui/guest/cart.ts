"use client";

export type CartLine = {
  key: string;
  variant: string;
  modifiers: string[];
  qty: number;
  note?: string;
  name: string;
  variantName: string;
  modNames: string[];
  unit: number;
  item: string;
};
export type Cart = { menu: string; menuRev: number; lines: CartLine[] };

const k = (slug: string) => `sarv_cart:${slug}`;

export function readCart(slug: string): Cart | null {
  try {
    return JSON.parse(localStorage.getItem(k(slug)) ?? "null");
  } catch {
    return null;
  }
}
export function writeCart(slug: string, c: Cart | null) {
  if (!c || !c.lines.length) localStorage.removeItem(k(slug));
  else localStorage.setItem(k(slug), JSON.stringify(c));
  window.dispatchEvent(new Event("sarv:cart"));
}
export const cartTotal = (c: Cart | null) => (c ? c.lines.reduce((s, l) => s + l.unit * l.qty, 0) : 0);
export const cartCount = (c: Cart | null) => (c ? c.lines.reduce((s, l) => s + l.qty, 0) : 0);
