import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { memberPeriods } from "@/modules/availability/service";
export const GET = api({ auth: "manager" }, async (c) => memberPeriods(c.scope!, uuid.parse(c.params.id)));
