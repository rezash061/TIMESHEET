import type { Person, Plan, Score, Slot, SolveResult, SolveStatus } from "./types";
import { conflict, duration, reasons } from "./eligibility";
import { scorePlan } from "./objective";

export type MipSolver = (
  lp: string,
  timeLimitSec: number,
) => Promise<{ status: string; objective: number; cols: Record<string, number> }>;

type Term = [number, string];
const lin = (terms: Term[]) =>
  terms.length === 0
    ? "0 u_0"
    : terms.map(([c, v], i) => `${c < 0 ? "-" : i ? "+" : ""} ${Math.abs(c)} ${v}`).join(" ");

/**
 * Exact lexicographic integer model (spec §4.2). Each objective is solved in turn and its proven optimum is fixed
 * before the next stage. A final stage applies a stable tie-break (lower sorted person index first).
 */
export async function milpSolve(
  peopleIn: Person[],
  slots: Slot[],
  solver: MipSolver,
  opts: { timeLimitSec?: number } = {},
): Promise<SolveResult> {
  const t0 = Date.now();
  if (!slots.length)
    return {
      plan: {},
      score: scorePlan(peopleIn, [], {}),
      status: "optimal",
      nodes: 0,
      engine: "highs",
      ms: 0,
      stages: [],
    };
  const deadline = t0 + (opts.timeLimitSec ?? 20) * 1000;
  const people = [...peopleIn].sort((a, b) => a.id.localeCompare(b.id, "en"));
  const pIdx = new Map(people.map((p, i) => [p.id, i]));

  // Candidate variables
  const x: { p: number; s: number; name: string }[] = [];
  const xBySlot = new Map<number, typeof x>();
  const xByPerson = new Map<number, typeof x>();
  slots.forEach((s, si) => {
    if (s.lock !== undefined && s.lock !== null) {
      const pi = pIdx.get(s.lock);
      if (pi === undefined || reasons(people[pi], s).length) {
        throw Object.assign(new Error("invalid lock"), { code: "LOCK_CONFLICT", slot: s.id });
      }
    }
    people.forEach((p, pi) => {
      if (s.lock && s.lock !== p.id) return;
      if (reasons(p, s).length) return;
      const v = { p: pi, s: si, name: `x_${pi}_${si}` };
      x.push(v);
      (xBySlot.get(si) ?? xBySlot.set(si, []).get(si)!).push(v);
      (xByPerson.get(pi) ?? xByPerson.set(pi, []).get(pi)!).push(v);
    });
  });

  const cons: string[] = [];
  const binaries: string[] = x.map((v) => v.name);
  const generals: string[] = [];
  const bounds: string[] = [];

  slots.forEach((s, si) => {
    const vs = xBySlot.get(si) ?? [];
    const u = `u_${si}`;
    binaries.push(u);
    cons.push(` a${si}: ${lin([...vs.map((v) => [1, v.name] as Term), [1, u]])} = 1`);
    if (s.lock) cons.push(` l${si}: ${u} = 0`);
  });

  // pairwise overlap (incl. rest) and cap per person
  const devs: Term[] = [];
  const rot: Term[] = [];
  let rotConst = 0;
  people.forEach((p, pi) => {
    const vs = xByPerson.get(pi) ?? [];
    for (let i = 0; i < vs.length; i++)
      for (let j = i + 1; j < vs.length; j++) {
        const A = slots[vs[i].s],
          B = slots[vs[j].s];
        if (conflict(A.a, A.b, [B.a, B.b], p.rest))
          cons.push(` o${pi}_${vs[i].s}_${vs[j].s}: ${vs[i].name} + ${vs[j].name} <= 1`);
      }
    if (vs.length)
      cons.push(
        ` c${pi}: ${lin(vs.map((v) => [duration(slots[v.s]), v.name] as Term))} <= ${p.max - p.used}`,
      );
    // |W - target|: dev >= W - T, dev >= T - W where W = used + Σ d x
    const d = `d_${pi}`;
    const w = vs.map((v) => [duration(slots[v.s]), v.name] as Term);
    cons.push(` dp${pi}: ${lin([[1, d], ...w.map(([c, n]) => [-c, n] as Term)])} >= ${p.used - p.target}`);
    cons.push(` dm${pi}: ${lin([[1, d], ...w])} >= ${p.target - p.used}`);
    bounds.push(` ${d} >= 0`);
    devs.push([1, d]);
    // rotation: (history + k)^2 = history^2 + Σ_{k} (2h + 2k - 1) y_k with y ordered
    rotConst += p.history ** 2;
    const hardVs = vs.filter((v) => slots[v.s].hard);
    if (hardVs.length) {
      const ys: string[] = [];
      for (let k = 1; k <= hardVs.length; k++) {
        const y = `y_${pi}_${k}`;
        ys.push(y);
        binaries.push(y);
        rot.push([2 * p.history + 2 * k - 1, y]);
        if (k > 1) cons.push(` yo${pi}_${k}: ${ys[k - 2]} - ${y} >= 0`);
      }
      cons.push(
        ` yc${pi}: ${lin([...ys.map((y) => [1, y] as Term), ...hardVs.map((v) => [-1, v.name] as Term)])} = 0`,
      );
    }
  });

  const objectives: { name: string; terms: Term[]; constant: number }[] = [];
  objectives.push({ name: "gaps", terms: slots.map((_, si) => [1, `u_${si}`]), constant: 0 });
  {
    let c = 0;
    const t: Term[] = [];
    slots.forEach((s, si) => {
      if (s.old === undefined || s.old === null) return;
      c += 1;
      const v = (xBySlot.get(si) ?? []).find((v) => people[v.p].id === s.old);
      if (v) t.push([-1, v.name]);
    });
    objectives.push({ name: "changes", terms: t, constant: c });
  }
  objectives.push({ name: "target", terms: devs, constant: 0 });
  objectives.push({ name: "rotation", terms: rot, constant: rotConst });
  objectives.push({
    name: "preference",
    terms: x.map((v) => [slots[v.s].cost?.[people[v.p].id] ?? 1, v.name] as Term),
    constant: 0,
  });
  objectives.push({
    name: "recency",
    terms: x
      .filter((v) => slots[v.s].hard && people[v.p].last > 0)
      .map((v) => [people[v.p].last, v.name] as Term),
    constant: 0,
  });
  objectives.push({
    name: "tiebreak",
    terms: x.filter((v) => v.p > 0).map((v) => [v.p, v.name] as Term),
    constant: 0,
  });

  const fixed: string[] = [];
  const stages: NonNullable<SolveResult["stages"]> = [];
  let status: SolveStatus = "optimal";
  let lastCols: Record<string, number> | undefined;

  for (let k = 0; k < objectives.length; k++) {
    const o = objectives[k];
    const remaining = (deadline - Date.now()) / 1000;
    if (remaining <= 0.05) {
      if (k < objectives.length - 1) status = lastCols ? "feasible" : "unknown";
      break;
    }
    const lp = [
      "Minimize",
      ` obj: ${o.terms.length ? lin(o.terms) : "0 u_0"}`,
      "Subject To",
      ...cons,
      ...fixed,
      "Bounds",
      ...bounds,
      "Binary",
      ...chunk(binaries),
      ...(generals.length ? ["General", ...chunk(generals)] : []),
      "End",
    ].join("\n");
    const ts = Date.now();
    const r = await solver(lp, remaining);
    const value = r.status === "Optimal" || lastCols ? Math.round(r.objective) : null;
    stages.push({
      name: o.name,
      status: r.status,
      value: value === null ? null : value + o.constant,
      ms: Date.now() - ts,
    });
    if (r.status === "Infeasible")
      return { status: "infeasible", nodes: 0, engine: "highs", ms: Date.now() - t0, stages };
    const hasSolution = r.cols && Object.keys(r.cols).length > 0 && Number.isFinite(r.objective);
    if (r.status !== "Optimal") {
      if (hasSolution) lastCols = r.cols;
      status = lastCols ? "feasible" : "unknown";
      if (hasSolution && o.name !== "tiebreak") {
        // keep the incumbent value as an upper bound but never claim it is optimal
        fixed.push(` f${k}: ${o.terms.length ? lin(o.terms) : "0 u_0"} <= ${Math.round(r.objective)}`);
        continue;
      }
      break;
    }
    lastCols = r.cols;
    if (o.terms.length) fixed.push(` f${k}: ${lin(o.terms)} <= ${Math.round(r.objective)}`);
  }
  if (!lastCols)
    return {
      status: status === "optimal" ? "unknown" : status,
      nodes: 0,
      engine: "highs",
      ms: Date.now() - t0,
      stages,
    };
  const plan: Plan = {};
  slots.forEach((s, si) => {
    const v = (xBySlot.get(si) ?? []).find((v) => (lastCols![v.name] ?? 0) > 0.5);
    plan[s.id] = v ? people[v.p].id : null;
  });
  const score: Score = scorePlan(people, slots, plan);
  return { plan, score, status, nodes: 0, engine: "highs", ms: Date.now() - t0, stages };
}

function chunk(names: string[]) {
  const out: string[] = [];
  for (let i = 0; i < names.length; i += 20) out.push(" " + names.slice(i, i + 20).join(" "));
  return out;
}
