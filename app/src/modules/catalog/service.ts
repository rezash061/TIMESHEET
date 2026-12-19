import { z } from "zod";
import QRCode from "qrcode";
import { one, pool, q, tx } from "@/shared/server/db";
import type { PoolClient } from "pg";
import { AppError, conflict, domain, notFound } from "@/shared/server/errors";
import { audit } from "@/shared/server/audit";
import type { Scope } from "@/shared/server/authorize";
import { config } from "@/shared/server/config";
import { hmac, sha256 } from "@/shared/server/crypto";
import { WindowSchema } from "@/modules/tenancy/service";

const Mod = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(60),
  price: z.number().int().min(0).max(1e10),
  position: z.number().int().default(0),
  available: z.boolean().default(true),
});
const Group = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(60),
  min: z.number().int().min(0).max(20),
  max: z.number().int().min(1).max(20),
  position: z.number().int().default(0),
  modifiers: z.array(Mod).max(30),
});
const Variant = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(40),
  price: z.number().int().min(0).max(1e10),
  position: z.number().int().default(0),
});
const Item = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(80),
  description: z.string().max(500).default(""),
  imageUrl: z.string().max(300).nullable().default(null),
  tags: z.array(z.string().max(30)).max(10).default([]),
  allergens: z.array(z.string().max(30)).max(14).default([]),
  position: z.number().int().default(0),
  state: z.enum(["available", "soldout", "hidden"]),
  station: z.string().trim().min(1).max(30),
  variants: z.array(Variant).min(1, "هر آیتم حداقل یک اندازه با قیمت لازم دارد").max(8),
  groups: z.array(Group).max(8).default([]),
});
const Category = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1).max(60),
  position: z.number().int(),
  layout: z.enum(["list", "grid"]),
  parent: z.string().uuid().nullable().default(null),
  items: z.array(Item).max(200),
});
export const MenuTree = z.object({
  name: z.string().trim().min(1).max(60),
  windows: z.array(WindowSchema).max(21),
  theme: z
    .object({
      color: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .optional(),
      cover: z.string().max(300).optional(),
    })
    .default({}),
  categories: z.array(Category).max(60),
});
export type MenuTreeT = z.infer<typeof MenuTree>;

export async function listMenus(scope: Scope) {
  return q(
    pool(),
    `SELECT m.id,m.name,m.state,m.version,m.rev,m.windows,m.published_at AS "publishedAt",m.created_at AS "createdAt",
            (SELECT count(*)::int FROM items i JOIN categories c ON c.org=i.org AND c.branch=i.branch AND c.id=i.category WHERE c.org=m.org AND c.branch=m.branch AND c.menu=m.id) AS items,
            (SELECT count(*)::int FROM items i JOIN categories c ON c.org=i.org AND c.branch=i.branch AND c.id=i.category WHERE c.org=m.org AND c.branch=m.branch AND c.menu=m.id AND i.state='soldout') AS soldout
       FROM menus m WHERE m.org=$1 AND m.branch=$2 ORDER BY (m.state='archived'), m.name, m.version DESC`,
    [scope.org, scope.branch],
  );
}

