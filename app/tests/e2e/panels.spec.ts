import { expect, test } from "@playwright/test";
import { branchOf, collectErrors, loginAs, SHOTS } from "./fixtures";

test.describe("manager panel", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("login through the sandbox identity list lands on Today", async ({ page }) => {
    const errs = collectErrors(page);
    await page.goto("/login");
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
    await expect(page.locator("html")).toHaveAttribute("lang", "fa");
    await page.screenshot({ path: `${SHOTS}/login.png`, fullPage: true });
    await page.getByRole("button", { name: /amir@sarv\.example/ }).click();
    await page.waitForURL(/\/manage\/[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1, name: "امروز در کافه" })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/manager-today.png`, fullPage: true });
    expect(errs).toEqual([]);
  });

  test("shift builder opens the published week with candidates", async ({ page }) => {
    await loginAs(page, "amir@sarv.example");
    const B = await branchOf(page);
    await page.goto(`/manage/${B}/schedules`);
    await expect(page.getByRole("heading", { level: 1, name: "برنامهٔ شیفت‌ها" })).toBeVisible();
    const link = page
      .locator(`a[href^="/manage/${B}/schedules/"]`)
      .filter({ hasNotText: /ساخت|تولید/ })
      .first();
    await link.click();
    await page.waitForURL(/schedules\/[0-9a-f-]{36}/);
    await expect(page.locator("table, [role=grid]").first()).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/manager-shift-builder.png`, fullPage: true });
  });

  test("approving the seeded leave opens the shift for replacement", async ({ page }) => {
    await loginAs(page, "amir@sarv.example");
    const B = await branchOf(page);
    await page.goto(`/manage/${B}/leaves`);
    await expect(page.getByRole("heading", { level: 1, name: "مرخصی و پوشش" })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/manager-leaves.png`, fullPage: true });
    const approve = page.getByRole("button", { name: "تأیید مرخصی" }).first();
    await expect(approve).toBeVisible();
    await approve.click();
    const dialog = page.getByRole("dialog");
    if (await dialog.isVisible().catch(() => false))
      await dialog.getByRole("button", { name: "تأیید" }).click();
    await page.waitForURL(/coverage\/|leaves/, { timeout: 15000 });
    await page.screenshot({ path: `${SHOTS}/manager-coverage.png`, fullPage: true });
  });

  test("every manager section renders without client errors", async ({ page }) => {
    await loginAs(page, "amir@sarv.example");
    const B = await branchOf(page);
    const errs = collectErrors(page);
    for (const p of [
      "",
      "/schedules",
      "/team",
      "/team/skills",
      "/leaves",
      "/calendar/templates",
      "/calendar/exceptions",
      "/attendance",
      "/menus",
      "/tables",
      "/orders",
      "/reports",
      "/reports/reconciliation",
      "/settings",
      "/account",
    ]) {
      const res = await page.goto(`/manage/${B}${p}`);
      expect(res?.status(), p).toBe(200);
      await expect(page.getByRole("heading", { level: 1 }).first()).toBeVisible();
    }
    expect(errs).toEqual([]);
  });
});

test.describe("staff panel", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("employee sees own day and can clock in and out with server time", async ({ page }) => {
    const errs = collectErrors(page);
    // pick a seeded employee without an open entry (the seed leaves one forgotten clock-out on purpose)
    let chosen = "";
    for (const email of ["mina@sarv.example", "ali@sarv.example", "sara@sarv.example", "raha@sarv.example"]) {
      await page.context().clearCookies();
      await loginAs(page, email);
      const b = await branchOf(page);
      const st = (await (await page.request.get(`/api/v1/branches/${b}/clock`)).json()) as { open: unknown };
      if (!st.open) {
        chosen = email;
        break;
      }
    }
    expect(chosen).not.toBe("");
    await page.goto("/launch");
    await page.waitForURL(/\/me$/);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("سلام");
    await page.screenshot({ path: `${SHOTS}/staff-home.png`, fullPage: true });
    await page.goto("/me/clock");
    await page.getByRole("button", { name: "ثبت ورود" }).click();
    await expect(page.getByText(/در شیفت/)).toBeVisible({ timeout: 10000 });
    await page.screenshot({ path: `${SHOTS}/staff-clock.png`, fullPage: true });
    await page.getByRole("button", { name: "ثبت خروج" }).click();
    await expect(page.getByText("ورود باز ندارید.")).toBeVisible({ timeout: 10000 });
    for (const p of [
      "/me/shifts",
      "/me/leaves",
      "/me/availability",
      "/me/offers",
      "/me/notices",
      "/me/attendance",
      "/me/account",
    ]) {
      const res = await page.goto(p);
      expect(res?.status(), p).toBe(200);
    }
    expect(errs).toEqual([]);
  });

  test("an employee cannot open the manager panel", async ({ page }) => {
    await loginAs(page, "negar@sarv.example");
    const B = await branchOf(page);
    const res = await page.goto(`/manage/${B}`);
    expect(res?.status()).toBe(404);
    await expect(page.getByRole("heading", { name: "صفحه پیدا نشد" })).toBeVisible();
  });
});

test.describe("tenant isolation and auth in the UI", () => {
  test("a manager of another business gets 404 for this branch", async ({ page, browser }) => {
    const other = await browser.newContext();
    const op = await other.newPage();
    await loginAs(op, "amir@sarv.example");
    const B = await branchOf(op);
    await other.close();
    await loginAs(page, "mahsa@naranj.example");
    const res = await page.goto(`/manage/${B}/team`);
    expect(res?.status()).toBe(404);
  });

  test("anonymous visitors are sent to login with a return path", async ({ page }) => {
    await page.goto("/me/shifts");
    await page.waitForURL(/\/login\?next=%2Fme%2Fshifts|\/login\?next=\/me\/shifts/);
  });
});
