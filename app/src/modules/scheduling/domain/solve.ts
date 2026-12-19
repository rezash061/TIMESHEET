import type { Person, Slot, SolveResult } from "./types";
import { referenceSolve } from "./reference-solver";
import { milpSolve, type MipSolver } from "./milp";

/**
 * Solver adapter. Small instances go to the exact reference branch-and-bound (oracle). Larger ones go to the
 * lexicographic HiGHS model. The reference search is bounded by a node limit, so a cut search is reported as
 * "feasible"/"unknown" — never as proven infeasibility.
 */
export async function solveWeek(
  people: Person[],
  slots: Slot[],
  opts: {
    mip?: MipSolver;
    timeLimitSec?: number;
    referenceNodeLimit?: number;
    forceEngine?: "reference" | "highs";
  } = {},
): Promise<SolveResult> {
  const small = slots.length <= 8 && people.length <= 6;
  const engine = opts.forceEngine ?? (small || !opts.mip ? "reference" : "highs");
  if (engine === "reference") {
    const t = Date.now();
    const r = referenceSolve(people, slots, opts.referenceNodeLimit ?? 100000);
    return { ...r, engine: "reference", ms: Date.now() - t };
  }
  return milpSolve(people, slots, opts.mip!, { timeLimitSec: opts.timeLimitSec });
}