export async function readTree(
  db: PoolClient | ReturnType<typeof pool>,
  s: { org: string; branch: string },
  menuId: string,
  includeHidden = true,
) {
  const m = await one<{
    id: string;
    name: string;
    state: string;
    version: number;
    rev: number;
    windows: unknown;
    theme: unknown;
  }>(db, `SELECT id,name,state,version,rev,windows,theme FROM menus WHERE org=$1 AND branch=$2 AND id=$3`, [
    s.org,
    s.branch,
    menuId,
  ]);
  if (!m) throw notFound("منو");
  const cats = await q<{ id: string; name: string; position: number; layout: string; parent: string | null }>(
    db,
    `SELECT id,name,position,layout,parent FROM categories WHERE org=$1 AND branch=$2 AND menu=$3 ORDER BY position,name`,
    [s.org, s.branch, menuId],
  );
  const items = await q<Record<string, unknown> & { id: string; category: string }>(
    db,
    `SELECT i.id,i.category,i.name,i.description,i.image_url AS "imageUrl",i.tags,i.allergens,i.position,i.state,i.station,i.rev,
            coalesce((SELECT json_agg(json_build_object('id',v.id,'name',v.name,'price',v.price,'position',v.position) ORDER BY v.position,v.price) FROM variants v WHERE v.org=i.org AND v.branch=i.branch AND v.item=i.id),'[]') AS variants,
            coalesce((SELECT json_agg(json_build_object('id',g.id,'name',g.name,'min',g.min_qty,'max',g.max_qty,'position',g.position,
                 'modifiers',coalesce((SELECT json_agg(json_build_object('id',md.id,'name',md.name,'price',md.price,'position',md.position,'available',md.available) ORDER BY md.position,md.name) FROM modifiers md WHERE md.org=g.org AND md.branch=g.branch AND md.grp=g.id),'[]')) ORDER BY g.position)
               FROM option_groups g WHERE g.org=i.org AND g.branch=i.branch AND g.item=i.id),'[]') AS groups
       FROM items i JOIN categories c ON c.org=i.org AND c.branch=i.branch AND c.id=i.category
      WHERE c.org=$1 AND c.branch=$2 AND c.menu=$3 ${includeHidden ? "" : "AND i.state<>'hidden'"} ORDER BY i.position,i.name`,
    [s.org, s.branch, menuId],
  );
  return {
    ...m,
    categories: cats.map((c) => ({
      ...c,
      items: items.filter((i) => i.category === c.id).map(({ category: _c, ...rest }) => rest),
    })),
  };
}

function checkTree(t: MenuTreeT) {
  const ids = new Set<string>();
  const add = (id: string) => {
    if (ids.has(id)) throw domain("شناسهٔ تکراری در درخت منو", { id });
    ids.add(id);
  };
  const catIds = new Set(t.categories.map((c) => c.id));
  for (const c of t.categories) {
    add(c.id);
    if (c.parent && (!catIds.has(c.parent) || c.parent === c.id))
      throw domain("دستهٔ والد نامعتبر است", { category: c.id });
    for (const i of c.items) {
      add(i.id);
      for (const v of i.variants) add(v.id);
      for (const g of i.groups) {
        add(g.id);
        if (g.min > g.max) throw domain("حداقل انتخاب از حداکثر بیشتر است", { item: i.id, group: g.id });
        if (g.min > g.modifiers.length) throw domain("حداقل انتخاب ممکن نیست", { item: i.id, group: g.id });
        for (const md of g.modifiers) add(md.id);
      }
    }
  }
  // nesting depth max 2 and no cycles
  const parent = new Map(t.categories.map((c) => [c.id, c.parent]));
  for (const c of t.categories) {
    let d = 0,
      p = c.parent;
    while (p) {
      if (++d > 2) throw domain("حداکثر دو سطح دسته‌بندی", { category: c.id });
      p = parent.get(p) ?? null;
    }
  }
  return ids;
}

