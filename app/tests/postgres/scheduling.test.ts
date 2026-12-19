import { beforeAll, describe, expect, it } from "vitest";
import { branchId, call, drain, login, one, pool, q, type Who } from "./helpers";
import { addDays, todayIn, weekStartOf } from "@/shared/time/zone";
import * as generate from "@/app/api/v1/branches/[branch]/schedules/generate/route";
import * as job from "@/app/api/v1/branches/[branch]/jobs/[id]/route";
import * as schedule from "@/app/api/v1/branches/[branch]/schedules/[id]/route";
import * as publish from "@/app/api/v1/branches/[branch]/schedules/[id]/publish/route";
import * as candidates from "@/app/api/v1/branches/[branch]/slots/[id]/candidates/route";
import * as offers from "@/app/api/v1/branches/[branch]/slots/[id]/offers/route";
import * as reply from "@/app/api/v1/branches/[branch]/offers/[id]/reply/route";
import * as myOffers from "@/app/api/v1/branches/[branch]/me/offers/route";
import * as leaves from "@/app/api/v1/branches/[branch]/leaves/route";
import * as decision from "@/app/api/v1/branches/[branch]/leaves/[id]/decision/route";

let b: { id: string; org: string };
let amir: Who;
const P = (p: string) => `/api/v1/branches/${b.id}${p}`;

beforeAll(async () => {
  b = await branchId("sarv-markazi");
  amir = await login("amir@sarv.example");
});

async function generateDraft(week: string) {
  const r = await call(generate.POST, {
    path: P("/schedules/generate"),
    params: { branch: b.id },
    as: amir,
    body: { week },
  });
  expect(r.status).toBe(202);
  await drain(60000, ["generate"]);
  const j = await call(job.GET, {
    path: P(`/jobs/${r.body.id}`),
    params: { branch: b.id, id: r.body.id },
    as: amir,
  });
  expect(j.status).toBe(200);
  expect(j.body.state).toBe("done");
  const id = j.body.result.scheduleId as string;
  const s = await call(schedule.GET, { path: P(`/schedules/${id}`), params: { branch: b.id, id }, as: amir });
  expect(s.status).toBe(200);
  return { id, rev: s.body.schedule.rev as number, body: s.body.schedule };
}

describe("schedule generation and publication", () => {
  const week = addDays(weekStartOf(todayIn("Asia/Tehran"), 0), 14);

  it("generates a draft through the durable job queue", async () => {
    const d = await generateDraft(week);
    expect(d.body.state).toBe("draft");
  }, 120000);

  it("publishes exactly once under concurrent publish requests", async () => {
    const d = await generateDraft(week);
    const req = () =>
      call(publish.POST, {
        path: P(`/schedules/${d.id}/publish`),
        params: { branch: b.id, id: d.id },
        as: amir,
        body: { allowGaps: true },
        ifMatch: d.rev,
      });
    const rs = await Promise.all([req(), req(), req()]);
    const codes = rs.map((r) => r.status).sort();
    expect(codes.filter((c) => c === 200)).toHaveLength(1);
    for (const r of rs.filter((r) => r.status !== 200)) expect([409, 412]).toContain(r.status);
    const n = await one<{ n: number }>(
      pool(),
      `SELECT count(*)::int AS n FROM schedules s JOIN weeks w ON w.org=s.org AND w.id=s.week
        WHERE s.org=$1 AND s.branch=$2 AND w.first_day=$3 AND s.state='published'`,
      [b.org, b.id, week],
    );
    expect(n!.n).toBe(1);
  }, 120000);

  it("refuses to publish a draft built on an older published base (STALE_INPUT)", async () => {
    const a = await generateDraft(addDays(week, 7));
    const c = await generateDraft(addDays(week, 7));
    const first = await call(publish.POST, {
      path: P(`/schedules/${a.id}/publish`),
      params: { branch: b.id, id: a.id },
      as: amir,
      body: { allowGaps: true },
      ifMatch: a.rev,
    });
    expect(first.status).toBe(200);
    const second = await call(publish.POST, {
      path: P(`/schedules/${c.id}/publish`),
      params: { branch: b.id, id: c.id },
      as: amir,
      body: { allowGaps: true },
      ifMatch: c.rev,
    });
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe("STALE_INPUT");
  }, 180000);

  it("never double-books: bookings exclusion holds after publication", async () => {
    const overlaps = await q(
      pool(),
      `SELECT 1 FROM bookings a JOIN bookings c ON a.org=c.org AND a.person=c.person AND a.slot<>c.slot AND a.span && c.span LIMIT 1`,
    );
    expect(overlaps).toHaveLength(0);
  });
});

