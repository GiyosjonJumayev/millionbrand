// Lead inbox checks: taps on WhatsApp, phone, website and map become leads, messages too; Telegram alerts
// follow the owner's setting; statuses, notes, filters and CSV. Start the app with the Telegram variables of
// tests/telegram.mjs (TELEGRAM_API=http://127.0.0.1:3999), then: npm run test:leads
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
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
const ctx = (h = {}) => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": ip(), ...h } });
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const sent = [];
const api = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => { try { sent.push(JSON.parse(body || "{}")); } catch { /* ignore */ } res.setHeader("Content-Type", "application/json"); res.end('{"ok":true,"result":{}}'); });
});
await new Promise((r) => api.listen(3999, "127.0.0.1", r));
const alertsTo = (chat) => sent.filter((m) => String(m.chat_id) === String(chat));

const browser = await chromium.launch();
try {
  const admin = await ctx();
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  // An owner with a live brand that has a phone, website, WhatsApp and address, and Telegram alerts on
  const c = await ctx();
  const email = `leads-${uniq()}@example.com`;
  await c.post("/api/auth/register", { data: { name: "Lead Owner", email, password: "blue tea at noon 7" }, headers: { cookie: "mb_lang=en" } });
  const name = `Leadbrand ${uniq()}`;
  const r = await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "services", tagline: "Fast repairs", phone: "+998 71 200 00 00", website: "https://example.com", address: "Navoi 5", city: "Tashkent", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
  const brandId = (await r.json()).id;
  const spot = await (await c.get("/api/wall/suggest?w=2&h=2")).json();
  const o = await (await c.post("/api/orders", { data: { brandId, ...spot, lang: "en" } })).json();
  await c.post("/api/payments/demo/confirm", { data: { orderId: o.orderId } });
  await admin.post("/api/admin/moderate", { data: { placementId: o.placementId, decision: "approved" } });
  await c.put(`/api/brands/${brandId}/page`, { data: { whatsapp: "+998 90 111 22 33" } });
  const held = db.prepare("SELECT id, version FROM brand_changes WHERE brand_id = ? AND status = 'pending'").get(brandId);
  await admin.post(`/api/admin/changes/${held.id}`, { data: { decision: "approved", version: held.version } }); // new numbers wait for an admin
  const slug = db.prepare("SELECT slug FROM brands WHERE id = ?").get(brandId).slug;
  const chat = String(6_000_000_000 + Math.floor(Math.random() * 1e8));
  db.prepare("UPDATE users SET telegram_chat_id = ?, lang = 'en' WHERE email = ?").run(chat, email);
  const leads = (kind) => db.prepare("SELECT COUNT(*) n FROM leads WHERE brand_id = ?" + (kind ? " AND kind = ?" : "")).get(...[brandId, kind].filter(Boolean)).n;

  // A visitor taps every contact button on the brand page
  const vctx = await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip() } });
  await vctx.route(/wa\.me|google\.com|example\.com/, (route) => route.fulfill({ status: 200, body: "ok" }));
  const v = await vctx.newPage();
  const errors = [];
  v.on("pageerror", (e) => errors.push(`${v.url()}: ${e.message.slice(0, 60)}`));
  await v.goto(`${B}/en/b/${slug}`);
  const tap = async (sel) => {
    const done = v.waitForRequest((q) => q.url().endsWith("/api/leads"), { timeout: 5000 }).catch(() => null);
    const pop = vctx.waitForEvent("page", { timeout: 1500 }).catch(() => null);
    await v.click(sel, { modifiers: [] });
    ok(!!(await done), `tapping ${sel} sends a lead`);
    const p = await pop; if (p) await p.close();
  };
  await v.evaluate(() => document.querySelectorAll("a[href^='tel:']").forEach((a) => a.addEventListener("click", (e) => e.preventDefault())));
  await tap("[data-testid=whatsapp]");
  await tap("[data-testid=call]");
  await tap("a:has-text('Visit website')");
  await tap("[data-testid=map]");
  await wait(600);
  ok(leads("whatsapp") === 1 && leads("call") === 1 && leads("website") === 1 && leads("map") === 1, "each tap is a lead of its kind");
  ok(alertsTo(chat).some((m) => m.text.includes(`New lead for ${name}`) && m.text.includes("WhatsApp") && m.text.includes("/en/dashboard/inbox")), "the owner gets a Telegram alert with a link to the leads");
  await tap("[data-testid=whatsapp]");
  await wait(400);
  ok(leads("whatsapp") === 1, "the same visitor tapping again the same day counts once");
  ok(db.prepare("SELECT count FROM analytics_events WHERE brand_id = ? AND type = 'whatsapp_click'").get(brandId).count === 2, "but every tap is still counted in statistics");

  // A message from the contact form
  await v.click("button:has-text('Contact business')");
  await v.fill("#enq-name", "Bobur"); await v.fill("#enq-email", "bobur@example.com"); await v.fill("#enq-msg", "=SUM(1,2) can you fix a fridge today?");
  await v.click("form button.btn-primary"); await v.waitForSelector("p[role=status]");
  await wait(300);
  ok(leads("message") === 1, "a message is a lead");
  ok(alertsTo(chat).some((m) => m.text.includes("Bobur") && m.text.includes("fridge")), "the message comes to Telegram with its text");

  // Alert settings
  const before = alertsTo(chat).length;
  ok((await c.put("/api/leads/settings", { data: { alerts: "messages" } })).ok(), "owner chooses messages-only alerts");
  const v2 = await ctx({ "user-agent": "other-visitor" });
  ok((await (await v2.post("/api/leads", { data: { brandId, kind: "call" } })).json()).counted === true, "a new visitor's tap counts");
  await wait(300);
  ok(alertsTo(chat).length === before, "with messages-only alerts, taps don't send an alert");
  await v2.post("/api/enquiries", { data: { brandId, name: "Kamola", email: "k@example.com", message: "Do you work on Sundays?" } });
  await wait(300);
  ok(alertsTo(chat).length === before + 1, "but messages still do");
  await c.put("/api/leads/settings", { data: { alerts: "off" } });
  await (await ctx()).post("/api/enquiries", { data: { brandId, name: "Sardor", email: "s@example.com", message: "Price for a washing machine?" } });
  await wait(300);
  ok(alertsTo(chat).length === before + 1, "with alerts off, nothing is sent");
  ok((await c.put("/api/leads/settings", { data: { alerts: "loud" } })).status() === 400, "unknown alert settings are refused");
  await c.put("/api/leads/settings", { data: { alerts: "all" } });

  // Bad taps
  const anon = await ctx();
  ok((await anon.post("/api/leads", { data: { brandId, kind: "email" } })).status() === 400, "unknown lead kinds are refused");
  ok((await anon.post("/api/leads", { data: { brandId: 999999, kind: "call" } })).status() === 404, "taps for unknown brands are refused");

  // The inbox
  const p = await (await browser.newContext({ storageState: await c.storageState() })).newPage();
  p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message.slice(0, 60)}`));
  await p.goto(`${B}/en/dashboard`);
  ok(await p.isVisible("[data-testid=new-leads]"), "dashboard shows the number of new leads");
  await p.goto(`${B}/en/dashboard/inbox`);
  ok(await p.isVisible("h1:has-text('Leads')"), "leads page opens");
  ok((await p.textContent("[data-testid=lead-total]")).includes("8"), "summary counts the last 30 days");
  ok((await p.locator("[data-testid=lead-list] > li").count()) === 8, "all leads are listed");
  await p.click("button[aria-pressed]:has-text('WhatsApp')");
  ok((await p.locator("[data-testid=lead-list] > li").count()) === 1, "filter by kind");
  await p.click("button[aria-pressed]:has-text('All')");
  const first = p.locator("[data-kind=message]").first();
  await first.locator("[data-testid=lead-status]").selectOption("won");
  await first.locator("button[aria-expanded]").click();
  await first.locator("input[id^=ln-]").fill("Fixed on Monday, paid in cash");
  await first.locator("input[id^=ln-]").blur();
  await wait(400);
  const won = db.prepare("SELECT status, note FROM leads WHERE brand_id = ? AND status = 'won'").get(brandId);
  ok(won && won.note === "Fixed on Monday, paid in cash", "owner marks a lead as won and keeps a note");
  await p.selectOption("#lead-status", "won");
  ok((await p.locator("[data-testid=lead-list] > li").count()) === 1, "filter by status");
  ok(await p.isVisible("#lead-alerts"), "alert settings show when Telegram is connected");

  // CSV
  const csv = await (await c.get("/api/leads/export")).text();
  ok(csv.split("\n").length === 9 && csv.includes("Bobur") && csv.includes("'=SUM(1,2)"), "CSV has every lead, with formulas defused");

  // Someone else
  const s = await ctx();
  await s.post("/api/auth/register", { data: { name: "Nosy", email: `nosy-${uniq()}@example.com`, password: "blue tea at noon 7" } });
  const leadId = db.prepare("SELECT id FROM leads WHERE brand_id = ? LIMIT 1").get(brandId).id;
  ok((await s.patch(`/api/leads/${leadId}`, { data: { status: "lost" } })).status() === 404, "nobody else can change a lead");
  ok((await (await s.get("/api/leads/export")).text()).split("\n").length === 1, "nobody else sees the leads in CSV");
  ok((await c.patch(`/api/leads/${leadId}`, { data: { status: "maybe" } })).status() === 400, "unknown statuses are refused");
  ok((await anon.get("/api/leads/export")).status() === 401, "signed-out visitors get nothing");

  // Translations
  await p.goto(`${B}/ru/dashboard/inbox`);
  ok(await p.isVisible("h1:has-text('Заявки')"), "leads page is translated (Russian)");
  await p.goto(`${B}/uz/dashboard/inbox`);
  ok(await p.isVisible("h1:has-text('Arizalar')"), "leads page is translated (Uzbek)");
  await v.goto(`${B}/ru/b/${slug}`);
  ok(await v.isVisible("text=Позвонить: +998 71 200 00 00"), "call button is translated");

  ok(errors.length === 0, `no errors in the browser${errors.length ? ": " + errors.join("; ") : ""}`);
} finally {
  await browser.close();
  api.close();
}
console.log(failed ? `\n${failed} lead checks failed` : "\nAll lead checks passed");
process.exit(failed ? 1 : 0);
