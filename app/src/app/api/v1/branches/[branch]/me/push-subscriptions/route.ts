import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { PushBody, myPush, savePush } from "@/modules/notifications/service";
export const GET = api({ auth: "member" }, async (c) => myPush(c.scope!));
export const POST = api({ auth: "member", body: PushBody, idempotent: true }, async (c) =>
  created(await savePush(c.scope!, c.body)),
);
