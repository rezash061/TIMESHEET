import type { Db } from "./db";
import { q } from "./db";

export async function audit(
  db: Db,
  s: { org: string; branch: string },
  actor: string,
  action: string,
  entity: string,
  detail: Record<string, unknown> = {},
) {
  await q(db, `INSERT INTO audit_log(org,branch,actor,action,entity,detail) VALUES($1,$2,$3,$4,$5,$6)`, [
    s.org,
    s.branch,
    actor,
    action,
    entity,
    JSON.stringify(detail),
  ]);
}

/** In-app notification inserted in the same transaction as the change. A push job is queued after commit. */
export async function notify(
  db: Db,
  s: { org: string; branch: string },
  person: string,
  kind: string,
  body: { title: string; text?: string },
  link?: string,
) {
  const rows = await q<{ id: string }>(
    db,
    `INSERT INTO notifications(org,branch,person,kind,body,link) VALUES($1,$2,$3,$4,$5,$6) RETURNING id`,
    [s.org, s.branch, person, kind, JSON.stringify(body), link ?? null],
  );
  const id = rows[0].id;
  await q(
    db,
    `INSERT INTO jobs(org,branch,kind,payload,state,dedupe) VALUES($1,$2,'notify',$3,'queued',$4) ON CONFLICT DO NOTHING`,
    [s.org, s.branch, JSON.stringify({ notification: id }), `notify:${id}`],
  );
  return id;
}
