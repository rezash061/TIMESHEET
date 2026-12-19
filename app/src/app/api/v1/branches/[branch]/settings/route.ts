import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { getSettings, updateSettings, SettingsUpdate } from "@/modules/tenancy/service";
export const GET = api({ auth: "manager" }, async (c) => getSettings(c.scope!));
export const PUT = api(
  { auth: "manager", body: SettingsUpdate, idempotent: true, requireIfMatch: true },
  async (c) => updateSettings(c.scope!, c.body, c.ifMatch),
);
