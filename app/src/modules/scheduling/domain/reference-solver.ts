// Port of reference/spec/solver.ts (branch and bound). Kept as a small-instance oracle; semantics must not change.
import type { Person, Plan, Score, Slot, SolveStatus } from "./types";
import { reasons, duration } from "./eligibility";

function cmp(x: number[], y: number[]) {
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}

export function referenceSolve(people: Person[], slots: Slot[], limit = 100000) {
  const P = people.map((p) => structuredClone(p)).sort((a, b) => a.id.localeCompare(b.id, "en"));
  const S = slots
    .map((s) => ({ s, C: P.filter((p) => !reasons(p, s).length && (!s.lock || s.lock === p.id)) }))
    .sort(
      (x, y) =>
        Number(!!y.s.lock) - Number(!!x.s.lock) ||
        x.C.length - y.C.length ||
        x.s.a - y.s.a ||
        x.s.id.localeCompare(y.s.id, "en"),
    );
  let nodes = 0,
    cut = false,
    best: number[] | undefined,
    plan: Plan | undefined;
  const cur: Plan = {};
  function visit(i: number, empty: number, change: number, pref: number, age: number) {
    if (nodes >= limit) {
      cut = true;
      return;
    }
    nodes++;
    if (best && cmp([empty, change], best) > 0) return;
    if (i === S.length) {
      const sum = (f: (p: Person) => number) => P.reduce((a, p) => a + f(p), 0);
      const score = [
        empty,
        change,
        sum((p) => Math.abs(p.used - p.target)),
        sum((p) => p.history ** 2),
        pref,
        age,
      ];
      if (!best || cmp(score, best) < 0) {
        best = score;
        plan = { ...cur };
      }
      return;
    }
    const { s, C } = S[i];
    for (const p of C) {
      if (cut) return;
      if (reasons(p, s).length) continue;
      p.used += duration(s);
      p.busy.push([s.a, s.b]);
      if (s.hard) p.history++;
      cur[s.id] = p.id;
      visit(
        i + 1,
        empty,
        change + Number(!!s.old && s.old !== p.id),
        pref + (s.cost?.[p.id] ?? 1),
        age + (s.hard ? p.last : 0),
      );
      p.used -= duration(s);
      p.busy.pop();
      if (s.hard) p.history--;
    }
    if (!s.lock && !cut) {
      cur[s.id] = null;
      visit(i + 1, empty + 1, change + Number(!!s.old), pref, age);
    }
  }
  visit(0, 0, 0, 0, 0);
  const status: SolveStatus = cut ? (best ? "feasible" : "unknown") : best ? "optimal" : "infeasible";
  return { plan, score: best as Score | undefined, nodes, status };
}