export async function createMenu(scope: Scope, body: { name: string; source?: string | null }) {
  return tx(async (c) => {
    let tree: MenuTreeT = { name: body.name, windows: [], theme: {}, categories: [] };
    if (body.source) {
      const src = await readTree(c, scope, body.source);
      // structural changes to a published tree happen on a copy with fresh ids
      const map = new Map<string, string>();
      const nid = (old: string) => map.get(old) ?? (map.set(old, crypto.randomUUID()), map.get(old)!);
      tree = MenuTree.parse({
        name: src.name,
        windows: src.windows,
        theme: src.theme,
        categories: src.categories.map((ct) => ({
          ...ct,
          id: nid(ct.id),
          parent: ct.parent ? nid(ct.parent) : null,
          items: (ct.items as unknown as MenuTreeT["categories"][number]["items"]).map((i) => ({
            ...i,
            id: nid(i.id),
            variants: i.variants.map((v) => ({ ...v, id: nid(v.id) })),
            groups: i.groups.map((g) => ({
              ...g,
              id: nid(g.id),
              modifiers: g.modifiers.map((m) => ({ ...m, id: nid(m.id) })),
            })),
          })),
        })),
      });
    }
    const m = await one<{ id: string }>(
      c,
      `INSERT INTO menus(org,branch,name,state,version,windows,theme,source)
       VALUES($1,$2,$3,'draft',(SELECT coalesce(max(version),0)+1 FROM menus WHERE org=$1 AND branch=$2 AND name=$3),$4,$5,$6) RETURNING id`,
      [
        scope.org,
        scope.branch,
        tree.name,
        JSON.stringify(tree.windows),
        JSON.stringify(tree.theme),
        body.source ?? null,
      ],
    );
    await writeTree(c, scope, m!.id, tree, true);
    await audit(c, scope, scope.member, "menu.created", m!.id, { source: body.source ?? null });
    return { id: m!.id };
  });
}

