import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { ClockBody, clock, myClockState } from "@/modules/attendance/service";
export const GET = api({ auth: "member" }, async (c) => myClockState(c.scope!));
export const POST = api(
  { auth: "member", body: ClockBody, idempotent: true, rate: { limit: 30, windowSec: 60 } },
  async (c) => clock(c.scope!, c.body, c.req.headers.get("x-step-up")),
);
