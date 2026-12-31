// Coupon checks: making one, one per device, limits and dates, the shop's private link, two phones at once, undo,
// the camera, the numbers owners see, the weekly summary and the renewal reminder, and the pages in three languages.
// Start the app with CRON_SECRET=cronsecret, then: npm run test:coupons. Reads the app's database (DATA_DIR, default ./data).
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import QRCode from "qrcode";
import sharp from "sharp";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const db = new Database(path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db"));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const ip = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
const ctx = (lang = "en") => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": ip() },
  storageState: { cookies: [{ name: "mb_lang", value: lang, domain: new URL(B).hostname, path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }], origins: [] } });
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
/** Today's date in Tashkent (UTC+5), plus some days. */
const day = (n) => new Date(Date.now() + 5 * 3600_000 + n * 864e5).toISOString().slice(0, 10);
const show = (d) => d.split("-").reverse().join(".");
const why = async (r) => (await r.json().catch(() => ({}))).error ?? "";
const seen = (html) => html.replace(/<script[\s\S]*?<\/script>/g, "");

const browser = await chromium.launch();
const errors = [];
const open = async (state, opts = {}, from = browser) => {
  const p = await (await from.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": ip() }, ...(state ? { storageState: await state.storageState() } : {}), ...opts })).newPage();
  p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message.slice(0, 200)}`));
  return p;
};
const phone = { viewport: { width: 375, height: 800 }, deviceScaleFactor: 2, timezoneId: "Asia/Tashkent" };
try {
  const admin = await ctx();
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  const shop = async (title) => {
    const c = await ctx();
    const mail = `cafe-${uniq()}@example.com`;
    await c.post("/api/auth/register", { data: { name: "Cafe Owner", email: mail, password: "blue tea at noon 7" } });
    const id = (await (await c.post("/api/brands", { multipart: { data: JSON.stringify({ name: SHOTS ? `${title} Bahor` : `${title} ${uniq()}`, category: "food-drink", tagline: "Coffee and cakes", phone: "+998 71 200 00 33", address: "Navoi 7", city: "Tashkent", country: "Uzbekistan", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } })).json()).id;
    const spot = await (await c.get("/api/wall/suggest?w=4&h=4")).json();
    const o = await (await c.post("/api/orders", { data: { brandId: id, ...spot, lang: "en" } })).json();
    await c.post("/api/payments/demo/confirm", { data: { orderId: o.orderId } });
    await admin.post("/api/admin/moderate", { data: { placementId: o.placementId, decision: "approved" } });
    db.prepare("UPDATE users SET lang = 'en' WHERE email = ?").run(mail);
    return { c, id, mail, slug: db.prepare("SELECT slug FROM brands WHERE id = ?").get(id).slug, offer: (v) => c.post(`/api/brands/${id}/offers`, { data: { coupon: true, days: 14, ...v } }) };
  };
  const a = await shop("Cafe"), b = await shop("Bakery");
  const row = (code) => db.prepare("SELECT * FROM coupons WHERE code = ?").get(code);
  const take = (who, offer) => who.post("/api/coupons", { data: { offer } });

  // Making a coupon
  ok((await why(await a.offer({ title: "Free cake", max_coupons: "0" }))).includes("between 1 and"), "a limit must be a real number");
  ok((await why(await a.offer({ title: "Free cake", max_coupons: "2.5" }))).includes("between 1 and"), "and a whole one");
  ok((await why(await a.offer({ title: "Free cake", ends_at: day(-1) }))).includes("already passed"), "a coupon can't end in the past");
  const o1 = (await (await a.offer({ title: "20% off any coffee", details: "One cup per customer.", days: 30, ends_at: day(5) })).json()).id;
  const o2 = (await (await a.offer({ title: "Free cake", days: 7, max_coupons: 2 })).json()).id;
  const plain = (await (await a.c.post(`/api/brands/${a.id}/offers`, { data: { title: "Old promo code", code: "MB10" } })).json()).id;
  const pageOf = async (who, lang = "en") => seen(await (await who.get(`/${lang}/b/${a.slug}`)).text());
  const html = await pageOf(await ctx());
  ok((html.match(/data-testid="take-coupon"/g) ?? []).length === 2 && html.includes("MB10"), "the page shows both coupons, and a promo code as before");

  // Taking one
  const v = await ctx();
  ok((await take(v, plain)).status() === 404, "a promo code isn't a coupon");
  ok((await v.post("/api/coupons", { data: { offer: o1, company_site: "x" } })).status() === 400, "bots are turned away");
  const { code } = await (await take(v, o1)).json();
  ok(/^[A-HJ-KMNP-Z2-9]{8}$/.test(code), "a visitor gets a code without signing in");
  ok(row(code).valid_until === day(5), "it never outlives the offer");
  ok((await (await take(v, o1)).json()).code === code, "the same device gets the same coupon again");
  ok((await pageOf(v)).includes(`/en/coupon/${code}`), "and the page shows them their coupon");
  const v2 = await ctx(), v3 = await ctx();
  const { code: cake } = await (await take(v, o2)).json();
  ok(row(cake).valid_until === day(7), "a coupon is good for the days the owner chose");
  const last = await Promise.all([take(v2, o2), take(v3, o2)]);
  ok(last.filter((r) => r.ok()).length === 1 && last.filter((r) => r.status() === 409).length === 1, "two people after the last coupon: one gets it");
  ok((await pageOf(await ctx())).includes("All coupons are taken"), "then the page says they are gone");
  db.prepare("UPDATE coupons SET valid_until = ? WHERE code = ?").run(day(-1), cake);
  ok((await take(await ctx(), o2)).ok(), "an unused coupon that ran out makes room for another");
  db.prepare("UPDATE brand_offers SET max_coupons = 10 WHERE id = ?").run(o2);
  const { code: cake2 } = await (await take(v, o2)).json();
  ok(cake2 !== cake && row(cake2) && row(cake), "whoever let it run out can take a new one");
  const mine = seen(await (await v.get(`/ru/coupon/${code}`)).text());
  ok(mine.includes("noindex") && mine.includes(`${code.slice(0, 4)}-${code.slice(4)}`) && mine.includes(show(day(5))) && mine.includes("<svg"), "the coupon shows its QR code, letters and date");
  ok((await (await v.get("/en/coupon/ABCDEFGH")).text()).includes("Coupon not found"), "a made-up code shows nothing");
  const saved = seen(await (await v.get("/en/saved")).text());
  ok(saved.includes(`/en/coupon/${code}`) && saved.includes(`/en/coupon/${cake2}`) && !saved.includes(cake + '"'), "coupons that can be used are on the Saved page");

  // The shop's link
  await a.c.get(`/en/dashboard/brand/${a.id}/offers`);
  const key = () => db.prepare("SELECT key FROM coupon_tills WHERE brand_id = ?").get(a.id)?.key;
  const till = (body, k = key(), who) => (who ?? v3).post(`/api/till/${k}`, { data: body });
  ok(/^[\w-]{24}$/.test(key()), "the shop has a private link");
  ok((await till({ action: "check", code }, "x".repeat(24))).status() === 404, "a made-up link does nothing");
  ok((await till({ action: "constructor", code })).status() === 400, "nor does a made-up action");
  let r = await (await till({ action: "check", code: `${B}/coupon/${code}` })).json();
  ok(r.coupon.state === "ok" && r.coupon.title === "20% off any coffee", "scanning shows what the coupon is for");
  ok((await (await till({ action: "check", code: ` ${code.slice(0, 4).toLowerCase()}-${code.slice(4)} ` })).json()).coupon?.code === code, "typing it in small letters with a dash works too");
  await b.offer({ title: "Free bread" });
  await b.c.get(`/en/dashboard/brand/${b.id}/offers`);
  const bKey = db.prepare("SELECT key FROM coupon_tills WHERE brand_id = ?").get(b.id).key;
  ok((await till({ action: "use", code }, bKey)).status() === 404 && !row(code).used_at, "another shop can't use it");
  ok((await why(await till({ action: "use", code, amount: "45 ming" }))).includes("whole number") && !row(code).used_at, "a bill with letters is refused");
  const race = await Promise.all([1, 2, 3].map(() => till({ action: "use", code, amount: "45 000" })));
  ok(race.filter((x) => x.ok()).length === 1 && race.filter((x) => x.status() === 409).length === 2, "three phones at once: it is used once");
  ok(row(code).amount === 45000 && (await (await v.get(`/api/coupons/${code}`)).json()).used, "the bill is kept, and the customer's phone hears about it");
  ok((await (await v.get(`/en/coupon/${code}`)).text()).includes('data-state="used"') && (await pageOf(v)).includes("You have used this coupon"), "the customer sees it is used");
  ok((await (await take(v, o1)).json()).code === code, "and doesn't get another one for the same offer");
  r = await (await till({ action: "undo", code })).json();
  ok(r.coupon.state === "ok" && r.today === 0 && row(code).amount === null, "a mistake can be undone");
  await till({ action: "use", code, amount: "45000" });
  db.prepare("UPDATE coupons SET used_at = datetime('now', '-11 minutes') WHERE code = ?").run(code);
  ok((await why(await till({ action: "undo", code }))).includes("too late"), "but not after ten minutes");
  ok((await why(await till({ action: "use", code: cake }))).includes("run out"), "a coupon past its date can't be used");
  await a.c.delete(`/api/brands/${a.id}/offers?offer=${o2}`);
  ok((await take(await ctx(), o2)).status() === 409 && (await till({ action: "use", code: cake2 })).ok(), "ending an offer stops new coupons, but honours the ones already taken");

  // The phone's own camera opens the coupon's link; the shop's phone goes to the till
  const { code: c3 } = await (await take(await ctx(), o1)).json();
  const till1 = await ctx();
  await till1.post(`/api/till/${key()}`, { data: { action: "open" } });
  const hop = await till1.get(`/coupon/${c3}`);
  ok(hop.url().includes(`/till/${key()}?code=${c3}`), "scanned with the phone's own camera, a coupon opens the till");
  ok(!(await v2.get(`/en/coupon/${c3}`)).url().includes("till"), "on anyone else's phone it doesn't");
  ok(seen(await (await a.c.get(`/en/coupon/${c3}`)).text()).includes('data-testid="staff-open"'), "the owner, signed in, is offered the till");
  const pol = async (p) => (await v.get(p)).headers()["permissions-policy"];
  ok((await pol(`/en/till/${key()}`)).includes("camera=(self)") && (await pol("/en")).includes("camera=()"), "only the till may use the camera");
  ok((await b.c.post(`/api/brands/${a.id}/till`)).status() === 404, "someone else can't replace the link");
  const old = key();
  await a.c.post(`/api/brands/${a.id}/till`);
  ok(key() !== old && (await till({ action: "check", code: c3 }, old)).status() === 404 && (await till({ action: "check", code: c3 })).ok(), "a new link switches the old one off");
  ok((await (await v.get(`/en/till/${old}`)).text()).includes("no longer works"), "and the old page says so");

  // On the owner's own web address the button leads to the main site, which keeps the coupon
  const host = `www.kupon-${uniq()}.uz`;
  db.prepare("INSERT INTO brand_addresses (brand_id, host, token, status) VALUES (?,?,?,'live')").run(a.id, host, crypto.randomBytes(16).toString("hex"));
  db.prepare("UPDATE brands SET address_until = datetime('now', '+1 day') WHERE id = ?").run(a.id);
  const ownPage = await new Promise((done, fail) => http.get(`${B}/en`, { headers: { host } }, (res) => { let s = ""; res.on("data", (x) => (s += x)); res.on("end", () => done(seen(s))); }).on("error", fail));
  ok(ownPage.includes('data-testid="take-there"') && ownPage.includes(`/en/b/${a.slug}#offers-title`) && !ownPage.includes('data-testid="take-coupon"'), "on the owner's own web address, the button leads to the coupon on the main site");

  // In the browser: a customer takes one, the shop's camera reads it
  const cust = await open(null, phone);
  await cust.goto(`${B}/uz/b/${a.slug}`);
  if (SHOTS) await cust.locator("section[aria-labelledby=offers-title]").screenshot({ path: `${SHOTS}/1-offer-phone-uz.png` });
  await cust.locator("[data-testid=take-coupon]").first().click();
  await cust.waitForSelector("[data-testid=coupon-qr]");
  const c4 = cust.url().split("/").pop();
  ok((await cust.evaluate(() => document.documentElement.scrollWidth)) <= 375, "the coupon fits a phone");
  if (SHOTS) await cust.screenshot({ path: `${SHOTS}/2-coupon-phone-uz.png`, fullPage: true });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mb-qr-"));
  const film = path.join(dir, "qr.mjpeg");
  const qr = await QRCode.toBuffer(`${B}/coupon/${c4}`, { width: 360, margin: 3 });
  fs.writeFileSync(film, await sharp({ create: { width: 640, height: 480, channels: 3, background: "#777" } }).composite([{ input: qr }]).jpeg().toBuffer());
  const cam = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${film}`] });
  const s = await open(null, { ...phone, permissions: ["camera"] }, cam);
  await s.goto(`${B}/ru/till/${key()}`);
  if (SHOTS) await s.screenshot({ path: `${SHOTS}/3-till-phone-ru.png` });
  await s.click("[data-testid=till-scan]");
  ok(await s.waitForSelector("[data-testid=till-result][data-state=ok]", { timeout: 15000 }).then(() => true, () => false), "the camera reads the coupon");
  await s.fill("#till-bill", "128 000");
  if (SHOTS) await s.screenshot({ path: `${SHOTS}/4-till-found-ru.png` });
  await s.click("[data-testid=till-use]");
  ok(await s.waitForSelector("[data-testid=till-result][data-state=done]").then(() => true, () => false) && row(c4).amount === 128000, "one press marks it as used, with the bill");
  if (SHOTS) await s.waitForTimeout(400);
  if (SHOTS) await s.screenshot({ path: `${SHOTS}/5-till-done-ru.png` });
  ok(await cust.waitForSelector("[data-testid=coupon][data-state=used]", { timeout: 9000 }).then(() => true, () => false), "the customer's screen changes by itself");
  await s.click("[data-testid=till-undo]");
  ok(await s.waitForSelector("[data-testid=till-result][data-state=undone]").then(() => true, () => false) && !row(c4).used_at, "undo works on the page");
  await s.click("[data-testid=till-use]"); await s.waitForSelector("[data-state=done]");
  await s.click("[data-testid=till-next]");
  await s.fill("#till-code", c4); await s.keyboard.press("Enter");
  ok(await s.waitForSelector("[data-testid=till-result][data-state=used]").then(() => true, () => false), "scanned again, it says it was already used");
  // Another phone is faster while this one still shows the coupon as good
  await s.click("[data-testid=till-next]"); await s.fill("#till-code", c3); await s.keyboard.press("Enter"); await s.waitForSelector("[data-state=ok]");
  await till({ action: "use", code: c3, amount: "52000" });
  await s.click("[data-testid=till-use]");
  ok(await s.waitForSelector("[data-testid=till-result][data-state=used]").then(() => true, () => false) && await s.isVisible("[data-testid=till-error]"), "if another phone was faster, this one says so");
  await cam.close();
  // Without the browser's own QR reader (iPhones), jsQR does the job
  const cam2 = await chromium.launch({ args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", `--use-file-for-fake-video-capture=${film}`] });
  const s2 = await open(null, { ...phone, permissions: ["camera"] }, cam2);
  await s2.addInitScript(() => { delete window.BarcodeDetector; });
  await s2.goto(`${B}/en/till/${key()}`); await s2.click("[data-testid=till-scan]");
  ok(await s2.waitForSelector("[data-testid=till-result]", { timeout: 15000 }).then(() => true, () => false), "browsers without their own QR reader read it too");
  await cam2.close(); fs.rmSync(dir, { recursive: true });
  const s3 = await open(null, phone);
  await s3.goto(`${B}/en/till/${key()}`); await s3.click("[data-testid=till-scan]");
  ok(await s3.waitForSelector("text=The camera didn't open").then(() => true, () => false), "without a camera, the page says to type the code");

  // The owner
  const w = await open(a.c, { deviceScaleFactor: 2, timezoneId: "Asia/Tashkent" });
  await w.goto(`${B}/en/dashboard/brand/${a.id}/offers`);
  ok((await w.textContent("[data-testid=coupons-used]")) === "4" && (await w.textContent("[data-testid=coupons-sum]")).startsWith("225,000"), "the owner sees who came and their bills");
  ok(await w.isVisible("[data-testid=offer-row]:has-text('used: 3')"), "and the numbers of each offer");
  await w.fill("#of-title", "Second tea free"); await w.fill("#of-max", "50"); await w.click("form button.btn-primary");
  ok(await w.waitForSelector("[data-testid=offer-row]:has-text('Taken: 0 of 50')").then(() => true, () => false), "a coupon can be made on the page");
  await w.click("[data-testid=renew-till]"); const k0 = key(); await w.click("[data-testid=renew-yes]");
  ok(await until(() => key() !== k0) && await until(async () => (await w.inputValue("#till-link")).includes(key())), "and the shop's link replaced");
  if (SHOTS) for (const lang of ["en", "ru", "uz"]) { await w.goto(`${B}/${lang}/dashboard/brand/${a.id}/offers`); await w.screenshot({ path: `${SHOTS}/6-owner-${lang}.png`, fullPage: true }); }
  await w.goto(`${B}/en/dashboard/brand/${a.id}/stats`);
  ok(await w.isVisible("[data-testid=stats-coupons]"), "statistics have the coupons too");
  await w.goto(`${B}/en/dashboard/brand/${a.id}/site`);
  ok(await w.locator("text=Visitors can take a coupon here.").first().isVisible() && (await w.locator("[data-testid=take-coupon]").count()) === 0, "the editor's preview shows it, but gives none away");
  const m = await open(a.c, phone);
  db.prepare("INSERT INTO analytics_events (brand_id, day, type, count) VALUES (?, date('now'), 'impression', 1) ON CONFLICT(brand_id, day, type) DO UPDATE SET count = 1").run(a.id);
  db.prepare("INSERT INTO analytics_events (brand_id, day, type, count) VALUES (?, date('now'), 'profile_view', 40) ON CONFLICT(brand_id, day, type) DO UPDATE SET count = 40").run(a.id);
  await m.goto(`${B}/en/dashboard/brand/${a.id}/stats`);
  ok((await m.evaluate(() => document.documentElement.scrollWidth)) <= 375, "statistics fit a phone when more people open the page than see its logo");
  for (const lang of ["uz", "ru", "en"]) {
    await m.goto(`${B}/${lang}/dashboard/brand/${a.id}/offers`);
    ok((await m.evaluate(() => document.documentElement.scrollWidth)) <= 375, `${lang}: the owner's page fits a phone`);
    await m.goto(`${B}/${lang}/till/${key()}`);
    ok((await m.evaluate(() => document.documentElement.scrollWidth)) <= 375, `${lang}: the till fits a phone`);
  }

  // Messages, the owner's data and closing the account
  db.prepare("UPDATE brands SET plus_until = datetime('now', '+2 days') WHERE id = ?").run(a.id);
  db.prepare("UPDATE users SET digest_sent_at = NULL WHERE email = ?").run(a.mail);
  const cron = await fetch(`${B}/api/cron/daily`, { method: "POST", headers: { authorization: "Bearer cronsecret" } });
  const mails = db.prepare("SELECT body FROM mail_outbox WHERE to_email = ?").all(a.mail).map((x) => x.body);
  ok(cron.ok && mails.some((x) => x.includes("ends on") && x.includes("4 customers came with a coupon")), "the reminder to renew says how many customers came");
  ok(mails.some((x) => x.includes("Customers with your coupon: 4, bills 225,000")), "so does the weekly summary");
  const data = await (await a.c.get("/api/me/export")).json();
  ok(data.coupons?.length >= 4 && !JSON.stringify(data.coupons).includes("device"), "coupons are in the owner's data, without the customers' devices");
  ok((await a.c.post("/api/me/delete", { data: { password: "blue tea at noon 7", confirm: true } })).ok() && !db.prepare("SELECT 1 FROM coupons WHERE brand_id = ?").get(a.id) && !key(), "closing the account removes the coupons and the shop's link");
  ok(errors.length === 0, `no script errors ${errors.join(" | ")}`);
} catch (e) {
  console.error(e); failed++;
} finally {
  await browser.close(); db.close();
}
console.log(failed ? `\n${failed} FAILED` : "\nAll coupon checks passed");
process.exit(failed ? 1 : 0);
