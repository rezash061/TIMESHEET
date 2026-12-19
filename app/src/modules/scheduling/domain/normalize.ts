import { addDays, localToUtc, weekdayOf } from "@/shared/time/zone";
import { merge, type Span } from "@/shared/time/intervals";
import type { Person, Slot } from "./types";

export type NeedIn = { skill: string; qty: number };
export type ShiftPattern = {
  label: string;
  starts: number;
  ends: number;
  nextDay: boolean;
  breakMin: number;
  needs: NeedIn[];
};
export type TemplateIn = ShiftPattern & {
  id: string;
  weekday: number;
  validFrom: string;
  validUntil: string | null;
  rev: number;
};
export type ChangeIn =
  | { id: string; day: string; kind: "closed" | "reopen"; detail: Record<string, unknown> }
  | { id: string; day: string; kind: "extra"; detail: ShiftPattern }
  | { id: string; day: string; kind: "replace"; detail: { shifts: ShiftPattern[] } };
export type RuleIn = {
  weekday: number | null;
  day: string | null;
  start: number;
  end: number;
  kind: "allow" | "deny" | "prefer" | "avoid";
  template: string | null;
  templateRev: number | null;
};
export type PeriodIn = {
  person: string;
  from: string;
  until: string;
  defaultOpen: boolean;
  confirmed: boolean;
  rules: RuleIn[];
};
export type MemberIn = { id: string; skills: string[]; max: number; target: number; rest: number };
export type InstantSpan = { person: string; start: Date; end: Date };
export type ExternalBooking = InstantSpan & { netMin: number };
export type HistoryIn = { person: string; hard: number; lastAt: Date | null };
export type BaseAssign = { key: string; person: string | null };

export type NormalizeInput = {
  zone: string;
  firstDay: string;
  hardNight: [number, number];
  templates: TemplateIn[];
  changes: ChangeIn[];
  members: MemberIn[];
  periods: PeriodIn[];
  leaves: InstantSpan[];
  external: ExternalBooking[];
  history: HistoryIn[];
  base?: BaseAssign[];
  locks?: { key: string; person: string }[];
};

export type ShiftMeta = {
  origin: string;
  day: string;
  label: string;
  start: Date;
  end: Date;
  breakMin: number;
  template: string | null;
  extra: boolean;
};
export type SlotMeta = { key: string; origin: string; skill: string; ordinal: number };

export type NormalizeOutput = {
  anchor: Date;
  people: Person[];
  slots: Slot[];
  shifts: ShiftMeta[];
  slotMeta: Map<string, SlotMeta>;
  warnings: { person?: string; code: string; detail?: string }[];
};

export const slotKey = (origin: string, skill: string, ordinal: number) => `${origin}|${skill}|${ordinal}`;

function inRange(day: string, from: string, until: string | null) {
  return day >= from && (until === null || day < until);
}

