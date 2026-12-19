import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { candidates } from "@/modules/scheduling/application/review";
export const GET = api({ auth: "manager" }, async (c) => candidates(c.scope!, uuid.parse(c.params.id)));
