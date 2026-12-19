import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { needsReminder, sendReminders } from "@/modules/availability/service";
export const GET = api({ auth: "manager" }, async (c) => needsReminder(c.scope!));
export const POST = api(
  { auth: "manager", body: z.object({ members: z.array(uuid).min(1).max(200) }), idempotent: true },
  async (c) => sendReminders(c.scope!, c.body.members),
);
