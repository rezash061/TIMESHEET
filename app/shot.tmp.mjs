import { chromium } from "@playwright/test";
const [,, email, path, out, w = "1440", h = "900"] = process.argv;
const base = "http://localhost:3000";
const b = await chromium.launch({ executablePath: "/usr/bin/google-chrome" });
const ctx = await b.newContext({ viewport: { width: +w, height: +h }, locale: "fa-IR" });
const p = await ctx.newPage();
const errs = [];
p.on("console", (m) => m.type() === "error" && errs.push(m.text()));
p.on("pageerror", (e) => errs.push(String(e)));
if (email !== "-") {
  const ids = await (await p.request.get(base + "/api/auth/sandbox")).json();
  const id = ids.find((x) => x.email === email);
  const r = await p.request.post(base + "/api/auth/sandbox", { data: { account: id.id }, headers: { origin: base } });
  if (!r.ok()) console.log("login", r.status(), await r.text());
}
await p.goto(base + path, { waitUntil: "networkidle" });
await p.screenshot({ path: out, fullPage: true });
console.log("url", p.url(), "errors", JSON.stringify(errs.slice(0, 5)));
const sw = await p.evaluate(() => document.documentElement.scrollWidth);
console.log("scrollWidth", sw);
await b.close();
