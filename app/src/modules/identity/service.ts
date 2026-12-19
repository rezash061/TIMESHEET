import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from "@simplewebauthn/server";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { one, pool, q, tx } from "@/shared/server/db";
import { AppError } from "@/shared/server/errors";
import { config, requireIntegration } from "@/shared/server/config";
import { createSession, type Session } from "@/shared/server/session";
import { randomToken, sha256 } from "@/shared/server/crypto";
import { audit } from "@/shared/server/audit";
import type { Scope } from "@/shared/server/authorize";

const SANDBOX_ISSUER = "sandbox://local";

function rp() {
  const u = new URL(config().APP_ORIGIN);
  return { rpID: u.hostname, origin: u.origin, rpName: "سرو" };
}

/* ---------------- sandbox identities (development / test only) ---------------- */

export async function sandboxIdentities() {
  if (!config().sandbox) return [];
  return q<{ id: string; name: string; email: string; memberships: string }>(
    pool(),
    `SELECT a.id,a.display_name AS name,a.email,
            coalesce(string_agg(DISTINCT o.name||' • '||CASE m.role WHEN 'manager' THEN 'مدیر' ELSE 'کارمند' END, '، '),'بدون عضویت') AS memberships
       FROM accounts a LEFT JOIN members m ON m.account=a.id AND m.active LEFT JOIN organizations o ON o.id=m.org
      WHERE a.issuer=$1 GROUP BY a.id ORDER BY min(o.name) NULLS LAST, a.display_name`,
    [SANDBOX_ISSUER],
  );
}

/** Sign in as a seeded sandbox identity. Privileges come only from stored memberships; there is no role selector. */
export async function sandboxLogin(account: string) {
  if (!config().sandbox) throw new AppError("NOT_FOUND", "not found");
  const a = await one<{ id: string }>(pool(), `SELECT id FROM accounts WHERE id=$1 AND issuer=$2`, [
    account,
    SANDBOX_ISSUER,
  ]);
  if (!a) throw new AppError("NOT_FOUND", "هویت آزمایشی پیدا نشد");
  await createSession(pool(), a.id, "sandbox");
  return { account: a.id };
}

/* ---------------- OIDC (authorization code + PKCE) ---------------- */

type Discovery = { authorization_endpoint: string; token_endpoint: string; jwks_uri: string; issuer: string };
let disco: Promise<Discovery> | undefined;
async function discovery() {
  requireIntegration("identity");
  const c = config();
  disco ??= fetch(`${c.OIDC_ISSUER.replace(/\/$/, "")}/.well-known/openid-configuration`).then((r) => {
    if (!r.ok) throw new AppError("UNAVAILABLE", "ارائه‌دهندهٔ هویت در دسترس نیست");
    return r.json() as Promise<Discovery>;
  });
  return disco;
}

export async function oidcStart(
  next: string,
  opts: { prompt?: "login"; context?: Record<string, unknown> } = {},
) {
  const c = config();
  if (!c.OIDC_ISSUER) throw new AppError("INTEGRATION_NOT_CONFIGURED", "ارائه‌دهندهٔ هویت پیکربندی نشده است");
  const d = await discovery();
  const state = randomToken(18),
    verifier = randomToken(32),
    nonce = randomToken(16);
  const challenge = Buffer.from(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)),
  ).toString("base64url");
  await q(
    pool(),
    `INSERT INTO auth_challenges(purpose,challenge,context,expires) VALUES('oidc',$1,$2,now()+interval '10 minutes')`,
    [sha256(state), JSON.stringify({ verifier, nonce, next: safeNext(next), ...opts.context })],
  );
  const u = new URL(d.authorization_endpoint);
  u.searchParams.set("response_type", "code");
  u.searchParams.set("client_id", c.OIDC_CLIENT_ID);
  u.searchParams.set("redirect_uri", `${c.APP_ORIGIN}/api/auth/oidc/callback`);
  u.searchParams.set("scope", "openid email profile");
  u.searchParams.set("state", state);
  u.searchParams.set("nonce", nonce);
  u.searchParams.set("code_challenge", challenge);
  u.searchParams.set("code_challenge_method", "S256");
  if (opts.prompt) {
    u.searchParams.set("prompt", opts.prompt);
    u.searchParams.set("max_age", "0");
  }
  return u.toString();
}

