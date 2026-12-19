import "server-only";
import { cookies } from "next/headers";
import { readGuest } from "@/shared/server/handler";
import { GUEST } from "@/shared/server/session";

export async function currentGuest() {
  return readGuest((await cookies()).get(GUEST)?.value);
}
