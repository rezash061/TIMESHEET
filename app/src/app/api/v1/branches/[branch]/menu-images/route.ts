import { api, created } from "@/shared/server/handler";
import { saveMenuImage } from "@/modules/catalog/media";
import { AppError } from "@/shared/server/errors";
export const POST = api({ auth: "manager", rate: { limit: 30, windowSec: 600 } }, async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError("BAD_REQUEST", "فایل تصویر لازم است");
  return created(await saveMenuImage(c.scope!, file));
});
