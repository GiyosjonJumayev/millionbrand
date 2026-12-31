// Problem alerts: crashed pages, failing payments, the timed checks, an outage, a dead database, the outside watcher
// and the admin page. Start the app as CI does (Telegram settings, CRON_SECRET, PROBLEM_ALERTS_PER_HOUR=1000), then:
// npm run test:alerts. This script plays Telegram's API on port 3999.
import { spawn, execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const CRON = process.env.CRON_SECRET ?? "cronsecret";
const DATA = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
const db = new Database(path.join(DATA, "millionbrands.db"));
db.pragma("busy_timeout = 5000");
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (fn, ms = 8000) => { for (const end = Date.now() + ms; Date.now() < end; await sleep(100)) { const v = await fn(); if (v) return v; } return null; };
const ctx = (extra = {}) => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`, ...extra } });

// Telegram's API, played locally.
const CHAT = String(7_000_000_000 + Math.floor(Math.random() * 1e9));
const sent = [];
let refuse = false;
const telegram = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const m = JSON.parse(body || "{}");
    if (!refuse && String(m.chat_id) === CHAT) sent.push(m.text);
    res.writeHead(refuse ? 403 : 200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: !refuse }));
  });
});
await new Promise((r) => telegram.listen(3999, "127.0.0.1", r));
const got = (re, ms) => until(() => sent.find((t) => re.test(t)), ms);
const count = (re) => sent.filter((t) => re.test(t)).length;

const admin0 = db.prepare("SELECT id, lang, telegram_chat_id FROM users WHERE role = 'admin' ORDER BY id LIMIT 1").get();
const keep = Object.fromEntries(["last_cron", "first_check", "last_backup"].map((k) => [k, db.prepare("SELECT * FROM ops_state WHERE key = ?").get(k)]));
const cleanup = [];
const browser = await chromium.launch();
try {
  db.prepare("DELETE FROM problems").run();
  const anon = await ctx();
  const admin = await ctx();
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  // Signing in remembers the language of the page, so this comes after it.
  db.prepare("UPDATE users SET telegram_chat_id = ?, lang = 'en' WHERE id = ?").run(CHAT, admin0.id);
  const owner = await ctx();
  const mail = `alerts-${crypto.randomBytes(4).toString("hex")}@example.com`;
  await owner.post("/api/auth/register", { data: { name: "Alert Tester", email: mail, password: "blue tea at noon 7" } });
  const ownerId = db.prepare("SELECT id FROM users WHERE email = ?").get(mail).id;
  const watch = (who = anon, key = CRON, from = "") => who.post(`/api/cron/watch${from}`, { headers: { authorization: `Bearer ${key}` } });

  // Errors in the site
  ok((await owner.post("/api/payments/start", { data: "null", headers: { "content-type": "application/json" } })).status() === 500, "an address crashes");
  const crash = await got(/A page doesn't work: POST \/api\/payments\/start/);
  ok(crash, "the admin hears about it on Telegram");
  ok(/\/en\/admin\/alerts$/.test(crash ?? "") && /Technical detail: ./.test(crash ?? ""), "the message says what failed and links to the page");
  await owner.post("/api/payments/start", { data: "null", headers: { "content-type": "application/json" } });
  await sleep(500);
  ok(count(/POST \/api\/payments\/start/) === 1, "the same error is not sent twice");
  ok(db.prepare("SELECT count FROM problems WHERE key = 'error:POST /api/payments/start'").get().count === 2, "but it is counted");
  const before = db.prepare("SELECT COUNT(*) n FROM problems").get().n;
  await anon.get("/en/no-such-page"); await anon.get("/en/dashboard", { maxRedirects: 0 }); await anon.post("/api/auth/login", { data: "{broken" });
  await sleep(300);
  ok(db.prepare("SELECT COUNT(*) n FROM problems").get().n === before, "missing pages, sign-in redirects and bad requests are not problems");

  // An order to break things with
  const place = db.prepare("SELECT id FROM placements WHERE status = 'live' LIMIT 1").get().id;
  const newOrder = (user, status = "pending") => Number(db.prepare("INSERT INTO orders (user_id, placement_id, units, amount_cents, amount_uzs, status, kind, meta, expires_at) VALUES (?,?,0,500,63500,?, 'featured', '{\"weeks\":1}', datetime('now','+1 hour'))").run(user, place, status).lastInsertRowid);
  const order = newOrder(ownerId);
  cleanup.push(() => { db.prepare("DELETE FROM payments WHERE order_id = ?").run(order); db.prepare("DELETE FROM orders WHERE id = ?").run(order); });
  db.prepare("UPDATE orders SET kind = 'setup', meta = '{broken' WHERE id = ?").run(order);
  ok((await owner.get(`/en/checkout/${order}`)).status() === 500, "a page crashes");
  ok(await got(/A page doesn't work: \/en\/checkout\/\[id\]/), "errors in pages are reported too");
  db.prepare("UPDATE orders SET kind = 'featured', meta = '{\"weeks\":1}' WHERE id = ?").run(order);

  // Payment providers
  const payme = (method, params, key = process.env.PAYME_KEY ?? "testkey") => anon.post("/api/payments/payme", { data: { id: 1, method, params }, headers: { authorization: `Basic ${Buffer.from(`Paycom:${key}`).toString("base64")}` } });
  for (let i = 0; i < 2; i++) await payme("CheckTransaction", { id: "x" }, "wrong");
  await sleep(300);
  ok(count(/refuses messages from Payme/) === 0, "two calls with a wrong key are not worth a message");
  await payme("CheckTransaction", { id: "x" }, "wrong");
  ok(await got(/refuses messages from Payme/), "the third one is");
  db.exec("CREATE TRIGGER test_boom BEFORE INSERT ON payme_transactions BEGIN SELECT RAISE(ABORT, 'boom for ali@example.com +998 90 123 45 67'); END");
  cleanup.push(() => db.exec("DROP TRIGGER IF EXISTS test_boom"));
  const r = await (await payme("CreateTransaction", { id: `t${Date.now()}`, time: Date.now(), amount: 6_350_000, account: { order_id: order } })).json();
  ok(r.error?.code === -32400, "a Payme payment fails inside the site");
  const boom = await got(/through Payme couldn't be confirmed/);
  ok(boom && !boom.includes("ali@") && !boom.includes("123 45"), "it is reported, without personal details");
  db.exec("DROP TRIGGER test_boom");
  db.exec("CREATE TRIGGER test_boom BEFORE INSERT ON click_transactions BEGIN SELECT RAISE(ABORT, 'boom'); END");
  const c = { click_trans_id: String(Date.now()), service_id: process.env.CLICK_SERVICE_ID ?? "1", merchant_trans_id: String(order), amount: "63500", action: "0", sign_time: "2026-12-30 10:00:00", error: "0" };
  c.sign_string = crypto.createHash("md5").update(c.click_trans_id + c.service_id + (process.env.CLICK_SECRET_KEY ?? "clicksecret") + c.merchant_trans_id + c.amount + c.action + c.sign_time).digest("hex");
  await anon.post("/api/payments/click", { form: c });
  ok(await got(/through Click couldn't be confirmed/), "a failing Click payment is reported");
  await sleep(300);
  ok(count(/\/api\/payments\/click/) === 0, "once, not also as a broken page");
  db.exec("DROP TRIGGER test_boom");

  // Timed checks
  ok((await watch(anon, "wrong")).status() === 401, "the check address needs the secret");
  ok((await watch()).ok(), "the checks run");
  const fake = db.prepare("INSERT INTO payments (order_id, provider, provider_ref, amount_cents, status) VALUES (?, 'stripe', ?, 500, 'succeeded')").run(order, `t_${Date.now()}`).lastInsertRowid;
  await watch();
  ok((await got(/Payments that don't add up/))?.includes(`#${order}`), "money without a paid order is reported with its number");
  db.prepare("DELETE FROM payments WHERE id = ?").run(fake);
  const stale = db.prepare("SELECT COUNT(*) n FROM problems WHERE kind = 'mismatch' AND fixed_at IS NULL");
  await watch();
  // Other test suites may have left odd payments behind; then the problem rightly stays open.
  if (stale.get().n === 0) ok(await got(/✅ Fixed: Payments that don't add up/), "and again when it is put right");

  const outbox = [];
  for (let i = 0; i < 3; i++) outbox.push(db.prepare("INSERT INTO mail_outbox (to_email, subject, status, error) VALUES ('x@example.com','t','failed','Resend 401')").run().lastInsertRowid);
  await watch();
  ok(await got(/Emails aren't being sent[\s\S]*Resend 401/), "failing email is reported on Telegram");
  db.prepare(`DELETE FROM mail_outbox WHERE id IN (${outbox.join(",")})`).run();
  await watch();
  ok(await got(/✅ Fixed: Emails/), "and when it works again");

  const buyers = [];
  for (let i = 0; i < 5; i++) {
    const u = Number(db.prepare("INSERT INTO users (email, name, password_hash) VALUES (?, 'Buyer', 'x')").run(`buyer-${i}-${Date.now()}@example.com`).lastInsertRowid);
    const o = newOrder(u, "expired");
    db.prepare("INSERT INTO payments (order_id, provider, provider_ref, amount_cents, status, created_at) VALUES (?, 'click', ?, 500, 'created', datetime('now','-2 hours'))").run(o, `click_${o}`);
    buyers.push([u, o]);
  }
  const paid = db.prepare("SELECT id, status, updated_at FROM payments WHERE provider = 'click' AND status IN ('succeeded','refunded')").all();
  db.prepare("UPDATE payments SET updated_at = datetime('now','-3 days') WHERE provider = 'click' AND status IN ('succeeded','refunded')").run();
  await watch();
  ok(await got(/Nobody finishes paying through Click[\s\S]*5 buyers/), "five buyers and no payment is reported");
  for (const x of paid) db.prepare("UPDATE payments SET updated_at = ? WHERE id = ?").run(x.updated_at, x.id);
  for (const [u, o] of buyers) { db.prepare("DELETE FROM payments WHERE order_id = ?").run(o); db.prepare("DELETE FROM orders WHERE id = ?").run(o); db.prepare("DELETE FROM users WHERE id = ?").run(u); }
  await watch();

  for (const k of ["last_cron", "first_check"]) db.prepare("INSERT INTO ops_state (key, value, updated_at) VALUES (?, '', datetime('now','-2 days')) ON CONFLICT(key) DO UPDATE SET updated_at = excluded.updated_at").run(k);
  await watch();
  ok(await got(/The daily job didn't run/), "a missed daily job is reported");
  await anon.post("/api/cron/daily", { headers: { authorization: `Bearer ${CRON}` } });
  await watch();
  ok(await got(/✅ Fixed: The daily job/), "and when it runs again");

  // One part of the daily job breaks: the rest still runs, and admins hear which part it was
  const spot = db.prepare("SELECT id, featured_until, featured_reminded FROM brands WHERE status = 'live' LIMIT 1").get();
  const calm = () => { db.exec("DROP TRIGGER IF EXISTS test_break"); db.prepare("UPDATE brands SET featured_until = ?, featured_reminded = ? WHERE id = ?").run(spot.featured_until, spot.featured_reminded, spot.id); };
  cleanup.push(calm);
  db.prepare("UPDATE brands SET featured_until = datetime('now', '+1 day'), featured_reminded = NULL WHERE id = ?").run(spot.id);
  db.exec("CREATE TRIGGER test_break BEFORE UPDATE OF featured_reminded ON brands WHEN NEW.featured_reminded IS NOT NULL BEGIN SELECT RAISE(ABORT, 'broken on purpose'); END");
  const broken = await (await anon.post("/api/cron/daily", { headers: { authorization: `Bearer ${CRON}` } })).json();
  calm();
  ok(broken.ok && broken.failed.join() === "featured" && /^millionbrands-/.test(broken.backup ?? ""), "one broken part of the daily job doesn't stop the backup");
  ok(await got(/cron\/daily \(featured\)/), "and admins hear which part broke");

  // No Telegram, or Telegram refuses: email instead
  refuse = true;
  db.prepare("DELETE FROM problems").run();
  await owner.post("/api/payments/start", { data: "null", headers: { "content-type": "application/json" } });
  ok(await until(() => db.prepare("SELECT 1 FROM mail_outbox WHERE subject LIKE 'Million Brands: 🔴 A page doesn%' ORDER BY id DESC LIMIT 1").get()), "when Telegram refuses, the message goes by email");
  refuse = false;

  // The outside watcher
  let up = true;
  const site = http.createServer((q, res) => { res.writeHead(up ? 200 : 503); res.end("x"); });
  await new Promise((r) => site.listen(0, "127.0.0.1", r));
  const state = path.join(os.tmpdir(), `uptime-${process.pid}.txt`);
  const look = (url = `http://127.0.0.1:${site.address().port}`) => new Promise((r) => execFile("node", ["scripts/uptime.mjs"], {
    env: { ...process.env, SITE_URL: url, UPTIME_STATE: state, UPTIME_WAIT_MS: "10", ALERT_LANG: "en", CRON_SECRET: CRON, TELEGRAM_BOT_TOKEN: "123:testtoken", TELEGRAM_CHAT_ID: CHAT, TELEGRAM_API: "http://127.0.0.1:3999" },
  }, (e) => r(e?.code ?? 0)));
  ok((await look()) === 0 && count(/isn't answering|works again/) === 0, "outside: a working site means no message");
  up = false;
  ok((await look()) === 1 && count(/isn't answering[\s\S]*HTTP 503/) === 1, "outside: one message when it goes down");
  ok((await look()) === 0 && count(/isn't answering/) === 1, "outside: no second message while it is down");
  up = true;
  ok((await look()) === 0 && count(/The site works again/) === 1, "outside: a message when it is back");
  db.prepare("DELETE FROM ops_state WHERE key = 'outside_check'").run();
  await look(B);
  ok(db.prepare("SELECT 1 FROM ops_state WHERE key = 'outside_check'").get(), "outside: the site knows that someone is watching");
  site.close(); fs.rmSync(state, { force: true });

  // The admin page
  for (const [lang, title] of [["ru", "Неполадки"], ["uz", "Nosozliklar"], ["en", "Problems"]]) {
    const p = await (await browser.newContext({ storageState: await admin.storageState() })).newPage();
    await p.goto(`${B}/${lang}/admin/alerts`);
    ok((await p.textContent("h1")) === title && (await p.locator("[data-testid=open-problems] li").count()) > 0, `/${lang}/admin/alerts lists open problems`);
    ok(!/\{\w+\}/.test(await p.locator("main").innerText()), `/${lang}: every blank is filled`);
    if (lang === "en") {
      await p.click("[data-testid=alert-test]");
      ok(await got(/This is a test/), "the test message arrives");
      const n = await p.locator("[data-kind=error]").count();
      await p.locator("[data-kind=error] [data-testid=mark-fixed]").first().click();
      ok(await until(async () => (await p.locator("[data-kind=error]").count()) === n - 1), "the admin marks one as fixed");
    }
  }
  ok((await owner.post("/api/admin/alerts")).status() === 403 && (await owner.patch("/api/admin/alerts", { data: { id: 1 } })).status() === 403, "owners can't use the admin tools");
  ok((await owner.get("/en/admin/alerts")).status() === 404, "owners can't see the page");

  // A second server on a copy of the database: an outage, the hourly limit, and a database that stops answering
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "alerts-"));
  await db.backup(path.join(dir, "millionbrands.db"));
  const copy = new Database(path.join(dir, "millionbrands.db"));
  copy.prepare("DELETE FROM problems").run();
  copy.prepare("INSERT OR REPLACE INTO ops_state (key, value) VALUES ('heartbeat', ?)").run(new Date(Date.now() - 25 * 60_000).toISOString());
  const P = 3055;
  const server = spawn("node", ["node_modules/next/dist/bin/next", "start", "-p", String(P)], { env: { ...process.env, DATA_DIR: dir, CRON_SECRET: CRON, PROBLEM_ALERTS_PER_HOUR: "2", TELEGRAM_BOT_TOKEN: "123:testtoken", TELEGRAM_BOT_NAME: "MillionBrandsTestBot", TELEGRAM_API: "http://127.0.0.1:3999" }, stdio: "ignore" });
  try {
    sent.length = 0;
    ok(await got(/The site was down from .+ to .+ \(25m/, 20_000), "after a restart the site says how long it was down");
    ok(await until(async () => (await anon.get(`http://localhost:${P}/api/health`).catch(() => null))?.ok()), "and works again");
    const pay = (body) => anon.post(`http://localhost:${P}/api/payments/payme`, { data: body, headers: { authorization: "Basic eA==" } });
    if (/payme/.test(process.env.PAYMENT_PROVIDERS ?? "demo,payme,click")) {
      for (let i = 0; i < 3; i++) await pay({ id: 1, method: "x" });
      await got(/refuses messages from Payme/);
      await anon.post(`http://localhost:${P}/api/payments/stripe/webhook`, { data: "x" });
      for (let i = 0; i < 3; i++) await anon.post(`http://localhost:${P}/api/payments/click`, { form: { ...c, sign_string: "bad" } });
      await sleep(500);
      ok(count(/🔴/) === 2 && copy.prepare("SELECT COUNT(*) n FROM problems").get().n >= 3, "past the hourly limit problems are kept but not sent");
    }
    copy.exec("BEGIN EXCLUSIVE");
    const r2 = await anon.post(`http://localhost:${P}/api/cron/watch`, { headers: { authorization: `Bearer ${CRON}` }, timeout: 20_000 });
    ok(r2.status() === 503 && (await got(/The database doesn't answer/)), "a database that doesn't answer is reported without it");
    copy.exec("COMMIT");
    ok((await anon.post(`http://localhost:${P}/api/cron/watch`, { headers: { authorization: `Bearer ${CRON}` } })).ok() && (await got(/✅ Fixed: The database/)), "and when it is back");
  } finally {
    server.kill();
    copy.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
} catch (e) {
  console.error(e);
  failed++;
} finally {
  for (const f of cleanup.reverse()) f();
  for (const [k, v] of Object.entries(keep)) if (v) db.prepare("INSERT OR REPLACE INTO ops_state (key, value, updated_at) VALUES (?,?,?)").run(k, v.value, v.updated_at);
  db.prepare("UPDATE users SET telegram_chat_id = ?, lang = ? WHERE id = ?").run(admin0.telegram_chat_id, admin0.lang, admin0.id);
  db.prepare("DELETE FROM problems").run();
  await browser.close();
  telegram.close();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll alert checks passed");
process.exit(failed ? 1 : 0);