async function writeTree(
  c: PoolClient,
  s: { org: string; branch: string },
  menuId: string,
  t: MenuTreeT,
  fresh = false,
) {
  const ids = checkTree(t);
  if (!fresh) {
    // every supplied id must be new or already belong to this menu
    const foreign = await q<{ id: string }>(
      c,
      `WITH mine AS (
         SELECT c.id FROM categories c WHERE c.org=$1 AND c.branch=$2 AND c.menu=$3
         UNION ALL SELECT i.id FROM items i JOIN categories c ON c.org=i.org AND c.branch=i.branch AND c.id=i.category WHERE c.org=$1 AND c.branch=$2 AND c.menu=$3
         UNION ALL SELECT v.id FROM variants v JOIN items i ON i.org=v.org AND i.branch=v.branch AND i.id=v.item JOIN categories c ON c.org=i.org AND c.branch=i.branch AND c.id=i.category WHERE c.org=$1 AND c.branch=$2 AND c.menu=$3
         UNION ALL SELECT g.id FROM option_groups g JOIN items i ON i.org=g.org AND i.branch=g.branch AND i.id=g.item JOIN categories c ON c.org=i.org AND c.branch=i.branch AND c.id=i.category WHERE c.org=$1 AND c.branch=$2 AND c.menu=$3
         UNION ALL SELECT m.id FROM modifiers m JOIN option_groups g ON g.org=m.org AND g.branch=m.branch AND g.id=m.grp JOIN items i ON i.org=g.org AND i.branch=g.branch AND i.id=g.item JOIN categories c ON c.org=i.org AND c.branch=i.branch AND c.id=i.category WHERE c.org=$1 AND c.branch=$2 AND c.menu=$3)
       SELECT x.id FROM unnest($4::uuid[]) AS x(id)
        WHERE x.id NOT IN (SELECT id FROM mine) AND (
          EXISTS(SELECT 1 FROM categories WHERE id=x.id) OR EXISTS(SELECT 1 FROM items WHERE id=x.id) OR EXISTS(SELECT 1 FROM variants WHERE id=x.id)
          OR EXISTS(SELECT 1 FROM option_groups WHERE id=x.id) OR EXISTS(SELECT 1 FROM modifiers WHERE id=x.id))`,
      [s.org, s.branch, menuId, [...ids]],
    );
    if (foreign.length)
      throw conflict("شناسهٔ اجزای منو متعلق به این پیش‌نویس نیست", { ids: foreign.map((f) => f.id) });
    // delete removed children bottom-up
    await q(
      c,
      `DELETE FROM modifiers m USING option_groups g, items i, categories ct WHERE m.org=g.org AND m.branch=g.branch AND m.grp=g.id AND g.org=i.org AND g.branch=i.branch AND g.item=i.id AND i.org=ct.org AND i.branch=ct.branch AND i.category=ct.id AND ct.org=$1 AND ct.branch=$2 AND ct.menu=$3 AND NOT (m.id=ANY($4::uuid[]))`,
      [s.org, s.branch, menuId, [...ids]],
    );
    await q(
      c,
      `DELETE FROM option_groups g USING items i, categories ct WHERE g.org=i.org AND g.branch=i.branch AND g.item=i.id AND i.org=ct.org AND i.branch=ct.branch AND i.category=ct.id AND ct.org=$1 AND ct.branch=$2 AND ct.menu=$3 AND NOT (g.id=ANY($4::uuid[]))`,
      [s.org, s.branch, menuId, [...ids]],
    );
    await q(
      c,
      `DELETE FROM variants v USING items i, categories ct WHERE v.org=i.org AND v.branch=i.branch AND v.item=i.id AND i.org=ct.org AND i.branch=ct.branch AND i.category=ct.id AND ct.org=$1 AND ct.branch=$2 AND ct.menu=$3 AND NOT (v.id=ANY($4::uuid[]))`,
      [s.org, s.branch, menuId, [...ids]],
    );
    await q(
      c,
      `DELETE FROM items i USING categories ct WHERE i.org=ct.org AND i.branch=ct.branch AND i.category=ct.id AND ct.org=$1 AND ct.branch=$2 AND ct.menu=$3 AND NOT (i.id=ANY($4::uuid[]))`,
      [s.org, s.branch, menuId, [...ids]],
    );
    await q(c, `UPDATE categories SET parent=NULL WHERE org=$1 AND branch=$2 AND menu=$3`, [
      s.org,
      s.branch,
      menuId,
    ]);
    await q(c, `DELETE FROM categories WHERE org=$1 AND branch=$2 AND menu=$3 AND NOT (id=ANY($4::uuid[]))`, [
      s.org,
      s.branch,
      menuId,
      [...ids],
    ]);
  }
  const ups = (sql: string, p: unknown[]) => q(c, sql, p);
  for (const ct of t.categories)
    await ups(
      `INSERT INTO categories(org,branch,id,name,position,layout,menu,parent) VALUES($1,$2,$3,$4,$5,$6,$7,NULL)
       ON CONFLICT(org,id) DO UPDATE SET name=EXCLUDED.name,position=EXCLUDED.position,layout=EXCLUDED.layout,rev=categories.rev+1`,
      [s.org, s.branch, ct.id, ct.name, ct.position, ct.layout, menuId],
    );
  for (const ct of t.categories)
    if (ct.parent)
      await ups(`UPDATE categories SET parent=$4 WHERE org=$1 AND branch=$2 AND id=$3`, [
        s.org,
        s.branch,
        ct.id,
        ct.parent,
      ]);
  for (const ct of t.categories)
    for (const i of ct.items) {
      await ups(
        `INSERT INTO items(org,branch,id,name,description,image_url,tags,allergens,position,state,station,category) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)
         ON CONFLICT(org,id) DO UPDATE SET name=EXCLUDED.name,description=EXCLUDED.description,image_url=EXCLUDED.image_url,tags=EXCLUDED.tags,allergens=EXCLUDED.allergens,
           position=EXCLUDED.position,state=EXCLUDED.state,station=EXCLUDED.station,category=EXCLUDED.category,rev=items.rev+1`,
        [
          s.org,
          s.branch,
          i.id,
          i.name,
          i.description,
          i.imageUrl,
          i.tags,
          i.allergens,
          i.position,
          i.state,
          i.station,
          ct.id,
        ],
      );
      for (const v of i.variants)
        await ups(
          `INSERT INTO variants(org,branch,id,name,price,position,item) VALUES($1,$2,$3,$4,$5,$6,$7)
           ON CONFLICT(org,id) DO UPDATE SET name=EXCLUDED.name,price=EXCLUDED.price,position=EXCLUDED.position,rev=variants.rev+1`,
          [s.org, s.branch, v.id, v.name, v.price, v.position, i.id],
        );
      for (const g of i.groups) {
        await ups(
          `INSERT INTO option_groups(org,branch,id,name,min_qty,max_qty,position,item) VALUES($1,$2,$3,$4,$5,$6,$7,$8)
           ON CONFLICT(org,id) DO UPDATE SET name=EXCLUDED.name,min_qty=EXCLUDED.min_qty,max_qty=EXCLUDED.max_qty,position=EXCLUDED.position,rev=option_groups.rev+1`,
          [s.org, s.branch, g.id, g.name, g.min, g.max, g.position, i.id],
        );
        for (const md of g.modifiers)
          await ups(
            `INSERT INTO modifiers(org,branch,id,name,price,position,available,grp) VALUES($1,$2,$3,$4,$5,$6,$7,$8)
             ON CONFLICT(org,id) DO UPDATE SET name=EXCLUDED.name,price=EXCLUDED.price,position=EXCLUDED.position,available=EXCLUDED.available,rev=modifiers.rev+1`,
            [s.org, s.branch, md.id, md.name, md.price, md.position, md.available, g.id],
          );
      }
    }
}