/** Expand the week's shifts from templates and dated calendar changes. Throws on contradictory events. */
export function expandShifts(
  input: Pick<NormalizeInput, "zone" | "firstDay" | "templates" | "changes">,
): ShiftMeta[] & { needs?: never } {
  const out: (ShiftMeta & { needs: NeedIn[] })[] = [];
  for (let d = 0; d < 7; d++) {
    const day = addDays(input.firstDay, d);
    const wd = weekdayOf(day);
    const ch = input.changes.filter((c) => c.day === day);
    const closed = ch.some((c) => c.kind === "closed");
    const reopen = ch.some((c) => c.kind === "reopen");
    const replace = ch.filter((c) => c.kind === "replace");
    const extras = ch.filter((c) => c.kind === "extra");
    if (replace.length > 1) throw new RangeError(`contradictory replace events on ${day}`);
    if (closed && !reopen && (extras.length || replace.length))
      throw new RangeError(`closed day ${day} has extra/replace without reopen`);
    if (closed && !reopen) continue;
    const push = (p: ShiftPattern, origin: string, template: string | null, extra: boolean) => {
      const endMin = p.ends + (p.nextDay ? 1440 : 0);
      if (endMin <= p.starts) throw new RangeError(`non-positive shift on ${day}`);
      const start = localToUtc(day, p.starts, input.zone);
      const end = localToUtc(day, endMin, input.zone);
      const real = (end.getTime() - start.getTime()) / 60000;
      if (p.breakMin >= real) throw new RangeError(`break not shorter than shift on ${day}`);
      out.push({
        origin,
        day,
        label: p.label,
        start,
        end,
        breakMin: p.breakMin,
        template,
        extra,
        needs: p.needs,
      });
    };
    if (replace.length) {
      const r = replace[0] as Extract<ChangeIn, { kind: "replace" }>;
      r.detail.shifts.forEach((p, i) => push(p, `${day}:r:${r.id}:${i}`, null, false));
    } else {
      for (const t of input.templates)
        if (t.weekday === wd && inRange(day, t.validFrom, t.validUntil))
          push(t, `${day}:t:${t.id}`, t.id, false);
    }
    for (const e of extras)
      push((e as Extract<ChangeIn, { kind: "extra" }>).detail, `${day}:x:${e.id}`, null, true);
  }
  return out as ShiftMeta[] & { needs?: never };
}

/** Positive overlap of [a,b) (instants) with local night windows [night0, night1) (wrapping midnight). */
function touchesNight(start: Date, end: Date, day: string, zone: string, night: [number, number]) {
  for (let k = -1; k <= 1; k++) {
    const d = addDays(day, k);
    const n0 = localToUtc(d, night[0], zone).getTime();
    const n1 = localToUtc(d, night[1] + (night[1] <= night[0] ? 1440 : 0), zone).getTime();
    if (start.getTime() < n1 && n0 < end.getTime()) return true;
  }
  return false;
}

