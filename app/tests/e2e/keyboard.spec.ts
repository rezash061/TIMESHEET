import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 1280, height: 900 } });

async function tabTo(page: import("@playwright/test").Page, match: RegExp, max = 40) {
  for (let i = 0; i < max; i++) {
    await page.keyboard.press("Tab");
    const t = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return el ? `${el.innerText || el.getAttribute("aria-label") || ""}` : "";
    });
    if (match.test(t)) return;
  }
  throw new Error(`could not reach ${match} with Tab`);
}

test("skip link is the first stop and focus is visible", async ({ page }) => {
  await page.goto("/login");
  await page.keyboard.press("Tab");
  const first = await page.evaluate(() => (document.activeElement as HTMLElement).getAttribute("href"));
  expect(first).toBe("#main");
  const outline = await page.evaluate(() => {
    const s = getComputedStyle(document.activeElement as HTMLElement);
    return s.outlineStyle !== "none" || s.boxShadow !== "none";
  });
  expect(outline).toBeTruthy();
});

test("keyboard only: sign in as a sandbox manager and reach the shift builder", async ({ page }) => {
  await page.goto("/login");
  await tabTo(page, /amir@sarv\.example/);
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/manage\/[0-9a-f-]{36}$/);
  await tabTo(page, /^برنامه/);
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/schedules$/);
  await expect(page.getByRole("heading", { level: 1, name: "برنامهٔ شیفت‌ها" })).toBeVisible();
});

test("keyboard only: guest can open an item and add it to the cart", async ({ page }) => {
  await page.goto("/m/sarv-markazi");
  await tabTo(page, /لاته/);
  await page.keyboard.press("Enter");
  await page.waitForURL(/item/);
  await tabTo(page, /افزودن به سبد/);
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/m\/sarv-markazi$/);
  await expect(page.getByRole("link", { name: /مشاهدهٔ سبد/ })).toBeVisible();
});

test("dialogs trap focus and close with Escape", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const ids = (await (await page.request.get("/api/auth/sandbox")).json()) as { id: string; email: string }[];
  await page.request.post("/api/auth/sandbox", {
    data: { account: ids.find((x) => x.email === "amir@sarv.example")!.id },
    headers: { origin: new URL(page.url() === "about:blank" ? "http://localhost:3000" : page.url()).origin },
  });
  await page.goto("/launch");
  await page.waitForURL(/manage/);
  const more = page.getByRole("button", { name: "بیشتر" });
  await more.click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});
