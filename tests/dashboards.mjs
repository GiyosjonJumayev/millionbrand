// Dashboard checks: the public pages show no owner or admin buttons, sign-in leads each person to their own dashboard,
// the two stay apart, visits are counted by day, week and month, and admins control owners and brands and read reports.
// Start the app, then: npm run test:dashboards. Reads the app's database (DATA_DIR, default ./data).
// It also starts a second copy on port 3100 with no DEMO_MODE, to check what the real site does and doesn't have.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const db = new Database(path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db"));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const ip = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
const ctx = (opts = {}, base = B) => request.newContext({ baseURL: base, ...opts, extraHTTPHeaders: { "x-forwarded-for": ip() } });
const uniq = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
/** A day on Tashkent time (UTC+5), some days ago. */
const day = (ago) => new Date(Date.now() + 5 * 3600_000 - ago * 864e5).toISOString().slice(0, 10);
const PW = "blue tea at noon 7", ADMIN = { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" };
const seen = (html) => html.replace(/<script[\s\S]*?<\/script>/g, "");

const browser = await chromium.launch();
const errors = [];
const open = async (opts = {}) => {
  const p = await (await browser.newContext({ viewport: { width: 1360, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": ip() }, ...opts })).newPage();
  p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message.slice(0, 200)}`));
  return p;
};
const signIn = async (p, { email, password }, from = "/en/login") => {
  await p.goto(B + from);
  await p.fill('input[name="email"], input[type="email"]', email);
  await p.fill('input[type="password"]', password);
  await p.locator('main form button.btn-primary').click();
  await p.waitForURL((u) => !u.pathname.endsWith("/login"));
  return new URL(p.url()).pathname;
};
let real, realDir;
try {
  const admin = await ctx();
  await admin.post("/api/auth/login", { data: ADMIN });
  const shop = async (name) => {
    const c = await ctx(), email = `owner-${uniq()}@example.com`;
    await c.post("/api/auth/register", { data: { name: "Page Owner", email, password: PW } });
    const id = (await (await c.post("/api/brands", { multipart: { data: JSON.stringify({ name: `${name} ${uniq()}`, category: "food-drink", tagline: "Coffee and cakes", phone: "+998 71 200 00 33", city: "Tashkent", country: "Uzbekistan", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } })).json()).id;
    const spot = await (await c.get("/api/wall/suggest?w=4&h=4")).json();
    const o = await (await c.post("/api/orders", { data: { brandId: id, ...spot, lang: "en" } })).json();
    await c.post("/api/payments/demo/confirm", { data: { orderId: o.orderId } });
    await admin.post("/api/admin/moderate", { data: { placementId: o.placementId, decision: "approved" } });
    return { c, id, email, ...db.prepare("SELECT slug, name, user_id FROM brands WHERE id = ?").get(id) };
  };
  const a = await shop("Cafe"), b = await shop("Bakery");

  // The public pages
  const v = await open();
  for (const l of ["en", "ru", "uz"]) {
    await v.goto(`${B}/${l}`);
    const top = await v.locator("header a").evaluateAll((x) => x.map((e) => e.getAttribute("href")));
    ok(top.includes(`/${l}/login`) && !top.some((h) => /\/(admin|dashboard|business)/.test(h)), `/${l}: the top of the main page has Sign in, and no owner or admin button`);
    ok(await v.locator('a[href*="/admin"], a[href*="/dashboard"]').count() === 0, `/${l}: nothing on the main page leads to a dashboard`);
  }

  // Signing in
  const o = await open(), ad = await open();
  ok(await signIn(o, { email: a.email, password: PW }) === "/en/dashboard", "an owner lands on the business dashboard");
  ok(await signIn(ad, ADMIN) === "/en/admin", "an admin lands on the admin dashboard");
  ok(await o.getByTestId("owner-console").count() === 1 && await ad.getByTestId("admin-console").count() === 1, "each has a menu of their own");
  ok(await o.locator('a[href*="/admin"]').count() === 0, "an owner sees no link to the admin area");
  const o2 = await open();
  ok(await signIn(o2, { email: a.email, password: PW }, "/en/login?next=/admin") === "/en/dashboard", "an owner who came for the admin area still lands on their own dashboard");
  await o.goto(`${B}/en`);
  ok(await until(() => o.locator('header a[href="/en/dashboard"]:has-text("My account")').count()), "signed in, the main page shows My account");
  await ad.goto(`${B}/en`);
  ok(await until(() => ad.locator('header a[href="/en/admin"]:has-text("My account")').count()), "and for an admin it opens the admin dashboard");

  // A new brand owner: account, own dashboard, brand, web page, and only then a spot
  const fresh = await open(), me = { email: `new-${uniq()}@example.com`, password: PW };
  await fresh.goto(`${B}/en/login`);
  const words = await fresh.locator("main").innerText();
  ok(!/1234|millionbrands\.test/.test(words), "the sign-in page gives no ready-made login");
  await fresh.goto(`${B}/en/register`);
  await fresh.fill("#name", "New Owner"); await fresh.fill("#email", me.email); await fresh.fill("#password", me.password);
  await fresh.click("main form button.btn-primary");
  await fresh.waitForURL("**/en/dashboard");
  ok(await fresh.getByTestId("owner-console").count() === 1 && await fresh.getByTestId("first-steps").count() === 1, "signing up opens the new owner's own dashboard");
  await fresh.getByTestId("add-brand").click();
  await fresh.waitForURL("**/en/dashboard/new");
  await fresh.getByTestId("save-brand").click();
  ok((await fresh.locator("main [role=alert]").innerText()).includes("logo"), "a brand needs a logo");
  const title = `First ${uniq()}`;
  await fresh.setInputFiles("#bf-logo", fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
  await fresh.fill("#bf-name", title); await fresh.selectOption("#bf-category", "food-drink"); await fresh.check("[data-testid=rights]");
  await fresh.getByTestId("save-brand").click();
  await fresh.waitForURL(/dashboard\/brand\/\d+\/site/);
  const mine = db.prepare("SELECT id, slug, status FROM brands WHERE name = ?").get(title);
  ok(mine.status === "draft" && (await (await ctx()).get(`/en/b/${mine.slug}`)).status() === 404, "the brand is saved, its page editor opens, and nobody else sees it yet");
  await fresh.goto(`${B}/en/dashboard`);
  await fresh.getByTestId("reserve-spot").locator("a").click();
  await fresh.waitForURL(`**/en/advertise?brand=${mine.id}`);
  ok(true, "the dashboard leads from the brand to reserving its spot");
  await fresh.goto(`${B}/en/register`);
  ok(new URL(fresh.url()).pathname === "/en/dashboard", "someone signed in isn't asked to sign up again");
  const guest = await open();
  await guest.goto(`${B}/ru/advertise?pkg=small`);
  ok(new URL(guest.url()).pathname === "/ru/register" && await guest.getByTestId("account-first").count() === 1, "a visitor who wants a spot is asked to sign up first");
  await guest.locator('main a[href^="/ru/login"]').click();
  await guest.waitForURL("**/ru/login**");
  await guest.fill("#email", me.email); await guest.fill("#password", me.password); await guest.click("main form button.btn-primary");
  await guest.waitForURL("**/ru/advertise?pkg=small");
  ok(true, "or signs in, and both lead back to the chosen size");
  ok((await (await ctx()).post("/api/orders", { data: { brandId: mine.id, x: 1, y: 1, w: 1, h: 1 } })).status() === 401, "the order address refuses anyone signed out");

  // Kept apart
  const out = await ctx({ maxRedirects: 0 });
  for (const p of ["", "/reports", "/brands", "/users", `/users/${a.user_id}`, "/payments", "/review"]) {
    const r = await out.get(`/en/admin${p}`), own = await a.c.get(`/en/admin${p}`);
    ok([302, 303, 307].includes(r.status()) && r.headers().location.includes("/login") && own.status() === 404, `/admin${p}: a visitor must sign in, an owner gets "not found"`);
  }
  ok((await out.get("/api/admin/reports")).status() === 401 && (await a.c.get("/api/admin/reports")).status() === 403, "only admins get the report file");
  ok((await a.c.post(`/api/admin/brands/${b.id}`, { data: { status: "hidden" } })).status() === 403, "an owner can't hide a brand");
  ok((await a.c.get(`/en/dashboard/brand/${b.id}/stats`)).status() === 404, "an owner can't see another business's numbers");
  await ad.goto(`${B}/en/dashboard`);
  ok(new URL(ad.url()).pathname === "/en/admin", "the owner dashboard sends an admin to the admin one");

  // Counting visits
  const views = () => db.prepare("SELECT COALESCE(SUM(count), 0) AS n FROM analytics_events WHERE brand_id = ? AND type = 'profile_view'").get(a.id).n;
  const before = views();
  await a.c.get(`/en/b/${a.slug}`);
  await admin.get(`/en/b/${a.slug}`);
  await (await ctx({ userAgent: "Mozilla/5.0 (compatible; Googlebot/2.1)" })).get(`/en/b/${a.slug}`);
  await new Promise((r) => setTimeout(r, 300));
  ok(views() === before, "the owner, an admin and a search robot aren't counted as visits");
  for (let i = 0; i < 2; i++) await (await ctx()).get(`/en/b/${a.slug}`);
  await b.c.get(`/ru/b/${a.slug}`);
  ok(await until(() => views() === before + 3), "visitors are, and so is another owner");

  db.prepare("DELETE FROM analytics_events WHERE brand_id = ?").run(a.id);
  const put = db.prepare("INSERT INTO analytics_events (brand_id, day, type, count) VALUES (?,?,'profile_view',?)");
  for (const [ago, n] of [[0, 5], [1, 3], [6, 10], [7, 20], [29, 100], [30, 200], [200, 1000]]) put.run(a.id, day(ago), n);
  await o.goto(`${B}/en/dashboard`);
  const tiles = async (p, id) => (await p.getByTestId(id).first().locator("dd").allInnerTexts()).map((x) => +x.replace(/[^\d].*$/s, ""));
  const nums = await tiles(o, "visits");
  ok(nums.filter((n) => [5, 18, 138].includes(n)).length === 3, `the dashboard shows today 5, 7 days 18, 30 days 138 (${nums})`);
  ok(await o.locator(`main a[href="/en/dashboard/brand/${a.id}/site"]`).count() > 0, "with a button to edit the page");
  const sum = async (view) => { await o.goto(`${B}/en/dashboard/brand/${a.id}/stats?view=${view}`); return o.locator("main table").first().evaluate((t) => [...t.querySelectorAll("tbody tr")].map((r) => +r.lastElementChild.textContent.replace(/\D/g, ""))); };
  const [d, w, m] = [await sum("day"), await sum("week"), await sum("month")], add = (x) => x.reduce((s, n) => s + n, 0);
  ok(d.length === 30 && add(d) === 138, `by day: 30 days (${d.length}, ${add(d)})`);
  ok(w.length === 12 && add(w) === 338, `by week: 12 weeks (${w.length}, ${add(w)})`);
  ok(m.length === 12 && add(m) === 1338, `by month: 12 months (${m.length}, ${add(m)})`);

  // What admins control
  await ad.goto(`${B}/en/admin/users?q=${encodeURIComponent(a.email)}`);
  await ad.locator(`a[href="/en/admin/users/${a.user_id}"]`).first().click();
  await ad.waitForURL(/\/users\/\d+$/);
  const person = await ad.locator("main").innerText();
  ok(person.includes(a.email) && person.includes(a.name) && person.includes("$16"), "an owner's page shows their email, brand and payments");
  await ad.goto(`${B}/en/admin/brands?q=${encodeURIComponent(a.name)}`);
  const line = ad.getByTestId("brand-table").locator("tbody tr");
  ok(await line.count() === 1 && (await line.innerText()).includes("138"), "the brand list finds it with its visits");
  await line.getByRole("button", { name: "Hide" }).click();
  await line.locator("button.\\!text-red-700").click();
  ok(await until(async () => (await (await ctx()).get(`/en/b/${a.slug}`)).status() === 404), "hiding asks once more, then takes the page off the site");
  await line.locator("button", { hasText: /show/i }).click();
  ok(await until(async () => (await (await ctx()).get(`/en/b/${a.slug}`)).status() === 200), "and it can be shown again");
  for (const [view, rows] of [["day", 30], ["week", 12], ["month", 12]]) {
    const csv = (await (await admin.get(`/api/admin/reports?view=${view}`)).text()).trim().split("\n");
    ok(csv.length === rows + 1 && csv[0].startsWith("from,to,visits,income_usd"), `the report file by ${view} has ${rows} rows`);
  }
  await ad.goto(`${B}/en/admin/reports`);
  const all = (ago) => db.prepare("SELECT COALESCE(SUM(count), 0) AS n FROM analytics_events WHERE type = 'profile_view' AND day > ?").get(day(ago)).n;
  ok((await ad.getByTestId("site-visits").innerText()).replace(/,/g, "").includes(String(all(30))), "reports add up the visits of every brand page");

  // Phones
  for (const [who, home] of [[o, "/dashboard"], [ad, "/admin"]]) {
    const p = await open({ viewport: { width: 375, height: 760 }, storageState: await who.context().storageState() });
    for (const l of ["en", "ru", "uz"]) {
      await p.goto(`${B}/${l}${home}`);
      ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `/${l}${home} fits a phone`);
    }
    await p.getByTestId("console-menu-button").click();
    ok(await until(() => p.locator(`a[href="/uz${home}"]`).last().isVisible()), `${home}: the menu opens on a phone`);
  }

  // The real site
  realDir = fs.mkdtempSync(path.join(os.tmpdir(), "mb-real-"));
  const R = "http://localhost:3100", env = { ...process.env, PORT: "3100", DATA_DIR: realDir, PAYMENT_PROVIDERS: "demo", ADMIN_EMAIL: "boss@example.com" };
  for (const k of ["DEMO_MODE", "ADMIN_PASSWORD", "SEED"]) delete env[k];
  let log = "";
  real = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start"], { env });
  real.stdout.on("data", (x) => (log += x)); real.stderr.on("data", (x) => (log += x));
  const up = await until(async () => (await fetch(`${R}/api/stats`).catch(() => null))?.ok, 30000);
  const rdb = up && new Database(path.join(realDir, "millionbrands.db"), { readonly: true });
  ok(up && rdb.prepare("SELECT COUNT(*) AS n FROM brands").get().n === 0 && rdb.prepare("SELECT COUNT(*) AS n FROM users").get().n === 1, "the real site starts with no sample brands or accounts, only the admin");
  const rc = await ctx({}, R), made = /Password: (\S+)/.exec(log)?.[1];
  ok((await rc.post("/api/auth/login", { data: { email: "demo@millionbrands.test", password: "demo1234" } })).status() === 401 && (await rc.post("/api/auth/login", { data: { email: "boss@example.com", password: "admin1234" } })).status() === 401, "the published test passwords don't work on it");
  const login = seen(await (await rc.get("/en/login")).text());
  ok(!login.includes("demo1234") && !login.includes("admin1234"), "and its sign-in page doesn't show them");
  ok(Boolean(made) && (await rc.post("/api/auth/login", { data: { email: "boss@example.com", password: made } })).ok(), "the admin signs in with the password from the first start");
  ok((await rc.get("/en/admin/payments")).url().endsWith("/admin/security") && (await rc.get("/api/admin/reports")).status() === 403, "and must turn on two-step sign-in before anything else opens");
  ok(!(await (await ctx({}, R)).post("/api/payments/demo/confirm", { data: { orderId: 1 } })).ok(), "the test checkout is off");
  rdb?.close();
  ok(errors.length === 0, `no errors in the browser ${errors.join(" | ")}`);
} catch (e) { ok(false, e.stack); } finally {
  real?.kill();
  if (realDir) fs.rmSync(realDir, { recursive: true, force: true });
  await browser.close();
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
