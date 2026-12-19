/**
 * Solver benchmark: 30 employees × 84 slots (one week, 4 shifts/day × 3 skills).
 * Records engine, status, lexicographic score, independent validation, wall time and memory.
 * Usage: npm run bench   (writes docs/test-reports/bench.json)
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { HighsRunner } from "@/modules/scheduling/infra/highs-runner";
import { solveWeek } from "@/modules/scheduling/domain/solve";
import { validatePlan } from "@/modules/scheduling/domain/validate";
import type { Person, Slot } from "@/modules/scheduling/domain/types";

// deterministic PRNG so runs are comparable
let seed = 20261219;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;

const SKILLS = ["bar", "hall", "kitchen"];
const DAY = 1440;
const shiftsPerDay: [number, number, boolean][] = [
  [7 * 60, 11 * 60, false],
  [11 * 60, 15 * 60, false],
  [15 * 60, 19 * 60, false],
  [19 * 60, 23 * 60, true],
];

function instance() {
  const slots: Slot[] = [];
  for (let d = 0; d < 7; d++)
    for (const [a, b, night] of shiftsPerDay)
      for (const skill of SKILLS)
        slots.push({
          id: `s${slots.length}`,
          skill,
          a: d * DAY + a,
          b: d * DAY + b,
          pause: 0,
          hard: night || d === 6,
        });
  const people: Person[] = [];
  for (let i = 0; i < 30; i++) {
    const skills = SKILLS.filter(() => rnd() < 0.55);
    if (!skills.length) skills.push(SKILLS[i % 3]);
    const open: [number, number][] = [];
    for (let d = 0; d < 7; d++) if (rnd() < 0.8) open.push([d * DAY + 6 * 60, d * DAY + 24 * 60]);
    people.push({
      id: `p${i}`,
      skills,
      open,
      leave: rnd() < 0.1 ? [[2 * DAY, 3 * DAY]] : [],
      busy: [],
      used: 0,
      max: 40 * 60,
      target: (16 + Math.floor(rnd() * 16)) * 60,
      rest: 11 * 60,
      history: Math.floor(rnd() * 4),
      last: 0,
    });
  }
  return { people, slots };
}

const { people, slots } = instance();
const runner = new HighsRunner();
const mip = (lp: string, t: number) => runner.solve(lp, t);
const before = process.memoryUsage();
const t0 = performance.now();
const r = await solveWeek(people, slots, { mip, timeLimitSec: 30, forceEngine: "highs" });
const ms = Math.round(performance.now() - t0);
const after = process.memoryUsage();
const check = r.plan ? validatePlan(people, slots, r.plan) : undefined;
const violations = check?.violations ?? [];
const filled = r.plan ? Object.values(r.plan).filter(Boolean).length : 0;
const out = {
  instance: { employees: people.length, slots: slots.length, skills: SKILLS.length, seed: 20261219 },
  engine: r.engine,
  status: r.status,
  score: r.score,
  filled,
  gaps: slots.length - filled,
  violations: violations.length,
  validatorScore: check?.score,
  scoreMatches: JSON.stringify(check?.score) === JSON.stringify(r.score),
  wallMs: ms,
  rssMb: Math.round(after.rss / 1048576),
  heapDeltaMb: Math.round((after.heapUsed - before.heapUsed) / 1048576),
  node: process.version,
  at: new Date().toISOString(),
};
await runner.close();
const dir = path.join(process.cwd(), "docs/test-reports");
mkdirSync(dir, { recursive: true });
writeFileSync(path.join(dir, "bench.json"), JSON.stringify(out, null, 2) + "\n");
console.log(JSON.stringify(out, null, 2));
if (violations.length || !check) process.exit(1);
