import { z } from "zod";
import { one, pool, q, tx } from "@/shared/server/db";
import { AppError, conflict, domain, notFound } from "@/shared/server/errors";
import { audit } from "@/shared/server/audit";
import { ALL_PERMISSIONS, type Scope } from "@/shared/server/authorize";
import { addDays, hhmmToMin, minToHhmm } from "@/shared/time/zone";
import { bumpInputRev } from "@/modules/scheduling/infra/repository";
import { expandShifts } from "@/modules/scheduling/domain/normalize";

export async function listTeam(scope: Scope) {
  return q(
    pool(),
    `SELECT m.id,m.role,m.permissions,m.active,m.target_min AS "targetMin",m.max_min AS "maxMin",m.rest_min AS "restMin",m.rev,
            a.display_name AS name, a.email,
            coalesce(json_agg(json_build_object('id',sk.id,'name',sk.name) ORDER BY sk.name) FILTER (WHERE sk.id IS NOT NULL),'[]') AS skills,
            (SELECT max(upper(av.valid))::text FROM availability av WHERE av.org=m.org AND av.branch=m.branch AND av.person=m.id AND av.confirmed) AS "availableUntil"
       FROM members m JOIN accounts a ON a.id=m.account
       LEFT JOIN qualifications qf ON qf.org=m.org AND qf.branch=m.branch AND qf.person=m.id
       LEFT JOIN skills sk ON sk.org=qf.org AND sk.branch=qf.branch AND sk.id=qf.skill
      WHERE m.org=$1 AND m.branch=$2 GROUP BY m.org,m.id,a.display_name,a.email ORDER BY m.active DESC, a.display_name`,
    [scope.org, scope.branch],
  );
}

export const MemberPatch = z
  .object({
    skills: z.array(z.string().uuid()).max(20),
    targetMin: z.number().int().min(0).max(10080),
    maxMin: z.number().int().min(0).max(10080),
    restMin: z.number().int().min(0).max(1440),
    permissions: z.array(z.enum(ALL_PERMISSIONS as [string, ...string[]])),
    active: z.boolean(),
  })
  .refine((m) => m.targetMin <= m.maxMin, { message: "هدف نباید از سقف بیشتر باشد", path: ["targetMin"] });

