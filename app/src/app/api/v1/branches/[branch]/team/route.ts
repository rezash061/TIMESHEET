import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { listTeam } from "@/modules/workforce/service";
export const GET = api({ auth: "manager" }, async (c) => listTeam(c.scope!));
