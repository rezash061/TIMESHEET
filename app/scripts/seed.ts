/**
 * Seeds two isolated businesses with Persian sample data relative to the current date.
 * Sandbox only. Usage: npm run db:reset   (or: tsx scripts/seed.ts)
 */
import { loadEnv } from "./env";
loadEnv();
if (process.env.APP_MODE === "production") throw new Error("seed is sandbox-only");

const { pool, q, one, tx } = await import("@/shared/server/db");
const { DEFAULT_POLICY, ALL_PERMISSIONS } = await import("@/shared/server/authorize");
type Scope = import("@/shared/server/authorize").Scope;
const { addDays, todayIn, weekStartOf, localToUtc, weekdayOf } = await import("@/shared/time/zone");
const { createTemplate, createException, createSkill } = await import("@/modules/workforce/service");
const { createPeriod } = await import("@/modules/availability/service");
const { loadWeekInput } = await import("@/modules/scheduling/infra/repository");
const { normalize } = await import("@/modules/scheduling/domain/normalize");
const { solveWeek } = await import("@/modules/scheduling/domain/solve");
const { saveDraft } = await import("@/modules/scheduling/application/generate");
const { publish } = await import("@/modules/scheduling/application/review");
const { requestLeave } = await import("@/modules/scheduling/application/leave");
const { HighsRunner } = await import("@/modules/scheduling/infra/highs-runner");
const { createMenu, putMenu, publishMenu, createTable, tableCode } =
  await import("@/modules/catalog/service");
const { sha256 } = await import("@/shared/server/crypto");
const { createInvite } = await import("@/modules/tenancy/service");

const ZONE = "Asia/Tehran";
const runner = new HighsRunner();
const mip = (lp: string, t: number) => runner.solve(lp, t);
const ISS = "sandbox://local";

async function account(name: string, email: string) {
  const r = await one<{ id: string }>(
    pool(),
    `INSERT INTO accounts(issuer,subject,email,email_verified,display_name) VALUES($1,$2,$3,true,$4) RETURNING id`,
    [ISS, email, email, name],
  );
  return r!.id;
}

async function business(o: {
  org: string;
  branch: string;
  slug: string;
  hours: { weekday: number; start: number; end: number }[];
  color: string;
  address: string;
}) {
  const org = (await one<{ id: string }>(pool(), `INSERT INTO organizations(name) VALUES($1) RETURNING id`, [
    o.org,
  ]))!.id;
  const branch = (await one<{ id: string }>(
    pool(),
    `INSERT INTO branches(org,name,slug,zone,hours,policy,theme,address,phone,ordering) VALUES($1,$2,$3,$4,$5,$6,$7,$8,'021-00000000',true) RETURNING id`,
    [
      org,
      o.branch,
      o.slug,
      ZONE,
      JSON.stringify(o.hours),
      JSON.stringify(DEFAULT_POLICY),
      JSON.stringify({ color: o.color }),
      o.address,
    ],
  ))!.id;
  await q(
    pool(),
    `INSERT INTO subscriptions(org,plan,state,until_at) VALUES($1,'pilot','active',now()+interval '365 days')`,
    [org],
  );
  return { org, branch };
}

async function member(
  b: { org: string; branch: string },
  acc: string,
  role: "manager" | "employee",
  t: number,
  max: number,
  perms: string[] = [],
) {
  return (await one<{ id: string }>(
    pool(),
    `INSERT INTO members(org,branch,account,role,permissions,target_min,max_min,rest_min) VALUES($1,$2,$3,$4,$5,$6,$7,660) RETURNING id`,
    [b.org, b.branch, acc, role, role === "manager" ? ALL_PERMISSIONS : perms, t, max],
  ))!.id;
}

function scopeOf(
  b: { org: string; branch: string },
  mem: string,
  acc: string,
  role: "manager" | "employee",
  slug: string,
  name: string,
): Scope {
  return {
    org: b.org,
    branch: b.branch,
    member: mem,
    account: acc,
    role,
    permissions: role === "manager" ? ALL_PERMISSIONS : [],
    zone: ZONE,
    slug,
    branchName: name,
    policy: DEFAULT_POLICY,
  };
}

