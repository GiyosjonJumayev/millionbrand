// Weekly summary checks: owners get their week by email or Telegram from the daily job, once a week, in their
// language, and can switch it off. Start the app with the Telegram variables of tests/telegram.mjs and
// CRON_SECRET=cronsecret, then: npm run test:digest
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const DATA = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const db = new Database(path.join(DATA, "millionbrands.db"));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const ip = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
const ctx = (h = {}) => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": ip(), ...h } });
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const day = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);

const sent = [];
const tg = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => { try { sent.push(JSON.parse(body || "{}")); } catch { /* ignore */ } res.setHeader("Content-Type", "application/json"); res.end('{"ok":true,"result":{}}'); });
});
await new Promise((r) => tg.listen(3999, "127.0.0.1", r));

const admin = await ctx();
await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
async function owner(label, lang, live = true) {
  const c = await ctx();
  const email = `dg-${uniq()}@example.com`;
  await c.post("/api/auth/register", { data: { name: `${label} Owner`, email, password: "blue tea at noon 7" } });
  const name = `${label} ${uniq()}`;
  const r = await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "food-drink", tagline: "Bread", description: "Short", city: "Tashkent", country: "Uzbekistan", rights_confirmed: true, main_lang: "en", items: [] }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
  const id = (await r.json()).id;
  if (live) {
    const spot = await (await c.get("/api/wall/suggest?w=1&h=1")).json();
    const o = await (await c.post("/api/orders", { data: { brandId: id, ...spot, lang: "en" } })).json();
    await c.post("/api/payments/demo/confirm", { data: { orderId: o.orderId } });
    await admin.post("/api/admin/moderate", { data: { placementId: o.placementId, decision: "approved" } });
  }
  const user = db.prepare("SELECT id FROM users WHERE email = ?").get(email);
  db.prepare("UPDATE users SET lang = ? WHERE id = ?").run(lang, user.id);
  return { c, id, name, email, userId: user.id };
}
const cron = () => request.newContext({ baseURL: B }).then((r) => r.post("/api/cron/daily", { headers: { authorization: "Bearer cronsecret" } }));
const mails = (email) => db.prepare("SELECT * FROM mail_outbox WHERE to_email = ? AND subject LIKE '%your week%' ORDER BY id").all(email);
const event = db.prepare("INSERT INTO analytics_events (brand_id, day, type, count) VALUES (?,?,?,?) ON CONFLICT(brand_id, day, type) DO UPDATE SET count = excluded.count");

