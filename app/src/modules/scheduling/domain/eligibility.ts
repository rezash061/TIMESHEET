import type { Person, Reason, Slot, Span } from "./types";

export const conflict = (a: number, b: number, [x, y]: Span, r = 0) => a < y + r && x < b + r;
export const duration = (s: Slot) => s.b - s.a - s.pause;

/** All hard-constraint violations of placing p on s given p's current fixed load (same semantics as reference solver). */
export function reasons(p: Person, s: Slot): Reason[] {
  const z: Reason[] = [];
  if (!p.skills.includes(s.skill)) z.push("skill");
  if (!p.open.some(([x, y]) => x <= s.a && y >= s.b)) z.push("availability");
  if (p.leave.some((t) => conflict(s.a, s.b, t))) z.push("leave");
  if (p.busy.some((t) => conflict(s.a, s.b, t, p.rest))) z.push("busy/rest");
  if (p.used + duration(s) > p.max) z.push("cap");
  return z;
}

/**
 * Reasons for a slot inside a concrete plan: the other assignments of the same plan are added to the person's
 * busy set and load before evaluating (spec §4.3 "diagnosis").
 */
export function reasonsInPlan(
  p: Person,
  s: Slot,
  slots: Slot[],
  plan: Record<string, string | null>,
): Reason[] {
  const others = slots.filter((o) => o.id !== s.id && plan[o.id] === p.id);
  const q: Person = {
    ...p,
    busy: [...p.busy, ...others.map((o) => [o.a, o.b] as Span)],
    used: p.used + others.reduce((n, o) => n + duration(o), 0),
  };
  const r = reasons(q, s);
  if (s.lock && s.lock !== p.id) r.push("lock");
  return r;
}
