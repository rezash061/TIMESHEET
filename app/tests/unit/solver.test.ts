import { describe, expect, it, afterAll } from "vitest";
import { referenceSolve } from "@/modules/scheduling/domain/reference-solver";
import { milpSolve } from "@/modules/scheduling/domain/milp";
import { validatePlan } from "@/modules/scheduling/domain/validate";
import { reasons } from "@/modules/scheduling/domain/eligibility";
import { HighsRunner } from "@/modules/scheduling/infra/highs-runner";
import type { Person, Slot } from "@/modules/scheduling/domain/types";

const runner = new HighsRunner();
const mip = (lp: string, t: number) => runner.solve(lp, t);
afterAll(() => runner.close());

const p: Person = {
  id: "a",
  skills: ["bar", "hall"],
  open: [[0, 11000]],
  leave: [],
  busy: [],
  used: 0,
  max: 900,
  target: 180,
  rest: 0,
  history: 0,
  last: 0,
};
const b: Person = { ...p, id: "b", skills: ["hall"] };
const s: Slot = { id: "1", skill: "hall", a: 1080, b: 1260, pause: 0, hard: true };
const t: Slot = { ...s, id: "2", skill: "bar" };

describe("reference solver (ported from reference/spec/test.mjs)", () => {
  it("passes the 14 reference assertions", () => {
    expect(referenceSolve([p, b], [s, t]).plan).toEqual({ "1": "b", "2": "a" });
    expect(referenceSolve([p], [s, t]).score![0]).toBe(1);
    expect(
      referenceSolve(
        [p],
        [
          { ...s, lock: "a" },
          { ...t, lock: "a" },
        ],
      ).status,
    ).toBe("infeasible");
    expect(referenceSolve([{ ...p, history: 3 }, b], [s]).plan!["1"]).toBe("b");
    expect(referenceSolve([p, b], [{ ...s, old: "b", cost: { a: 0, b: 2 } }]).plan!["1"]).toBe("b");
    expect(referenceSolve([p, b], [{ ...s, cost: { a: 2, b: 0 } }]).plan!["1"]).toBe("b");
    expect(reasons({ ...p, busy: [[900, 1080]] }, s)).toEqual([]);
    expect(reasons({ ...p, busy: [[900, 1080]], rest: 1 }, s)).toEqual(["busy/rest"]);
    expect(reasons({ ...p, leave: [[1440, 1500]] }, { ...s, b: 1500 })).toEqual(["leave"]);
    expect(
      referenceSolve(
        [
          { ...p, open: [[0, 1200]] },
          { ...b, busy: [[900, 1260]] },
        ],
        [s],
      ).plan!["1"],
    ).toBe(null);
    expect(referenceSolve([p], [s], 1).status).toBe("unknown");
    expect(referenceSolve([p], [s], 2).status).toBe("feasible");
    expect(reasons({ ...p, max: 179 }, s)).toEqual(["cap"]);
    expect(reasons({ ...p, max: 179 }, { ...s, pause: 1 })).toEqual([]);
  });
});

describe("HiGHS lexicographic model", () => {
  it("matches the reference optimum on the reference cases", async () => {
    const r = await milpSolve([p, b], [s, t], mip);
    expect(r.status).toBe("optimal");
    expect(r.score).toEqual(referenceSolve([p, b], [s, t]).score);
  });

  it("matches exhaustive reference scores on 120 random instances", async () => {
    let seed = 17;
    const rand = (n: number) => (seed = (1664525 * seed + 1013904223) >>> 0) % n;
    for (let trial = 0; trial < 120; trial++) {
      const P: Person[] = Array.from({ length: 3 }, (_, i) => ({
        id: String(i),
        skills: i === 1 ? ["x"] : ["x", "y"],
        open: [[0, 1000]],
        busy: [],
        leave: [],
        used: 0,
        max: 120 + 60 * rand(4),
        target: 60 * rand(3),
        rest: 15 * rand(3),
        history: rand(4),
        last: rand(5),
      }));
      const S: Slot[] = Array.from({ length: 5 }, (_, i) => {
        const a = rand(10) * 30;
        return {
          id: String(i),
          a,
          b: a + 60,
          pause: 0,
          skill: rand(3) ? "x" : "y",
          hard: rand(3) > 0,
          old: rand(3) ? undefined : String(rand(3)),
          cost: { "0": rand(3), "1": rand(3), "2": rand(3) },
        };
      });
      const ref = referenceSolve(P, S);
      const got = await milpSolve(P, S, mip);
      expect(got.status).toBe("optimal");
      expect(got.score).toEqual(ref.score);
      expect(validatePlan(P, S, got.plan!).ok).toBe(true);
    }
  }, 120000);

  it("rejects a lock on an ineligible person before solving", async () => {
    await expect(milpSolve([b], [{ ...t, lock: "b" }], mip)).rejects.toMatchObject({ code: "LOCK_CONFLICT" });
  });
});
