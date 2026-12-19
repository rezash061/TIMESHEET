import { defineConfig, devices } from "@playwright/test";

const base = process.env.E2E_BASE_URL ?? "http://localhost:3000";
const chrome = {
  ...devices["Desktop Chrome"],
  channel: undefined,
  launchOptions: { executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome" },
};

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60000,
  reporter: [["list"], ["json", { outputFile: "docs/test-reports/e2e.json" }]],
  use: { baseURL: base, locale: "fa-IR", timezoneId: "Asia/Tehran", trace: "retain-on-failure", ...chrome },
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : {
        command: "bash scripts/e2e-server.sh",
        url: `${base}/api/health`,
        timeout: 180000,
        reuseExistingServer: false,
      },
});
