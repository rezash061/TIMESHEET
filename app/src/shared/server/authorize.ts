import type { Db } from "./db";
import { one, q } from "./db";
import { AppError } from "./errors";

export type Permission = "orders.manage" | "prints.manage" | "catalog.availability";
export const ALL_PERMISSIONS: Permission[] = ["orders.manage", "prints.manage", "catalog.availability"];

export type BranchPolicy = {
  weekStart: number; // 0 = Saturday
  cutoffMin: number; // business day boundary
  defaultRestMin: number;
  offerTtlMin: number;
  stepUp: { clock: boolean; refund: boolean };
  hardNight: [number, number]; // local minutes, default 22:00–06:00
};

export type Scope = {
  org: string;
  branch: string;
  member: string;
  account: string;
  role: "manager" | "employee";
  permissions: string[];
  zone: string;
  slug: string;
  branchName: string;
  policy: BranchPolicy;
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string) => UUID.test(s);

export const DEFAULT_POLICY: BranchPolicy = {
  weekStart: 0,
  cutoffMin: 240,
  defaultRestMin: 660,
  offerTtlMin: 120,
  stepUp: { clock: false, refund: true },
  hardNight: [1320, 360],
};

/**
 * Resolve the actor's membership in a branch. Missing branch and missing membership both yield 404 so that
 * the existence of other tenants' branches is not disclosed.
 */
export async function branchScope(db: Db, account: string, branch: string): Promise<Scope> {
  if (!isUuid(branch)) throw new AppError("NOT_FOUND", "شعبه پیدا نشد");
  const r = await one<{
    org: string;
    id: string;
    role: "manager" | "employee";
    permissions: string[];
    zone: string;
    slug: string;
    name: string;
    policy: Partial<BranchPolicy>;
  }>(
    db,
    `SELECT m.org,m.id,m.role,m.permissions,b.zone,b.slug,b.name,b.policy
       FROM members m JOIN branches b ON b.org=m.org AND b.id=m.branch
       JOIN subscriptions s ON s.org=m.org AND s.state IN ('trial','active') AND s.until_at>now()
      WHERE m.account=$1 AND m.branch=$2 AND m.active`,
    [account, branch],
  );
  if (!r) throw new AppError("NOT_FOUND", "شعبه پیدا نشد");
  return {
    org: r.org,
    branch,
    member: r.id,
    account,
    role: r.role,
    permissions: r.role === "manager" ? ALL_PERMISSIONS : r.permissions,
    zone: r.zone,
    slug: r.slug,
    branchName: r.name,
    policy: {
      ...DEFAULT_POLICY,
      ...r.policy,
      stepUp: { ...DEFAULT_POLICY.stepUp, ...(r.policy?.stepUp ?? {}) },
    },
  };
}

export function requireManager(s: Scope) {
  if (s.role !== "manager") throw new AppError("FORBIDDEN", "این بخش فقط برای مدیر شعبه است");
}

export function requirePermission(s: Scope, p: Permission) {
  if (s.role !== "manager" && !s.permissions.includes(p))
    throw new AppError("FORBIDDEN", "این عملیات به مجوز جداگانه نیاز دارد");
}

export function can(s: Scope, p: Permission) {
  return s.role === "manager" || s.permissions.includes(p);
}

export type BranchMembership = {
  org: string;
  branch: string;
  member: string;
  role: string;
  branchName: string;
  orgName: string;
  slug: string;
};

export async function myBranches(db: Db, account: string): Promise<BranchMembership[]> {
  return q<BranchMembership>(
    db,
    `SELECT m.org,m.branch,m.id AS member,m.role,b.name AS "branchName",o.name AS "orgName",b.slug
       FROM members m JOIN branches b ON b.org=m.org AND b.id=m.branch JOIN organizations o ON o.id=m.org
      WHERE m.account=$1 AND m.active ORDER BY o.name,b.name`,
    [account],
  );
}
