import { beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { branchId, call, login, memberId, one, pool, q, type Who } from "./helpers";
import { addDays, localToUtc, todayIn } from "@/shared/time/zone";
import { flagMissingClockOut } from "@/modules/attendance/service";
import * as clock from "@/app/api/v1/branches/[branch]/clock/route";
import * as timeReport from "@/app/api/v1/branches/[branch]/reports/time/route";
import * as timeCsv from "@/app/api/v1/branches/[branch]/reports/time.csv/route";
import * as attendance from "@/app/api/v1/branches/[branch]/attendance/route";

const ZONE = "Asia/Tehran";
let b: { id: string; org: string };
let amir: Who, sara: Who;
let saraId: string;

beforeAll(async () => {
  b = await branchId("sarv-markazi");
  amir = await login("amir@sarv.example");
  sara = await login("sara@sarv.example");
  saraId = await memberId("sara@sarv.example", b.id);
});

/** Fixture: a booked shift on a past local day (start/end in local minutes) assigned to Sara. */
async function pastShift(day: string, startMin: number, endMin: number, breakMin: number, person = saraId) {
  const sc = (await one<{ id: string }>(
    pool(),
    `SELECT id FROM schedules WHERE branch=$1 AND state='published' ORDER BY created_at LIMIT 1`,
    [b.id],
  ))!;
  const skill = (await one<{ skill: string }>(
    pool(),
    `SELECT skill FROM qualifications WHERE branch=$1 AND person=$2 LIMIT 1`,
    [b.id, person],
  ))!.skill;
  const s0 = localToUtc(day, startMin, ZONE),
    s1 = localToUtc(day, endMin, ZONE);
  const sh = (await one<{ id: string }>(
    pool(),
    `INSERT INTO shifts(org,branch,origin,local_day,span,break_min,label,schedule) VALUES($1,$2,$3,$4,tstzrange($5,$6),$7,'آزمون',$8) RETURNING id`,
    [b.org, b.id, `test:${randomUUID()}`, day, s0, s1, breakMin, sc.id],
  ))!;
  const sl = (await one<{ id: string }>(
    pool(),
    `INSERT INTO slots(org,branch,ordinal,shift,skill,person) VALUES($1,$2,1,$3,$4,$5) RETURNING id`,
    [b.org, b.id, sh.id, skill, person],
  ))!;
  await q(
    pool(),
    `INSERT INTO bookings(org,branch,span,blocking,slot,person) VALUES($1,$2,tstzrange($3,$4),tstzrange($3,$4),$5,$6)`,
    [b.org, b.id, s0, s1, sl.id, person],
  );
  return { slot: sl.id, s0, s1 };
}

describe("attendance", () => {
  it("reproduces the PRD example: 08:10–15:20 with a 30-minute break is 6h40 net", async () => {
    const day = addDays(todayIn(ZONE), -30);
    const { slot } = await pastShift(day, 8 * 60, 15 * 60, 30);
    const e = (await one<{ id: string }>(
      pool(),
      `INSERT INTO attendance(org,branch,started,ended,state,person,slot) VALUES($1,$2,$3,$4,'closed',$5,$6) RETURNING id`,
      [b.org, b.id, localToUtc(day, 8 * 60 + 10, ZONE), localToUtc(day, 15 * 60 + 20, ZONE), saraId, slot],
    ))!;
    await q(pool(), `INSERT INTO breaks(org,branch,started,ended,entry) VALUES($1,$2,$3,$4,$5)`, [
      b.org,
      b.id,
      localToUtc(day, 11 * 60, ZONE),
      localToUtc(day, 11 * 60 + 30, ZONE),
      e.id,
    ]);
    const r = await call(timeReport.GET, {
      path: `/api/v1/branches/${b.id}/reports/time?from=${day}&until=${addDays(day, 1)}`,
      params: { branch: b.id },
      as: amir,
    });
    expect(r.status).toBe(200);
    const row = (
      r.body as {
        person: string;
        day: string;
        workedMin: number;
        scheduledMin: number;
        lateMin: number;
        deltaMin: number;
      }[]
    ).find((x) => x.person === saraId && x.day === day);
    expect(row).toMatchObject({
      workedMin: 400,
      scheduledMin: 390,
      lateMin: 10,
      deltaMin: 10,
      approval: "pending",
    });
    const csv = await call(timeCsv.GET, {
      path: `/api/v1/branches/${b.id}/reports/time.csv?from=${day}&until=${addDays(day, 1)}`,
      params: { branch: b.id },
      as: amir,
    });
    expect(csv.status).toBe(200);
    expect(String(csv.body)).toMatch(new RegExp(`${day},390,400,10,10`));
  });

  it("flags a missing clock-out once the shift ended more than two hours ago", async () => {
    const day = addDays(todayIn(ZONE), -31);
    // a person with no later entries: an open entry's range is unbounded and must not overlap other entries
    const raha = await memberId("raha@sarv.example", b.id);
    const { slot, s0 } = await pastShift(day, 9 * 60, 13 * 60, 0, raha);
    const e = (await one<{ id: string }>(
      pool(),
      `INSERT INTO attendance(org,branch,started,state,person,slot) VALUES($1,$2,$3,'open',$4,$5) RETURNING id`,
      [b.org, b.id, s0, raha, slot],
    ))!;
    const flagged = await flagMissingClockOut();
    expect(flagged.map((x) => x.id)).toContain(e.id);
    const again = await flagMissingClockOut();
    expect(again.map((x) => x.id)).not.toContain(e.id);
    const row = await one<{ flags: string[] }>(pool(), `SELECT flags FROM attendance WHERE id=$1`, [e.id]);
    expect(row!.flags).toEqual(["missing_out"]);
    // open entries never count as worked time
    const r = await call(timeReport.GET, {
      path: `/api/v1/branches/${b.id}/reports/time?from=${day}&until=${addDays(day, 1)}`,
      params: { branch: b.id },
      as: amir,
    });
    const rep = (r.body as { person: string; workedMin: number; approval: string }[]).find(
      (x) => x.person === raha,
    );
    expect(rep).toMatchObject({ workedMin: 0, approval: "open" });
    await q(pool(), `UPDATE attendance SET ended=started+interval '4 hours', state='closed' WHERE id=$1`, [
      e.id,
    ]);
  });

  it("enforces the clock state machine and replays duplicate taps", async () => {
    const P = `/api/v1/branches/${b.id}/clock`;
    const tap = (action: string, idem?: string) =>
      call(clock.POST, {
        path: P,
        params: { branch: b.id },
        as: sara,
        body: { action, requestId: randomUUID() },
        idem,
      });
    const key = randomUUID();
    const inBody = { action: "in", requestId: randomUUID() };
    const first = await call(clock.POST, {
      path: P,
      params: { branch: b.id },
      as: sara,
      body: inBody,
      idem: key,
    });
    expect(first.status).toBe(200);
    const replay = await call(clock.POST, {
      path: P,
      params: { branch: b.id },
      as: sara,
      body: inBody,
      idem: key,
    });
    expect(replay.status).toBe(200);
    expect(replay.headers.get("idempotent-replay")).toBe("true");
    expect((await tap("in")).status).toBe(409);
    expect((await tap("breakEnd")).status).toBe(409);
    expect((await tap("breakStart")).status).toBe(200);
    expect((await tap("out")).status).toBe(409);
    expect((await tap("breakEnd")).status).toBe(200);
    expect((await tap("out")).status).toBe(200);
    expect((await tap("out")).status).toBe(409);
    const today = todayIn(ZONE);
    const mine = await call(attendance.GET, {
      path: `/api/v1/branches/${b.id}/attendance?from=${today}&until=${addDays(today, 1)}`,
      params: { branch: b.id },
      as: sara,
    });
    expect(mine.status).toBe(200);
    const persons = new Set((mine.body as { person: string }[]).map((x) => x.person));
    expect([...persons]).toEqual([saraId]);
  });

  it("concurrent clock-in taps create a single open entry", async () => {
    const leila = await login("leila@sarv.example");
    const leilaId = await memberId("leila@sarv.example", b.id);
    const P = `/api/v1/branches/${b.id}/clock`;
    const rs = await Promise.all(
      [0, 1, 2].map(() =>
        call(clock.POST, {
          path: P,
          params: { branch: b.id },
          as: leila,
          body: { action: "in", requestId: randomUUID() },
        }),
      ),
    );
    expect(rs.filter((r) => r.status === 200)).toHaveLength(1);
    const open = await one<{ n: number }>(
      pool(),
      `SELECT count(*)::int AS n FROM attendance WHERE person=$1 AND ended IS NULL`,
      [leilaId],
    );
    expect(open!.n).toBe(1);
  });
});
