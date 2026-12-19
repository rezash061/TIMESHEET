import { z } from "zod";
import { one, pool, q, tx } from "@/shared/server/db";
import { AppError, conflict, domain, notFound } from "@/shared/server/errors";
import { audit, notify } from "@/shared/server/audit";
import type { Scope } from "@/shared/server/authorize";
import { addDays, diffDays, todayIn, weekStartOf } from "@/shared/time/zone";
import { bumpInputRev } from "@/modules/scheduling/infra/repository";
import { WEEKDAYS, faDigits } from "@/shared/time/persian";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
export const RuleBody = z
  .object({
    weekday: z.number().int().min(0).max(6).nullable().default(null),
    day: date.nullable().default(null),
    start: z.number().int().min(0).max(1439).default(0),
    end: z.number().int().min(1).max(2880).default(1440),
    kind: z.enum(["allow", "deny", "prefer", "avoid"]),
    template: z.string().uuid().nullable().default(null),
  })
  .refine((r) => (r.weekday === null) !== (r.day === null), "دقیقاً یکی از روز هفته یا تاریخ لازم است")
  .refine((r) => r.end > r.start, "پایان باید بعد از شروع باشد");

export const PeriodBody = z.object({
  from: date,
  until: date,
  defaultOpen: z.boolean(),
  label: z.string().max(60).default(""),
  confirm: z.boolean().default(false),
  rules: z.array(RuleBody).max(200),
});

type Row = {
  weekday: number | null;
  day: string | null;
  start: number;
  end: number;
  kind: string;
  template: string | null;
  templateRev: number | null;
};

async function expandRules(
  c: Parameters<typeof q>[0],
  scope: Scope,
  rules: z.infer<typeof RuleBody>[],
): Promise<Row[]> {
  const out: Row[] = [];
  for (const r of rules) {
    let { start, end } = r;
    let rev: number | null = null;
    if (r.template) {
      const t = await one<{ s: number; e: number; next_day: boolean; rev: number }>(
        c,
        `SELECT (extract(epoch from starts)/60)::int AS s,(extract(epoch from ends)/60)::int AS e,next_day,rev FROM templates WHERE org=$1 AND branch=$2 AND id=$3 AND NOT archived`,
        [scope.org, scope.branch, r.template],
      );
      if (!t) throw notFound("شیفت نام‌دار");
      start = t.s;
      end = t.e + (t.next_day ? 1440 : 0);
      rev = t.rev;
    }
    // a rule crossing midnight is stored as two rows
    if (end > 1440) {
      out.push({
        weekday: r.weekday,
        day: r.day,
        start,
        end: 1440,
        kind: r.kind,
        template: r.template,
        templateRev: rev,
      });
      out.push({
        weekday: r.weekday === null ? null : (r.weekday + 1) % 7,
        day: r.day === null ? null : addDays(r.day, 1),
        start: 0,
        end: end - 1440,
        kind: r.kind,
        template: r.template,
        templateRev: rev,
      });
    } else
      out.push({
        weekday: r.weekday,
        day: r.day,
        start,
        end,
        kind: r.kind,
        template: r.template,
        templateRev: rev,
      });
  }
  // same-level contradictions: allow vs deny (or prefer vs avoid) overlapping on the same weekday/date
  const opposite: Record<string, string> = { allow: "deny", deny: "allow", prefer: "avoid", avoid: "prefer" };
  for (let i = 0; i < out.length; i++)
    for (let j = i + 1; j < out.length; j++) {
      const a = out[i],
        b = out[j];
      if (a.weekday !== b.weekday || a.day !== b.day || opposite[a.kind] !== b.kind) continue;
      if (a.start < b.end && b.start < a.end) {
        const where = a.day ?? WEEKDAYS[a.weekday!];
        throw domain(
          `قاعدهٔ متناقض در ${where} از ${faDigits(Math.max(a.start, b.start) / 60)} تا ${faDigits(Math.min(a.end, b.end) / 60)}`,
          {
            weekday: a.weekday,
            day: a.day,
            start: Math.max(a.start, b.start),
            end: Math.min(a.end, b.end),
          },
        );
      }
    }
  return out;
}

export async function listMyPeriods(scope: Scope) {
  return q(
    pool(),
    `SELECT a.id,lower(a.valid)::text AS "from",upper(a.valid)::text AS "until",a.default_open AS "defaultOpen",a.confirmed,a.confirmed_at AS "confirmedAt",a.label,a.rev,
            (upper(a.valid)<=current_date) AS expired,
            coalesce((SELECT json_agg(json_build_object('id',r.id,'weekday',r.weekday,'day',r.day::text,'start',r.start_min,'end',r.end_min,'kind',r.kind,'template',r.template,
                       'stale', r.template IS NOT NULL AND r.template_rev IS DISTINCT FROM (SELECT t.rev FROM templates t WHERE t.org=r.org AND t.branch=r.branch AND t.id=r.template))
                       ORDER BY r.day NULLS FIRST,r.weekday,r.start_min)
               FROM rules r WHERE r.org=a.org AND r.branch=a.branch AND r.period=a.id),'[]') AS rules
       FROM availability a WHERE a.org=$1 AND a.branch=$2 AND a.person=$3 ORDER BY lower(a.valid) DESC`,
    [scope.org, scope.branch, scope.member],
  );
}

