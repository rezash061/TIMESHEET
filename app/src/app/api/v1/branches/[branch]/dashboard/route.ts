import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { managerToday } from "@/modules/reporting/dashboard";
export const GET = api({ auth: "manager" }, async (c) => managerToday(c.scope!));
