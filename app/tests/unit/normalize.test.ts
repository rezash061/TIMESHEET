import { describe, expect, it } from "vitest";
import { normalize, expandShifts, type NormalizeInput } from "@/modules/scheduling/domain/normalize";
import { referenceSolve } from "@/modules/scheduling/domain/reference-solver";
import { reasonsInPlan } from "@/modules/scheduling/domain/eligibility";

const Z = "Asia/Tehran";
const first = "2026-12-19"; // Saturday
const tpl = (
  id: string,
  weekday: number,
  starts: number,
  ends: number,
  needs: { skill: string; qty: number }[],
  nextDay = false,
) => ({
  id,
  weekday,
  validFrom: "2026-01-01",
  validUntil: null,
  rev: 1,
  label: id,
  starts,
  ends,
  nextDay,
  breakMin: 0,
  needs,
});

describe("calendar expansion", () => {
  it("creates overnight shifts that end on the next local day", () => {
    const s = expandShifts({
      zone: Z,
      firstDay: first,
      templates: [tpl("thu", 5, 960, 60, [{ skill: "bar", qty: 1 }], true)],
      changes: [],
    });
    expect(s).toHaveLength(1);
    expect((s[0].end.getTime() - s[0].start.getTime()) / 60000).toBe(540);
    expect(s[0].day).toBe("2026-12-24");
  });
  it("closed day removes templates, extra without reopen is rejected", () => {
    const t = [tpl("fri", 6, 540, 900, [{ skill: "hall", qty: 1 }])];
    expect(
      expandShifts({
        zone: Z,
        firstDay: first,
        templates: t,
        changes: [{ id: "c", day: "2026-12-25", kind: "closed", detail: {} }],
      }),
    ).toHaveLength(0);
    expect(() =>
      expandShifts({
        zone: Z,
        firstDay: first,
        templates: t,
        changes: [
          { id: "c", day: "2026-12-25", kind: "closed", detail: {} },
          {
            id: "x",
            day: "2026-12-25",
            kind: "extra",
            detail: { label: "e", starts: 1080, ends: 1260, nextDay: false, breakMin: 0, needs: [] },
          },
        ],
      }),
    ).toThrow();
  });
  it("rejects a break that is not shorter than the shift", () => {
    expect(() =>
      expandShifts({
        zone: Z,
        firstDay: first,
        templates: [{ ...tpl("a", 0, 480, 540, []), breakMin: 60 }],
        changes: [],
      }),
    ).toThrow();
  });
});

/** PRD §3 / Tech spec §4.3 Friday example: extra hall slot 18–21 on Friday. */
function fridayInput(opts: { nimaLeave?: boolean } = {}): NormalizeInput {
  const period = (
    person: string,
    rules: NormalizeInput["periods"][number]["rules"],
    defaultOpen = false,
  ) => ({
    person,
    from: "2026-12-01",
    until: "2027-01-31",
    defaultOpen,
    confirmed: true,
    rules,
  });
  return {
    zone: Z,
    firstDay: first,
    hardNight: [1320, 360],
    templates: [tpl("fri-pm", 6, 900, 1260, [{ skill: "hall", qty: 1 }])],
    changes: [
      {
        id: "evt",
        day: "2026-12-25",
        kind: "extra",
        detail: {
          label: "رویداد",
          starts: 1080,
          ends: 1260,
          nextDay: false,
          breakMin: 0,
          needs: [{ skill: "hall", qty: 1 }],
        },
      },
    ],
    members: [
      { id: "1-sara", skills: ["hall"], max: 2640, target: 1800, rest: 0 },
      { id: "2-raha", skills: ["hall"], max: 2640, target: 1800, rest: 0 },
      { id: "3-nima", skills: ["hall"], max: 1080, target: 900, rest: 0 },
    ],
    periods: [
      period("1-sara", [], true),
      period("2-raha", [
        { weekday: 6, day: null, start: 0, end: 1200, kind: "allow", template: null, templateRev: null },
      ]),
      period("3-nima", [
        { weekday: 6, day: null, start: 1080, end: 1260, kind: "allow", template: null, templateRev: null },
      ]),
    ],
    leaves: opts.nimaLeave
      ? [{ person: "3-nima", start: new Date("2026-12-25T14:00:00Z"), end: new Date("2026-12-25T18:00:00Z") }]
      : [],
    external: [
      {
        person: "3-nima",
        start: new Date("2026-12-20T05:00:00Z"),
        end: new Date("2026-12-20T20:00:00Z"),
        netMin: 900,
      },
    ],
    history: [],
    locks: [{ key: "2026-12-25:t:fri-pm|hall|1", person: "1-sara" }],
  };
}

describe("Friday extra floor slot example", () => {
  it("places Nima (already 900 min, cap 1080) exactly at the cap; Sara busy and Raha unavailable", () => {
    const n = normalize(fridayInput());
    const extra = n.slots.find((s) => s.id.includes(":x:evt"))!;
    expect([extra.a, extra.b]).toEqual([9720, 9900]);
    const r = referenceSolve(n.people, n.slots);
    expect(r.plan![extra.id]).toBe("3-nima");
    const sara = n.people.find((p) => p.id === "1-sara")!;
    const raha = n.people.find((p) => p.id === "2-raha")!;
    expect(reasonsInPlan(sara, extra, n.slots, r.plan!)).toContain("busy/rest");
    expect(reasonsInPlan(raha, extra, n.slots, r.plan!)).toContain("availability");
  });
  it("leaves the slot empty when Nima's leave is approved", () => {
    const n = normalize(fridayInput({ nimaLeave: true }));
    const extra = n.slots.find((s) => s.id.includes(":x:evt"))!;
    const r = referenceSolve(n.people, n.slots);
    expect(r.plan![extra.id]).toBe(null);
    expect(r.score![0]).toBe(1);
  });
  it("unconfirmed or missing availability is never treated as open", () => {
    const i = fridayInput();
    i.periods = i.periods.map((p) => ({ ...p, confirmed: false }));
    const n = normalize(i);
    expect(n.people.every((p) => p.open.length === 0)).toBe(true);
  });
  it("marks Friday and night shifts as hard", () => {
    const n = normalize(fridayInput());
    expect(n.slots.every((s) => s.hard)).toBe(true);
  });
});
