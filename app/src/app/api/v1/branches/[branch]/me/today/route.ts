import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { staffToday } from "@/modules/reporting/dashboard";
import { myClockState } from "@/modules/attendance/service";
import { unreadCount } from "@/modules/notifications/service";
export const GET = api({ auth: "member" }, async (c) => ({
  ...(await staffToday(c.scope!)),
  clock: await myClockState(c.scope!),
  unread: await unreadCount(c.scope!),
}));
