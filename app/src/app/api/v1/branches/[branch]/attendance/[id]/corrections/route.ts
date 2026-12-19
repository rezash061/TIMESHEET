import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { CorrectionBody, requestCorrection } from "@/modules/attendance/service";
export const POST = api({ auth: "member", body: CorrectionBody, idempotent: true }, async (c) =>
  created(await requestCorrection(c.scope!, uuid.parse(c.params.id), c.body)),
);
