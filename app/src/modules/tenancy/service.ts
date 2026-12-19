import { z } from "zod";
import { one, pool, q, tx } from "@/shared/server/db";
import { AppError, conflict, domain, notFound } from "@/shared/server/errors";
import { audit, notify } from "@/shared/server/audit";
import { DEFAULT_POLICY, type Scope, ALL_PERMISSIONS } from "@/shared/server/authorize";
import { randomToken, sha256 } from "@/shared/server/crypto";
import type { Session } from "@/shared/server/session";
import { isValidZone } from "@/shared/time/zone";
import { bumpInputRev } from "@/modules/scheduling/infra/repository";

export const WindowSchema = z
  .object({
    weekday: z.number().int().min(0).max(6),
    start: z.number().int().min(0).max(1439),
    end: z.number().int().min(1).max(2880),
  })
  .refine((w) => w.end > w.start, "پایان باید بعد از شروع باشد");

export const PolicySchema = z
  .object({
    weekStart: z.number().int().min(0).max(6),
    cutoffMin: z.number().int().min(0).max(720),
    defaultRestMin: z.number().int().min(0).max(1440),
    offerTtlMin: z.number().int().min(5).max(10080),
    stepUp: z.object({ clock: z.boolean(), refund: z.boolean() }),
    hardNight: z.tuple([z.number().int().min(0).max(1439), z.number().int().min(0).max(1439)]),
  })
  .partial();

export const OrgCreate = z.object({
  name: z.string().trim().min(2).max(80),
  branch: z.object({
    name: z.string().trim().min(2).max(80),
    slug: z.string().regex(/^[a-z0-9][a-z0-9-]{2,40}$/, "فقط حروف کوچک لاتین، عدد و خط تیره"),
    zone: z.string().refine(isValidZone, "منطقهٔ زمانی نامعتبر است"),
    hours: z.array(WindowSchema).max(21),
  }),
});

