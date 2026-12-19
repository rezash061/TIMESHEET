"use client";

import { startAuthentication } from "@simplewebauthn/browser";
import { call, ApiError } from "./api";

/**
 * Obtain a short-lived step-up proof bound to this member, branch, action and request id.
 * Passkey when the account has one; the sandbox re-auth only in test mode.
 */
export async function stepUp(
  branch: string,
  action: string,
  requestId: string,
  sandbox: boolean,
): Promise<string> {
  const path = `/api/v1/branches/${branch}/me/step-up`;
  const o = await call<{
    method: "passkey" | "reauth";
    options?: Parameters<typeof startAuthentication>[0]["optionsJSON"];
    challengeId?: string;
  }>("POST", path, { phase: "options", action, requestId });
  if (o.method === "passkey" && o.options && o.challengeId) {
    const response = await startAuthentication({ optionsJSON: o.options });
    const r = await call<{ proof: string }>("POST", path, {
      phase: "verify",
      challengeId: o.challengeId,
      response,
    });
    return r.proof;
  }
  if (sandbox) {
    const r = await call<{ proof: string }>("POST", path, { phase: "sandbox", action, requestId });
    return r.proof;
  }
  throw new ApiError(403, "STEP_UP_REQUIRED", "برای این کار ابتدا در «حساب و دستگاه» کلید عبور ثبت کنید.");
}