async function generateAndPublish(
  mgr: Scope,
  week: string,
  locks: { origin: string; skill: string; person: string }[] = [],
) {
  const s = { org: mgr.org, branch: mgr.branch, zone: mgr.zone, policy: mgr.policy };
  const { input, inputRev, week: w } = await tx((c) => loadWeekInput(c, s, week));
  input.locks = locks.map((l) => ({ key: `${l.origin}|${l.skill}|1`, person: l.person }));
  const n = normalize(input);
  const r = await solveWeek(n.people, n.slots, { mip, timeLimitSec: 20 });
  if (!r.plan) throw new Error(`no plan for ${week}: ${r.status}`);
  const saved = await tx((c) =>
    saveDraft(c, s, {
      weekId: w.id,
      firstDay: week,
      inputRev,
      weekRev: w.rev,
      base: null,
      createdBy: mgr.member,
      n,
      plan: r.plan!,
      result: r,
      locks: new Set(input.locks!.map((l) => l.key)),
    }),
  );
  const sc = await one<{ rev: number }>(pool(), `SELECT rev FROM schedules WHERE org=$1 AND id=$2`, [
    mgr.org,
    saved.scheduleId,
  ]);
  await publish(mgr, saved.scheduleId, { allowGaps: true }, sc!.rev);
  return { id: saved.scheduleId, status: r.status, score: r.score, engine: r.engine };
}

const tree = (skillBar: string) => {
  const id = () => crypto.randomUUID();
  const latte = {
    id: id(),
    name: "لاته",
    description: "اسپرسو با شیر بخارداده و فوم نرم",
    imageUrl: null,
    tags: ["گرم"],
    allergens: ["لبنیات"],
    position: 1,
    state: "available" as const,
    station: "bar",
    variants: [
      { id: id(), name: "کوچک", price: 1_200_000, position: 1 },
      { id: id(), name: "بزرگ", price: 1_500_000, position: 2 },
    ],
    groups: [
      {
        id: id(),
        name: "نوع شیر",
        min: 0,
        max: 1,
        position: 1,
        modifiers: [
          { id: id(), name: "شیر گیاهی (بادام)", price: 250_000, position: 1, available: true },
          { id: id(), name: "شیر بدون لاکتوز", price: 150_000, position: 2, available: true },
        ],
      },
      {
        id: id(),
        name: "افزودنی",
        min: 0,
        max: 2,
        position: 2,
        modifiers: [
          { id: id(), name: "شات اضافه", price: 200_000, position: 1, available: true },
          { id: id(), name: "سیروپ وانیل", price: 100_000, position: 2, available: true },
        ],
      },
    ],
  };
  const simple = (
    name: string,
    price: number,
    station: string,
    desc = "",
    allergens: string[] = [],
    state: "available" | "soldout" = "available",
  ) => ({
    id: id(),
    name,
    description: desc,
    imageUrl: null,
    tags: [],
    allergens,
    position: 5,
    state,
    station,
    variants: [{ id: id(), name: "معمولی", price, position: 1 }],
    groups: [],
  });
  const coffee = id(),
    tea = id(),
    cake = id(),
    cold = id();
  void skillBar;
  return {
    name: "منوی اصلی",
    windows: [],
    theme: { color: "#813F25" },
    categories: [
      {
        id: coffee,
        name: "قهوه",
        position: 1,
        layout: "list" as const,
        parent: null,
        items: [
          latte,
          simple("کاپوچینو", 1_350_000, "bar", "اسپرسو، شیر و فوم غلیظ", ["لبنیات"]),
          simple("اسپرسو", 900_000, "bar", "دبل شات عربیکا"),
          simple("آمریکانو", 1_000_000, "bar"),
        ],
      },
      {
        id: cold,
        name: "نوشیدنی سرد",
        position: 2,
        layout: "list" as const,
        parent: coffee,
        items: [simple("آیس لاته", 1_450_000, "bar", "", ["لبنیات"]), simple("کلد برو", 1_300_000, "bar")],
      },
      {
        id: tea,
        name: "چای و دمنوش",
        position: 3,
        layout: "list" as const,
        parent: null,
        items: [simple("چای سیاه", 600_000, "bar"), simple("دمنوش به‌لیمو", 750_000, "bar")],
      },
      {
        id: cake,
        name: "کیک و شیرینی",
        position: 4,
        layout: "grid" as const,
        parent: null,
        items: [
          simple("کیک هویج", 1_600_000, "kitchen", "با گردو و کرم‌چیز", ["گلوتن", "لبنیات", "مغزها"]),
          simple("چیزکیک", 1_800_000, "kitchen", "", ["گلوتن", "لبنیات"]),
          simple("کروسان کره‌ای", 1_100_000, "kitchen", "", ["گلوتن", "لبنیات"], "soldout"),
        ],
      },
    ],
  };
};

