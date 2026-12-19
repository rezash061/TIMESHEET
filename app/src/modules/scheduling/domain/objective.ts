import type { Person, Plan, Score, Slot } from "./types";
import { duration } from "./eligibility";

/** Independently recompute the lexicographic score of a complete plan. */
export function scorePlan(people: Person[], slots: Slot[], plan: Plan): Score {
  const load = new Map(people.map((p) => [p.id, p.used]));
  const hard = new Map(people.map((p) => [p.id, p.history]));
  const byId = new Map(people.map((p) => [p.id, p]));
  let empty = 0,
    change = 0,
    pref = 0,
    age = 0;
  for (const s of slots) {
    const who = plan[s.id] ?? null;
    if (s.old !== undefined && s.old !== null && s.old !== who) change++;
    if (who === null) {
      empty++;
      continue;
    }
    load.set(who, (load.get(who) ?? 0) + duration(s));
    pref += s.cost?.[who] ?? 1;
    if (s.hard) {
      hard.set(who, (hard.get(who) ?? 0) + 1);
      age += byId.get(who)?.last ?? 0;
    }
  }
  let dev = 0,
    rot = 0;
  for (const p of people) {
    dev += Math.abs((load.get(p.id) ?? 0) - p.target);
    rot += (hard.get(p.id) ?? 0) ** 2;
  }
  return [empty, change, dev, rot, pref, age];
}

export function compareScore(x: readonly number[], y: readonly number[]) {
  for (let i = 0; i < Math.min(x.length, y.length); i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}