async function writePeriod(scope: Scope, body: z.infer<typeof PeriodBody>, id?: string, ifMatch?: number) {
  if (body.until <= body.from) throw domain("پایان اعتبار باید بعد از شروع باشد", { field: "until" });
  if (diffDays(body.until, body.from) > 190) throw domain("طول دوره حداکثر شش ماه است", { field: "until" });
  return tx(async (c) => {
    const rows = await expandRules(c, scope, body.rules);
    let pid = id;
    if (id) {
      const cur = await one<{ rev: number }>(
        c,
        `SELECT rev FROM availability WHERE org=$1 AND branch=$2 AND id=$3 AND person=$4 FOR UPDATE`,
        [scope.org, scope.branch, id, scope.member],
      );
      if (!cur) throw notFound("دوره");
      if (ifMatch !== undefined && ifMatch !== cur.rev)
        throw new AppError("STALE_REVISION", "دوره تغییر کرده است", { rev: cur.rev });
      await q(c, `DELETE FROM rules WHERE org=$1 AND branch=$2 AND period=$3`, [scope.org, scope.branch, id]);
      await q(
        c,
        `UPDATE availability SET valid=daterange($4::date,$5::date),default_open=$6,label=$7,confirmed=$8,confirmed_at=CASE WHEN $8 THEN now() END,rev=rev+1
          WHERE org=$1 AND branch=$2 AND id=$3`,
        [scope.org, scope.branch, id, body.from, body.until, body.defaultOpen, body.label, body.confirm],
      );
    } else {
      const r = await one<{ id: string }>(
        c,
        `INSERT INTO availability(org,branch,valid,default_open,confirmed,confirmed_at,label,person) VALUES($1,$2,daterange($3::date,$4::date),$5,$6,CASE WHEN $6 THEN now() END,$7,$8) RETURNING id`,
        [
          scope.org,
          scope.branch,
          body.from,
          body.until,
          body.defaultOpen,
          body.confirm,
          body.label,
          scope.member,
        ],
      );
      pid = r!.id;
    }
    for (const r of rows)
      await q(
        c,
        `INSERT INTO rules(org,branch,weekday,day,start_min,end_min,kind,template_rev,period,template) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
        [scope.org, scope.branch, r.weekday, r.day, r.start, r.end, r.kind, r.templateRev, pid, r.template],
      );
    await bumpInputRev(c, scope);
    await audit(c, scope, scope.member, id ? "availability.updated" : "availability.created", pid!, {
      confirmed: body.confirm,
    });
    const rev = await one<{ rev: number }>(c, `SELECT rev FROM availability WHERE org=$1 AND id=$2`, [
      scope.org,
      pid,
    ]);
    return { id: pid!, rev: rev!.rev, confirmed: body.confirm };
  }).catch((e) => {
    if ((e as { code?: string }).code === "23P01")
      throw conflict("این دوره با دورهٔ تأییدشدهٔ دیگری هم‌پوشانی دارد", { field: "from" });
    throw e;
  });
}

export const createPeriod = (s: Scope, b: z.infer<typeof PeriodBody>) => writePeriod(s, b);
export const updatePeriod = (s: Scope, id: string, b: z.infer<typeof PeriodBody>, m?: number) =>
  writePeriod(s, b, id, m);

export async function deletePeriod(scope: Scope, id: string) {
  return tx(async (c) => {
    await q(c, `DELETE FROM rules WHERE org=$1 AND branch=$2 AND period=$3`, [scope.org, scope.branch, id]);
    const r = await q(
      c,
      `DELETE FROM availability WHERE org=$1 AND branch=$2 AND id=$3 AND person=$4 RETURNING id`,
      [scope.org, scope.branch, id, scope.member],
    );
    if (!r.length) throw notFound("دوره");
    await bumpInputRev(c, scope);
    return { id };
  });
}

/** Manager view of a member's periods (read-only). */
export async function memberPeriods(scope: Scope, member: string) {
  return listMyPeriods({ ...scope, member });
}

/** Members whose confirmed availability does not cover the next schedulable week. */
export async function needsReminder(scope: Scope) {
  const next = addDays(weekStartOf(todayIn(scope.zone), scope.policy.weekStart), 7);
  return q<{ id: string; name: string; until: string | null }>(
    pool(),
    `SELECT m.id,a.display_name AS name,(SELECT max(upper(v.valid))::text FROM availability v WHERE v.org=m.org AND v.branch=m.branch AND v.person=m.id AND v.confirmed) AS until
       FROM members m JOIN accounts a ON a.id=m.account
      WHERE m.org=$1 AND m.branch=$2 AND m.active
        AND EXISTS(SELECT 1 FROM qualifications qf WHERE qf.org=m.org AND qf.branch=m.branch AND qf.person=m.id)
        AND NOT EXISTS(SELECT 1 FROM availability v WHERE v.org=m.org AND v.branch=m.branch AND v.person=m.id AND v.confirmed AND v.valid @> daterange($3::date,$4::date))
      ORDER BY a.display_name`,
    [scope.org, scope.branch, next, addDays(next, 7)],
  );
}

export async function sendReminders(scope: Scope, members: string[]) {
  return tx(async (c) => {
    const ok = await q<{ id: string }>(
      c,
      `SELECT id FROM members WHERE org=$1 AND branch=$2 AND active AND id=ANY($3::uuid[])`,
      [scope.org, scope.branch, members],
    );
    if (!ok.length) throw domain("حداقل یک عضو لازم است");
    for (const m of ok)
      await notify(
        c,
        scope,
        m.id,
        "availability.reminder",
        { title: "یادآوری ثبت امکان حضور", text: "لطفاً امکان حضور هفته‌های آینده را تأیید کنید" },
        "/me/availability",
      );
    await audit(c, scope, scope.member, "availability.reminded", scope.branch, { count: ok.length });
    return { sent: ok.length };
  });
}
