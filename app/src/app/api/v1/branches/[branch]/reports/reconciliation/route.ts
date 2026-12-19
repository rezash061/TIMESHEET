import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { reconciliation } from "@/modules/payments/service";
export const GET = api({ auth: "manager" }, async (c) => reconciliation(c.scope!));