const browser = await chromium.launch();
try {
  const a = await owner("Emailbakery", "en");
  const b = await owner("Tgbakery", "ru");
  const chat = String(6_200_000_000 + Math.floor(Math.random() * 1e8));
  db.prepare("UPDATE users SET telegram_chat_id = ? WHERE id = ?").run(chat, b.userId);
  const draft = await owner("Draftonly", "en", false);
  // A week of activity against the week before
  db.prepare("DELETE FROM analytics_events WHERE brand_id = ?").run(a.id);
  event.run(a.id, day(1), "impression", 18); event.run(a.id, day(3), "impression", 12);
  event.run(a.id, day(9), "impression", 20);
  event.run(a.id, day(2), "profile_view", 5);
  event.run(a.id, day(2), "call_click", 2); event.run(a.id, day(10), "call_click", 4);
  db.prepare("INSERT INTO leads (brand_id, kind, status) VALUES (?, 'call', 'new')").run(a.id);
  const reviewer = db.prepare("SELECT id FROM users WHERE email = 'demo@millionbrands.test'").get();
  db.prepare("INSERT INTO reviews (brand_id, user_id, rating, body, status) VALUES (?,?,5,'Great bread','approved')").run(a.id, reviewer.id);

  const r1 = await cron();
  const j1 = await r1.json();
  ok(r1.ok() && j1.digests >= 2, "the daily job sends weekly summaries");
  const m = mails(a.email);
  ok(m.length === 1 && m[0].subject === `${a.name}: your week on Million Brands`, "an owner without Telegram gets it by email, in their language");
  const body = m[0]?.body ?? "";
  ok(body.includes("Seen on the wall: 30 (+50%)"), "it compares this week with last week");
  ok(body.includes("Page visits: 5 (new)") && body.includes("Taps on call, WhatsApp, website and directions: 2 (−50%)"), "it shows new numbers and drops");
  ok(body.includes("New customers: 1. Waiting for your reply: 1.") && body.includes("/en/dashboard/inbox"), "it says who is waiting for a reply, with a link");
  ok(body.includes("New reviews: 1."), "it counts new reviews");
  ok(body.includes("Next step: pages with photos") && body.includes(`/en/dashboard/brand/${a.id}/site`), "it suggests one next step with a link");
  const off = (body.match(/\/api\/digest\/off\?t=([\w-]+)/) ?? [])[1];
  ok(!!off, "it ends with a link to switch it off");
  const msg = sent.find((s) => s.chat_id === chat);
  ok(msg && msg.text.includes("Ваша неделя на Million Brands") && msg.text.includes("Показы на стене"), "an owner with Telegram gets it there, in Russian");
  ok(mails(b.email).length === 0, "and not by email as well");
  ok(mails(draft.email).length === 0, "owners with nothing live yet get nothing");

  // Once a week
  const n0 = sent.length;
  await cron();
  ok(mails(a.email).length === 1 && !sent.slice(n0).some((s) => s.chat_id === chat), "running the job again the same week sends nothing");
  db.prepare("UPDATE users SET digest_sent_at = datetime('now', '-7 days') WHERE id = ?").run(a.userId);
  await cron();
  ok(mails(a.email).length === 2, "a week later the next one goes out");

  // Switching it off from the link, without signing in
  const v = await ctx();
  const r2 = await v.get(`/api/digest/off?t=${off}`, { maxRedirects: 0, headers: { cookie: "mb_lang=en" } });
  ok(r2.status() === 303 && r2.headers().location === "/en/dashboard/digest?off=1", "the link switches it off");
  ok(db.prepare("SELECT digest FROM users WHERE id = ?").get(a.userId).digest === "off", "and the choice is saved");
  ok((await (await v.get("/en/dashboard/digest?off=1")).text()).includes("You won’t get weekly summaries any more."), "a signed-out owner sees it worked");
  ok((await v.get("/api/digest/off?t=not-a-real-token-at-all-x", { maxRedirects: 0 })).headers().location.endsWith("?off=0"), "a wrong link changes nothing");
  db.prepare("UPDATE users SET digest_sent_at = datetime('now', '-8 days') WHERE id = ?").run(a.userId);
  await cron();
  ok(mails(a.email).length === 2, "switched off, nothing is sent");

  // Switching it on and off in the dashboard
  ok((await a.c.post("/api/me/digest", { data: { on: true } })).ok() && db.prepare("SELECT digest FROM users WHERE id = ?").get(a.userId).digest === "weekly", "owners switch it back on");
  ok((await a.c.post("/api/me/digest", { data: { on: "yes" } })).status() === 400, "only on or off is accepted");
  ok((await (await ctx()).post("/api/me/digest", { data: { on: false } })).status() === 401, "signed-out visitors can't change it");

  const oc = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await oc.addCookies((await a.c.storageState()).cookies);
  const p = await oc.newPage();
  await p.goto(`${B}/en/dashboard`);
  await p.click("a:has-text('Weekly summary')");
  await p.waitForURL("**/en/dashboard/digest");
  const card = await p.textContent("[data-testid=digest-brand]");
  ok(card.includes(a.name) && card.includes("30") && card.includes("+50%"), "the dashboard shows the same summary");
  ok((await p.textContent("[data-testid=digest-tip]")).includes("photos"), "with the next step");
  ok((await p.textContent("main")).includes(`It comes by email to ${a.email}.`), "and says where it is sent");
  await p.uncheck("[data-testid=digest-on]");
  await p.waitForSelector("[role=status]:has-text('switched off')");
  ok(db.prepare("SELECT digest FROM users WHERE id = ?").get(a.userId).digest === "off", "the switch saves at once");
  const ru = await oc.newPage();
  await ru.goto(`${B}/ru/dashboard/digest`);
  ok((await ru.textContent("h1")) === "Ваша еженедельная сводка", "the page is translated (Russian)");
  const uz = await oc.newPage();
  await uz.goto(`${B}/uz/dashboard/digest`);
  ok((await uz.textContent("h1")) === "Haftalik hisobotingiz", "and Uzbek");
  await oc.close();
  const phone = await browser.newContext({ viewport: { width: 360, height: 740 } });
  await phone.addCookies((await a.c.storageState()).cookies);
  const pp = await phone.newPage();
  await pp.goto(`${B}/en/dashboard/digest`);
  ok(await pp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "the page fits a small phone");
  await phone.close();
} finally {
  await browser.close();
  tg.close();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll weekly summary checks passed");
process.exit(failed ? 1 : 0);
