import { expect, test } from "@playwright/test";
import { branchOf, loginAs, noHorizontalOverflow, SHOTS } from "./fixtures";

const WIDTHS = [320, 360, 768, 1440];
const SHOT_WIDTHS = new Set([360, 768, 1440]);

const pages: { name: string; who: string | null; path: (b: string) => string }[] = [
  { name: "login", who: null, path: () => "/login" },
  { name: "public-menu", who: null, path: () => "/m/sarv-markazi" },
  { name: "manager-today", who: "amir@sarv.example", path: (b) => `/manage/${b}` },
  { name: "manager-schedules", who: "amir@sarv.example", path: (b) => `/manage/${b}/schedules` },
  { name: "manager-team", who: "amir@sarv.example", path: (b) => `/manage/${b}/team` },
  { name: "manager-orders", who: "amir@sarv.example", path: (b) => `/manage/${b}/orders` },
  { name: "manager-menus", who: "amir@sarv.example", path: (b) => `/manage/${b}/menus` },
  { name: "manager-tables", who: "amir@sarv.example", path: (b) => `/manage/${b}/tables` },
  { name: "manager-reports", who: "amir@sarv.example", path: (b) => `/manage/${b}/reports` },
  { name: "staff-home", who: "nima@sarv.example", path: () => `/me` },
  { name: "staff-shifts", who: "nima@sarv.example", path: () => `/me/shifts` },
  { name: "staff-availability", who: "nima@sarv.example", path: () => `/me/availability` },
  { name: "staff-queue", who: "arash@sarv.example", path: () => `/me/queue` },
];

for (const pg of pages)
  test(`${pg.name}: RTL layout without horizontal overflow at ${WIDTHS.join("/")}px`, async ({ page }) => {
    let b = "";
    if (pg.who) {
      await loginAs(page, pg.who);
      b = await branchOf(page);
      if (pg.who !== "amir@sarv.example") await page.goto(`/api/auth/branch?branch=${b}&next=/me`);
    }
    for (const w of WIDTHS) {
      await page.setViewportSize({ width: w, height: w < 800 ? 800 : 900 });
      const res = await page.goto(pg.path(b));
      expect(res?.status(), `${pg.name} @${w}`).toBe(200);
      await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
      await page.waitForLoadState("networkidle");
      await noHorizontalOverflow(page);
      if (SHOT_WIDTHS.has(w)) await page.screenshot({ path: `${SHOTS}/${pg.name}-${w}.png`, fullPage: true });
    }
  });