export async function putMenu(scope: Scope, id: string, tree: MenuTreeT, ifMatch?: number) {
  return tx(async (c) => {
    const m = await one<{ state: string; rev: number }>(
      c,
      `SELECT state,rev FROM menus WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [scope.org, scope.branch, id],
    );
    if (!m) throw notFound("منو");
    if (m.state !== "draft") throw conflict("ساختار منوی منتشرشده تغییر نمی‌کند؛ از آن پیش‌نویس بسازید");
    if (ifMatch !== undefined && ifMatch !== m.rev)
      throw new AppError("STALE_REVISION", "منو تغییر کرده است", { rev: m.rev });
    await writeTree(c, scope, id, tree);
    const r = await one<{ rev: number }>(
      c,
      `UPDATE menus SET name=$4,windows=$5,theme=$6,rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 RETURNING rev`,
      [scope.org, scope.branch, id, tree.name, JSON.stringify(tree.windows), JSON.stringify(tree.theme)],
    );
    await audit(c, scope, scope.member, "menu.saved", id, {});
    return { id, rev: r!.rev };
  });
}

export async function publishMenu(scope: Scope, id: string, ifMatch?: number) {
  return tx(async (c) => {
    const m = await one<{ state: string; rev: number; name: string }>(
      c,
      `SELECT state,rev,name FROM menus WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [scope.org, scope.branch, id],
    );
    if (!m) throw notFound("منو");
    if (m.state !== "draft") throw conflict("فقط پیش‌نویس قابل انتشار است");
    if (ifMatch !== undefined && ifMatch !== m.rev)
      throw new AppError("STALE_REVISION", "منو تغییر کرده است", { rev: m.rev });
    const tree = await readTree(c, scope, id);
    const parsed = MenuTree.safeParse({ ...tree, categories: tree.categories });
    if (!parsed.success)
      throw domain(
        "منو کامل نیست",
        parsed.error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      );
    checkTree(parsed.data);
    if (!tree.categories.some((ct) => ct.items.length)) throw domain("منوی خالی قابل انتشار نیست");
    const prev = await q<{ id: string }>(
      c,
      `UPDATE menus SET state='archived', rev=rev+1 WHERE org=$1 AND branch=$2 AND name=$3 AND state='published' AND id<>$4 RETURNING id`,
      [scope.org, scope.branch, m.name, id],
    );
    const r = await one<{ rev: number }>(
      c,
      `UPDATE menus SET state='published', published_at=now(), rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 RETURNING rev`,
      [scope.org, scope.branch, id],
    );
    await audit(c, scope, scope.member, "menu.published", id, { archived: prev.map((p) => p.id) });
    return { id, rev: r!.rev, archived: prev.map((p) => p.id) };
  });
}

