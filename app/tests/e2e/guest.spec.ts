import { expect, test } from "@playwright/test";
import { branchOf, collectErrors, loginAs, SHOTS } from "./fixtures";

test.use({ viewport: { width: 390, height: 844 } });

test("table 7 latte: scan → confirm → menu → cart → sandbox pay → tracking → operator queue", async ({
  browser,
  page,
}) => {
  const mgr = await browser.newContext();
  const mp = await mgr.newPage();
  await loginAs(mp, "amir@sarv.example");
  const B = await branchOf(mp);
  const tables = (await (await mp.request.get(`/api/v1/branches/${B}/tables`)).json()) as {
    id: string;
    label: string;
  }[];
  const t7 = tables.find((t) => t.label === "7")!;
  const qr = (await (await mp.request.get(`/api/v1/branches/${B}/tables/${t7.id}/qr`)).json()) as {
    url: string;
  };

  const errs = collectErrors(page);
  await page.goto(new URL(qr.url).pathname);
  await expect(page.locator(".tablebig")).toContainText(/۷|7/);
  await page.screenshot({ path: `${SHOTS}/guest-1-table.png` });
  await page.getByRole("button", { name: "تأیید و دیدن منو" }).click();
  await page.waitForURL(/\/m\/sarv-markazi$/);
  expect(page.url()).not.toContain("/t/"); // table code removed from the address bar
  await page.screenshot({ path: `${SHOTS}/guest-2-menu.png`, fullPage: true });
  await page.getByRole("link", { name: /لاته/ }).first().click();
  await page.waitForURL(/item/);
  await page.getByRole("button", { name: /افزودن به سبد/ }).click();
  await page.waitForURL(/\/m\/sarv-markazi$/);
  await page.getByRole("link", { name: /مشاهدهٔ سبد/ }).click();
  await page.waitForURL(/cart/);
  await page.screenshot({ path: `${SHOTS}/guest-3-cart.png`, fullPage: true });
  await page.getByRole("button", { name: /ثبت و پرداخت/ }).click();
  await page.waitForURL(/sandbox\/gateway/);
  await expect(page.getByText(/آزمایشی|sandbox/i).first()).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/guest-4-sandbox-gateway.png`, fullPage: true });
  await page.getByRole("button", { name: "پرداخت موفق" }).click();
  await page.waitForURL(/payment/);
  await expect(page.getByText("پرداخت با استعلام از درگاه تأیید شد", { exact: false })).toBeVisible({
    timeout: 15000,
  });
  const orderId = page.url().split("/")[4];
  await page.getByRole("link", { name: "پیگیری سفارش" }).click();
  await page.waitForURL(/track\/[^/]+$/);
  await page.screenshot({ path: `${SHOTS}/guest-5-tracking.png`, fullPage: true });
  expect(errs).toEqual([]);

  // the paid order reaches the operator queue
  const order = (await (await mp.request.get(`/api/v1/branches/${B}/orders/${orderId}`)).json()) as {
    state?: string;
    order?: { state: string };
  };
  expect(order.state ?? order.order?.state).toBe("new");
  await mp.setViewportSize({ width: 1440, height: 900 });
  await mp.goto(`/manage/${B}/orders`);
  await expect(mp.getByRole("heading", { level: 1 })).toBeVisible();
  await mp.screenshot({ path: `${SHOTS}/manager-orders-queue.png`, fullPage: true });
  await mgr.close();
});

test("a failed sandbox payment never shows success and offers retry", async ({ browser, page }) => {
  const mgr = await browser.newContext();
  const mp = await mgr.newPage();
  await loginAs(mp, "amir@sarv.example");
  const B = await branchOf(mp);
  const tables = (await (await mp.request.get(`/api/v1/branches/${B}/tables`)).json()) as {
    id: string;
    label: string;
  }[];
  const t = tables.find((x) => x.label === "2")!;
  const qr = (await (await mp.request.get(`/api/v1/branches/${B}/tables/${t.id}/qr`)).json()) as {
    url: string;
  };
  await mgr.close();
  await page.goto(new URL(qr.url).pathname);
  await page.getByRole("button", { name: "تأیید و دیدن منو" }).click();
  await page.waitForURL(/\/m\/sarv-markazi$/);
  await page.getByRole("link", { name: /لاته/ }).first().click();
  await page.getByRole("button", { name: /افزودن به سبد/ }).click();
  await page.getByRole("link", { name: /مشاهدهٔ سبد/ }).click();
  await page.getByRole("button", { name: /ثبت و پرداخت/ }).click();
  await page.waitForURL(/sandbox\/gateway/);
  await page.getByRole("button", { name: "پرداخت ناموفق" }).click();
  await page.waitForURL(/payment/);
  await expect(page.getByText("پرداخت انجام نشد و مبلغی برداشت نشد.")).toBeVisible({ timeout: 15000 });
  await expect(page.getByText("پرداخت با استعلام از درگاه تأیید شد", { exact: false })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "پرداخت دوباره" })).toBeVisible();
  await page.screenshot({ path: `${SHOTS}/guest-6-payment-failed.png`, fullPage: true });
});
