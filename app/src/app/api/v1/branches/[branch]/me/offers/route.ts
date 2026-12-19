import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { myOffers } from "@/modules/reporting/dashboard";
export const GET = api({ auth: "member" }, async (c) => myOffers(c.scope!));
