import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { publishReview } from "@/modules/scheduling/application/review";
export const GET = api({ auth: "manager" }, async (c) => publishReview(c.scope!, uuid.parse(c.params.id)));
