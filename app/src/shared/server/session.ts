import { cookies } from "next/headers";
import type { Db } from "./db";
import { one, pool, q } from "./db";
import { randomToken, sha256 } from "./crypto";
import { config } from "./config";

export const SID = "sarv_sid";
export const CSRF = "sarv_csrf";
export const GUEST = "sarv_guest";
const TTL_H = 12;

export type Session = {
  account: string;
  displayName: string;
  email: string | null;
  csrf: string;
  authMethod: string;
  authTime: Date;
  idHash: string;
};

export function cookieBase() {
  const secure = config().APP_ORIGIN.startsWith("https://");
  return { httpOnly: true, secure, sameSite: "lax" as const, path: "/" };
}

export async function createSession(db: Db, account: string, method: string) {
  const sid = randomToken(32);
  const csrf = randomToken(18);
  await q(
    db,
    `INSERT INTO sessions(id_hash,account,csrf,expires,auth_method) VALUES($1,$2,$3,now()+make_interval(hours=>$4),$5)`,
    [sha256(sid), account, csrf, TTL_H, method],
  );
  const jar = await cookies();
  jar.set(SID, sid, { ...cookieBase(), maxAge: TTL_H * 3600 });
  jar.set(CSRF, csrf, { ...cookieBase(), httpOnly: false, maxAge: TTL_H * 3600 });
  return { sid, csrf };
}

export async function readSessionFromToken(sid: string | undefined): Promise<Session | undefined> {
  if (!sid || sid.length > 100) return undefined;
  const row = await one<{
    account: string;
    display_name: string;
    email: string | null;
    csrf: string;
    auth_method: string;
    auth_time: Date;
    id_hash: string;
  }>(
    pool(),
    `SELECT s.account,a.display_name,a.email,s.csrf,s.auth_method,s.auth_time,s.id_hash FROM sessions s JOIN accounts a ON a.id=s.account
     WHERE s.id_hash=$1 AND s.revoked_at IS NULL AND s.expires>now()`,
    [sha256(sid)],
  );
  if (!row) return undefined;
  return {
    account: row.account,
    displayName: row.display_name,
    email: row.email,
    csrf: row.csrf,
    authMethod: row.auth_method,
    authTime: row.auth_time,
    idHash: row.id_hash,
  };
}

/** For Server Components and route handlers. */
export async function currentSession(): Promise<Session | undefined> {
  const jar = await cookies();
  return readSessionFromToken(jar.get(SID)?.value);
}

export async function destroySession() {
  const jar = await cookies();
  const sid = jar.get(SID)?.value;
  if (sid) {
    const s = await readSessionFromToken(sid);
    await q(pool(), `UPDATE sessions SET revoked_at=now() WHERE id_hash=$1`, [sha256(sid)]);
    // Shared-device handoff: revoke push subscriptions bound to this account's memberships on logout.
    if (s)
      await q(
        pool(),
        `UPDATE push_subscriptions p SET revoked_at=now() FROM members m
         WHERE m.org=p.org AND m.branch=p.branch AND m.id=p.member AND m.account=$1 AND p.revoked_at IS NULL`,
        [s.account],
      );
  }
  jar.delete(SID);
  jar.delete(CSRF);
}