export async function oidcCallback(code: string, state: string) {
  const c = config();
  const d = await discovery();
  const ch = await one<{ id: string; context: { verifier: string; nonce: string; next: string } }>(
    pool(),
    `UPDATE auth_challenges SET used_at=now() WHERE purpose='oidc' AND challenge=$1 AND used_at IS NULL AND expires>now() RETURNING id,context`,
    [sha256(state)],
  );
  if (!ch) throw new AppError("FORBIDDEN", "درخواست ورود منقضی یا نامعتبر است");
  const tok = await fetch(d.token_endpoint, {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: `${c.APP_ORIGIN}/api/auth/oidc/callback`,
      client_id: c.OIDC_CLIENT_ID,
      client_secret: c.OIDC_CLIENT_SECRET,
      code_verifier: ch.context.verifier,
    }),
  });
  if (!tok.ok) throw new AppError("FORBIDDEN", "تبادل کد ورود ناموفق بود");
  const { id_token } = (await tok.json()) as { id_token: string };
  const { payload } = await jwtVerify(id_token, createRemoteJWKSet(new URL(d.jwks_uri)), {
    issuer: d.issuer,
    audience: c.OIDC_CLIENT_ID,
  });
  if (payload.nonce !== ch.context.nonce) throw new AppError("FORBIDDEN", "nonce نامعتبر است");
  const email = typeof payload.email === "string" ? payload.email.toLowerCase() : null;
  const verified = payload.email_verified === true;
  const name = (payload.name as string) || email || "کاربر";
  const acc = await one<{ id: string }>(
    pool(),
    `INSERT INTO accounts(issuer,subject,email,email_verified,display_name) VALUES($1,$2,$3,$4,$5)
     ON CONFLICT(issuer,subject) DO UPDATE SET email=EXCLUDED.email,email_verified=EXCLUDED.email_verified RETURNING id`,
    [d.issuer, payload.sub, email, verified, name],
  );
  await createSession(pool(), acc!.id, "oidc");
  return { next: ch.context.next };
}

