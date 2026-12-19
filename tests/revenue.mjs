// Revenue checks: launch week at checkout, Brand of the day booking, win-back emails with a
// discount code, the admin revenue page and CSV, the page for business owners and the phone menu.
// Start the app first (npm run build && npm start, with CRON_SECRET=cronsecret), then: npm run test:revenue
// Reads and back-dates rows in the app's database (DATA_DIR, default ./data), so run it on the same machine.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { chromium, request } from "playwright";
import { wallLive } from "./wall-helper.mjs";

const fakeIp = () => ({ "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}` });
const B = process.env.BASE_URL ?? "http://localhost:3000";
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const db = new Database(path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db"));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const ctx = () => request.newContext({ baseURL: B, extraHTTPHeaders: fakeIp() });
const order = (id) => db.prepare("SELECT * FROM orders WHERE id = ?").get(id);
const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const cron = (c) => c.post("/api/cron/daily", { headers: { authorization: "Bearer cronsecret" } });

async function newOrder(c, brandId, w = 2, h = 2) {
  const spot = await (await c.get(`/api/wall/suggest?w=${w}&h=${h}`)).json();
  const r = await c.post("/api/orders", { data: { brandId, ...spot, lang: "en" } });
  return { ...(await r.json()), spot };
}
async function owner() {
  const c = await ctx();
  const email = `rev-${uniq()}@example.com`;
  await c.post("/api/auth/register", { data: { name: "Revenue Tester", email, password: "blue tea at noon 7" }, headers: { cookie: "mb_lang=en" } });
  const r = await c.post("/api/brands", { multipart: { data: JSON.stringify({ name: `Rev ${uniq()}`, category: "services", tagline: "Test", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
  return { c, email, brandId: (await r.json()).id };
}

const browser = await chromium.launch();
try {
  const admin = await ctx();
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  const demo = await ctx();
  await demo.post("/api/auth/login", { data: { email: "demo@millionbrands.test", password: "demo1234" } });

  // Launch week at checkout
  const a = await owner();
  const o1 = await newOrder(a.c, a.brandId);
  const base = order(o1.orderId).amount_cents;
  ok((await a.c.post(`/api/orders/${o1.orderId}/boost`, { data: { on: true } })).ok(), "launch week can be added at checkout");
  ok(order(o1.orderId).amount_cents === base + 2900, "launch week adds $29 to the total");
  await a.c.post(`/api/orders/${o1.orderId}/boost`, { data: { on: true } });
  ok(order(o1.orderId).amount_cents === base + 2900, "adding it twice charges once");
  await a.c.post(`/api/orders/${o1.orderId}/boost`, { data: { on: false } });
  ok(order(o1.orderId).amount_cents === base, "launch week can be removed again");
  const stranger = await ctx();
  await stranger.post("/api/auth/register", { data: { name: "Stranger", email: `s-${uniq()}@example.com`, password: "blue tea at noon 7" } });
  ok((await stranger.post(`/api/orders/${o1.orderId}/boost`, { data: { on: true } })).status() === 404, "nobody else can change the order");
  await a.c.post(`/api/orders/${o1.orderId}/boost`, { data: { on: true } });
  const page = await (await browser.newContext({ storageState: await a.c.storageState() })).newPage();
  await page.goto(`${B}/en/checkout/${o1.orderId}`);
  ok(await page.isVisible("[data-testid=launch-boost]") && await page.isVisible("text=Launch week (featured)"), "checkout shows the launch week card and line");
  await page.goto(`${B}/ru/checkout/${o1.orderId}`);
  ok(await page.isVisible("text=Стартовая неделя на главной"), "the card is translated (Russian)");
  await page.goto(`${B}/uz/checkout/${o1.orderId}`);
  ok(await page.isVisible("text=Bosh sahifada start haftasi"), "the card is translated (Uzbek)");
  await a.c.post("/api/payments/demo/confirm", { data: { orderId: o1.orderId } });
  ok(order(o1.orderId).status === "paid", "order with launch week is paid");
  const featuredBefore = db.prepare("SELECT featured_until FROM brands WHERE id = ?").get(a.brandId).featured_until;
  ok(!featuredBefore, "the launch week waits until the logo is live");
  ok((await admin.post("/api/admin/moderate", { data: { placementId: o1.placementId, decision: "approved" } })).ok(), "admin approves the placement");
  const fu = db.prepare("SELECT featured_until FROM brands WHERE id = ?").get(a.brandId).featured_until;
  ok(fu && Math.abs(Date.parse(fu.replace(" ", "T") + "Z") - (Date.now() + 7 * 864e5)) < 600_000, "approval starts a 7-day featured week");
  ok(JSON.parse(order(o1.orderId).meta).boostApplied === true, "the launch week is marked as started");

  // Brand of the day
  const d3 = day(3);
  const s1 = await a.c.post(`/api/brands/${a.brandId}/upgrades`, { data: { kind: "spotlight", day: d3, lang: "en" } });
  const sj = await s1.json();
  ok(s1.ok() && order(sj.orderId)?.amount_cents === 1900, "Brand of the day costs $19 a day");
  const silk = (await wallLive(demo)).find((x) => x.slug === "silk-road-coffee").brandId;
  ok((await demo.post(`/api/brands/${silk}/upgrades`, { data: { kind: "spotlight", day: d3, lang: "en" } })).status() === 409, "a held date can't be booked twice");
  for (const bad of [day(0), day(-2), day(90), "nonsense"])
    ok((await demo.post(`/api/brands/${silk}/upgrades`, { data: { kind: "spotlight", day: bad, lang: "en" } })).status() === 400, `date ${bad} is refused`);
  await a.c.post("/api/payments/demo/confirm", { data: { orderId: sj.orderId } });
  ok(db.prepare("SELECT status FROM spotlights WHERE order_id = ?").get(sj.orderId)?.status === "active", "payment books the date");
  const promote = await (await browser.newContext({ storageState: await a.c.storageState() })).newPage();
  await promote.goto(`${B}/en/dashboard/brand/${a.brandId}/promote`);
  ok(await promote.isVisible(`text=Booked: ${d3}`), "the promote page lists the booked date");
  ok(await promote.isVisible("[data-testid=buy-spotlight]"), "the promote page offers more dates");
  // Show it today: move the booking to today and check the home page.
  db.prepare("UPDATE spotlights SET day = ? WHERE order_id = ?").run(day(0), sj.orderId);
  const name = db.prepare("SELECT name FROM brands WHERE id = ?").get(a.brandId).name;
  await new Promise((r) => setTimeout(r, 11_000)); // home page is cached for 10 seconds
  await (await ctx()).get("/en");
  await new Promise((r) => setTimeout(r, 1500));
  const home = await (await ctx()).get("/en").then((r) => r.text());
  ok(home.includes(name) && home.includes("Promoted"), "a booked brand is Brand of the day, labelled as promoted");
  ok((await admin.post(`/api/admin/orders/${sj.orderId}/refund`, { data: { note: "test" } })).ok(), "a booking can be refunded");
  ok(db.prepare("SELECT status FROM spotlights WHERE order_id = ?").get(sj.orderId)?.status === "cancelled", "a refund frees the date");

  // Win-back email
  const w = await owner();
  const lapsed = await newOrder(w.c, w.brandId, 3, 3);
  const past = new Date(Date.now() - 2 * 3600_000).toISOString();
  db.prepare("UPDATE placements SET expires_at = ? WHERE id = ?").run(past, lapsed.placementId);
  const run1 = await (await cron(admin)).json();
  ok(order(lapsed.orderId).status === "expired", "the unpaid hold has lapsed");
  ok(run1.recoveryEmails >= 1, "the daily job sends win-back emails");
  const mail = db.prepare("SELECT subject, body FROM mail_outbox WHERE to_email = ? ORDER BY id DESC LIMIT 1").get(w.email);
  ok(/spot on the wall is waiting/.test(mail?.subject ?? ""), "the owner gets a 'your spot is waiting' email in their language");
  const code = mail?.body.match(/\b(BACK[0-9A-F]{6})\b/)?.[1];
  ok(!!code && /still free/.test(mail.body), "the email has a one-time code and says the spot is still free");
  const run2 = await (await cron(admin)).json();
  ok(db.prepare("SELECT COUNT(*) n FROM mail_outbox WHERE to_email = ? AND subject LIKE '%waiting%'").get(w.email).n === 1 && run2.ok, "the email is sent only once");
  const back = await newOrder(w.c, w.brandId, 3, 3);
  const list = order(back.orderId).amount_cents;
  ok((await w.c.post(`/api/orders/${back.orderId}/promo`, { data: { code } })).ok(), "the code works at checkout");
  ok(order(back.orderId).discount_cents === Math.round(list * 0.1), "it takes 10% off");
  await w.c.post("/api/payments/demo/confirm", { data: { orderId: back.orderId } });
  const other = await newOrder(demo, silk, 1, 1);
  ok((await demo.post(`/api/orders/${other.orderId}/promo`, { data: { code } })).status() === 400, "the code works only once");
  await demo.delete(`/api/orders/${other.orderId}`);

  // Admin revenue page
  const ap = await (await browser.newContext({ storageState: await admin.storageState() })).newPage();
  await ap.goto(`${B}/en/admin/revenue`);
  ok(await ap.isVisible("h1:has-text('Revenue')") && await ap.isVisible("[data-testid=revenue-tiles]"), "admin revenue page loads");
  const text = await ap.textContent("body");
  ok(/Wall space \+ launch week/.test(text) && /Brand of the day/.test(text), "revenue is split by product");
  ok(/Won back by email/.test(text), "won-back revenue is shown");
  await ap.goto(`${B}/ru/admin/revenue?days=7`);
  ok(await ap.isVisible("h1:has-text('Выручка')"), "the revenue page is translated (Russian)");
  await ap.goto(`${B}/uz/admin/revenue?days=90`);
  ok(await ap.isVisible("h1:has-text('Daromad')"), "the revenue page is translated (Uzbek)");
  const csv = await admin.get("/api/admin/revenue?days=30");
  const body = await csv.text();
  ok(csv.ok() && /text\/csv/.test(csv.headers()["content-type"]) && body.startsWith("order,paid_at"), "revenue CSV downloads");
  ok(body.includes("placement+launch_week") && body.includes(code), "CSV lists the launch week and the win-back code");
  ok((await demo.get("/api/admin/revenue")).status() === 403, "only admins can download it");
  const dp = await (await browser.newContext({ storageState: await demo.storageState() })).newPage();
  await dp.goto(`${B}/en/admin/revenue`);
  ok(!(await dp.isVisible("[data-testid=revenue-tiles]")), "owners can't open the revenue page");

  // Page for business owners and the phone menu
  for (const [lang, title] of [["en", "Be found by people"], ["ru", "Пусть вас находят"], ["uz", "Sizni allaqachon qidirayotganlar"]]) {
    const html = await (await ctx()).get(`/${lang}/business`).then((r) => r.text());
    ok(html.includes(title) && html.includes("$19") && html.includes("$29"), `/${lang}/business explains the offer with prices`);
  }
  const biz = await (await browser.newContext()).newPage();
  await biz.goto(`${B}/en/business`);
  await biz.click("summary:has-text('How long does my logo stay')");
  ok(await biz.isVisible("text=there is no subscription"), "FAQ answers open on click");
  ok((await (await ctx()).get("/sitemap.xml").then((r) => r.text())).includes("/uz/business"), "the business page is in the sitemap");
  const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  await phone.goto(`${B}/uz`);
  await phone.waitForLoadState("networkidle");
  ok(!(await phone.isVisible("header a[href='/uz/brands']")), "phone header starts without the link list");
  await phone.click("[data-testid=mobile-menu] summary");
  ok(await phone.isVisible("[data-testid=mobile-menu] a[href='/uz/business']") && await phone.isVisible("[data-testid=mobile-menu] a[href='/uz/login']"), "phone menu opens with directory, business and sign-in links");
  await phone.click("[data-testid=mobile-menu] a[href='/uz/business']");
  await phone.waitForURL("**/uz/business");
  await phone.waitForTimeout(300);
  ok(!(await phone.isVisible("[data-testid=mobile-menu] a[href='/uz/brands']")), "the menu closes after choosing a page");
} catch (e) {
  console.error(e);
  failed++;
} finally {
  await browser.close();
  db.close();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll revenue checks passed");
process.exit(failed ? 1 : 0);
