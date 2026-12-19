import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { tableQr } from "@/modules/catalog/service";
export const GET = api({ auth: "manager" }, async (c) => tableQr(c.scope!, uuid.parse(c.params.id)));
