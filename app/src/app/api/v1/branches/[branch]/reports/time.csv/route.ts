import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

function csv(body: string, name: string) {
  return new Response(body, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store",
    },
  });
}

import { timeCsv } from "@/modules/attendance/service";
export const GET = api({ auth: "manager" }, async (c) => {
  const from = isoDate.parse(c.query.get("from")),
    until = isoDate.parse(c.query.get("until"));
  return csv(await timeCsv(c.scope!, from, until), `time-${from}-${until}.csv`);
});
