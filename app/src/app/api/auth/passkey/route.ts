import { z } from "zod";
import { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";

import {
  listPasskeys,
  passkeyLoginOptions,
  passkeyLoginVerify,
  passkeyRegisterOptions,
  passkeyRegisterVerify,
  revokePasskey,
} from "@/modules/identity/service";
import { readSessionFromToken, SID } from "@/shared/server/session";
import { AppError } from "@/shared/server/errors";
const Body = z.discriminatedUnion("phase", [
  z.object({ phase: z.literal("login-options") }),
  z.object({ phase: z.literal("login-verify"), challengeId: uuid, response: z.any() }),
  z.object({ phase: z.literal("register-options") }),
  z.object({
    phase: z.literal("register-verify"),
    response: z.any(),
    nickname: z.string().max(60).default(""),
  }),
  z.object({ phase: z.literal("revoke"), id: uuid }),
]);
export const GET = api({ auth: "session" }, async (c) => listPasskeys(c.session!));
export const POST = api({ auth: "public", body: Body, rate: { limit: 30, windowSec: 300 } }, async (c) => {
  const b = c.body;
  if (b.phase === "login-options") return passkeyLoginOptions();
  if (b.phase === "login-verify") return passkeyLoginVerify(b.challengeId, b.response);
  const s = await readSessionFromToken(c.req.cookies.get(SID)?.value);
  if (!s) throw new AppError("UNAUTHENTICATED", "ابتدا وارد شوید");
  if (c.req.headers.get("x-csrf-token") !== s.csrf)
    throw new AppError("FORBIDDEN", "توکن امنیتی نامعتبر است");
  if (b.phase === "register-options") return passkeyRegisterOptions(s);
  if (b.phase === "register-verify") return passkeyRegisterVerify(s, b.response, b.nickname);
  return revokePasskey(s, b.id);
});
