import { api } from "@/shared/server/handler";
import { readMenuImage } from "@/modules/catalog/media";
import { uuid } from "@/shared/server/handler";
export const GET = api({ auth: "public" }, async (c) => {
  const f = await readMenuImage(uuid.parse(c.params.id));
  return new Response(new Uint8Array(f.body), {
    headers: {
      "content-type": f.mime,
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
});
