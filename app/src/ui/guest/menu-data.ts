export type GMod = { id: string; name: string; price: number; available: boolean };
export type GGroup = { id: string; name: string; min: number; max: number; modifiers: GMod[] };
export type GItem = {
  id: string;
  name: string;
  description: string;
  imageUrl: string | null;
  tags: string[];
  allergens: string[];
  state: string;
  station: string;
  variants: { id: string; name: string; price: number }[];
  groups: GGroup[];
};
export type GCategory = { id: string; name: string; parent: string | null; layout: string; items: GItem[] };
export type GMenu = {
  id: string;
  name: string;
  rev: number;
  active: boolean;
  theme: { color?: string };
  categories: GCategory[];
};
export type PublicMenu = {
  branch: {
    name: string;
    slug: string;
    address: string | null;
    phone: string | null;
    theme: { color?: string } | null;
    zone: string;
  };
  accepting: boolean;
  ordering: boolean;
  open: boolean;
  nextOpening: string | null;
  menus: GMenu[];
  fetchedAt: string;
  sandbox: boolean;
};
