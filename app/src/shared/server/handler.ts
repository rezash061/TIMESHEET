import { NextResponse, type NextRequest } from "next/server";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { config } from "./config";
import { AppError, fromPg } from "./errors";
import { one, pool, q } from "./db";
import {
  branchScope,
  isUuid,
  type Permission,
  type Scope,
  requireManager,
  requirePermission,
} from "./authorize";
import { readSessionFromToken, SID, GUEST, type Session } from "./session";
import { canonical, safeEqual, sha256 } from "./crypto";

export type Guest = {
  id: string;
  org: string;
  branch: string;
  desk: string;
  nonceHash: string;
  codeGen: number;
  expired: boolean;
};

type Auth = "public" | "guest" | "session" | "member" | "manager" | "internal";

export type Ctx<B> = {
  req: NextRequest;
  params: Record<string, string>;
  body: B;
  query: URLSearchParams;
  session?: Session;
  scope?: Scope;
  guest?: Guest;
  ifMatch?: number;
  traceId: string;
  idemKey?: string;
};

type Opts<B> = {
  auth: Auth;
  perm?: Permission;
  body?: z.ZodType<B>;
  idempotent?: boolean;
  requireIfMatch?: boolean;
  rate?: { limit: number; windowSec: number };
  /** guest auth that also tolerates missing guest cookie (public read) */
  guestOptional?: boolean;
};

const MUTATING = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function errorResponse(e: unknown, traceId: string) {
  let err: AppError;
  if (e instanceof AppError) err = e;
  else if (e instanceof z.ZodError)
    err = new AppError(
      "BAD_REQUEST",
      "ورودی نامعتبر است",
      e.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
    );
  else if ((e as { code?: string })?.code === "INTEGRATION_NOT_CONFIGURED")
    err = new AppError("INTEGRATION_NOT_CONFIGURED", "سرویس لازم پیکربندی نشده است");
  else {
    err = fromPg(e) ?? new AppError("UNAVAILABLE", "خطای موقت سرور؛ دوباره تلاش کنید");
    if (!fromPg(e)) console.error(`[api] trace=${traceId}`, e);
  }
  if (err.status >= 500 || err.code === "FORBIDDEN")
    console.warn(`[api] trace=${traceId} ${err.code} ${err.message}`);
  return NextResponse.json(
    { error: { code: err.code, message: err.message, detail: err.detail, traceId } },
    { status: err.status, headers: { "x-trace-id": traceId, "cache-control": "no-store" } },
  );
}

/** Reject cross-site mutation attempts: Origin must match APP_ORIGIN (or same-origin fetch metadata). */
function checkOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  const allowed = config().APP_ORIGIN.replace(/\/$/, "");
  if (origin) {
    if (origin !== allowed && origin !== req.nextUrl.origin)
      throw new AppError("FORBIDDEN", "مبدأ درخواست مجاز نیست");
    return;
  }
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none")
    throw new AppError("FORBIDDEN", "مبدأ درخواست مجاز نیست");
}

export async function readGuest(token: string | undefined): Promise<Guest | undefined> {
  if (!token || token.length > 100) return undefined;
  const r = await one<{
    id: string;
    org: string;
    branch: string;
    desk: string;
    nonce_hash: string;
    code_gen: number;
    expired: boolean;
    table_gen: number;
    active: boolean;
  }>(
    pool(),
    `SELECT g.id,g.org,g.branch,g.desk,g.nonce_hash,g.code_gen,(g.expires<now()) AS expired,t.code_gen AS table_gen,t.active
       FROM guest_sessions g JOIN cafe_tables t ON t.org=g.org AND t.branch=g.branch AND t.id=g.desk WHERE g.nonce_hash=$1`,
    [sha256(token)],
  );
  if (!r) return undefined;
  return {
    id: r.id,
    org: r.org,
    branch: r.branch,
    desk: r.desk,
    nonceHash: r.nonce_hash,
    codeGen: r.code_gen,
    // a rotated or deactivated table code invalidates the session for new purchases
    expired: r.expired || r.table_gen !== r.code_gen || !r.active,
  };
}

