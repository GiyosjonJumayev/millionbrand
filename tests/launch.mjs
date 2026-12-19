// Launch readiness: health check, launch checklist, database backups and their downloads.
// Start the app first (npm run build && npm start, with CRON_SECRET=cronsecret), then: npm run test:launch
import crypto from "node:crypto";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const ip = () => ({ "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}` });
const ctx = () => request.newContext({ baseURL: B, extraHTTPHeaders: ip() });

const browser = await chromium.launch();
try {
  const anon = await ctx();
  const h = await anon.get("/api/health");
  ok(h.ok() && (await h.json()).ok === true, "health check answers ok");
  ok(h.headers()["cache-control"] === "no-store", "health check is never cached");

  const admin = await ctx();
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  const owner = await ctx();
  await owner.post("/api/auth/register", { data: { name: "Launch Tester", email: `launch-${crypto.randomBytes(4).toString("hex")}@example.com`, password: "blue tea at noon 7" } });

  // Backups
  ok((await owner.post("/api/admin/backups")).status() === 403, "owners can't make backups");
  const made = await admin.post("/api/admin/backups");
  const b = await made.json();
  ok(made.ok() && /^millionbrands-\d{8}-\d{9}\.db$/.test(b.name) && b.bytes > 10000, "admin makes a backup");
  const dl = await admin.get(`/api/admin/backups?name=${b.name}`);
  const body = await dl.body();
  ok(dl.ok() && body.subarray(0, 15).toString() === "SQLite format 3", "the backup downloads as a real SQLite file");
  ok((await owner.get(`/api/admin/backups?name=${b.name}`)).status() === 403, "owners can't download backups");
  for (const bad of ["../millionbrands.db", "millionbrands.db", "/etc/passwd", "millionbrands-20260101-000000000.db/../../x"])
    ok((await admin.get(`/api/admin/backups?name=${encodeURIComponent(bad)}`)).status() === 404, `download refuses ${bad}`);

  // Daily job records itself and backs up
  const cron = await (await admin.post("/api/cron/daily", { headers: { authorization: "Bearer cronsecret" } })).json();
  ok(cron.ok && /^millionbrands-/.test(cron.backup ?? ""), "the daily job makes a backup");

  // Checklist
  for (const [lang, title, blocked] of [["en", "Launch checklist", "things to fix"], ["ru", "Чек-лист запуска", "Нужно исправить"], ["uz", "Ishga tushirish ro‘yxati", "tuzatish kerak"]]) {
    const p = await (await browser.newContext({ storageState: await admin.storageState() })).newPage();
    await p.goto(`${B}/${lang}/admin/launch`);
    ok(await p.isVisible(`h1:has-text("${title}")`), `/${lang}/admin/launch opens`);
    ok((await p.textContent("[data-testid=launch-summary]")).includes(blocked), `/${lang}: a test server is not ready to launch`);
    if (lang === "en") {
      const status = async (id) => p.getAttribute(`[data-check=${id}]`, "data-status");
      ok((await status("demoPay")) === "fail", "the test checkout is flagged");
      ok((await status("adminPassword")) === "fail", "the default admin password is flagged");
      ok((await status("samples")) === "fail", "sample brands are flagged");
      ok((await status("cron")) === "ok" && (await status("backup")) === "ok", "the daily job and backup show as done");
      ok((await p.locator("[data-testid=backups] li").count()) >= 2, "backups are listed");
      await p.click("[data-testid=backup-now]");
      await p.waitForTimeout(1500);
      ok((await p.locator("[data-testid=backups] li").count()) >= 3, "Back up now adds one");
    }
  }
  const op = await (await browser.newContext({ storageState: await owner.storageState() })).newPage();
  await op.goto(`${B}/en/admin/launch`);
  ok(!(await op.isVisible("[data-testid=launch-checks]")), "owners can't see the checklist");
} catch (e) {
  console.error(e);
  failed++;
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll launch checks passed");
process.exit(failed ? 1 : 0);
