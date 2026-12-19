# Generates thin Next.js route handlers. Each handler: auth/scope -> zod -> service. Run once; files are then committed.
import os, textwrap
R = {}
def route(path, body):
    R[path] = textwrap.dedent(body).strip() + "\n"

H = 'import { z } from "zod";\nimport { api, created, accepted, uuid, isoDate } from "@/shared/server/handler";\n'

B = "src/app/api/v1"
route(f"{B}/organizations", H + '''
import { OrgCreate, createOrganization } from "@/modules/tenancy/service";
export const POST = api({ auth: "session", body: OrgCreate, idempotent: true, rate: { limit: 10, windowSec: 600 } }, async (c) => created(await createOrganization(c.session!, c.body)));
''')
route(f"{B}/invites/accept", H + '''
import { acceptInvite } from "@/modules/tenancy/service";
export const POST = api({ auth: "session", body: z.object({ token: z.string().min(10).max(100) }), idempotent: true, rate: { limit: 20, windowSec: 600 } }, async (c) => acceptInvite(c.session!, c.body.token));
''')
route(f"{B}/me/branches", H + '''
import { myBranches } from "@/shared/server/authorize";
import { pool } from "@/shared/server/db";
export const GET = api({ auth: "session" }, async (c) => ({ account: { id: c.session!.account, name: c.session!.displayName }, branches: await myBranches(pool(), c.session!.account) }));
''')
Bb = f"{B}/branches/[branch]"
route(f"{Bb}/settings", H + '''
import { getSettings, updateSettings, SettingsUpdate } from "@/modules/tenancy/service";
export const GET = api({ auth: "manager" }, async (c) => getSettings(c.scope!));
export const PUT = api({ auth: "manager", body: SettingsUpdate, idempotent: true, requireIfMatch: true }, async (c) => updateSettings(c.scope!, c.body, c.ifMatch));
''')
route(f"{Bb}/dashboard", H + '''
import { managerToday } from "@/modules/reporting/dashboard";
export const GET = api({ auth: "manager" }, async (c) => managerToday(c.scope!));
''')
route(f"{Bb}/invites", H + '''
import { InviteCreate, createInvite, listInvites } from "@/modules/tenancy/service";
export const GET = api({ auth: "manager" }, async (c) => listInvites(c.scope!));
export const POST = api({ auth: "manager", body: InviteCreate, idempotent: true }, async (c) => created(await createInvite(c.scope!, c.body)));
''')
route(f"{Bb}/invites/[id]", H + '''
import { revokeInvite } from "@/modules/tenancy/service";
export const DELETE = api({ auth: "manager", idempotent: true }, async (c) => revokeInvite(c.scope!, uuid.parse(c.params.id)));
''')
route(f"{Bb}/team", H + '''
import { listTeam } from "@/modules/workforce/service";
export const GET = api({ auth: "manager" }, async (c) => listTeam(c.scope!));
''')
route(f"{Bb}/team/[id]", H + '''
import { MemberPatch, patchMember } from "@/modules/workforce/service";
export const PATCH = api({ auth: "manager", body: MemberPatch, idempotent: true, requireIfMatch: true }, async (c) => patchMember(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch));
''')
route(f"{Bb}/team/[id]/availability", H + '''
import { memberPeriods } from "@/modules/availability/service";
export const GET = api({ auth: "manager" }, async (c) => memberPeriods(c.scope!, uuid.parse(c.params.id)));
''')
route(f"{Bb}/skills", H + '''
import { createSkill, listSkills } from "@/modules/workforce/service";
export const GET = api({ auth: "member" }, async (c) => listSkills(c.scope!));
export const POST = api({ auth: "manager", body: z.object({ name: z.string().trim().min(2).max(40) }), idempotent: true }, async (c) => created(await createSkill(c.scope!, c.body.name)));
''')
route(f"{Bb}/templates", H + '''
import { TemplateBody, createTemplate, listTemplates } from "@/modules/workforce/service";
export const GET = api({ auth: "member" }, async (c) => listTemplates(c.scope!));
export const POST = api({ auth: "manager", body: TemplateBody, idempotent: true }, async (c) => created(await createTemplate(c.scope!, c.body)));
''')
route(f"{Bb}/templates/[id]", H + '''
import { TemplateBody, archiveTemplate, updateTemplate } from "@/modules/workforce/service";
export const PUT = api({ auth: "manager", body: TemplateBody, idempotent: true, requireIfMatch: true }, async (c) => updateTemplate(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch));
export const DELETE = api({ auth: "manager", idempotent: true }, async (c) => archiveTemplate(c.scope!, uuid.parse(c.params.id)));
''')
route(f"{Bb}/exceptions", H + '''
import { ExceptionBody, createException, listExceptions } from "@/modules/workforce/service";
import { addDays, todayIn } from "@/shared/time/zone";
export const GET = api({ auth: "manager" }, async (c) => {
  const from = isoDate.parse(c.query.get("from") ?? todayIn(c.scope!.zone));
  return listExceptions(c.scope!, from, isoDate.parse(c.query.get("until") ?? addDays(from, 42)));
});
export const POST = api({ auth: "manager", body: ExceptionBody, idempotent: true }, async (c) => created(await createException(c.scope!, c.body)));
''')
route(f"{Bb}/exceptions/[id]", H + '''
import { deleteException } from "@/modules/workforce/service";
export const DELETE = api({ auth: "manager", idempotent: true }, async (c) => deleteException(c.scope!, uuid.parse(c.params.id)));
''')
route(f"{Bb}/me/availability", H + '''
import { PeriodBody, createPeriod, listMyPeriods } from "@/modules/availability/service";
export const GET = api({ auth: "member" }, async (c) => listMyPeriods(c.scope!));
export const POST = api({ auth: "member", body: PeriodBody, idempotent: true }, async (c) => created(await createPeriod(c.scope!, c.body)));
''')
route(f"{Bb}/me/availability/[id]", H + '''
import { PeriodBody, deletePeriod, updatePeriod } from "@/modules/availability/service";
export const PUT = api({ auth: "member", body: PeriodBody, idempotent: true, requireIfMatch: true }, async (c) => updatePeriod(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch));
export const DELETE = api({ auth: "member", idempotent: true }, async (c) => deletePeriod(c.scope!, uuid.parse(c.params.id)));
''')
route(f"{Bb}/reminders", H + '''
import { needsReminder, sendReminders } from "@/modules/availability/service";
export const GET = api({ auth: "manager" }, async (c) => needsReminder(c.scope!));
export const POST = api({ auth: "manager", body: z.object({ members: z.array(uuid).min(1).max(200) }), idempotent: true }, async (c) => sendReminders(c.scope!, c.body.members));
''')
route(f"{Bb}/leaves", H + '''
import { listLeaves, requestLeave } from "@/modules/scheduling/application/leave";
export const GET = api({ auth: "member" }, async (c) => listLeaves(c.scope!, c.scope!.role !== "manager" || c.query.get("mine") === "1"));
export const POST = api({ auth: "member", body: z.object({ start: z.string().datetime({ offset: true }), end: z.string().datetime({ offset: true }), reason: z.string().max(500).optional() }), idempotent: true }, async (c) => created(await requestLeave(c.scope!, c.body)));
''')
route(f"{Bb}/leaves/[id]", H + '''
import { cancelLeave } from "@/modules/scheduling/application/leave";
export const DELETE = api({ auth: "member", idempotent: true }, async (c) => cancelLeave(c.scope!, uuid.parse(c.params.id)));
''')
route(f"{Bb}/leaves/[id]/decision", H + '''
import { decideLeave } from "@/modules/scheduling/application/leave";
export const POST = api({ auth: "manager", body: z.object({ approve: z.boolean(), note: z.string().max(300).optional() }), idempotent: true }, async (c) => decideLeave(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch));
''')
route(f"{Bb}/schedules/generate", H + '''
import { requestGenerate } from "@/modules/scheduling/application/generate";
export const POST = api({ auth: "manager", body: z.object({ week: isoDate, base: uuid.optional(), lockedSlots: z.array(uuid).max(500).default([]) }), idempotent: true, rate: { limit: 30, windowSec: 600 } }, async (c) => accepted(await requestGenerate(c.scope!, c.body, c.idemKey!)));
''')
route(f"{Bb}/jobs/[id]", H + '''
import { one, pool } from "@/shared/server/db";
import { notFound } from "@/shared/server/errors";
export const GET = api({ auth: "manager" }, async (c) => {
  const j = await one(pool(), `SELECT id,kind,state,attempts,created_at AS "createdAt",run_at AS "runAt",result,error FROM jobs WHERE org=$1 AND branch=$2 AND id=$3`, [c.scope!.org, c.scope!.branch, uuid.parse(c.params.id)]);
  if (!j) throw notFound("کار");
  return j;
});
''')
route(f"{Bb}/schedules", H + '''
import { weekReadiness } from "@/modules/reporting/dashboard";
export const GET = api({ auth: "manager" }, async (c) => weekReadiness(c.scope!, isoDate.parse(c.query.get("week"))));
''')
route(f"{Bb}/schedules/[id]", H + '''
import { scheduleBoard } from "@/modules/reporting/dashboard";
import { notFound } from "@/shared/server/errors";
export const GET = api({ auth: "manager" }, async (c) => {
  const b = await scheduleBoard(c.scope!, uuid.parse(c.params.id));
  if (!b) throw notFound("برنامه");
  return b;
});
''')
route(f"{Bb}/schedules/[id]/review", H + '''
import { publishReview } from "@/modules/scheduling/application/review";
export const GET = api({ auth: "manager" }, async (c) => publishReview(c.scope!, uuid.parse(c.params.id)));
''')
route(f"{Bb}/schedules/[id]/slots/[slot]", H + '''
import { patchSlot } from "@/modules/scheduling/application/review";
export const PATCH = api({ auth: "manager", body: z.object({ person: uuid.nullable(), locked: z.boolean().default(false) }), idempotent: true, requireIfMatch: true }, async (c) => patchSlot(c.scope!, uuid.parse(c.params.id), uuid.parse(c.params.slot), c.body, c.ifMatch));
''')
route(f"{Bb}/schedules/[id]/publish", H + '''
import { publish } from "@/modules/scheduling/application/review";
export const POST = api({ auth: "manager", body: z.object({ allowGaps: z.boolean().default(false) }), idempotent: true, requireIfMatch: true }, async (c) => publish(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch));
''')
route(f"{Bb}/me/shifts", H + '''
import { myShifts } from "@/modules/reporting/dashboard";
import { addDays, todayIn } from "@/shared/time/zone";
export const GET = api({ auth: "member" }, async (c) => {
  const from = isoDate.parse(c.query.get("from") ?? todayIn(c.scope!.zone));
  return myShifts(c.scope!, from, isoDate.parse(c.query.get("until") ?? addDays(from, 7)));
});
''')
route(f"{Bb}/me/today", H + '''
import { staffToday } from "@/modules/reporting/dashboard";
import { myClockState } from "@/modules/attendance/service";
import { unreadCount } from "@/modules/notifications/service";
export const GET = api({ auth: "member" }, async (c) => ({ ...(await staffToday(c.scope!)), clock: await myClockState(c.scope!), unread: await unreadCount(c.scope!) }));
''')
route(f"{Bb}/slots/[id]/candidates", H + '''
import { candidates } from "@/modules/scheduling/application/review";
export const GET = api({ auth: "manager" }, async (c) => candidates(c.scope!, uuid.parse(c.params.id)));
''')
route(f"{Bb}/slots/[id]/offers", H + '''
import { sendOffers, slotOffers } from "@/modules/scheduling/application/replace";
export const GET = api({ auth: "manager" }, async (c) => slotOffers(c.scope!, uuid.parse(c.params.id)));
export const POST = api({ auth: "manager", body: z.object({ persons: z.array(uuid).min(1, "حداقل یک نفر").max(20), expiresMin: z.number().int().min(5).max(10080) }), idempotent: true }, async (c) => created(await sendOffers(c.scope!, uuid.parse(c.params.id), c.body)));
''')
route(f"{Bb}/me/offers", H + '''
import { myOffers } from "@/modules/reporting/dashboard";
export const GET = api({ auth: "member" }, async (c) => myOffers(c.scope!));
''')
route(f"{Bb}/offers/[id]/reply", H + '''
import { replyOffer } from "@/modules/scheduling/application/replace";
export const POST = api({ auth: "member", body: z.object({ accept: z.boolean() }), idempotent: true }, async (c) => replyOffer(c.scope!, uuid.parse(c.params.id), c.body));
''')
route(f"{Bb}/me/notices", H + '''
import { myNotices } from "@/modules/notifications/service";
export const GET = api({ auth: "member" }, async (c) => myNotices(c.scope!));
''')
route(f"{Bb}/me/notices/[id]/read", H + '''
import { markRead } from "@/modules/notifications/service";
export const POST = api({ auth: "member", idempotent: true }, async (c) => markRead(c.scope!, uuid.parse(c.params.id)));
''')
route(f"{Bb}/me/push-subscriptions", H + '''
import { PushBody, myPush, savePush } from "@/modules/notifications/service";
export const GET = api({ auth: "member" }, async (c) => myPush(c.scope!));
export const POST = api({ auth: "member", body: PushBody, idempotent: true }, async (c) => created(await savePush(c.scope!, c.body)));
''')
route(f"{Bb}/me/push-subscriptions/[id]", H + '''
import { deletePush } from "@/modules/notifications/service";
export const DELETE = api({ auth: "member", idempotent: true }, async (c) => deletePush(c.scope!, uuid.parse(c.params.id)));
''')
route(f"{Bb}/me/step-up", H + '''
import { stepUpOptions, stepUpSandbox, stepUpVerify } from "@/modules/identity/service";
const Body = z.discriminatedUnion("phase", [
  z.object({ phase: z.literal("options"), action: z.enum(["clock.in", "clock.breakStart", "clock.breakEnd", "clock.out", "refund.confirm"]), requestId: uuid }),
  z.object({ phase: z.literal("verify"), challengeId: uuid, response: z.any() }),
  z.object({ phase: z.literal("sandbox"), action: z.enum(["clock.in", "clock.breakStart", "clock.breakEnd", "clock.out", "refund.confirm"]), requestId: uuid }),
]);
export const POST = api({ auth: "member", body: Body, rate: { limit: 30, windowSec: 300 } }, async (c) => {
  const b = c.body;
  if (b.phase === "options") return stepUpOptions(c.scope!, b.action, b.requestId);
  if (b.phase === "verify") return stepUpVerify(c.scope!, b.challengeId, b.response);
  return stepUpSandbox(c.scope!, b.action, b.requestId);
});
''')
route(f"{Bb}/clock", H + '''
import { ClockBody, clock, myClockState } from "@/modules/attendance/service";
export const GET = api({ auth: "member" }, async (c) => myClockState(c.scope!));
export const POST = api({ auth: "member", body: ClockBody, idempotent: true, rate: { limit: 30, windowSec: 60 } }, async (c) => clock(c.scope!, c.body, c.req.headers.get("x-step-up")));
''')
route(f"{Bb}/attendance", H + '''
import { listAttendance } from "@/modules/attendance/service";
import { addDays, todayIn } from "@/shared/time/zone";
export const GET = api({ auth: "member" }, async (c) => {
  const until = isoDate.parse(c.query.get("until") ?? addDays(todayIn(c.scope!.zone), 1));
  const from = isoDate.parse(c.query.get("from") ?? addDays(until, -14));
  const person = c.query.get("person");
  return listAttendance(c.scope!, from, until, person ? uuid.parse(person) : undefined);
});
''')
route(f"{Bb}/attendance/[id]/corrections", H + '''
import { CorrectionBody, requestCorrection } from "@/modules/attendance/service";
export const POST = api({ auth: "member", body: CorrectionBody, idempotent: true }, async (c) => created(await requestCorrection(c.scope!, uuid.parse(c.params.id), c.body)));
''')
route(f"{Bb}/corrections", H + '''
import { listCorrections } from "@/modules/attendance/service";
export const GET = api({ auth: "member" }, async (c) => listCorrections(c.scope!, c.query.get("state") ?? undefined));
''')
route(f"{Bb}/corrections/[id]/decision", H + '''
import { decideCorrection } from "@/modules/attendance/service";
export const POST = api({ auth: "manager", body: z.object({ approve: z.boolean(), note: z.string().max(300).optional() }), idempotent: true }, async (c) => decideCorrection(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch));
''')
route(f"{Bb}/attendance/[id]/approve", H + '''
import { approveEntry } from "@/modules/attendance/service";
export const POST = api({ auth: "manager", idempotent: true }, async (c) => approveEntry(c.scope!, uuid.parse(c.params.id), c.ifMatch));
''')
CSV = '''
function csv(body: string, name: string) {
  return new Response(body, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" } });
}
'''
route(f"{Bb}/reports/time.csv", H + CSV + '''
import { timeCsv } from "@/modules/attendance/service";
export const GET = api({ auth: "manager" }, async (c) => {
  const from = isoDate.parse(c.query.get("from")), until = isoDate.parse(c.query.get("until"));
  return csv(await timeCsv(c.scope!, from, until), `time-${from}-${until}.csv`);
});
''')
route(f"{Bb}/reports/time", H + '''
import { timeReport } from "@/modules/attendance/service";
export const GET = api({ auth: "member" }, async (c) => timeReport(c.scope!, isoDate.parse(c.query.get("from")), isoDate.parse(c.query.get("until"))));
''')
route(f"{Bb}/reports/sales.csv", H + CSV + '''
import { salesCsv } from "@/modules/payments/service";
export const GET = api({ auth: "manager" }, async (c) => {
  const from = isoDate.parse(c.query.get("from")), until = isoDate.parse(c.query.get("until"));
  return csv(await salesCsv(c.scope!, from, until), `sales-${from}-${until}.csv`);
});
''')
route(f"{Bb}/reports/sales", H + '''
import { salesReport } from "@/modules/payments/service";
export const GET = api({ auth: "manager" }, async (c) => salesReport(c.scope!, isoDate.parse(c.query.get("from")), isoDate.parse(c.query.get("until"))));
''')
route(f"{Bb}/reports/reconciliation", H + '''
import { reconciliation } from "@/modules/payments/service";
export const GET = api({ auth: "manager" }, async (c) => reconciliation(c.scope!));
''')
route(f"{Bb}/refunds", H + '''
import { listRefunds } from "@/modules/payments/service";
export const GET = api({ auth: "manager" }, async (c) => listRefunds(c.scope!));
''')
route(f"{Bb}/refunds/[id]/confirm", H + '''
import { confirmRefund } from "@/modules/payments/service";
export const POST = api({ auth: "manager", body: z.object({ reference: z.string().trim().min(3).max(100), requestId: uuid }), idempotent: true }, async (c) => confirmRefund(c.scope!, uuid.parse(c.params.id), c.body, c.req.headers.get("x-step-up"), c.ifMatch));
''')
route(f"{Bb}/refunds/[id]/retry", H + '''
import { retryRefund } from "@/modules/payments/service";
export const POST = api({ auth: "manager", idempotent: true }, async (c) => retryRefund(c.scope!, uuid.parse(c.params.id)));
''')
route(f"{Bb}/payments/[id]/inquire", H + '''
import { inquirePayment } from "@/modules/payments/service";
export const POST = api({ auth: "manager", idempotent: true, rate: { limit: 30, windowSec: 60 } }, async (c) => inquirePayment(c.scope!, uuid.parse(c.params.id)));
''')
route(f"{Bb}/menus", H + '''
import { createMenu, listMenus } from "@/modules/catalog/service";
export const GET = api({ auth: "member", perm: "catalog.availability" }, async (c) => listMenus(c.scope!));
export const POST = api({ auth: "manager", body: z.object({ name: z.string().trim().min(1).max(60), source: uuid.nullable().optional() }), idempotent: true }, async (c) => created(await createMenu(c.scope!, c.body)));
''')
route(f"{Bb}/menus/[id]", H + '''
import { MenuTree, putMenu, readTree } from "@/modules/catalog/service";
import { pool } from "@/shared/server/db";
export const GET = api({ auth: "member", perm: "catalog.availability" }, async (c) => readTree(pool(), c.scope!, uuid.parse(c.params.id)));
export const PUT = api({ auth: "manager", body: MenuTree, idempotent: true, requireIfMatch: true }, async (c) => putMenu(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch));
''')
route(f"{Bb}/menus/[id]/publish", H + '''
import { publishMenu } from "@/modules/catalog/service";
export const POST = api({ auth: "manager", idempotent: true, requireIfMatch: true }, async (c) => publishMenu(c.scope!, uuid.parse(c.params.id), c.ifMatch));
''')
route(f"{Bb}/menus/[id]/prices", H + '''
import { PriceChange, bulkPrices } from "@/modules/catalog/service";
export const POST = api({ auth: "manager", body: PriceChange, idempotent: true }, async (c) => bulkPrices(c.scope!, uuid.parse(c.params.id), c.body));
''')
route(f"{Bb}/items/[id]", H + '''
import { setItemState } from "@/modules/catalog/service";
export const PATCH = api({ auth: "member", perm: "catalog.availability", body: z.object({ state: z.enum(["available", "soldout", "hidden"]) }), idempotent: true }, async (c) => setItemState(c.scope!, uuid.parse(c.params.id), c.body.state, c.ifMatch));
''')
route(f"{Bb}/menu-images", '''
import { api, created } from "@/shared/server/handler";
import { saveMenuImage } from "@/modules/catalog/media";
import { AppError } from "@/shared/server/errors";
export const POST = api({ auth: "manager", rate: { limit: 30, windowSec: 600 } }, async (c) => {
  const form = await c.req.formData();
  const file = form.get("file");
  if (!(file instanceof File)) throw new AppError("BAD_REQUEST", "فایل تصویر لازم است");
  return created(await saveMenuImage(c.scope!, file));
});
''')
route(f"{Bb}/tables", H + '''
import { createTable, listTables } from "@/modules/catalog/service";
export const GET = api({ auth: "manager" }, async (c) => listTables(c.scope!));
export const POST = api({ auth: "manager", body: z.object({ label: z.string().trim().min(1).max(20) }), idempotent: true }, async (c) => created(await createTable(c.scope!, c.body.label)));
''')
route(f"{Bb}/tables/[id]", H + '''
import { patchTable } from "@/modules/catalog/service";
export const PATCH = api({ auth: "manager", body: z.object({ label: z.string().trim().min(1).max(20), active: z.boolean() }), idempotent: true, requireIfMatch: true }, async (c) => patchTable(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch));
''')
route(f"{Bb}/tables/[id]/rotate", H + '''
import { rotateTable } from "@/modules/catalog/service";
export const POST = api({ auth: "manager", idempotent: true, requireIfMatch: true }, async (c) => rotateTable(c.scope!, uuid.parse(c.params.id), c.ifMatch));
''')
route(f"{Bb}/tables/[id]/qr", H + '''
import { tableQr } from "@/modules/catalog/service";
export const GET = api({ auth: "manager" }, async (c) => tableQr(c.scope!, uuid.parse(c.params.id)));
''')
route(f"{Bb}/orders", H + '''
import { branchOrders } from "@/modules/ordering/service";
export const GET = api({ auth: "member", perm: "orders.manage" }, async (c) => ({ orders: await branchOrders(c.scope!, c.query.get("tab") ?? "all"), fetchedAt: new Date().toISOString() }));
''')
route(f"{Bb}/orders/[id]", H + '''
import { orderView } from "@/modules/ordering/service";
import { notFound } from "@/shared/server/errors";
export const GET = api({ auth: "member", perm: "orders.manage" }, async (c) => {
  const o = await orderView(c.scope!.org, c.scope!.branch, uuid.parse(c.params.id));
  if (!o) throw notFound("سفارش");
  const { guestHash: _g, ...rest } = o;
  return rest;
});
''')
route(f"{Bb}/orders/[id]/transition", H + '''
import { transition } from "@/modules/ordering/service";
export const POST = api({ auth: "member", perm: "orders.manage", body: z.object({ to: z.enum(["accepted", "preparing", "ready", "served", "cancelled"]), reason: z.string().max(300).optional() }), idempotent: true }, async (c) => transition(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch));
''')
route(f"{Bb}/orders/[id]/refund", H + '''
import { requestRefund } from "@/modules/payments/service";
export const POST = api({ auth: "manager", body: z.object({ reason: z.string().trim().min(3).max(300) }), idempotent: true }, async (c) => created(await requestRefund(c.scope!, uuid.parse(c.params.id), c.body)));
''')
route(f"{Bb}/orders/[id]/print", H + '''
import { createPrint } from "@/modules/printing/service";
export const POST = api({ auth: "member", perm: "prints.manage", body: z.object({ kind: z.enum(["receipt", "station"]), station: z.string().max(30).optional() }), idempotent: true }, async (c) => created(await createPrint(c.scope!, uuid.parse(c.params.id), c.body)));
''')
route(f"{Bb}/prints", H + '''
import { listPrints } from "@/modules/printing/service";
export const GET = api({ auth: "member", perm: "prints.manage" }, async (c) => listPrints(c.scope!, c.query.get("order") ? uuid.parse(c.query.get("order")) : undefined));
''')
route(f"{Bb}/prints/[id]", H + '''
import { getPrint, updatePrint } from "@/modules/printing/service";
export const GET = api({ auth: "member", perm: "prints.manage" }, async (c) => getPrint(c.scope!, uuid.parse(c.params.id)));
export const PATCH = api({ auth: "member", perm: "prints.manage", body: z.object({ state: z.enum(["opened", "confirmed", "failed"]), failure: z.string().max(200).optional() }), idempotent: true }, async (c) => updatePrint(c.scope!, uuid.parse(c.params.id), c.body, c.ifMatch));
''')
# public & guest
route(f"{B}/public/[slug]/menu", '''
import { NextResponse } from "next/server";
import { api } from "@/shared/server/handler";
import { publicMenu } from "@/modules/ordering/service";
export const GET = api({ auth: "public", rate: { limit: 240, windowSec: 60 } }, async (c) => {
  const m = await publicMenu(c.params.slug);
  // public, non-personalized data: safe for short shared caching and the service-worker allowlist
  return NextResponse.json(m, { headers: { "cache-control": "public, max-age=15, stale-while-revalidate=60" } });
});
''')
route(f"{B}/public/[slug]/visit", H + '''
import { NextResponse } from "next/server";
import { visit } from "@/modules/ordering/service";
import { GUEST, cookieBase } from "@/shared/server/session";
export const POST = api({ auth: "public", body: z.object({ code: z.string().min(8).max(40) }), rate: { limit: 20, windowSec: 300 } }, async (c) => {
  const v = await visit(c.params.slug, c.body.code);
  const res = NextResponse.json({ table: v.table, branch: v.branch, slug: v.slug }, { headers: { "cache-control": "no-store" } });
  res.cookies.set(GUEST, v.nonce, { ...cookieBase(), maxAge: 6 * 3600 });
  return res;
});
''')
route(f"{B}/guest", H + '''
import { one, pool } from "@/shared/server/db";
export const GET = api({ auth: "guest", guestOptional: true }, async (c) => {
  if (!c.guest) return { session: null };
  const t = await one<{ label: string; slug: string; name: string }>(pool(), `SELECT t.label,b.slug,b.name FROM cafe_tables t JOIN branches b ON b.org=t.org AND b.id=t.branch WHERE t.org=$1 AND t.branch=$2 AND t.id=$3`, [c.guest.org, c.guest.branch, c.guest.desk]);
  const orders = await (await import("@/shared/server/db")).q(pool(), `SELECT id,number,state,created_at AS "createdAt" FROM orders WHERE org=$1 AND branch=$2 AND guest_hash=$3 ORDER BY created_at DESC LIMIT 5`, [c.guest.org, c.guest.branch, c.guest.nonceHash]);
  return { session: { table: t?.label, slug: t?.slug, branch: t?.name, valid: !c.guest.expired }, orders };
});
''')
route(f"{B}/checkout", H + '''
import { CheckoutBody, checkout } from "@/modules/ordering/service";
export const POST = api({ auth: "guest", guestOptional: true, body: CheckoutBody, idempotent: true, rate: { limit: 30, windowSec: 300 } }, async (c) => created(await checkout(c.guest, c.body)));
''')
route(f"{B}/orders/[id]", H + '''
import { guestOrder } from "@/modules/ordering/service";
export const GET = api({ auth: "guest", guestOptional: true, rate: { limit: 120, windowSec: 60 } }, async (c) => guestOrder(c.guest, uuid.parse(c.params.id)));
''')
route(f"{B}/orders/[id]/pay", H + '''
import { pay } from "@/modules/ordering/service";
export const POST = api({ auth: "guest", idempotent: true, rate: { limit: 20, windowSec: 300 } }, async (c) => pay(c.guest, uuid.parse(c.params.id)));
''')
route(f"{B}/payments/[provider]/callback", '''
import { NextResponse } from "next/server";
import { api } from "@/shared/server/handler";
import { settle } from "@/modules/ordering/service";
import { AppError } from "@/shared/server/errors";
// Normalized callback contract. The status in the request is never trusted: settle() inquires the provider server-side.
async function handle(provider: string, ref: string | null, browser: boolean) {
  if (!ref || ref.length > 100) throw new AppError("BAD_REQUEST", "reference missing");
  const r = await settle(provider, ref, "callback");
  if (browser) return NextResponse.redirect(new URL(`/track/${r.order}/payment`, process.env.APP_ORIGIN), 303);
  return { ok: true, state: r.state };
}
export const GET = api({ auth: "public", rate: { limit: 120, windowSec: 60 } }, async (c) => handle(c.params.provider, c.query.get("ref"), true));
export const POST = api({ auth: "public", rate: { limit: 240, windowSec: 60 } }, async (c) => {
  const ct = c.req.headers.get("content-type") ?? "";
  if (ct.includes("application/json")) {
    const b = (await c.req.json().catch(() => ({}))) as { ref?: string };
    return handle(c.params.provider, b.ref ?? null, false);
  }
  const f = await c.req.formData();
  return handle(c.params.provider, String(f.get("ref") ?? ""), true);
});
''')
route(f"{B}/media/[id]", '''
import { api } from "@/shared/server/handler";
import { readMenuImage } from "@/modules/catalog/media";
import { uuid } from "@/shared/server/handler";
export const GET = api({ auth: "public" }, async (c) => {
  const f = await readMenuImage(uuid.parse(c.params.id));
  return new Response(new Uint8Array(f.body), { headers: { "content-type": f.mime, "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" } });
});
''')
# auth
A = "src/app/api/auth"
route(f"{A}/sandbox", H + '''
import { sandboxIdentities, sandboxLogin } from "@/modules/identity/service";
export const GET = api({ auth: "public" }, async () => sandboxIdentities());
export const POST = api({ auth: "public", body: z.object({ account: uuid }), rate: { limit: 30, windowSec: 60 } }, async (c) => sandboxLogin(c.body.account));
''')
route(f"{A}/logout", '''
import { api } from "@/shared/server/handler";
import { destroySession } from "@/shared/server/session";
export const POST = api({ auth: "public" }, async () => {
  await destroySession();
  return { ok: true };
});
''')
route(f"{A}/oidc/start", '''
import { NextResponse } from "next/server";
import { api } from "@/shared/server/handler";
import { oidcStart } from "@/modules/identity/service";
export const GET = api({ auth: "public", rate: { limit: 30, windowSec: 60 } }, async (c) => NextResponse.redirect(await oidcStart(c.query.get("next") ?? "/launch", c.query.get("prompt") === "login" ? { prompt: "login" } : {})));
''')
route(f"{A}/oidc/callback", '''
import { NextResponse } from "next/server";
import { api } from "@/shared/server/handler";
import { oidcCallback } from "@/modules/identity/service";
export const GET = api({ auth: "public", rate: { limit: 30, windowSec: 60 } }, async (c) => {
  const r = await oidcCallback(c.query.get("code") ?? "", c.query.get("state") ?? "");
  return NextResponse.redirect(new URL(r.next, process.env.APP_ORIGIN));
});
''')
route(f"{A}/passkey", H + '''
import { listPasskeys, passkeyLoginOptions, passkeyLoginVerify, passkeyRegisterOptions, passkeyRegisterVerify, revokePasskey } from "@/modules/identity/service";
import { readSessionFromToken, SID } from "@/shared/server/session";
import { AppError } from "@/shared/server/errors";
const Body = z.discriminatedUnion("phase", [
  z.object({ phase: z.literal("login-options") }),
  z.object({ phase: z.literal("login-verify"), challengeId: uuid, response: z.any() }),
  z.object({ phase: z.literal("register-options") }),
  z.object({ phase: z.literal("register-verify"), response: z.any(), nickname: z.string().max(60).default("") }),
  z.object({ phase: z.literal("revoke"), id: uuid }),
]);
export const GET = api({ auth: "session" }, async (c) => listPasskeys(c.session!));
export const POST = api({ auth: "public", body: Body, rate: { limit: 30, windowSec: 300 } }, async (c) => {
  const b = c.body;
  if (b.phase === "login-options") return passkeyLoginOptions();
  if (b.phase === "login-verify") return passkeyLoginVerify(b.challengeId, b.response);
  const s = await readSessionFromToken(c.req.cookies.get(SID)?.value);
  if (!s) throw new AppError("UNAUTHENTICATED", "ابتدا وارد شوید");
  if (c.req.headers.get("x-csrf-token") !== s.csrf) throw new AppError("FORBIDDEN", "توکن امنیتی نامعتبر است");
  if (b.phase === "register-options") return passkeyRegisterOptions(s);
  if (b.phase === "register-verify") return passkeyRegisterVerify(s, b.response, b.nickname);
  return revokePasskey(s, b.id);
});
''')
route("src/app/api/internal/tick", '''
import { api } from "@/shared/server/handler";
import { drain } from "@/shared/server/jobs";
import "@/modules/jobs";
import { flagMissingClockOut } from "@/modules/attendance/service";
// Authenticated scheduler entry point. The time budget stays below typical host execution limits.
export const POST = api({ auth: "internal" }, async () => {
  const flagged = await flagMissingClockOut();
  const processed = await drain(Number(process.env.TICK_BUDGET_MS ?? 25000));
  return { processed, flagged: flagged.length };
});
''')
route("src/app/api/sandbox/gateway/[ref]", H + '''
import { sandboxDecide } from "@/modules/payments/service";
export const POST = api({ auth: "public", body: z.object({ outcome: z.enum(["success", "failure", "pending", "delayed", "duplicate", "mismatch"]) }), rate: { limit: 60, windowSec: 60 } }, async (c) => sandboxDecide(c.params.ref, c.body.outcome));
''')
route("src/app/api/health", '''
import { api } from "@/shared/server/handler";
import { one, pool } from "@/shared/server/db";
import { config } from "@/shared/server/config";
export const GET = api({ auth: "public" }, async () => {
  const r = await one<{ ok: number }>(pool(), "SELECT 1 AS ok");
  const c = config();
  return { ok: r?.ok === 1, mode: c.APP_MODE, missing: c.missing };
});
''')
for path, body in R.items():
    os.makedirs(path, exist_ok=True)
    open(os.path.join(path, "route.ts"), "w").write(body)
print(len(R), "route files")