/** Normalize the week into solver input (spec §4.1). Pure; all reads happen in the repository. */
export function normalize(input: NormalizeInput): NormalizeOutput {
  const anchor = localToUtc(input.firstDay, 0, input.zone);
  const rel = (t: Date) => Math.round((t.getTime() - anchor.getTime()) / 60000);
  const warnings: NormalizeOutput["warnings"] = [];
  const shifts = expandShifts(input) as unknown as (ShiftMeta & { needs: NeedIn[] })[];
  const tmplRev = new Map(input.templates.map((t) => [t.id, t.rev]));

  const slots: Slot[] = [];
  const slotMeta = new Map<string, SlotMeta>();
  const base = new Map((input.base ?? []).map((b) => [b.key, b.person]));
  const locks = new Map((input.locks ?? []).map((l) => [l.key, l.person]));
  for (const sh of shifts) {
    const hard =
      weekdayOf(sh.day) === 6 || touchesNight(sh.start, sh.end, sh.day, input.zone, input.hardNight);
    for (const n of sh.needs)
      for (let ord = 1; ord <= n.qty; ord++) {
        const key = slotKey(sh.origin, n.skill, ord);
        const s: Slot = {
          id: key,
          skill: n.skill,
          a: rel(sh.start),
          b: rel(sh.end),
          pause: sh.breakMin,
          hard,
        };
        if (base.has(key)) {
          const old = base.get(key);
          if (old) s.old = old;
        }
        const lk = locks.get(key);
        if (lk) s.lock = lk;
        slots.push(s);
        slotMeta.set(key, { key, origin: sh.origin, skill: n.skill, ordinal: ord });
      }
  }

  // availability, preference
  const days = Array.from({ length: 9 }, (_, i) => addDays(input.firstDay, i - 1));
  const people: Person[] = [];
  const histRank = [...input.history]
    .filter((h) => h.lastAt)
    .sort((a, b) => a.lastAt!.getTime() - b.lastAt!.getTime() || a.person.localeCompare(b.person, "en"));
  const lastRank = new Map(histRank.map((h, i) => [h.person, i + 1]));
  const prefer = new Map<string, Span[]>();
  const avoid = new Map<string, Span[]>();

  for (const m of input.members) {
    const periods = input.periods.filter((p) => p.person === m.id && p.confirmed);
    const open: Span[] = [];
    const pref: Span[] = [];
    const avd: Span[] = [];
    for (const day of days) {
      const period = periods.find((p) => inRange(day, p.from, p.until));
      if (!period) continue; // unknown/expired = closed (never treated as available)
      const wd = weekdayOf(day);
      let mins: boolean[] = new Array(1440).fill(period.defaultOpen);
      const valid = (r: RuleIn) => {
        if (r.template && tmplRev.get(r.template) !== r.templateRev) {
          warnings.push({ person: m.id, code: "TEMPLATE_RECONFIRM", detail: r.template });
          return false;
        }
        return true;
      };
      const apply = (rules: RuleIn[]) => {
        const next = [...mins];
        const set = new Map<number, string>();
        for (const r of rules) {
          if (r.kind !== "allow" && r.kind !== "deny") continue;
          if (!valid(r)) {
            // a stale named-shift allow cannot open time; a stale deny still closes it (fail closed)
            if (r.kind === "allow") continue;
          }
          for (let t = r.start; t < r.end; t++) {
            const prev = set.get(t);
            if (prev && prev !== r.kind)
              throw new RangeError(`contradictory availability rules for ${m.id} on ${day}`);
            set.set(t, r.kind);
            next[t] = r.kind === "allow";
          }
        }
        mins = next;
      };
      apply(period.rules.filter((r) => r.weekday === wd && r.day === null));
      apply(period.rules.filter((r) => r.day === day));
      const dayStart = localToUtc(day, 0, input.zone);
      const toRel = (minute: number) => rel(new Date(dayStart.getTime() + minute * 60000));
      let runStart = -1;
      for (let t = 0; t <= 1440; t++) {
        const on = t < 1440 && mins[t];
        if (on && runStart < 0) runStart = t;
        if (!on && runStart >= 0) {
          open.push([toRel(runStart), toRel(t)]);
          runStart = -1;
        }
      }
      for (const r of period.rules) {
        if (
          (r.kind === "prefer" || r.kind === "avoid") &&
          (r.day === day || (r.day === null && r.weekday === wd))
        )
          (r.kind === "prefer" ? pref : avd).push([toRel(r.start), toRel(r.end)]);
      }
    }
    prefer.set(m.id, merge(pref));
    avoid.set(m.id, merge(avd));
    const leave = input.leaves
      .filter((l) => l.person === m.id)
      .map((l) => [rel(l.start), rel(l.end)] as Span);
    const ext = input.external.filter((e) => e.person === m.id);
    const weekEnd = rel(localToUtc(addDays(input.firstDay, 7), 0, input.zone));
    const h = input.history.find((x) => x.person === m.id);
    people.push({
      id: m.id,
      skills: m.skills,
      open: merge(open),
      leave,
      busy: ext.map((e) => [rel(e.start), rel(e.end)] as Span),
      used: ext.filter((e) => rel(e.start) >= 0 && rel(e.start) < weekEnd).reduce((n, e) => n + e.netMin, 0),
      max: m.max,
      target: m.target,
      rest: m.rest,
      history: h?.hard ?? 0,
      last: lastRank.get(m.id) ?? 0,
    });
  }

  // preference cost: 2 on any avoid overlap, 0 when fully inside prefer, otherwise 1
  for (const s of slots) {
    const cost: Record<string, number> = {};
    for (const p of people) {
      const av = avoid.get(p.id)!.some(([x, y]) => s.a < y && x < s.b);
      const pr = prefer.get(p.id)!.some(([x, y]) => x <= s.a && y >= s.b);
      cost[p.id] = av ? 2 : pr ? 0 : 1;
    }
    s.cost = cost;
  }
  return { anchor, people, slots, shifts, slotMeta, warnings };
}