/** Instant stock / visibility changes on the active version (bumps menu rev for cache invalidation). */
export async function setItemState(
  scope: Scope,
  itemId: string,
  state: "available" | "soldout" | "hidden",
  ifMatch?: number,
) {
  return tx(async (c) => {
    const i = await one<{ rev: number; menu: string; mstate: string }>(
      c,
      `SELECT i.rev,c.menu,m.state AS mstate FROM items i JOIN categories c ON c.org=i.org AND c.branch=i.branch AND c.id=i.category
         JOIN menus m ON m.org=c.org AND m.branch=c.branch AND m.id=c.menu WHERE i.org=$1 AND i.branch=$2 AND i.id=$3 FOR UPDATE OF i`,
      [scope.org, scope.branch, itemId],
    );
    if (!i) throw notFound("آیتم");
    if (ifMatch !== undefined && ifMatch !== i.rev)
      throw new AppError("STALE_REVISION", "آیتم تغییر کرده است", { rev: i.rev });
    const r = await one<{ rev: number }>(
      c,
      `UPDATE items SET state=$4, rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 RETURNING rev`,
      [scope.org, scope.branch, itemId, state],
    );
    await q(c, `UPDATE menus SET rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`, [
      scope.org,
      scope.branch,
      i.menu,
    ]);
    await audit(c, scope, scope.member, "item.state", itemId, { state });
    return { id: itemId, state, rev: r!.rev };
  });
}

export const PriceChange = z.object({
  apply: z.boolean(),
  changes: z
    .array(z.object({ variant: z.string().uuid(), price: z.number().int().min(0).max(1e10) }))
    .max(500)
    .default([]),
  percent: z.number().min(-90).max(300).optional(),
  roundTo: z.number().int().min(1).max(1_000_000).default(10_000),
  menuRev: z.number().int(),
});

/** Bulk price preview (no DB change) or apply (requires matching menu rev). */
export async function bulkPrices(scope: Scope, menuId: string, body: z.infer<typeof PriceChange>) {
  return tx(async (c) => {
    const m = await one<{ rev: number }>(
      c,
      `SELECT rev FROM menus WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [scope.org, scope.branch, menuId],
    );
    if (!m) throw notFound("منو");
    const vars = await q<{ id: string; price: number; name: string; item: string }>(
      c,
      `SELECT v.id,v.price,v.name,i.name AS item FROM variants v JOIN items i ON i.org=v.org AND i.branch=v.branch AND i.id=v.item
         JOIN categories ct ON ct.org=i.org AND ct.branch=i.branch AND ct.id=i.category WHERE ct.org=$1 AND ct.branch=$2 AND ct.menu=$3 ORDER BY i.name,v.position`,
      [scope.org, scope.branch, menuId],
    );
    const explicit = new Map(body.changes.map((x) => [x.variant, x.price]));
    for (const id of explicit.keys()) if (!vars.some((v) => v.id === id)) throw notFound("اندازه");
    const diff = vars
      .map((v) => {
        let next = v.price;
        if (explicit.has(v.id)) next = explicit.get(v.id)!;
        else if (body.percent !== undefined)
          next = Math.round((v.price * (1 + body.percent / 100)) / body.roundTo) * body.roundTo;
        return { variant: v.id, item: v.item, name: v.name, before: v.price, after: next };
      })
      .filter((d) => d.before !== d.after);
    if (!body.apply) return { preview: true, rev: m.rev, diff };
    if (body.menuRev !== m.rev)
      throw new AppError("STALE_REVISION", "منو از زمان پیش‌نمایش تغییر کرده است", { rev: m.rev });
    for (const d of diff)
      await q(c, `UPDATE variants SET price=$4, rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3`, [
        scope.org,
        scope.branch,
        d.variant,
        d.after,
      ]);
    const r = await one<{ rev: number }>(
      c,
      `UPDATE menus SET rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 RETURNING rev`,
      [scope.org, scope.branch, menuId],
    );
    await audit(c, scope, scope.member, "menu.prices", menuId, { count: diff.length, diff });
    return { preview: false, rev: r!.rev, diff };
  });
}

/* ---------------- tables & QR ---------------- */

/** Table codes are derived (HMAC of table id + generation); the raw code is never stored, only its hash. */
export function tableCode(tableId: string, gen: number) {
  return hmac(config().TABLE_CODE_SECRET, `${tableId}:${gen}`).slice(0, 20);
}

export async function listTables(scope: Scope) {
  return q(
    pool(),
    `SELECT id,label,active,code_gen AS "codeGen",code_created_at AS "codeCreatedAt",rev,
            (SELECT count(*)::int FROM orders o WHERE o.org=t.org AND o.branch=t.branch AND o.desk=t.id) AS orders
       FROM cafe_tables t WHERE org=$1 AND branch=$2 ORDER BY length(label),label`,
    [scope.org, scope.branch],
  );
}

export async function createTable(scope: Scope, label: string) {
  return tx(async (c) => {
    const id = crypto.randomUUID();
    await q(
      c,
      `INSERT INTO cafe_tables(org,branch,id,label,code_hash,code_gen,active) VALUES($1,$2,$3,$4,$5,1,true)`,
      [scope.org, scope.branch, id, label, sha256(tableCode(id, 1))],
    );
    await audit(c, scope, scope.member, "table.created", id, { label });
    return { id, label };
  }).catch((e) => {
    if ((e as { code?: string }).code === "23505") throw conflict("میزی با این نام وجود دارد");
    throw e;
  });
}

/** Regenerate the QR: increments generation so the old printed code and its guest sessions stop working for new purchases. */
export async function rotateTable(scope: Scope, id: string, ifMatch?: number) {
  return tx(async (c) => {
    const t = await one<{ rev: number; code_gen: number }>(
      c,
      `SELECT rev,code_gen FROM cafe_tables WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [scope.org, scope.branch, id],
    );
    if (!t) throw notFound("میز");
    if (ifMatch !== undefined && ifMatch !== t.rev)
      throw new AppError("STALE_REVISION", "میز تغییر کرده است", { rev: t.rev });
    const gen = t.code_gen + 1;
    const r = await one<{ rev: number }>(
      c,
      `UPDATE cafe_tables SET code_gen=$4, code_hash=$5, code_created_at=now(), rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 RETURNING rev`,
      [scope.org, scope.branch, id, gen, sha256(tableCode(id, gen))],
    );
    await audit(c, scope, scope.member, "table.rotated", id, { gen });
    return { id, codeGen: gen, rev: r!.rev };
  });
}