export async function createOrganization(session: Session, body: z.infer<typeof OrgCreate>) {
  return tx(async (c) => {
    const taken = await one(c, `SELECT 1 FROM branches WHERE slug=$1`, [body.branch.slug]);
    if (taken) throw new AppError("CONFLICT", "این شناسه قبلاً استفاده شده است", { field: "branch.slug" });
    const org = (await one<{ id: string }>(c, `INSERT INTO organizations(name) VALUES($1) RETURNING id`, [
      body.name,
    ]))!;
    const br = (await one<{ id: string }>(
      c,
      `INSERT INTO branches(org,name,slug,zone,hours,policy) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
      [
        org.id,
        body.branch.name,
        body.branch.slug,
        body.branch.zone,
        JSON.stringify(body.branch.hours),
        JSON.stringify(DEFAULT_POLICY),
      ],
    ))!;
    // pilot: manual activation — a trial subscription that an operator extends by hand
    await q(
      c,
      `INSERT INTO subscriptions(org,plan,state,until_at) VALUES($1,'pilot','trial',now()+interval '30 days')`,
      [org.id],
    );
    const m = (await one<{ id: string }>(
      c,
      `INSERT INTO members(org,branch,account,role,permissions,target_min,max_min,rest_min) VALUES($1,$2,$3,'manager',$4,0,2640,660) RETURNING id`,
      [org.id, br.id, session.account, ALL_PERMISSIONS],
    ))!;
    await audit(c, { org: org.id, branch: br.id }, m.id, "organization.created", org.id, { name: body.name });
    return { organization: org.id, branch: br.id, member: m.id };
  });
}

export const InviteCreate = z.object({
  email: z.string().trim().toLowerCase().email(),
  role: z.enum(["manager", "employee"]),
  skills: z.array(z.string().uuid()).max(20).default([]),
});

export async function createInvite(scope: Scope, body: z.infer<typeof InviteCreate>) {
  return tx(async (c) => {
    const existing = await one<{ name: string }>(
      c,
      `SELECT a.display_name AS name FROM members m JOIN accounts a ON a.id=m.account WHERE m.org=$1 AND m.branch=$2 AND lower(a.email)=$3`,
      [scope.org, scope.branch, body.email],
    );
    if (existing) throw conflict("این ایمیل قبلاً عضو شعبه است", { member: existing.name });
    const pending = await one(
      c,
      `SELECT 1 FROM invites WHERE org=$1 AND branch=$2 AND email=$3 AND used_at IS NULL AND revoked_at IS NULL AND expires>now()`,
      [scope.org, scope.branch, body.email],
    );
    if (pending) throw conflict("دعوت فعال برای این ایمیل وجود دارد");
    if (body.skills.length) {
      const ok = await q(c, `SELECT id FROM skills WHERE org=$1 AND branch=$2 AND id=ANY($3::uuid[])`, [
        scope.org,
        scope.branch,
        body.skills,
      ]);
      if (ok.length !== body.skills.length) throw notFound("مهارت");
    }
    const token = randomToken(24);
    const r = (await one<{ id: string; expires: Date }>(
      c,
      `INSERT INTO invites(org,branch,email,token_hash,expires,role,skills,invited_by) VALUES($1,$2,$3,$4,now()+interval '7 days',$5,$6,$7) RETURNING id,expires`,
      [scope.org, scope.branch, body.email, sha256(token), body.role, body.skills, scope.member],
    ))!;
    await audit(c, scope, scope.member, "invite.created", r.id, { role: body.role });
    // The raw token is returned once so the manager can share the link; only its hash is stored.
    return {
      id: r.id,
      email: body.email,
      role: body.role,
      expires: r.expires,
      link: `/invites/accept?token=${token}`,
    };
  });
}

export async function listInvites(scope: Scope) {
  return q(
    pool(),
    `SELECT id,email,role,expires,used_at,revoked_at,created_at,
            CASE WHEN used_at IS NOT NULL THEN 'accepted' WHEN revoked_at IS NOT NULL THEN 'revoked' WHEN expires<now() THEN 'expired' ELSE 'pending' END AS state
       FROM invites WHERE org=$1 AND branch=$2 ORDER BY created_at DESC`,
    [scope.org, scope.branch],
  );
}

export async function revokeInvite(scope: Scope, id: string) {
  const r = await q(
    pool(),
    `UPDATE invites SET revoked_at=now(), rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 AND used_at IS NULL RETURNING id`,
    [scope.org, scope.branch, id],
  );
  if (!r.length) throw notFound("دعوت");
  return { id, state: "revoked" };
}

export async function peekInvite(token: string) {
  return one<{
    org: string;
    branch: string;
    email: string;
    role: string;
    orgName: string;
    branchName: string;
    state: string;
  }>(
    pool(),
    `SELECT i.org,i.branch,i.email,i.role,o.name AS "orgName",b.name AS "branchName",
            CASE WHEN i.used_at IS NOT NULL THEN 'used' WHEN i.revoked_at IS NOT NULL THEN 'revoked' WHEN i.expires<now() THEN 'expired' ELSE 'valid' END AS state
       FROM invites i JOIN organizations o ON o.id=i.org JOIN branches b ON b.org=i.org AND b.id=i.branch WHERE i.token_hash=$1`,
    [sha256(token)],
  );
}

/** One-time consumption with matching verified email. Replaying the same accepted token by the same account is idempotent. */
export async function acceptInvite(session: Session, token: string) {
  return tx(async (c) => {
    const inv = await one<{
      org: string;
      branch: string;
      id: string;
      email: string;
      role: "manager" | "employee";
      skills: string[];
      used_at: Date | null;
      revoked_at: Date | null;
      expired: boolean;
      accepted_member: string | null;
    }>(
      c,
      `SELECT org,branch,id,email,role,skills,used_at,revoked_at,(expires<now()) AS expired,accepted_member FROM invites WHERE token_hash=$1 FOR UPDATE`,
      [sha256(token)],
    );
    if (!inv) throw notFound("دعوت‌نامه");
    const acc = await one<{ email: string | null; email_verified: boolean }>(
      c,
      `SELECT email,email_verified FROM accounts WHERE id=$1`,
      [session.account],
    );
    if (!acc?.email_verified || (acc.email ?? "").toLowerCase() !== inv.email)
      throw new AppError("FORBIDDEN", "ایمیل تأییدشدهٔ حساب با دعوت‌نامه یکسان نیست", {
        reason: "EMAIL_MISMATCH",
      });
    if (inv.used_at) {
      const mine = await one(c, `SELECT 1 FROM members WHERE org=$1 AND id=$2 AND account=$3`, [
        inv.org,
        inv.accepted_member,
        session.account,
      ]);
      if (mine) return { branch: inv.branch, member: inv.accepted_member, replay: true };
      throw conflict("این دعوت‌نامه قبلاً استفاده شده است", { reason: "USED" });
    }
    if (inv.revoked_at || inv.expired)
      throw conflict("دعوت‌نامه منقضی یا باطل شده است", { reason: "EXPIRED" });
    const already = await one(c, `SELECT 1 FROM members WHERE org=$1 AND branch=$2 AND account=$3`, [
      inv.org,
      inv.branch,
      session.account,
    ]);
    if (already) throw conflict("شما قبلاً عضو این شعبه هستید");
    const m = (await one<{ id: string }>(
      c,
      `INSERT INTO members(org,branch,account,role,permissions,target_min,max_min,rest_min) VALUES($1,$2,$3,$4,$5,0,2640,660) RETURNING id`,
      [inv.org, inv.branch, session.account, inv.role, inv.role === "manager" ? ALL_PERMISSIONS : []],
    ))!;
    for (const sk of inv.skills)
      await q(c, `INSERT INTO qualifications(org,branch,person,skill) VALUES($1,$2,$3,$4)`, [
        inv.org,
        inv.branch,
        m.id,
        sk,
      ]);
    await q(c, `UPDATE invites SET used_at=now(), accepted_member=$2, rev=rev+1 WHERE org=$1 AND id=$3`, [
      inv.org,
      m.id,
      inv.id,
    ]);
    await bumpInputRev(c, { org: inv.org, branch: inv.branch });
    const mgr = await q<{ id: string }>(
      c,
      `SELECT id FROM members WHERE org=$1 AND branch=$2 AND role='manager' AND active AND id<>$3`,
      [inv.org, inv.branch, m.id],
    );
    for (const x of mgr)
      await notify(
        c,
        inv,
        x.id,
        "invite.accepted",
        { title: "عضو تازه به شعبه پیوست" },
        `/manage/${inv.branch}/team`,
      );
    await audit(c, inv, m.id, "invite.accepted", inv.id, {});
    return { branch: inv.branch, member: m.id, replay: false };
  });
}

export async function getSettings(scope: Scope) {
  const b = await one(
    pool(),
    `SELECT b.id,b.name,b.slug,b.zone,b.hours,b.policy,b.theme,b.address,b.phone,b.ordering,b.rev,o.name AS "orgName",
            s.state AS subscription, s.until_at AS "subscriptionUntil", s.plan
       FROM branches b JOIN organizations o ON o.id=b.org LEFT JOIN LATERAL (SELECT * FROM subscriptions WHERE org=b.org ORDER BY created_at DESC LIMIT 1) s ON true
      WHERE b.org=$1 AND b.id=$2`,
    [scope.org, scope.branch],
  );
  return { ...b, policy: scope.policy, readiness: await readiness(scope) };
}

export async function readiness(scope: { org: string; branch: string }) {
  const r = await one<{
    menu: boolean;
    tables: boolean;
    paymentTest: boolean;
    team: boolean;
    templates: boolean;
  }>(
    pool(),
    `SELECT EXISTS(SELECT 1 FROM menus WHERE org=$1 AND branch=$2 AND state='published') AS menu,
            EXISTS(SELECT 1 FROM cafe_tables WHERE org=$1 AND branch=$2 AND active) AS tables,
            EXISTS(SELECT 1 FROM payments WHERE org=$1 AND branch=$2 AND state='paid') AS "paymentTest",
            (SELECT count(*) FROM members WHERE org=$1 AND branch=$2 AND active)>1 AS team,
            EXISTS(SELECT 1 FROM templates WHERE org=$1 AND branch=$2 AND NOT archived) AS templates`,
    [scope.org, scope.branch],
  );
  return r!;
}

export const SettingsUpdate = z.object({
  name: z.string().trim().min(2).max(80),
  zone: z.string().refine(isValidZone),
  hours: z.array(WindowSchema).max(21),
  policy: PolicySchema,
  address: z.string().max(200).default(""),
  phone: z.string().max(40).default(""),
  ordering: z.boolean(),
  theme: z
    .object({
      color: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .optional(),
      logo: z.string().max(300).optional(),
    })
    .default({}),
});

export async function updateSettings(scope: Scope, body: z.infer<typeof SettingsUpdate>, ifMatch?: number) {
  return tx(async (c) => {
    const cur = await one<{ rev: number; zone: string; policy: Record<string, unknown>; ordering: boolean }>(
      c,
      `SELECT rev,zone,policy,ordering FROM branches WHERE org=$1 AND id=$2 FOR UPDATE`,
      [scope.org, scope.branch],
    );
    if (ifMatch !== undefined && ifMatch !== cur!.rev)
      throw new AppError("STALE_REVISION", "تنظیمات تغییر کرده است", { rev: cur!.rev });
    if (body.ordering && !cur!.ordering) {
      const rd = await readiness(scope);
      if (!rd.menu || !rd.tables || !rd.paymentTest)
        throw domain("پیش از فعال‌سازی سفارش، منوی منتشرشده، میز فعال و یک پرداخت آزمایشی موفق لازم است", {
          readiness: rd,
        });
    }
    const policy = { ...DEFAULT_POLICY, ...(cur!.policy as object), ...body.policy };
    const r = await one<{ rev: number }>(
      c,
      `UPDATE branches SET name=$3,zone=$4,hours=$5,policy=$6,address=$7,phone=$8,ordering=$9,theme=$10,rev=rev+1 WHERE org=$1 AND id=$2 RETURNING rev`,
      [
        scope.org,
        scope.branch,
        body.name,
        body.zone,
        JSON.stringify(body.hours),
        JSON.stringify(policy),
        body.address,
        body.phone,
        body.ordering,
        JSON.stringify(body.theme),
      ],
    );
    if (cur!.zone !== body.zone || JSON.stringify(cur!.policy) !== JSON.stringify(policy))
      await bumpInputRev(c, scope);
    await audit(c, scope, scope.member, "settings.updated", scope.branch, { ordering: body.ordering });
    return { rev: r!.rev };
  });
}