export function safeNext(next: string | null | undefined) {
  if (!next || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return "/launch";
  return next;
}

/* ---------------- Passkeys (WebAuthn) ---------------- */

export async function passkeyRegisterOptions(session: Session) {
  if (Date.now() - new Date(session.authTime).getTime() > 15 * 60000)
    throw new AppError("STEP_UP_REQUIRED", "برای افزودن کلید ورود، ابتدا دوباره وارد شوید");
  const creds = await q<{ credential_id: string; transports: string[] }>(
    pool(),
    `SELECT credential_id,transports FROM webauthn_credentials WHERE account=$1 AND revoked_at IS NULL`,
    [session.account],
  );
  const o = await generateRegistrationOptions({
    ...rp(),
    userName: session.email ?? session.displayName,
    userDisplayName: session.displayName,
    userID: new TextEncoder().encode(session.account),
    attestationType: "none",
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
    excludeCredentials: creds.map((c) => ({ id: c.credential_id, transports: c.transports as never })),
  });
  await q(
    pool(),
    `INSERT INTO auth_challenges(account,purpose,challenge,expires) VALUES($1,'passkey.register',$2,now()+interval '5 minutes')`,
    [session.account, o.challenge],
  );
  return o;
}

export async function passkeyRegisterVerify(
  session: Session,
  response: RegistrationResponseJSON,
  nickname: string,
) {
  const ch = await one<{ challenge: string }>(
    pool(),
    `UPDATE auth_challenges SET used_at=now() WHERE id=(SELECT id FROM auth_challenges WHERE account=$1 AND purpose='passkey.register' AND used_at IS NULL AND expires>now() ORDER BY expires DESC LIMIT 1) RETURNING challenge`,
    [session.account],
  );
  if (!ch) throw new AppError("FORBIDDEN", "درخواست ثبت کلید منقضی شده است");
  const v = await verifyRegistrationResponse({
    response,
    expectedChallenge: ch.challenge,
    expectedOrigin: rp().origin,
    expectedRPID: rp().rpID,
    requireUserVerification: true,
  });
  if (!v.verified || !v.registrationInfo) throw new AppError("FORBIDDEN", "کلید ورود تأیید نشد");
  const { credential } = v.registrationInfo;
  await q(
    pool(),
    `INSERT INTO webauthn_credentials(account,credential_id,public_key,counter,transports,nickname) VALUES($1,$2,$3,$4,$5,$6)`,
    [
      session.account,
      credential.id,
      Buffer.from(credential.publicKey),
      credential.counter,
      credential.transports ?? [],
      nickname.slice(0, 60),
    ],
  );
  return { ok: true };
}

export async function listPasskeys(session: Session) {
  return q(
    pool(),
    `SELECT id,nickname,created_at AS "createdAt",last_used_at AS "lastUsedAt" FROM webauthn_credentials WHERE account=$1 AND revoked_at IS NULL ORDER BY created_at`,
    [session.account],
  );
}

export async function revokePasskey(session: Session, id: string) {
  const r = await q(
    pool(),
    `UPDATE webauthn_credentials SET revoked_at=now() WHERE account=$1 AND id=$2 AND revoked_at IS NULL RETURNING id`,
    [session.account, id],
  );
  if (!r.length) throw new AppError("NOT_FOUND", "کلید پیدا نشد");
  return { id };
}

async function verifyAssertion(response: AuthenticationResponseJSON, challenge: string, account?: string) {
  const cred = await one<{
    id: string;
    account: string;
    credential_id: string;
    public_key: Buffer;
    counter: number;
    transports: string[];
  }>(
    pool(),
    `SELECT id,account,credential_id,public_key,counter,transports FROM webauthn_credentials WHERE credential_id=$1 AND revoked_at IS NULL`,
    [response.id],
  );
  if (!cred || (account && cred.account !== account)) throw new AppError("FORBIDDEN", "کلید ورود شناخته نشد");
  const v = await verifyAuthenticationResponse({
    response,
    expectedChallenge: challenge,
    expectedOrigin: rp().origin,
    expectedRPID: rp().rpID,
    requireUserVerification: true,
    credential: {
      id: cred.credential_id,
      publicKey: new Uint8Array(cred.public_key),
      counter: Number(cred.counter),
      transports: cred.transports as never,
    },
  });
  if (!v.verified) throw new AppError("FORBIDDEN", "تأیید دستگاه ناموفق بود");
  await q(pool(), `UPDATE webauthn_credentials SET counter=$2,last_used_at=now() WHERE id=$1`, [
    cred.id,
    v.authenticationInfo.newCounter,
  ]);
  return cred.account;
}

export async function passkeyLoginOptions() {
  const o = await generateAuthenticationOptions({ rpID: rp().rpID, userVerification: "required" });
  const r = await one<{ id: string }>(
    pool(),
    `INSERT INTO auth_challenges(purpose,challenge,expires) VALUES('passkey.login',$1,now()+interval '5 minutes') RETURNING id`,
    [o.challenge],
  );
  return { ...o, challengeId: r!.id };
}

export async function passkeyLoginVerify(challengeId: string, response: AuthenticationResponseJSON) {
  const ch = await one<{ challenge: string }>(
    pool(),
    `UPDATE auth_challenges SET used_at=now() WHERE id=$1 AND purpose='passkey.login' AND used_at IS NULL AND expires>now() RETURNING challenge`,
    [challengeId],
  );
  if (!ch) throw new AppError("FORBIDDEN", "درخواست ورود منقضی شده است");
  const account = await verifyAssertion(response, ch.challenge);
  await createSession(pool(), account, "passkey");
  return { ok: true };
}

/* ---------------- Step-up (fresh verification bound to action + request) ---------------- */

export async function stepUpOptions(scope: Scope, action: string, requestId: string) {
  const creds = await q<{ credential_id: string; transports: string[] }>(
    pool(),
    `SELECT credential_id,transports FROM webauthn_credentials WHERE account=$1 AND revoked_at IS NULL`,
    [scope.account],
  );
  if (!creds.length) return { method: "reauth" as const };
  const o = await generateAuthenticationOptions({
    rpID: rp().rpID,
    userVerification: "required",
    allowCredentials: creds.map((c) => ({ id: c.credential_id, transports: c.transports as never })),
  });
  const r = await one<{ id: string }>(
    pool(),
    `INSERT INTO auth_challenges(account,purpose,challenge,context,expires) VALUES($1,'stepup',$2,$3,now()+interval '3 minutes') RETURNING id`,
    [
      scope.account,
      o.challenge,
      JSON.stringify({ org: scope.org, branch: scope.branch, member: scope.member, action, requestId }),
    ],
  );
  return { method: "passkey" as const, options: o, challengeId: r!.id };
}

export async function stepUpVerify(scope: Scope, challengeId: string, response: AuthenticationResponseJSON) {
  return tx(async (c) => {
    const ch = await one<{
      challenge: string;
      context: { branch: string; member: string; action: string; requestId: string };
    }>(
      c,
      `UPDATE auth_challenges SET used_at=now() WHERE id=$1 AND account=$2 AND purpose='stepup' AND used_at IS NULL AND expires>now() RETURNING challenge,context`,
      [challengeId, scope.account],
    );
    if (!ch || ch.context.branch !== scope.branch || ch.context.member !== scope.member)
      throw new AppError("FORBIDDEN", "درخواست تأیید منقضی شده است");
    await verifyAssertion(response, ch.challenge, scope.account);
    return issueProof(c, scope, ch.context.action, ch.context.requestId, "passkey");
  });
}

/** Sandbox-only equivalent of an identity-provider re-authentication (clearly labelled test mode). */
export async function stepUpSandbox(scope: Scope, action: string, requestId: string) {
  if (!config().sandbox)
    throw new AppError("FORBIDDEN", "در محیط عملیاتی فقط تأیید ارائه‌دهندهٔ هویت یا کلید ورود معتبر است");
  return tx(async (c) => issueProof(c, scope, action, requestId, "sandbox-reauth"));
}

async function issueProof(
  c: Parameters<typeof q>[0],
  scope: Scope,
  action: string,
  requestId: string,
  method: string,
) {
  const r = await one<{ id: string; expires: Date }>(
    c,
    `INSERT INTO step_up_proofs(org,branch,member,action,request_id,method,expires) VALUES($1,$2,$3,$4,$5,$6,now()+interval '2 minutes')
     ON CONFLICT(org,branch,member,action,request_id) DO UPDATE SET expires=EXCLUDED.expires RETURNING id,expires`,
    [scope.org, scope.branch, scope.member, action, requestId, method],
  );
  await audit(c, scope, scope.member, "stepup.issued", r!.id, { action, method });
  return { proof: r!.id, expires: r!.expires };
}
