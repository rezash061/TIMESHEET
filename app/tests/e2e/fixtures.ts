import { expect, type APIRequestContext, type Page } from "@playwright/test";

export const SHOTS = "docs/screenshots";

/** Sandbox login through the same endpoint the login page uses (dev-only identities, membership from DB). */
export async function loginAs(req: APIRequestContext | Page, email: string) {
  const r = "request" in req ? req.request : req;
  const ids = (await (await r.get("/api/auth/sandbox")).json()) as { id: string; email: string }[];
  const id = ids.find((x) => x.email === email);
  expect(id, `sandbox identity ${email}`).toBeTruthy();
  const base = new URL((await r.get("/api/health")).url()).origin;
  const res = await r.post("/api/auth/sandbox", { data: { account: id!.id }, headers: { origin: base } });
  expect(res.ok()).toBeTruthy();
}

export async function branchOf(page: Page, slug = "sarv-markazi") {
  const res = await page.request.get("/api/v1/me/branches");
  const list = ((await res.json()) as { branches: { branch: string; slug: string }[] }).branches;
  const b = list.find((x) => x.slug === slug) ?? list[0];
  return b.branch;
}

export async function noHorizontalOverflow(page: Page) {
  const { sw, w } = await page.evaluate(() => ({
    sw: document.documentElement.scrollWidth,
    w: window.innerWidth,
  }));
  expect(sw, `page is ${sw}px wide in a ${w}px viewport`).toBeLessThanOrEqual(w);
}

export function collectErrors(page: Page) {
  const errs: string[] = [];
  page.on("pageerror", (e) => errs.push(String(e)));
  page.on("console", (m) => {
    if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push(m.text());
  });
  return errs;
}
