import * as webpush from "web-push";
import { z } from "zod";
import { one, pool, q } from "@/shared/server/db";
import { notFound } from "@/shared/server/errors";
import { registerJob, type JobRow } from "@/shared/server/jobs";
import { config, requireIntegration } from "@/shared/server/config";
import { sha256 } from "@/shared/server/crypto";
import type { Scope } from "@/shared/server/authorize";

export async function myNotices(scope: Scope) {
  return q(
    pool(),
    `SELECT id,kind,body,link,seen_at AS "seenAt",created_at AS "createdAt" FROM notifications WHERE org=$1 AND branch=$2 AND person=$3 ORDER BY created_at DESC LIMIT 100`,
    [scope.org, scope.branch, scope.member],
  );
}

export async function unreadCount(scope: Scope) {
  const r = await one<{ n: number }>(
    pool(),
    `SELECT count(*)::int AS n FROM notifications WHERE org=$1 AND branch=$2 AND person=$3 AND seen_at IS NULL`,
    [scope.org, scope.branch, scope.member],
  );
  return r!.n;
}

export async function markRead(scope: Scope, id: string) {
  const r = await q(
    pool(),
    `UPDATE notifications SET seen_at=coalesce(seen_at,now()), rev=rev+1 WHERE org=$1 AND branch=$2 AND person=$3 AND id=$4 RETURNING id`,
    [scope.org, scope.branch, scope.member, id],
  );
  if (!r.length) throw notFound("اعلان");
  return { id };
}

export const PushBody = z.object({
  deviceId: z.string().min(8).max(80),
  topics: z.array(z.enum(["schedule", "offers", "orders", "leave"])).max(4),
  subscription: z.object({
    endpoint: z.string().url().max(800),
    keys: z.object({ p256dh: z.string().max(200), auth: z.string().max(100) }),
  }),
});

export async function savePush(scope: Scope, body: z.infer<typeof PushBody>) {
  const h = sha256(body.subscription.endpoint);
  // shared device: the same endpoint can belong to only one member at a time
  await q(
    pool(),
    `UPDATE push_subscriptions SET revoked_at=now() WHERE endpoint_hash=$1 AND member<>$2 AND revoked_at IS NULL`,
    [h, scope.member],
  );
  const r = await one<{ id: string }>(
    pool(),
    `INSERT INTO push_subscriptions(org,branch,member,endpoint_hash,subscription,topics,device_id) VALUES($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT(org,branch,endpoint_hash) DO UPDATE SET member=EXCLUDED.member, subscription=EXCLUDED.subscription, topics=EXCLUDED.topics, device_id=EXCLUDED.device_id, updated_at=now(), revoked_at=NULL, rev=push_subscriptions.rev+1
     RETURNING id`,
    [scope.org, scope.branch, scope.member, h, JSON.stringify(body.subscription), body.topics, body.deviceId],
  );
  return { id: r!.id, topics: body.topics };
}

export async function deletePush(scope: Scope, id: string) {
  const r = await q(
    pool(),
    `UPDATE push_subscriptions SET revoked_at=now(), rev=rev+1 WHERE org=$1 AND branch=$2 AND member=$3 AND id=$4 AND revoked_at IS NULL RETURNING id`,
    [scope.org, scope.branch, scope.member, id],
  );
  if (!r.length) throw notFound("اشتراک");
  return { id };
}

export async function myPush(scope: Scope) {
  return q(
    pool(),
    `SELECT id,topics,device_id AS "deviceId",updated_at AS "updatedAt" FROM push_subscriptions WHERE org=$1 AND branch=$2 AND member=$3 AND revoked_at IS NULL`,
    [scope.org, scope.branch, scope.member],
  );
}

const TOPIC: Record<string, string> = {
  "schedule.published": "schedule",
  "shift.assigned": "schedule",
  offer: "offers",
  "offer.closed": "offers",
  "order.new": "orders",
  "leave.decided": "leave",
};

/** Web Push after commit. Lock-screen text is generic: no leave reasons, amounts or names. */
registerJob("notify", async (job: JobRow) => {
  const id = (job.payload as { notification: string }).notification;
  const n = await one<{ person: string; kind: string; link: string | null }>(
    pool(),
    `SELECT person,kind,link FROM notifications WHERE org=$1 AND branch=$2 AND id=$3`,
    [job.org, job.branch, id],
  );
  if (!n) return { skipped: "missing" };
  const topic = TOPIC[n.kind];
  if (!topic || !requireIntegration("push")) return { skipped: "push-not-configured-or-topic" };
  const c = config();
  webpush.setVapidDetails(c.VAPID_SUBJECT, c.VAPID_PUBLIC_KEY, c.VAPID_PRIVATE_KEY);
  const subs = await q<{ id: string; subscription: webpush.PushSubscription }>(
    pool(),
    `SELECT id,subscription FROM push_subscriptions WHERE org=$1 AND branch=$2 AND member=$3 AND revoked_at IS NULL AND $4=ANY(topics)`,
    [job.org, job.branch, n.person, topic],
  );
  let sent = 0;
  for (const s of subs) {
    try {
      await webpush.sendNotification(
        s.subscription,
        JSON.stringify({ title: "سرو", body: "اعلان تازه دارید", link: n.link ?? "/launch" }),
        { TTL: 3600 },
      );
      sent++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410)
        await q(pool(), `UPDATE push_subscriptions SET revoked_at=now() WHERE org=$1 AND id=$2`, [
          job.org,
          s.id,
        ]);
    }
  }
  return { sent };
});