export async function patchTable(
  scope: Scope,
  id: string,
  body: { label: string; active: boolean },
  ifMatch?: number,
) {
  return tx(async (c) => {
    const t = await one<{ rev: number }>(
      c,
      `SELECT rev FROM cafe_tables WHERE org=$1 AND branch=$2 AND id=$3 FOR UPDATE`,
      [scope.org, scope.branch, id],
    );
    if (!t) throw notFound("میز");
    if (ifMatch !== undefined && ifMatch !== t.rev)
      throw new AppError("STALE_REVISION", "میز تغییر کرده است", { rev: t.rev });
    const r = await one<{ rev: number }>(
      c,
      `UPDATE cafe_tables SET label=$4, active=$5, rev=rev+1 WHERE org=$1 AND branch=$2 AND id=$3 RETURNING rev`,
      [scope.org, scope.branch, id, body.label, body.active],
    );
    await audit(c, scope, scope.member, "table.updated", id, body);
    return { id, rev: r!.rev };
  });
}

/** QR (SVG) for printing; only managers can fetch it. */
export async function tableQr(scope: Scope, id: string) {
  const t = await one<{ label: string; code_gen: number }>(
    pool(),
    `SELECT label,code_gen FROM cafe_tables WHERE org=$1 AND branch=$2 AND id=$3`,
    [scope.org, scope.branch, id],
  );
  if (!t) throw notFound("میز");
  const url = `${config().APP_ORIGIN}/m/${scope.slug}/t/${tableCode(id, t.code_gen)}`;
  const svg = await QRCode.toString(url, { type: "svg", errorCorrectionLevel: "M", margin: 4 });
  return { label: t.label, url, svg, codeGen: t.code_gen };
}