export async function patchMember(
  scope: Scope,
  id: string,
  body: z.infer<typeof MemberPatch>,
  ifMatch?: number,
) {
  return tx(async (c) => {
    const m = await one<{ rev: number; role: string; active: boolean }>(
      c,
      `SELECT rev,role,active FROM members WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [scope.org, scope.branch, id],
    );
    if (!m) throw notFound("عضو");
    if (ifMatch !== undefined && ifMatch !== m.rev)
      throw new AppError("STALE_REVISION", "پروندهٔ عضو تغییر کرده است", { rev: m.rev });
    if (id === scope.member && !body.active) throw domain("نمی‌توانید عضویت خودتان را غیرفعال کنید");
    const sk = await q(c, `SELECT id FROM skills WHERE org=$1 AND branch=$2 AND id=ANY($3::uuid[])`, [
      scope.org,
      scope.branch,
      body.skills,
    ]);
    if (sk.length !== new Set(body.skills).size) throw notFound("مهارت");
    let futureShifts = 0;
    if (m.active && !body.active) {
      const f = await one<{ n: number }>(
        c,
        `SELECT count(*)::int AS n FROM bookings WHERE org=$1 AND branch=$2 AND person=$3 AND lower(span)>now()`,
        [scope.org, scope.branch, id],
      );
      futureShifts = f!.n;
      if (futureShifts)
        throw domain("این عضو شیفت آینده دارد؛ ابتدا مرخصی یا جایگزینی را ثبت کنید", { futureShifts });
    }
    await q(
      c,
      `DELETE FROM qualifications WHERE org=$1 AND branch=$2 AND person=$3 AND NOT (skill = ANY($4::uuid[]))`,
      [scope.org, scope.branch, id, body.skills],
    );
    for (const s of body.skills)
      await q(
        c,
        `INSERT INTO qualifications(org,branch,person,skill) VALUES($1,$2,$3,$4) ON CONFLICT DO NOTHING`,
        [scope.org, scope.branch, id, s],
      );
    const r = await one<{ rev: number }>(
      c,
      `UPDATE members SET target_min=$4,max_min=$5,rest_min=$6,permissions=$7,active=$8,rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 RETURNING rev`,
      [
        scope.org,
        scope.branch,
        id,
        body.targetMin,
        body.maxMin,
        body.restMin,
        m.role === "manager" ? ALL_PERMISSIONS : body.permissions,
        body.active,
      ],
    );
    await bumpInputRev(c, scope);
    await audit(c, scope, scope.member, "member.updated", id, { ...body });
    return { id, rev: r!.rev };
  });
}

export async function listSkills(scope: Scope) {
  return q(
    pool(),
    `SELECT s.id,s.name,(SELECT count(*)::int FROM qualifications qf JOIN members m ON m.org=qf.org AND m.branch=qf.branch AND m.id=qf.person AND m.active
                          WHERE qf.org=s.org AND qf.branch=s.branch AND qf.skill=s.id) AS members
       FROM skills s WHERE s.org=$1 AND s.branch=$2 ORDER BY s.name`,
    [scope.org, scope.branch],
  );
}

export async function createSkill(scope: Scope, name: string) {
  return tx(async (c) => {
    const ex = await one<{ id: string }>(c, `SELECT id FROM skills WHERE org=$1 AND branch=$2 AND name=$3`, [
      scope.org,
      scope.branch,
      name,
    ]);
    if (ex) throw conflict("این مهارت وجود دارد", { id: ex.id });
    const r = await one<{ id: string }>(
      c,
      `INSERT INTO skills(org,branch,name) VALUES($1,$2,$3) RETURNING id`,
      [scope.org, scope.branch, name],
    );
    await audit(c, scope, scope.member, "skill.created", r!.id, { name });
    return { id: r!.id, name };
  });
}

const hhmm = z.string().regex(/^\d{1,2}:\d{2}$/);
export const TemplateBody = z.object({
  weekday: z.number().int().min(0).max(6),
  validFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  validUntil: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable(),
  label: z.string().trim().min(1).max(40),
  starts: hhmm,
  ends: hhmm,
  nextDay: z.boolean(),
  breakMin: z.number().int().min(0).max(600),
  needs: z
    .array(z.object({ skill: z.string().uuid(), qty: z.number().int().min(1).max(50) }))
    .min(1)
    .max(10),
});

function checkTemplate(b: z.infer<typeof TemplateBody>) {
  const s = hhmmToMin(b.starts),
    e = hhmmToMin(b.ends) + (b.nextDay ? 1440 : 0);
  if (e <= s)
    throw domain(
      b.nextDay
        ? "طول شیفت نامعتبر است"
        : "پایان قبل از شروع است؛ اگر شیفت از نیمه‌شب می‌گذرد «روز بعد» را انتخاب کنید",
      { field: "ends" },
    );
  if (b.breakMin >= e - s) throw domain("استراحت باید کوتاه‌تر از شیفت باشد", { field: "breakMin" });
  if (b.validUntil && b.validUntil <= b.validFrom)
    throw domain("پایان اعتبار باید بعد از شروع باشد", { field: "validUntil" });
  if (new Set(b.needs.map((n) => n.skill)).size !== b.needs.length)
    throw domain("هر مهارت فقط یک بار", { field: "needs" });
}

export async function listTemplates(scope: Scope) {
  return q(
    pool(),
    `SELECT t.id,t.weekday,lower(t.valid)::text AS "validFrom",upper(t.valid)::text AS "validUntil",t.label,
            to_char(t.starts,'HH24:MI') AS starts,to_char(t.ends,'HH24:MI') AS ends,t.next_day AS "nextDay",t.break_min AS "breakMin",t.rev,
            coalesce(json_agg(json_build_object('skill',n.skill,'qty',n.qty,'name',sk.name) ORDER BY sk.name) FILTER (WHERE n.id IS NOT NULL),'[]') AS needs
       FROM templates t LEFT JOIN needs n ON n.org=t.org AND n.branch=t.branch AND n.template=t.id
       LEFT JOIN skills sk ON sk.org=n.org AND sk.branch=n.branch AND sk.id=n.skill
      WHERE t.org=$1 AND t.branch=$2 AND NOT t.archived GROUP BY t.org,t.id ORDER BY t.weekday,t.starts`,
    [scope.org, scope.branch],
  );
}

async function writeNeeds(
  c: Parameters<typeof q>[0],
  scope: Scope,
  template: string,
  needs: { skill: string; qty: number }[],
) {
  await q(c, `DELETE FROM needs WHERE org=$1 AND branch=$2 AND template=$3`, [
    scope.org,
    scope.branch,
    template,
  ]);
  for (const n of needs)
    await q(c, `INSERT INTO needs(org,branch,template,skill,qty) VALUES($1,$2,$3,$4,$5)`, [
      scope.org,
      scope.branch,
      template,
      n.skill,
      n.qty,
    ]);
}

export async function createTemplate(scope: Scope, b: z.infer<typeof TemplateBody>) {
  checkTemplate(b);
  return tx(async (c) => {
    const r = await one<{ id: string }>(
      c,
      `INSERT INTO templates(org,branch,weekday,valid,label,starts,ends,next_day,break_min) VALUES($1,$2,$3,daterange($4::date,$5::date),$6,$7,$8,$9,$10) RETURNING id`,
      [
        scope.org,
        scope.branch,
        b.weekday,
        b.validFrom,
        b.validUntil,
        b.label,
        b.starts,
        b.ends,
        b.nextDay,
        b.breakMin,
      ],
    );
    await writeNeeds(c, scope, r!.id, b.needs);
    await bumpInputRev(c, scope);
    await audit(c, scope, scope.member, "template.created", r!.id, b);
    return { id: r!.id, rev: 1 };
  });
}

export async function updateTemplate(
  scope: Scope,
  id: string,
  b: z.infer<typeof TemplateBody>,
  ifMatch?: number,
) {
  checkTemplate(b);
  return tx(async (c) => {
    const t = await one<{ rev: number }>(
      c,
      `SELECT rev FROM templates WHERE org=$1 AND branch=$2 AND id=$3 AND NOT archived FOR UPDATE`,
      [scope.org, scope.branch, id],
    );
    if (!t) throw notFound("الگو");
    if (ifMatch !== undefined && ifMatch !== t.rev)
      throw new AppError("STALE_REVISION", "الگو تغییر کرده است", { rev: t.rev });
    const r = await one<{ rev: number }>(
      c,
      `UPDATE templates SET weekday=$4,valid=daterange($5::date,$6::date),label=$7,starts=$8,ends=$9,next_day=$10,break_min=$11,rev=rev+1
        WHERE org=$1 AND branch=$2 AND id=$3 RETURNING rev`,
      [
        scope.org,
        scope.branch,
        id,
        b.weekday,
        b.validFrom,
        b.validUntil,
        b.label,
        b.starts,
        b.ends,
        b.nextDay,
        b.breakMin,
      ],
    );
    await writeNeeds(c, scope, id, b.needs);
    await bumpInputRev(c, scope);
    // published schedules are never rewritten automatically; report affected future shifts
    const affected = await q(
      c,
      `SELECT sh.local_day::text AS day, sc.state FROM shifts sh JOIN schedules sc ON sc.org=sh.org AND sc.branch=sh.branch AND sc.id=sh.schedule
        WHERE sh.org=$1 AND sh.branch=$2 AND sh.template=$3 AND sc.state IN ('published','draft') AND lower(sh.span)>now() ORDER BY 1`,
      [scope.org, scope.branch, id],
    );
    await audit(c, scope, scope.member, "template.updated", id, b);
    return { id, rev: r!.rev, affected };
  });
}

export async function archiveTemplate(scope: Scope, id: string) {
  return tx(async (c) => {
    const r = await q(
      c,
      `UPDATE templates SET archived=true, rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 RETURNING id`,
      [scope.org, scope.branch, id],
    );
    if (!r.length) throw notFound("الگو");
    await bumpInputRev(c, scope);
    await audit(c, scope, scope.member, "template.archived", id, {});
    return { id };
  });
}

const Pattern = z.object({
  label: z.string().trim().min(1).max(40),
  starts: hhmm,
  ends: hhmm,
  nextDay: z.boolean(),
  breakMin: z.number().int().min(0).max(600),
  needs: z
    .array(z.object({ skill: z.string().uuid(), qty: z.number().int().min(1).max(50) }))
    .min(1)
    .max(10),
});
export const ExceptionBody = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("closed"),
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    note: z.string().max(200).optional(),
  }),
  z.object({
    kind: z.literal("reopen"),
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    note: z.string().max(200).optional(),
  }),
  z.object({
    kind: z.literal("extra"),
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    pattern: Pattern,
    note: z.string().max(200).optional(),
  }),
  z.object({
    kind: z.literal("replace"),
    day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    patterns: z.array(Pattern).max(6),
    note: z.string().max(200).optional(),
  }),
]);

const toPattern = (p: z.infer<typeof Pattern>) => ({
  label: p.label,
  starts: hhmmToMin(p.starts),
  ends: hhmmToMin(p.ends),
  nextDay: p.nextDay,
  breakMin: p.breakMin,
  needs: p.needs,
});

export async function createException(scope: Scope, b: z.infer<typeof ExceptionBody>) {
  return tx(async (c) => {
    await one(c, `SELECT 1 FROM branches WHERE org=$1 AND id=$2 FOR UPDATE`, [scope.org, scope.branch]);
    const detail =
      b.kind === "extra"
        ? toPattern(b.pattern)
        : b.kind === "replace"
          ? { shifts: b.patterns.map(toPattern) }
          : {};
    // validate the whole day with the new event included: contradictory events are rejected
    const existing = await q<{ id: string; day: string; kind: string; detail: unknown }>(
      c,
      `SELECT id,day::text AS day,kind,detail FROM calendar_changes WHERE org=$1 AND branch=$2 AND day=$3`,
      [scope.org, scope.branch, b.day],
    );
    if (b.kind === "closed" && existing.some((e) => e.kind === "closed"))
      throw conflict("این روز قبلاً تعطیل شده است");
    try {
      expandShifts({
        zone: scope.zone,
        firstDay: b.day,
        templates: [],
        changes: [...existing, { id: "new", day: b.day, kind: b.kind, detail }] as never,
      });
    } catch (e) {
      throw domain(
        b.kind === "extra" || b.kind === "replace"
          ? "برای افزودن شیفت در روز تعطیل، ابتدا بازگشایی را ثبت کنید"
          : "رویداد با رویدادهای همان روز متناقض است",
        { message: (e as Error).message },
      );
    }
    const r = await one<{ id: string }>(
      c,
      `INSERT INTO calendar_changes(org,branch,day,kind,detail,note) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
      [scope.org, scope.branch, b.day, b.kind, JSON.stringify(detail), b.note ?? null],
    );
    await bumpInputRev(c, scope);
    await audit(c, scope, scope.member, "calendar.change", r!.id, { day: b.day, kind: b.kind });
    return { id: r!.id };
  });
}

export async function listExceptions(scope: Scope, from: string, until: string) {
  const rows = await q<{
    id: string;
    day: string;
    kind: string;
    detail: { starts?: number; ends?: number; label?: string };
    note: string | null;
  }>(
    pool(),
    `SELECT id,day::text AS day,kind,detail,note FROM calendar_changes WHERE org=$1 AND branch=$2 AND day>=$3 AND day<$4 ORDER BY day,created_at`,
    [scope.org, scope.branch, from, until ?? addDays(from, 31)],
  );
  return rows.map((r) => ({
    ...r,
    startsText: r.detail.starts !== undefined ? minToHhmm(r.detail.starts) : null,
    endsText: r.detail.ends !== undefined ? minToHhmm(r.detail.ends) : null,
  }));
}

export async function deleteException(scope: Scope, id: string) {
  return tx(async (c) => {
    const r = await q(c, `DELETE FROM calendar_changes WHERE org=$1 AND branch=$2 AND id=$3 RETURNING id`, [
      scope.org,
      scope.branch,
      id,
    ]);
    if (!r.length) throw notFound("استثنا");
    await bumpInputRev(c, scope);
    await audit(c, scope, scope.member, "calendar.change.deleted", id, {});
    return { id };
  });
}
