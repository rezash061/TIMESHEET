import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { myNotices } from "@/modules/notifications/service";
export const GET = api({ auth: "member" }, async (c) => myNotices(c.scope!));
