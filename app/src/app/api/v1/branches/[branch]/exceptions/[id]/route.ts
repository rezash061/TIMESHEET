import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import { deleteException } from "@/modules/workforce/service";
export const DELETE = api({ auth: "manager", idempotent: true }, async (c) =>
  deleteException(c.scope!, uuid.parse(c.params.id)),
);