async function rateLimit(bucket: string, limit: number, windowSec: number) {
  const r = await one<{ hits: number }>(
    pool(),
    `INSERT INTO rate_limits(bucket,window_start,hits) VALUES($1,now(),1)
     ON CONFLICT(bucket) DO UPDATE SET
       hits=CASE WHEN rate_limits.window_start < now()-make_interval(secs=>$2) THEN 1 ELSE rate_limits.hits+1 END,
       window_start=CASE WHEN rate_limits.window_start < now()-make_interval(secs=>$2) THEN now() ELSE rate_limits.window_start END
     RETURNING hits`,
    [bucket, windowSec],
  );
  if (r && r.hits > limit) throw new AppError("RATE_LIMITED", "تعداد درخواست‌ها زیاد است؛ کمی بعد تلاش کنید");
}

function clientIp(req: NextRequest) {
  return (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "local";
}

export function api<B = undefined>(opts: Opts<B>, fn: (ctx: Ctx<B>) => Promise<unknown>) {
  return async (req: NextRequest, route: { params: Promise<Record<string, string>> }) => {
    const traceId = randomUUID();
    try {
      const params = (await route?.params) ?? {};
      const mutating = MUTATING.has(req.method);
      const ctx: Ctx<B> = { req, params, body: undefined as B, query: req.nextUrl.searchParams, traceId };

      if (opts.auth === "internal") {
        const auth = req.headers.get("authorization") ?? "";
        if (!safeEqual(auth, `Bearer ${config().TICK_SECRET}`))
          throw new AppError("UNAUTHENTICATED", "unauthorized");
      } else if (mutating) {
        checkOrigin(req);
      }

      if (opts.rate)
        await rateLimit(
          `${clientIp(req)}:${req.nextUrl.pathname.replace(/[0-9a-f-]{36}/g, ":id")}`,
          opts.rate.limit,
          opts.rate.windowSec,
        );

      if (opts.auth === "guest") {
        ctx.guest = await readGuest(req.cookies.get(GUEST)?.value);
        if (!ctx.guest && !opts.guestOptional)
          throw new AppError("UNAUTHENTICATED", "نشست میز معتبر نیست؛ QR میز را دوباره اسکن کنید");
      }
      if (opts.auth === "session" || opts.auth === "member" || opts.auth === "manager") {
        ctx.session = await readSessionFromToken(req.cookies.get(SID)?.value);
        if (!ctx.session) throw new AppError("UNAUTHENTICATED", "نشست منقضی شده است؛ دوباره وارد شوید");
        if (mutating) {
          const h = req.headers.get("x-csrf-token") ?? "";
          if (!safeEqual(h, ctx.session.csrf))
            throw new AppError("FORBIDDEN", "توکن امنیتی نامعتبر است؛ صفحه را تازه کنید");
        }
        if (opts.auth !== "session") {
          ctx.scope = await branchScope(pool(), ctx.session.account, params.branch);
          if (opts.auth === "manager") requireManager(ctx.scope);
          if (opts.perm) requirePermission(ctx.scope, opts.perm);
        }
      }

      const im = req.headers.get("if-match");
      if (im) {
        const m = /^(?:W\/)?"?(\d+)"?$/.exec(im.trim());
        if (!m) throw new AppError("BAD_REQUEST", "If-Match نامعتبر است");
        ctx.ifMatch = Number(m[1]);
      } else if (opts.requireIfMatch) throw new AppError("STALE_REVISION", "نسخهٔ منبع (If-Match) لازم است");

      let raw: unknown = undefined;
      if (opts.body) {
        const ct = req.headers.get("content-type") ?? "";
        if (!ct.includes("application/json")) throw new AppError("BAD_REQUEST", "بدنه باید JSON باشد");
        const text = await req.text();
        if (text.length > 256 * 1024) throw new AppError("BAD_REQUEST", "بدنهٔ درخواست بزرگ است");
        try {
          raw = text ? JSON.parse(text) : {};
        } catch {
          throw new AppError("BAD_REQUEST", "JSON نامعتبر است");
        }
        ctx.body = opts.body.parse(raw);
      }

      if (opts.idempotent) {
        const key = req.headers.get("idempotency-key") ?? "";
        if (!isUuid(key)) throw new AppError("BAD_REQUEST", "Idempotency-Key باید UUID باشد");
        ctx.idemKey = key;
        const principal =
          ctx.session?.account ?? (ctx.guest ? `guest:${ctx.guest.nonceHash}` : `ip:${clientIp(req)}`);
        const routeKey = `${req.method} ${req.nextUrl.pathname}`;
        const digest = sha256(canonical(raw ?? null));
        const claimed = await q(
          pool(),
          `INSERT INTO idempotency(principal,route,key_value,digest,status,response,expires)
           VALUES($1,$2,$3,$4,0,'null',now()+interval '2 minutes') ON CONFLICT DO NOTHING RETURNING 1`,
          [principal, routeKey, key, digest],
        );
        if (!claimed.length) {
          const prev = await one<{ digest: string; status: number; response: unknown; stale: boolean }>(
            pool(),
            `SELECT digest,status,response,(expires<now()) AS stale FROM idempotency WHERE principal=$1 AND route=$2 AND key_value=$3`,
            [principal, routeKey, key],
          );
          if (prev && prev.digest !== digest)
            throw new AppError("IDEMPOTENCY_MISMATCH", "این کلید قبلاً با محتوای دیگری استفاده شده است");
          if (prev && prev.status > 0)
            return respond(prev.status, prev.response, traceId, { "idempotent-replay": "true" });
          if (prev && !prev.stale) throw new AppError("CONFLICT", "همین درخواست در حال پردازش است");
          await q(
            pool(),
            `UPDATE idempotency SET expires=now()+interval '2 minutes' WHERE principal=$1 AND route=$2 AND key_value=$3`,
            [principal, routeKey, key],
          );
        }
        try {
          const out = await fn(ctx);
          const { status, json } = unwrap(out);
          await q(
            pool(),
            `UPDATE idempotency SET status=$4,response=$5,expires=now()+interval '48 hours' WHERE principal=$1 AND route=$2 AND key_value=$3`,
            [principal, routeKey, key, status, JSON.stringify(json ?? null)],
          );
          return respond(status, json, traceId);
        } catch (e) {
          const err = e instanceof AppError ? e : fromPg(e);
          if (err && err.status < 500) {
            const body = { error: { code: err.code, message: err.message, detail: err.detail, traceId } };
            await q(
              pool(),
              `UPDATE idempotency SET status=$4,response=$5,expires=now()+interval '48 hours' WHERE principal=$1 AND route=$2 AND key_value=$3`,
              [principal, routeKey, key, err.status, JSON.stringify(body)],
            );
          } else {
            await q(pool(), `DELETE FROM idempotency WHERE principal=$1 AND route=$2 AND key_value=$3`, [
              principal,
              routeKey,
              key,
            ]);
          }
          throw e;
        }
      }

      const out = await fn(ctx);
      if (out instanceof Response) return out;
      const { status, json } = unwrap(out);
      return respond(status, json, traceId);
    } catch (e) {
      return errorResponse(e, traceId);
    }
  };
}

function respond(status: number, json: unknown, traceId: string, extra: Record<string, string> = {}) {
  const headers = { "x-trace-id": traceId, "cache-control": "no-store", ...extra };
  if (status === 204) return new Response(null, { status, headers });
  return NextResponse.json(json, { status, headers });
}

export class Reply {
  constructor(
    readonly status: number,
    readonly json: unknown,
  ) {}
}
export const created = (json: unknown) => new Reply(201, json);
export const accepted = (json: unknown) => new Reply(202, json);

function unwrap(out: unknown): { status: number; json: unknown } {
  if (out instanceof Reply) return { status: out.status, json: out.json };
  if (out === undefined) return { status: 204, json: null };
  return { status: 200, json: out };
}

/** Compare the If-Match revision with current rev; throws 412 on mismatch. */
export function checkRev(ctx: { ifMatch?: number }, current: number) {
  if (ctx.ifMatch !== undefined && ctx.ifMatch !== current)
    throw new AppError("STALE_REVISION", "این مورد در این فاصله تغییر کرده است؛ نسخهٔ تازه را دریافت کنید", {
      rev: current,
    });
}

export const uuid = z.string().uuid();
export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