async function main() {
  const today = todayIn(ZONE);
  const thisWeek = weekStartOf(today, 0);
  const nextWeek = addDays(thisWeek, 7);
  const allDay = Array.from({ length: 7 }, (_, d) => ({ weekday: d, start: 0, end: 1440 }));

  /* ============ Business 1: Cafe Sarv ============ */
  const b1 = await business({
    org: "کافه سرو",
    branch: "شعبهٔ مرکزی",
    slug: "sarv-markazi",
    hours: allDay,
    color: "#126047",
    address: "تهران، خیابان ولیعصر",
  });
  const people1: [string, string, string, number, number, string[]][] = [
    ["امیر راد", "amir@sarv.example", "manager", 0, 600, []],
    ["سارا راد", "sara@sarv.example", "employee", 1800, 2640, ["hall"]],
    ["رها نوری", "raha@sarv.example", "employee", 1800, 2640, ["hall"]],
    ["نیما کیانی", "nima@sarv.example", "employee", 900, 1080, ["hall"]],
    ["لیلا زمانی", "leila@sarv.example", "employee", 1800, 2640, ["hall"]],
    ["آرش محمدی", "arash@sarv.example", "employee", 2100, 2640, ["bar", "hall"]],
    ["مینا نادری", "mina@sarv.example", "employee", 1800, 2640, ["bar"]],
    ["علی کریمی", "ali@sarv.example", "employee", 1800, 2640, ["bar"]],
    ["نگار یزدی", "negar@sarv.example", "employee", 1800, 2640, ["bar"]],
  ];
  const acc1: Record<string, string> = {},
    mem1: Record<string, string> = {};
  for (const [name, email, role, t, max] of people1) {
    acc1[email] = await account(name, email);
    mem1[email] = await member(
      b1,
      acc1[email],
      role as "manager" | "employee",
      t,
      max,
      email === "arash@sarv.example" ? ["orders.manage", "prints.manage"] : [],
    );
  }
  const mgr1 = scopeOf(
    b1,
    mem1["amir@sarv.example"],
    acc1["amir@sarv.example"],
    "manager",
    "sarv-markazi",
    "شعبهٔ مرکزی",
  );
  const bar = (await createSkill(mgr1, "باریستا")).id;
  const hall = (await createSkill(mgr1, "سالن")).id;
  const sk = { bar, hall };
  for (const [, email, , , , skills] of people1)
    for (const s of skills)
      await q(pool(), `INSERT INTO qualifications(org,branch,person,skill) VALUES($1,$2,$3,$4)`, [
        b1.org,
        b1.branch,
        mem1[email],
        sk[s as "bar" | "hall"],
      ]);

  const validFrom = addDays(thisWeek, -35);
  const T = (
    weekday: number,
    label: string,
    starts: string,
    ends: string,
    needs: [string, number][],
    nextDay = false,
  ) =>
    createTemplate(mgr1, {
      weekday,
      validFrom,
      validUntil: null,
      label,
      starts,
      ends,
      nextDay,
      breakMin: 30,
      needs: needs.map(([skill, qty]) => ({ skill, qty })),
    });
  const tpl: Record<string, string> = {};
  for (let d = 0; d <= 4; d++) {
    await T(d, "صبح", "08:00", "15:00", [
      [bar, 1],
      [hall, 1],
    ]);
    await T(d, "عصر", "15:00", "22:00", [
      [bar, 1],
      [hall, 1],
    ]);
  }
  await T(
    5,
    "شب پنجشنبه",
    "16:00",
    "01:00",
    [
      [bar, 1],
      [hall, 2],
    ],
    true,
  );
  await T(6, "صبح جمعه", "09:00", "15:00", [
    [bar, 1],
    [hall, 1],
  ]);
  tpl.friPm = (
    await T(6, "عصر جمعه", "15:00", "21:00", [
      [bar, 1],
      [hall, 1],
    ])
  ).id;

  // availability: confirmed periods covering last month → +2 months
  const mk = (email: string) =>
    scopeOf(b1, mem1[email], acc1[email], "employee", "sarv-markazi", "شعبهٔ مرکزی");
  const pFrom = addDays(thisWeek, -35),
    pUntil = addDays(thisWeek, 63);
  const open = (rules: Parameters<typeof createPeriod>[1]["rules"] = []) => ({
    from: pFrom,
    until: pUntil,
    defaultOpen: true,
    label: "فصل جاری",
    confirm: true,
    rules,
  });
  await createPeriod(
    mk("sara@sarv.example"),
    open([{ weekday: 0, day: null, start: 480, end: 720, kind: "prefer", template: null }]),
  );
  await createPeriod(
    mk("raha@sarv.example"),
    open([{ weekday: 6, day: null, start: 1200, end: 1440, kind: "deny", template: null }]),
  ); // free only until 20:00 on Friday
  await createPeriod(
    mk("nima@sarv.example"),
    open([{ weekday: 6, day: null, start: 0, end: 1080, kind: "deny", template: null }]),
  ); // Friday only from 18:00
  await createPeriod(
    mk("leila@sarv.example"),
    open([{ weekday: 6, day: null, start: 0, end: 1440, kind: "deny", template: null }]),
  );
  await createPeriod(
    mk("arash@sarv.example"),
    open([
      { weekday: 6, day: null, start: 0, end: 1440, kind: "deny", template: null },
      { weekday: 5, day: null, start: 0, end: 1440, kind: "avoid", template: null },
    ]),
  );
  await createPeriod(mk("mina@sarv.example"), open());
  await createPeriod(
    mk("ali@sarv.example"),
    open([{ weekday: 1, day: null, start: 900, end: 1440, kind: "avoid", template: null }]),
  );
  // Negar: period expires before next week → shows in "needs reminder"
  await createPeriod(mk("negar@sarv.example"), { ...open(), until: addDays(thisWeek, 7) });

  // publish this week (Sara locked on Friday afternoon hall) and next week
  const friThis = addDays(thisWeek, 6),
    friNext = addDays(nextWeek, 6);
  const sara = mem1["sara@sarv.example"];
  const w1 = await generateAndPublish(mgr1, thisWeek, [
    { origin: `${friThis}:t:${tpl.friPm}`, skill: hall, person: sara },
  ]);
  const w2 = await generateAndPublish(mgr1, nextWeek, [
    { origin: `${friNext}:t:${tpl.friPm}`, skill: hall, person: sara },
  ]);
  // the Friday 18–21 extra floor slot is added after publication → manager must resolve the gap
  await createException(mgr1, {
    kind: "extra",
    day: friNext,
    pattern: {
      label: "رویداد جمعه",
      starts: "18:00",
      ends: "21:00",
      nextDay: false,
      breakMin: 0,
      needs: [{ skill: hall, qty: 1 }],
    },
    note: "اجرای موسیقی زنده",
  });

  // pending leave of Mina on the first barista shift she has next week (for the replacement demo)
  const minaShift = await one<{ start: Date; end: Date }>(
    pool(),
    `SELECT lower(b.span) AS start, upper(b.span) AS "end" FROM bookings b JOIN slots sl ON sl.org=b.org AND sl.id=b.slot JOIN shifts sh ON sh.org=sl.org AND sh.id=sl.shift
      WHERE b.org=$1 AND b.person=$2 AND sh.local_day>=$3 ORDER BY lower(b.span) LIMIT 1`,
    [b1.org, mem1["mina@sarv.example"], nextWeek],
  );
  if (minaShift)
    await requestLeave(mk("mina@sarv.example"), {
      start: minaShift.start.toISOString(),
      end: minaShift.end.toISOString(),
      reason: "مراجعه به پزشک",
    });

  // attendance history for past shifts of this week (server-time style records)
  const past = await q<{ person: string; slot: string; start: Date; end: Date }>(
    pool(),
    `SELECT b.person,b.slot,lower(b.span) AS start,upper(b.span) AS "end" FROM bookings b WHERE b.org=$1 AND b.branch=$2 AND upper(b.span) < now() - interval '1 hour' ORDER BY lower(b.span)`,
    [b1.org, b1.branch],
  );
  let i = 0;
  for (const p of past) {
    i++;
    const late = (i * 7) % 13;
    const s = new Date(p.start.getTime() + late * 60000);
    const e = new Date(p.end.getTime() + ((i * 5) % 21) * 60000);
    const forgot =
      p.person === mem1["negar@sarv.example"] &&
      !(await one(pool(), `SELECT 1 FROM attendance WHERE org=$1 AND person=$2 AND ended IS NULL`, [
        b1.org,
        p.person,
      ]));
    const a = await one<{ id: string }>(
      pool(),
      `INSERT INTO attendance(org,branch,started,ended,state,person,slot,flags,approved_at,approved_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
      [
        b1.org,
        b1.branch,
        s,
        forgot ? null : e,
        forgot ? "open" : i % 3 ? "closed" : "approved",
        p.person,
        p.slot,
        forgot ? ["missing_out"] : [],
        !forgot && i % 3 === 0 ? new Date() : null,
        !forgot && i % 3 === 0 ? mgr1.member : null,
      ],
    );
    if (!forgot)
      await q(pool(), `INSERT INTO breaks(org,branch,started,ended,entry) VALUES($1,$2,$3,$4,$5)`, [
        b1.org,
        b1.branch,
        new Date(s.getTime() + 180 * 60000),
        new Date(s.getTime() + 210 * 60000),
        a!.id,
      ]);
  }

  // menu, tables, orders
  const menu = await createMenu(mgr1, { name: "منوی اصلی" });
  const t = tree(bar);
  const m0 = await one<{ rev: number }>(pool(), `SELECT rev FROM menus WHERE org=$1 AND id=$2`, [
    b1.org,
    menu.id,
  ]);
  await putMenu(mgr1, menu.id, t, m0!.rev);
  const m1 = await one<{ rev: number }>(pool(), `SELECT rev FROM menus WHERE org=$1 AND id=$2`, [
    b1.org,
    menu.id,
  ]);
  await publishMenu(mgr1, menu.id, m1!.rev);
  const tables: Record<string, string> = {};
  for (let n = 1; n <= 10; n++) tables[n] = (await createTable(mgr1, String(n))).id;

  const latte = t.categories[0].items[0];
  const variants = await q<{ id: string; price: number; name: string; item: string }>(
    pool(),
    `SELECT v.id,v.price,v.name,i.name AS item FROM variants v JOIN items i ON i.org=v.org AND i.id=v.item WHERE v.org=$1`,
    [b1.org],
  );
  const menuRev = (await one<{ rev: number }>(pool(), `SELECT rev FROM menus WHERE org=$1 AND id=$2`, [
    b1.org,
    menu.id,
  ]))!.rev;
  const seedOrder = async (
    table: string,
    state: string,
    lines: { item: string; variant?: string; qty: number; mods?: { name: string; price: number }[] }[],
    minutesAgo: number,
    payState: "paid" | "none" = "paid",
  ) => {
    const at = new Date(Date.now() - minutesAgo * 60000);
    const no = (await one<{ n: number }>(
      pool(),
      `UPDATE branches SET next_order_no=next_order_no+1 WHERE org=$1 AND id=$2 RETURNING next_order_no-1 AS n`,
      [b1.org, b1.branch],
    ))!.n;
    const ls = lines.map((l) => {
      const v = variants.find((x) => x.item === l.item && (!l.variant || x.name === l.variant))!;
      const mods = l.mods ?? [];
      return { v, qty: l.qty, unit: v.price + mods.reduce((s, m) => s + m.price, 0), mods };
    });
    const total = ls.reduce((s, l) => s + l.unit * l.qty, 0);
    const o = (await one<{ id: string }>(
      pool(),
      `INSERT INTO orders(org,branch,number,guest_hash,state,total,currency,business_day,table_label,menu_id,menu_rev,desk,created_at,paid_at)
       VALUES($1,$2,$3,$4,$5,$6,'IRR',$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
      [
        b1.org,
        b1.branch,
        no,
        sha256(`seed-${no}`),
        state,
        total,
        today,
        table,
        menu.id,
        menuRev,
        tables[table],
        at,
        payState === "paid" ? at : null,
      ],
    ))!.id;
    for (const l of ls)
      await q(
        pool(),
        `INSERT INTO order_lines(org,branch,snapshot,qty,unit_price,purchase,variant) VALUES($1,$2,$3,$4,$5,$6,$7)`,
        [
          b1.org,
          b1.branch,
          JSON.stringify({
            item: null,
            itemName: l.v.item,
            variantName: l.v.name,
            variantPrice: l.v.price,
            modifiers: l.mods.map((m) => ({ ...m, id: null, group: "" })),
            station: ["کیک هویج", "چیزکیک", "کروسان کره‌ای"].includes(l.v.item) ? "kitchen" : "bar",
          }),
          l.qty,
          l.unit,
          o,
          l.v.id,
        ],
      );
    if (payState === "paid") {
      const ref = `sbx_seed_${no}`;
      await q(
        pool(),
        `INSERT INTO sandbox_gateway_txns(ref,merchant,amount,currency,status) VALUES($1,$2,$3,'IRR','paid')`,
        [ref, `sandbox-${b1.branch}`, total],
      );
      await q(
        pool(),
        `INSERT INTO payments(org,branch,provider,merchant_ref,provider_ref,amount,currency,state,purchase,verified_at,created_at) VALUES($1,$2,'sandbox',$3,$4,$5,'IRR','paid',$6,$7,$7)`,
        [b1.org, b1.branch, crypto.randomUUID(), ref, total, o, at],
      );
    }
    return o;
  };
  await seedOrder(
    "3",
    "served",
    [
      { item: "اسپرسو", qty: 1 },
      { item: "کروسان کره‌ای", qty: 1 },
    ],
    180,
  );
  await seedOrder("5", "served", [{ item: "کاپوچینو", qty: 1 }], 120);
  await seedOrder(
    "2",
    "preparing",
    [
      { item: "چای سیاه", qty: 1 },
      { item: "چیزکیک", qty: 1 },
    ],
    9,
  );
  await seedOrder(
    "4",
    "new",
    [
      { item: "لاته", variant: "بزرگ", qty: 1, mods: [{ name: "شات اضافه", price: 200_000 }] },
      { item: "کیک هویج", qty: 1 },
    ],
    3,
  );

  const inv = await createInvite(mgr1, { email: "hamed@sarv.example", role: "employee", skills: [bar] });
  await account("حامد صالحی", "hamed@sarv.example"); // can accept the pending invite

  /* ============ Business 2: Naranj (isolation) ============ */
  const b2 = await business({
    org: "رستوران نارنج",
    branch: "شعبهٔ تجریش",
    slug: "naranj-tajrish",
    hours: Array.from({ length: 7 }, (_, d) => ({ weekday: d, start: 720, end: 1380 })),
    color: "#8A4B12",
    address: "تهران، میدان تجریش",
  });
  const mahsa = await account("مهسا احمدی", "mahsa@naranj.example");
  const kaveh = await account("کاوه رستمی", "kaveh@naranj.example");
  const paria = await account("پریا شریفی", "paria@naranj.example");
  const mM = await member(b2, mahsa, "manager", 0, 600);
  const mK = await member(b2, kaveh, "employee", 1800, 2640);
  const mP = await member(b2, paria, "employee", 1800, 2640);
  const mgr2 = scopeOf(b2, mM, mahsa, "manager", "naranj-tajrish", "شعبهٔ تجریش");
  const cook = (await createSkill(mgr2, "آشپز")).id;
  const waiter = (await createSkill(mgr2, "گارسون")).id;
  await q(pool(), `INSERT INTO qualifications(org,branch,person,skill) VALUES($1,$2,$3,$4),($1,$2,$5,$6)`, [
    b2.org,
    b2.branch,
    mK,
    cook,
    mP,
    waiter,
  ]);
  for (let d = 0; d < 7; d++)
    await createTemplate(mgr2, {
      weekday: d,
      validFrom,
      validUntil: null,
      label: "ناهار و شام",
      starts: "12:00",
      ends: "20:00",
      nextDay: false,
      breakMin: 45,
      needs: [
        { skill: cook, qty: 1 },
        { skill: waiter, qty: 1 },
      ],
    });
  for (const [m, a] of [
    [mK, kaveh],
    [mP, paria],
  ] as const)
    await createPeriod(scopeOf(b2, m, a, "employee", "naranj-tajrish", "شعبهٔ تجریش"), {
      from: pFrom,
      until: pUntil,
      defaultOpen: true,
      label: "",
      confirm: true,
      rules: [],
    });
  await generateAndPublish(mgr2, thisWeek);
  const menu2 = await createMenu(mgr2, { name: "منوی ناهار" });
  const id = () => crypto.randomUUID();
  const r2 = await one<{ rev: number }>(pool(), `SELECT rev FROM menus WHERE org=$1 AND id=$2`, [
    b2.org,
    menu2.id,
  ]);
  await putMenu(
    mgr2,
    menu2.id,
    {
      name: "منوی ناهار",
      windows: [],
      theme: {},
      categories: [
        {
          id: id(),
          name: "غذای اصلی",
          position: 1,
          layout: "list",
          parent: null,
          items: [
            {
              id: id(),
              name: "چلوکباب",
              description: "",
              imageUrl: null,
              tags: [],
              allergens: [],
              position: 1,
              state: "available",
              station: "kitchen",
              variants: [{ id: id(), name: "یک سیخ", price: 3_900_000, position: 1 }],
              groups: [],
            },
          ],
        },
      ],
    },
    r2!.rev,
  );
  const r3 = await one<{ rev: number }>(pool(), `SELECT rev FROM menus WHERE org=$1 AND id=$2`, [
    b2.org,
    menu2.id,
  ]);
  await publishMenu(mgr2, menu2.id, r3!.rev);
  await createTable(mgr2, "1");

  const t7 = tables["7"];
  console.log("\n=== Seed complete (sandbox) ===");
  console.log(`week ${thisWeek}: ${w1.engine} ${w1.status} score=${JSON.stringify(w1.score)}`);
  console.log(`week ${nextWeek}: ${w2.engine} ${w2.status} score=${JSON.stringify(w2.score)}`);
  console.log(`Friday extra slot day: ${friNext} (${weekdayOf(friNext) === 6 ? "Friday" : "?"}) 18:00–21:00`);
  console.log(`Table 7 QR path: /m/sarv-markazi/t/${tableCode(t7, 1)}`);
  console.log(`Pending invite link: ${inv.link}`);
  void localToUtc;
  await runner.close();
  await pool().end();
}

main().catch(async (e) => {
  console.error(e);
  await runner.close();
  process.exit(1);
});
