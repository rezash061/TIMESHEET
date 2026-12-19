import { NextRequest } from "next/server";
import { randomBytes, randomUUID } from "node:crypto";
import { afterAll } from "vitest";
import { one, pool, q } from "@/shared/server/db";
import { sha256 } from "@/shared/server/crypto";
import "@/modules/jobs";
import { drain } from "@/shared/server/jobs";

export const ORIGIN = "http://localhost:3000";
export { one, pool, q, drain };

afterAll(async () => {
  const g = globalThis as { __sarvPool?: { end(): Promise<void> } };
  await g.__sarvPool?.end();
  delete (globalThis as { __sarvPool?: unknown }).__sarvPool;
});

export type Who = { sid: string; csrf: string; account: string };

/** Creates a database session for a seeded account (the same row the sandbox login writes). */
export async function login(email: string): Promise<Who> {
  const a = await one<{ id: string }>(pool(), `SELECT id FROM accounts WHERE email=$1`, [email]);
  if (!a) throw new Error(`no account ${email}`);
  const sid = randomBytes(24).toString("base64url");
  const csrf = randomBytes(12).toString("base64url");
  await q(
    pool(),
    `INSERT INTO sessions(id_hash,account,csrf,expires,auth_method) VALUES($1,$2,$3,now()+interval '1 hour','sandbox')`,
    [sha256(sid), a.id, csrf],
  );
  return { sid, csrf, account: a.id };
}

export async function branchId(slug: string) {
  return (await one<{ id: string; org: string }>(pool(), `SELECT id,org FROM branches WHERE slug=$1`, [
    slug,
  ]))!;
}
export async function memberId(email: string, branch: string) {
  return (await one<{ id: string }>(
    pool(),
    `SELECT m.id FROM members m JOIN accounts a ON a.id=m.account WHERE a.email=$1 AND m.branch=$2`,
    [email, branch],
  ))!.id;
}

type Handler = (req: NextRequest, ctx: { params: Promise<Record<string, string>> }) => Promise<Response>;
export type Res = { status: number; body: any; headers: Headers; cookies: Record<string, string> };

export async function call(
  handler: Handler,
  o: {
    method?: string;
    path: string;
    params?: Record<string, string>;
    body?: unknown;
    as?: Who;
    guest?: string;
    idem?: string | false;
    ifMatch?: number;
    csrf?: string | false;
    origin?: string | false;
    headers?: Record<string, string>;
  },
): Promise<Res> {
  const method = o.method ?? (o.body === undefined ? "GET" : "POST");
  const h: Record<string, string> = { ...(o.headers ?? {}) };
  const cookies: string[] = [];
  if (o.as) cookies.push(`sarv_sid=${o.as.sid}`);
  if (o.guest) cookies.push(`sarv_guest=${o.guest}`);
  if (cookies.length) h.cookie = cookies.join("; ");
  const mutating = method !== "GET";
  if (mutating && o.origin !== false) h.origin = o.origin ?? ORIGIN;
  if (mutating && o.as && o.csrf !== false) h["x-csrf-token"] = o.csrf ?? o.as.csrf;
  if (mutating && o.idem !== false) h["idempotency-key"] = o.idem ?? randomUUID();
  if (o.ifMatch !== undefined) h["if-match"] = `"${o.ifMatch}"`;
  if (o.body !== undefined) h["content-type"] = "application/json";
  const req = new NextRequest(new URL(o.path, ORIGIN), {
    method,
    headers: h,
    body: o.body === undefined ? undefined : JSON.stringify(o.body),
  });
  const res = await handler(req, { params: Promise.resolve(o.params ?? {}) });
  const text = res.status === 204 ? "" : await res.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* csv or html */
  }
  const jar: Record<string, string> = {};
  for (const c of res.headers.getSetCookie?.() ?? []) {
    const [kv] = c.split(";");
    const i = kv.indexOf("=");
    jar[kv.slice(0, i)] = kv.slice(i + 1);
  }
  return { status: res.status, body, headers: res.headers, cookies: jar };
}