describe("leave approval and replacement offers", () => {
  it("approving leave opens the slot and exactly one of several concurrent acceptances wins", async () => {
    type Cand = { person: string; eligible: boolean; current: boolean };
    const filled = await q<{ id: string; person: string; start: Date; end: Date }>(
      pool(),
      `SELECT sl.id, sl.person, lower(sh.span) AS start, upper(sh.span) AS "end" FROM slots sl
         JOIN shifts sh ON sh.org=sl.org AND sh.branch=sl.branch AND sh.id=sl.shift
         JOIN schedules sc ON sc.org=sh.org AND sc.branch=sh.branch AND sc.id=sh.schedule
        WHERE sl.org=$1 AND sl.branch=$2 AND sl.person IS NOT NULL AND sc.state='published' AND lower(sh.span) > now()+interval '6 hours'
        ORDER BY lower(sh.span)`,
      [b.org, b.id],
    );
    let pick: (typeof filled)[number] | undefined;
    for (const s of filled) {
      const c = await call(candidates.GET, {
        path: P(`/slots/${s.id}/candidates`),
        params: { branch: b.id, id: s.id },
        as: amir,
      });
      if ((c.body.candidates as Cand[]).filter((x) => x.eligible && !x.current).length >= 2) {
        pick = s;
        break;
      }
    }
    expect(pick, "a filled future slot with at least two eligible replacements").toBeTruthy();
    const slot = pick!.id;

    const holderEmail = (await one<{ email: string }>(
      pool(),
      `SELECT a.email FROM members m JOIN accounts a ON a.id=m.account WHERE m.org=$1 AND m.id=$2`,
      [b.org, pick!.person],
    ))!.email;
    const holder = await login(holderEmail);
    const lv = await call(leaves.POST, {
      path: P(`/leaves`),
      params: { branch: b.id },
      as: holder,
      body: {
        start: new Date(pick!.start).toISOString(),
        end: new Date(pick!.end).toISOString(),
        reason: "آزمون",
      },
    });
    expect(lv.status).toBe(201);
    const dec = await call(decision.POST, {
      path: P(`/leaves/${lv.body.id}/decision`),
      params: { branch: b.id, id: lv.body.id },
      as: amir,
      body: { approve: true },
    });
    expect(dec.status).toBe(200);
    const opened = await one<{ person: string | null }>(
      pool(),
      `SELECT person FROM slots WHERE org=$1 AND id=$2`,
      [b.org, slot],
    );
    expect(opened!.person).toBeNull();

    const cand = await call(candidates.GET, {
      path: P(`/slots/${slot}/candidates`),
      params: { branch: b.id, id: slot },
      as: amir,
    });
    const persons = (cand.body.candidates as Cand[])
      .filter((c) => c.eligible)
      .map((c) => c.person)
      .slice(0, 3);
    expect(persons.length).toBeGreaterThanOrEqual(2);
    expect(persons).not.toContain(pick!.person);
    const sent = await call(offers.POST, {
      path: P(`/slots/${slot}/offers`),
      params: { branch: b.id, id: slot },
      as: amir,
      body: { persons, expiresMin: 60 },
    });
    expect(sent.status).toBe(201);

    const accounts = await q<{ email: string }>(
      pool(),
      `SELECT a.email FROM members m JOIN accounts a ON a.id=m.account WHERE m.org=$1 AND m.id = ANY($2::uuid[])`,
      [b.org, persons],
    );
    const ready = await Promise.all(
      accounts.map(async (acc) => {
        const who = await login(acc.email);
        const mine = await call(myOffers.GET, { path: P(`/me/offers`), params: { branch: b.id }, as: who });
        expect(mine.status).toBe(200);
        const arr = (Array.isArray(mine.body) ? mine.body : (mine.body.offers ?? mine.body.items)) as {
          id: string;
          slot: string;
          state: string;
        }[];
        const off = arr.find((o) => o.slot === slot && o.state === "pending");
        expect(off, JSON.stringify(mine.body).slice(0, 300)).toBeTruthy();
        return { who, id: off!.id };
      }),
    );
    const replies = await Promise.all(
      ready.map(({ who, id }) =>
        call(reply.POST, {
          path: P(`/offers/${id}/reply`),
          params: { branch: b.id, id },
          as: who,
          body: { accept: true },
        }),
      ),
    );
    expect(replies.filter((r) => r.status === 200)).toHaveLength(1);
    for (const r of replies.filter((r) => r.status !== 200)) expect(r.status).toBe(409);
    const after = await one<{ person: string }>(pool(), `SELECT person FROM slots WHERE org=$1 AND id=$2`, [
      b.org,
      slot,
    ]);
    expect(persons).toContain(after!.person);
    const n = await one<{ n: number }>(
      pool(),
      `SELECT count(*)::int AS n FROM bookings WHERE org=$1 AND slot=$2`,
      [b.org, slot],
    );
    expect(n!.n).toBe(1);
    const states = await q<{ state: string }>(pool(), `SELECT state FROM offers WHERE org=$1 AND slot=$2`, [
      b.org,
      slot,
    ]);
    expect(states.filter((x) => x.state === "accepted")).toHaveLength(1);
  }, 60000);
});
