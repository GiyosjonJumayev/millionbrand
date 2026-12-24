// What happens around an order: emails to buyers and admins, declined logos and money that must go back,
// payments that arrive late, the page after paying, and space freed when an account closes.
// Start the app with the settings of tests/payments.mjs plus STRIPE_WEBHOOK_SECRET=whsec_test CRON_SECRET=cronsecret,
// then: npm run test:orders. Reads the app's database (DATA_DIR, default ./data).
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const db = new Database(path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db"));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const ctx = () => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}` } });
const PW = "blue tea at noon 7", ADMIN = "admin@millionbrands.test";
const until = async (fn, ms = 4000) => { const end = Date.now() + ms; for (;;) { const v = await fn(); if (v || Date.now() > end) return v; await new Promise((r) => setTimeout(r, 80)); } };
const mail = (to, like) => until(() => db.prepare("SELECT * FROM mail_outbox WHERE to_email = ? AND (subject LIKE ? OR body LIKE ?) ORDER BY id DESC").get(to, like, like));
const order = (id) => db.prepare("SELECT * FROM orders WHERE id = ?").get(id);
const placement = (id) => db.prepare("SELECT p.*, (SELECT COUNT(*) FROM ad_units a WHERE a.placement_id = p.id) held FROM placements p WHERE id = ?").get(id);

const admin = await ctx();
await admin.post("/api/auth/login", { data: { email: ADMIN, password: process.env.ADMIN_PASSWORD ?? "admin1234" }, headers: { cookie: "mb_lang=en" } });

async function owner(lang = "en") {
  const c = await ctx();
  const email = `ord-${uniq()}@example.com`, name = `Order ${uniq()}`;
  await c.post("/api/auth/register", { data: { name: "Order Tester", email, password: PW }, headers: { cookie: `mb_lang=${lang}` } });
  const r = await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "services", tagline: "Test", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
  const brandId = (await r.json()).id;
  const buy = async (n = 2) => {
    const spot = await (await c.get(`/api/wall/suggest?w=${n}&h=${n}`)).json();
    return (await c.post("/api/orders", { data: { brandId, ...spot, lang } })).json();
  };
  return { c, email, name, brandId, buy };
}
const demoPay = (o, id) => o.c.post("/api/payments/demo/confirm", { data: { orderId: id } });
const moderate = async (placementId, decision, notes) => (await admin.post("/api/admin/moderate", { data: { placementId, decision, notes } })).json();
async function clickPay(orderId) {
  const o = order(orderId), t = { click_trans_id: String(Date.now() + Math.floor(Math.random() * 1e6)), service_id: "1", merchant_trans_id: String(orderId), amount: String(o.amount_uzs), sign_time: "2026-12-24 10:00:00" };
  const md5 = (s) => crypto.createHash("md5").update(s).digest("hex");
  const send = async (x) => (await (await ctx()).post("/api/payments/click", { form: x })).json();
  const p = await send({ ...t, action: "0", error: "0", sign_string: md5(t.click_trans_id + "1" + "clicksecret" + t.merchant_trans_id + t.amount + "0" + t.sign_time) });
  return send({ ...t, action: "1", error: "0", merchant_prepare_id: String(p.merchant_prepare_id), sign_string: md5(t.click_trans_id + "1" + "clicksecret" + t.merchant_trans_id + p.merchant_prepare_id + t.amount + "1" + t.sign_time) });
}
async function stripePaid(orderId) {
  const body = JSON.stringify({ type: "checkout.session.completed", data: { object: { id: `cs_${uniq()}`, payment_status: "paid", metadata: { order_id: String(orderId) } } } });
  const t = Math.floor(Date.now() / 1000);
  return (await ctx()).post("/api/payments/stripe/webhook", { data: body, headers: { "content-type": "application/json", "stripe-signature": `t=${t},v1=${crypto.createHmac("sha256", "whsec_test").update(`${t}.${body}`).digest("hex")}` } });
}

const browser = await chromium.launch();
const tab = async (c, opts = {}) => (await browser.newContext({ storageState: await c.storageState(), ...opts })).newPage();
try {
  // Paid, approved
  const a = await owner("ru");
  const o1 = await a.buy();
  const p = await tab(a.c);
  await p.goto(`${B}/ru/dashboard?paid=${o1.orderId}`);
  ok(await p.isVisible("[data-testid=paying]") && !(await p.isVisible("[data-testid=paid]")), "coming back without paying doesn't say the money arrived");
  await demoPay(a, o1.orderId);
  await p.waitForSelector("[data-testid=paid]", { timeout: 9000 }).catch(() => {});
  ok(await p.isVisible("[data-testid=paid]"), "the page notices the payment by itself");
  ok((await mail(a.email, `${a.name}: оплата получена`))?.body.includes(`/ru/receipt/${o1.orderId}`), "the buyer gets a payment email in their language, with the receipt");
  ok(!!(await mail(ADMIN, `%${a.name}%`)), "admins hear that a paid logo waits");
  await moderate(o1.placementId, "approved", "");
  ok(!!(await mail(a.email, `${a.name} уже на стене`)), "the owner gets an email when the logo goes live");

  // Paid with Click, declined
  const b = await owner();
  const o2 = await b.buy();
  ok((await clickPay(o2.orderId)).error === 0 && order(o2.orderId).status === "paid", "paid with Click");
  const no = await moderate(o2.placementId, "rejected", "The logo belongs to another company");
  ok(no.manual?.includes("click"), "declining says the money must go back in Click");
  ok(order(o2.orderId).status === "refunded" && placement(o2.placementId).held === 0, "the order is refunded and the space is free");
  const m2 = await mail(b.email, `${b.name}: we couldn't approve%`);
  ok(m2?.body.includes("The logo belongs to another company") && m2.body.includes("returning"), "the owner gets an email with the reason");
  const bp = await tab(b.c);
  await bp.goto(`${B}/en/dashboard`);
  ok((await bp.textContent("[data-testid=declined-reason]")).includes("another company"), "the dashboard shows the reason");
  const ap = await tab(admin);
  await ap.goto(`${B}/en/admin`);
  const due = ap.locator("[data-testid=refunds-due] li", { hasText: b.name });
  ok((await due.count()) === 1, "admins see a buyer who still waits for money");
  ok((await b.c.post(`/api/admin/orders/${o2.orderId}/refund`, { data: { returned: true } })).status() === 403, "owners can't tick a refund off");
  await due.getByRole("button", { name: "Money returned" }).click();
  ok(await until(async () => (await due.count()) === 0), "ticking it off clears it");

  // Money that arrives too late
  const c = await owner();
  const o3 = await c.buy();
  await c.c.delete(`/api/orders/${o3.orderId}`);
  ok((await stripePaid(o3.orderId)).ok() && placement(o3.placementId).status === "cancelled", "a payment after cancelling doesn't put a logo without space in the queue");
  ok(!!(await mail(c.email, "%returning your payment%")) && !!(await mail(ADMIN, `Refund needed: ${c.name}%`)), "the buyer and admins hear that the money goes back");
  await ap.reload();
  ok((await ap.locator("[data-testid=refunds-due] li", { hasText: c.name }).count()) === 1, "it waits on the admin page");
  const o4 = await c.buy();
  await demoPay(c, o4.orderId);
  await admin.post(`/api/admin/orders/${o4.orderId}/refund`, { data: {} });
  await stripePaid(o4.orderId);
  ok(order(o4.orderId).status === "refunded", "a repeated payment message doesn't bring a refunded order back");

  // Closing an account frees what it held
  const d = await owner();
  const o5 = await d.buy();
  ok(placement(o5.placementId).held === 4, "an unpaid order holds its space");
  ok((await d.c.post("/api/me/delete", { data: { password: PW } })).ok() && placement(o5.placementId).held === 0 && order(o5.orderId).status === "cancelled", "deleting the account frees it");

  // Two-step codes can't be guessed by starting over
  const e = await owner();
  const uid = db.prepare("SELECT id FROM users WHERE email = ?").get(e.email).id;
  const w = new Database(db.name);
  w.prepare("UPDATE users SET totp_enabled = 1, totp_secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP' WHERE id = ?").run(uid);
  w.close();
  let status = 0;
  for (let i = 0; i < 12 && status !== 429; i++) {
    const g = await ctx();
    await g.post("/api/auth/login", { data: { email: e.email, password: PW } });
    status = (await g.post("/api/auth/2fa", { data: { code: "000000" } })).status();
  }
  ok(status === 429, "guessing two-step codes stops after 10, from any address");

  // Requests that make no sense
  const v = await ctx();
  ok((await v.post("/api/auth/login", { data: Buffer.from("{oops"), headers: { "content-type": "application/json" } })).status() === 400, "a broken request is refused, not an error on our side");
  ok((await v.post("/api/reports", { data: { brandId: 99999999, reason: "fake" } })).status() === 404, "a report needs a real brand");

  // Admin: daily summary and test email
  const cron = await (await v.post("/api/cron/daily", { headers: { authorization: "Bearer cronsecret" } })).json();
  ok(cron.waiting > 0 && !!(await mail(ADMIN, "%Refunds to finish%")), "the daily job tells admins what waits");
  ok((await b.c.post("/api/admin/mail-test")).status() === 403 && (await admin.post("/api/admin/mail-test")).ok(), "only admins can send a test email");

  // Phones: the open tab is in view
  const ph = await tab(e.c, { viewport: { width: 360, height: 740 }, isMobile: true });
  await ph.goto(`${B}/ru/dashboard/brand/${e.brandId}/team`);
  ok(await until(() => ph.evaluate(() => { const r = document.querySelector("nav [aria-current=page]").getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })), "on a phone the open tab is in view");
} catch (e) {
  console.error(e); failed++;
}
await browser.close();
process.exit(failed ? 1 : 0);
