import type { Person, Plan, Reason, Slot } from "./types";
import { conflict, duration, reasons } from "./eligibility";
import { scorePlan } from "./objective";

export type Violation = {
  slot: string;
  person: string | null;
  reason: Reason | "unknown-person" | "double-booked" | "lock-empty";
};

/**
 * Independent validator for proposed and manually edited plans. Recomputes every hard constraint from scratch
 * (skill, full availability, leave, fixed busy + rest, pairwise overlap + rest inside the plan, weekly cap, locks).
 */
export function validatePlan(people: Person[], slots: Slot[], plan: Plan) {
  const byId = new Map(people.map((p) => [p.id, p]));
  const v: Violation[] = [];
  const mine = new Map<string, Slot[]>();
  for (const s of slots) {
    const who = plan[s.id] ?? null;
    if (s.lock && who !== s.lock) v.push({ slot: s.id, person: who, reason: who ? "lock" : "lock-empty" });
    if (!who) continue;
    const p = byId.get(who);
    if (!p) {
      v.push({ slot: s.id, person: who, reason: "unknown-person" });
      continue;
    }
    const base = reasons({ ...p, used: 0, max: Number.MAX_SAFE_INTEGER }, s);
    for (const r of base) v.push({ slot: s.id, person: who, reason: r });
    (mine.get(who) ?? mine.set(who, []).get(who)!).push(s);
  }
  for (const [who, list] of mine) {
    const p = byId.get(who)!;
    list.sort((x, y) => x.a - y.a);
    for (let i = 0; i < list.length; i++)
      for (let j = i + 1; j < list.length; j++)
        if (conflict(list[i].a, list[i].b, [list[j].a, list[j].b], p.rest))
          v.push({ slot: list[j].id, person: who, reason: "double-booked" });
    const load = p.used + list.reduce((n, s) => n + duration(s), 0);
    if (load > p.max) v.push({ slot: list[list.length - 1].id, person: who, reason: "cap" });
  }
  return { ok: v.length === 0, violations: v, score: scorePlan(people, slots, plan) };
}
