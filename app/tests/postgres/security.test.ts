import { beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { branchId, call, login, type Who } from "./helpers";
import * as team from "@/app/api/v1/branches/[branch]/team/route";
import * as settings from "@/app/api/v1/branches/[branch]/settings/route";
import * as skills from "@/app/api/v1/branches/[branch]/skills/route";
import * as myShifts from "@/app/api/v1/branches/[branch]/me/shifts/route";
import * as myBranches from "@/app/api/v1/me/branches/route";
import * as tick from "@/app/api/internal/tick/route";

let sarv: { id: string; org: string }, naranj: { id: string; org: string };
let amir: Who, mahsa: Who, nima: Who;

beforeAll(async () => {
  sarv = await branchId("sarv-markazi");
  naranj = await branchId("naranj-tajrish");
  amir = await login("amir@sarv.example");
  mahsa = await login("mahsa@naranj.example");
  nima = await login("nima@sarv.example");
});

describe("authentication and tenant isolation", () => {
  it("rejects anonymous access with 401", async () => {
    const r = await call(team.GET, { path: `/api/v1/branches/${sarv.id}/team`, params: { branch: sarv.id } });
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("hides another tenant's branch behind 404 (no existence disclosure)", async () => {
    const r = await call(team.GET, {
      path: `/api/v1/branches/${sarv.id}/team`,
      params: { branch: sarv.id },
      as: mahsa,
    });
    expect(r.status).toBe(404);
    const unknown = randomUUID();
    const r2 = await call(team.GET, {
      path: `/api/v1/branches/${unknown}/team`,
      params: { branch: unknown },
      as: mahsa,
    });
    expect(r2.status).toBe(404);
    expect(r2.body.error.code).toBe(r.body.error.code);
  });

  it("a manager only lists branches they belong to", async () => {
    const r = await call(myBranches.GET, { path: `/api/v1/me/branches`, as: mahsa });
    expect(r.status).toBe(200);
    const ids = JSON.stringify(r.body);
    expect(ids).toContain(naranj.id);
    expect(ids).not.toContain(sarv.id);
  });

  it("forbids manager endpoints to employees (403) while allowing their own data", async () => {
    const r = await call(team.GET, {
      path: `/api/v1/branches/${sarv.id}/team`,
      params: { branch: sarv.id },
      as: nima,
    });
    expect(r.status).toBe(403);
    const own = await call(myShifts.GET, {
      path: `/api/v1/branches/${sarv.id}/me/shifts`,
      params: { branch: sarv.id },
      as: nima,
    });
    expect(own.status).toBe(200);
  });

  it("requires the CSRF token on mutations", async () => {
    const r = await call(skills.POST, {
      path: `/api/v1/branches/${sarv.id}/skills`,
      params: { branch: sarv.id },
      as: amir,
      body: { name: "آزمون-csrf" },
      csrf: false,
    });
    expect(r.status).toBe(403);
    const bad = await call(skills.POST, {
      path: `/api/v1/branches/${sarv.id}/skills`,
      params: { branch: sarv.id },
      as: amir,
      body: { name: "آزمون-csrf" },
      csrf: "forged",
    });
    expect(bad.status).toBe(403);
  });

  it("rejects cross-origin mutations", async () => {
    const r = await call(skills.POST, {
      path: `/api/v1/branches/${sarv.id}/skills`,
      params: { branch: sarv.id },
      as: amir,
      body: { name: "آزمون-origin" },
      origin: "https://evil.example",
    });
    expect(r.status).toBe(403);
  });

  it("protects the internal tick endpoint with its secret", async () => {
    const r = await call(tick.POST, { path: `/api/internal/tick`, body: {}, idem: false });
    expect(r.status).toBe(401);
  });

  it("rejects revoked sessions", async () => {
    const who = await login("leila@sarv.example");
    const { q, pool } = await import("./helpers");
    const { sha256 } = await import("@/shared/server/crypto");
    await q(pool(), `UPDATE sessions SET revoked_at=now() WHERE id_hash=$1`, [sha256(who.sid)]);
    const r = await call(myShifts.GET, {
      path: `/api/v1/branches/${sarv.id}/me/shifts`,
      params: { branch: sarv.id },
      as: who,
    });
    expect(r.status).toBe(401);
  });
});

describe("idempotency and optimistic concurrency", () => {
  it("replays the stored response for the same key and body", async () => {
    const key = randomUUID();
    const body = { name: `مهارت-${key.slice(0, 6)}` };
    const opts = {
      path: `/api/v1/branches/${sarv.id}/skills`,
      params: { branch: sarv.id },
      as: amir,
      body,
      idem: key,
    };
    const a = await call(skills.POST, opts);
    expect([200, 201]).toContain(a.status);
    const b = await call(skills.POST, opts);
    expect(b.status).toBe(a.status);
    expect(b.headers.get("idempotent-replay")).toBe("true");
    expect(b.body).toEqual(a.body);
    const list = await call(skills.GET, {
      path: `/api/v1/branches/${sarv.id}/skills`,
      params: { branch: sarv.id },
      as: amir,
    });
    expect(JSON.stringify(list.body).split(body.name).length - 1).toBe(1);
  });

  it("rejects a reused key with a different body (IDEMPOTENCY_MISMATCH)", async () => {
    const key = randomUUID();
    const base = {
      path: `/api/v1/branches/${sarv.id}/skills`,
      params: { branch: sarv.id },
      as: amir,
      idem: key,
    };
    await call(skills.POST, { ...base, body: { name: `الف-${key.slice(0, 6)}` } });
    const r = await call(skills.POST, { ...base, body: { name: `ب-${key.slice(0, 6)}` } });
    expect(r.status).toBe(409);
    expect(r.body.error.code).toBe("IDEMPOTENCY_MISMATCH");
  });

  it("requires a UUID Idempotency-Key", async () => {
    const r = await call(skills.POST, {
      path: `/api/v1/branches/${sarv.id}/skills`,
      params: { branch: sarv.id },
      as: amir,
      body: { name: "x" },
      idem: "not-a-uuid",
    });
    expect(r.status).toBe(400);
  });

  it("returns 412 STALE_REVISION for an outdated If-Match and requires If-Match", async () => {
    const cur = await call(settings.GET, {
      path: `/api/v1/branches/${sarv.id}/settings`,
      params: { branch: sarv.id },
      as: amir,
    });
    expect(cur.status).toBe(200);
    const rev = cur.body.rev as number;
    const g = cur.body;
    const body = {
      name: g.name,
      zone: g.zone,
      hours: g.hours,
      policy: g.policy,
      address: g.address ?? "",
      phone: g.phone ?? "",
      ordering: g.ordering,
      theme: g.theme ?? {},
    };
    const missing = await call(settings.PUT, {
      method: "PUT",
      path: `/api/v1/branches/${sarv.id}/settings`,
      params: { branch: sarv.id },
      as: amir,
      body: { name: cur.body.name },
    });
    expect(missing.status).toBe(412);
    const stale = await call(settings.PUT, {
      method: "PUT",
      path: `/api/v1/branches/${sarv.id}/settings`,
      params: { branch: sarv.id },
      as: amir,
      body,
      ifMatch: rev - 1,
    });
    expect(stale.status).toBe(412);
    expect(stale.body.error.code).toBe("STALE_REVISION");
    const ok = await call(settings.PUT, {
      method: "PUT",
      path: `/api/v1/branches/${sarv.id}/settings`,
      params: { branch: sarv.id },
      as: amir,
      body,
      ifMatch: rev,
    });
    expect(ok.status).toBe(200);
  });
});

describe("tenant isolation sweep", () => {
  it("every branch-scoped GET route answers 404 to a member of another business", async () => {
    const { appRoutes } = await import("../../scripts/gen/openapi");
    const routes = appRoutes().filter((r) => r.method === "GET" && r.path.startsWith("/branches/{branch}"));
    expect(routes.length).toBeGreaterThan(30);
    const failures: string[] = [];
    for (const r of routes) {
      const file = r.path.replace(/\{(\w+)\}/g, "[$1]");
      const mod = (await import(/* @vite-ignore */ `@/app/api/v1${file}/route`)) as {
        GET: Parameters<typeof call>[0];
      };
      const params: Record<string, string> = { branch: sarv.id };
      for (const m of r.path.matchAll(/\{(\w+)\}/g)) if (m[1] !== "branch") params[m[1]] = randomUUID();
      const path = `/api/v1${r.path.replace(/\{(\w+)\}/g, (_, k) => params[k])}?from=2026-01-01&until=2026-01-02&week=2026-01-03`;
      const res = await call(mod.GET, { path, params, as: mahsa });
      if (res.status !== 404) failures.push(`${r.path} → ${res.status}`);
    }
    expect(failures).toEqual([]);
  });

  it("every branch-scoped mutation answers 404 to a member of another business", async () => {
    const { appRoutes } = await import("../../scripts/gen/openapi");
    const routes = appRoutes().filter((r) => r.method !== "GET" && r.path.startsWith("/branches/{branch}"));
    const failures: string[] = [];
    for (const r of routes) {
      const file = r.path.replace(/\{(\w+)\}/g, "[$1]");
      const mod = (await import(/* @vite-ignore */ `@/app/api/v1${file}/route`)) as Record<
        string,
        Parameters<typeof call>[0]
      >;
      const params: Record<string, string> = { branch: sarv.id };
      for (const m of r.path.matchAll(/\{(\w+)\}/g)) if (m[1] !== "branch") params[m[1]] = randomUUID();
      const path = `/api/v1${r.path.replace(/\{(\w+)\}/g, (_, k) => params[k])}`;
      const res = await call(mod[r.method], {
        method: r.method,
        path,
        params,
        as: mahsa,
        body: {},
        ifMatch: 1,
      });
      if (res.status !== 404) failures.push(`${r.method} ${r.path} → ${res.status}`);
    }
    expect(failures).toEqual([]);
  });
});
