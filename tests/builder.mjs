// Page builder checks: page types, colours, buttons, sections, what each plan shows to visitors, the editor with its
// live preview, page plans by month and year, campaign links and the reminder before a plan ends.
// Start the app first (npm run build && npm start), then: npm run test:builder
// Reads the app's database (DATA_DIR, default ./data), so run it on the same machine.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import sharp from "sharp";
import { chromium, request } from "playwright";

const fakeIp = () => ({ "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}` });
const B = process.env.BASE_URL ?? "http://localhost:3000";
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const db = new Database(path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db"));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const ctx = () => request.newContext({ baseURL: B, extraHTTPHeaders: fakeIp() });
const get = async (url) => (await (await ctx()).get(url)).text();
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };

const admin = await ctx();
await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
async function liveOwner(category) {
  const c = await ctx();
  await c.post("/api/auth/register", { data: { name: "Builder Tester", email: `bl-${uniq()}@example.com`, password: "blue tea at noon 7" }, headers: { cookie: "mb_lang=en" } });
  const name = `Builder ${uniq()}`;
  const r = await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category, tagline: "Plov by the river", phone: "+998 71 200 00 11", address: "Amir Temur 1", city: "Tashkent", country: "Uzbekistan", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
  const brandId = (await r.json()).id;
  const spot = await (await c.get("/api/wall/suggest?w=4&h=4")).json();
  const o = await (await c.post("/api/orders", { data: { brandId, ...spot, lang: "en" } })).json();
  await c.post("/api/payments/demo/confirm", { data: { orderId: o.orderId } });
  await admin.post("/api/admin/moderate", { data: { placementId: o.placementId, decision: "approved" } });
  return { c, brandId, name, slug: db.prepare("SELECT slug FROM brands WHERE id = ?").get(brandId).slug, api: `/api/brands/${brandId}` };
}
const buy = async (a, kind, period) => {
  const r = await a.c.post(`${a.api}/upgrades`, { data: { kind, period, lang: "en" } });
  const { orderId } = await r.json();
  await a.c.post("/api/payments/demo/confirm", { data: { orderId } });
  return db.prepare("SELECT * FROM orders WHERE id = ?").get(orderId);
};
const brand = (a) => db.prepare("SELECT * FROM brands WHERE id = ?").get(a.brandId);
const daysTo = (s) => (Date.parse(s.replace(" ", "T") + "Z") - Date.now()) / 864e5;

const browser = await chromium.launch();
const errors = [];
const tab = async (c, opts = {}) => {
  const p = await (await browser.newContext({ viewport: { width: 1360, height: 900 }, ...(c ? { storageState: await c.storageState() } : {}), ...opts })).newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
};
try {
  const a = await liveOwner("food-drink");
  const stranger = await ctx();
  await stranger.post("/api/auth/register", { data: { name: "Stranger", email: `st-${uniq()}@example.com`, password: "blue tea at noon 7" } });
  // New links wait for an admin (tests/safety.mjs checks that); here they are approved right away.
  const approve = async () => {
    const c = db.prepare("SELECT id, version FROM brand_changes WHERE brand_id = ? AND status = 'pending'").get(a.brandId);
    return !!c && (await admin.post(`/api/admin/changes/${c.id}`, { data: { decision: "approved", version: c.version } })).ok();
  };
  const save = async (data) => { const res = await a.c.put(`${a.api}/page`, { data }); await approve(); return res; };
  const btn = (kind, v = {}) => ({ id: kind, kind, label: "", value: "", ...v });

  // The editor
  const e = await tab(a.c);
  await e.goto(`${B}/en/dashboard/brand/${a.brandId}/site`);
  ok((await e.locator("[data-testid^=type-][aria-pressed]").count()) === 9, "the editor offers 9 page types");
  ok((await e.locator("[data-testid=type-menu]").textContent()).includes("Fits your business"), "a restaurant is offered the menu type");
  ok(await e.isDisabled("[data-testid=save-page]"), "nothing to save at first");
  await e.click("[data-testid=type-menu]");
  ok(await e.isVisible("[data-testid=needs]:has-text('Menu')"), "the editor says what visitors won't see without a plan");
  ok(await e.isEnabled("[data-testid=save-page]"), "a change can be saved");
  await e.keyboard.press("Control+z");
  ok(await until(async () => (await e.getAttribute("[data-testid=type-company]", "aria-pressed")) === "true"), "undo takes a change back");
  await e.click("[data-testid=tab-look]");
  await e.click("button[aria-label='#111827']");
  const bg = () => e.evaluate(() => { let n = document.querySelector("[data-testid=preview]").firstElementChild; return getComputedStyle(n).backgroundColor; });
  ok(await until(async () => (await bg()) === "rgb(17, 24, 39)"), "the preview takes the new background colour at once");
  await e.click("[data-testid=tab-buttons]");
  await e.click("button[aria-label='Remove button: Visit website']");
  ok(!(await e.isVisible("[data-testid=button-item][data-kind=website]")), "a button can be removed");
  await e.click("[data-testid=add-button-telegram]");
  ok(await e.isVisible("[data-testid=button-item][data-kind=telegram] [data-testid=button-missing]"), "a button without a target says what it needs");
  await e.fill("[data-testid=button-item][data-kind=telegram] input >> nth=1", "@builder_test");
  await e.fill("[data-testid=button-item][data-kind=telegram] input >> nth=0", "Ask us");
  ok(await until(() => e.isVisible("[data-testid=preview] >> text=Ask us")), "the new button shows in the preview");
  await e.click("[data-testid=tab-sections]");
  await e.click("[data-testid=add-section]");
  await e.click("[data-testid=add-faq]");
  await e.locator("[data-kind=faq] input").first().fill("Good to know");
  await e.click("[data-kind=faq] [data-testid=add-item]").catch(() => {});
  await e.getByLabel("Question", { exact: true }).first().fill("Do you deliver?");
  await e.getByLabel("Answer", { exact: true }).first().fill("Yes, across the city");
  ok(await until(() => e.isVisible("[data-testid=preview] >> text=Do you deliver?")), "a new section shows in the preview while typing");
  await e.click("[data-testid=tab-look]");
  await e.click("[data-testid=preview] >> text=Do you deliver?");
  ok(await until(() => e.isVisible("[data-kind=faq] input")), "clicking a part of the preview opens its settings");
  await e.click("[data-testid=save-page]");
  ok(await until(async () => (await e.textContent("[data-testid=save-state]")).includes("Saved")), "the page is saved");
  await e.reload();
  await e.click("[data-testid=tab-sections]");
  ok((await e.locator("[data-testid=block-item][data-kind=faq]").count()) === 1, "the section is still there after a reload");

  // What visitors get
  ok(await approve(), "the new Telegram link waits for an admin");
  const v = await tab(null);
  await v.goto(`${B}/en/b/${a.slug}`);
  ok(await v.isVisible("text=Do you deliver?"), "visitors see the section");
  const tg = v.locator("a:has-text('Ask us')").first();
  ok((await tg.getAttribute("href")) === "https://t.me/builder_test", "the button opens the owner's Telegram");
  ok(!(await v.isVisible("a:has-text('Visit website')")), "the removed button is gone");
  const pageBg = await v.evaluate(() => [...document.querySelectorAll("main *")].some((n) => getComputedStyle(n).backgroundColor === "rgb(17, 24, 39)"));
  ok(pageBg, "the public page has the chosen background");
  await v.evaluate(() => document.addEventListener("click", (x) => x.preventDefault(), true));
  await tg.click();
  ok(await until(() => db.prepare("SELECT COUNT(*) n FROM leads WHERE brand_id = ? AND kind = 'telegram'").get(a.brandId).n === 1), "a Telegram click is a lead");

  // Free plan: paid parts are kept but hidden, and other brands are promoted
  const paid = {
    design: { type: "menu", hero: "split", catalog: "menu", bg: "#123456", accent: "#ff00aa", fill: "dots", buttons: [btn("call"), btn("book", { label: "Reserve now" }), btn("link", { label: "Our app", value: "https://example.com/app" })], notice: { on: true, text: "Grand opening soon", url: "", label: "", until: "" } },
    blocks: [{ kind: "about", on: true }, { kind: "video", on: true, title: "Our kitchen film", data: { url: "https://youtu.be/dQw4w9WgXcQ" } }, { kind: "text", on: true, title: "Halls", body: "Two halls and a garden" }, { kind: "form", on: true, title: "Table booking", data: { items: [{ title: "Table for two", text: "" }] } }, { kind: "contact", on: true }],
  };
  ok((await save(paid)).ok(), "an owner can try and save anything");
  let html = await get(`/en/b/${a.slug}`);
  ok(html.includes("Two halls and a garden") && !html.includes("Our kitchen film") && !html.includes("Reserve now") && !html.includes("Grand opening soon") && !html.includes("#123456"), "a free page leaves out paid sections, buttons, colours and the announcement");
  ok(html.includes('id="promoted-title"') === (db.prepare("SELECT COUNT(*) n FROM brands WHERE status = 'live' AND featured_until > datetime('now') AND category != 'food-drink'").get().n > 0), "a free page promotes brands that pay for it");

  // Bad input
  for (const [d, what] of [
    [{ design: { buttons: [btn("link", { value: "javascript:alert(1)" })] } }, "a script link"],
    [{ design: { buttons: [btn("telegram", { value: "not a name!" })] } }, "a wrong Telegram name"],
    [{ blocks: [{ kind: "video", data: { url: "https://evil.example/x" } }] }, "a video from another site"],
  ]) ok((await save(d)).status() === 400, `${what} is refused`);
  await save({ design: { type: "nonsense", bg: "red;background:url(x)", fill: "<b>", buttons: [btn("hack"), btn("call"), btn("call")] } });
  const kept = JSON.parse(brand(a).page_design);
  ok(kept.type === "company" && kept.bg === "#ffffff" && kept.buttons.length === 1, "unknown settings fall back to safe ones");
  ok((await stranger.put(`${a.api}/page`, { data: paid })).status() === 404, "nobody else can change the design");
  ok((await stranger.post(`${a.api}/campaigns`, { data: { name: "Mine now" } })).status() === 404, "nobody else can make campaign links");
  await save(paid);
  ok((await a.c.post(`${a.api}/campaigns`, { data: { name: "Flyer" } })).status() === 403, "campaign links need Page Pro");

  // Page Plus for a month
  let o = await buy(a, "plus", "month");
  ok(o.amount_cents === 400 && Math.abs(daysTo(brand(a).plus_until) - 30) < 0.1, "Page Plus costs $4 for 30 days");
  html = await get(`/en/b/${a.slug}`);
  ok(html.includes("Our kitchen film") && html.includes("Reserve now") && html.includes("Our app") && html.includes("#123456"), "Page Plus shows its sections, buttons and colours");
  ok(!html.includes("Grand opening soon") && !html.includes('id="promoted-title"'), "the announcement stays hidden, and other brands are no longer promoted");
  ok(!html.includes("youtube-nocookie.com/embed"), "YouTube isn't loaded before the visitor presses play");

  // The request form
  const f = await tab(null);
  await f.goto(`${B}/en/b/${a.slug}`);
  const form = f.locator("form:has-text('Table for two')").first();
  await form.locator("input[type=tel]").fill("+998 90 000 11 22");
  const nameBox = form.locator("input[autocomplete=name]");
  await nameBox.fill("Aziza");
  await form.locator("button[type=submit], button:not([type])").last().click();
  ok(await until(() => db.prepare("SELECT COUNT(*) n FROM leads WHERE brand_id = ? AND kind = 'message'").get(a.brandId).n === 1), "a booking request reaches the inbox with only a phone number");

  // Page Pro for a year
  o = await buy(a, "pro", "year");
  ok(o.amount_cents === 7900 && Math.abs(daysTo(brand(a).pro_until) - 365) < 0.1 && daysTo(brand(a).plus_until) > 390, "Page Pro costs $79 for a year, and paid Page Plus time waits");
  html = await get(`/en/b/${a.slug}`);
  ok(html.includes("Grand opening soon"), "Page Pro shows the announcement");
  await e.goto(`${B}/en/dashboard/brand/${a.brandId}/site?tab=adverts`);
  await e.fill("#cp-name", "Flyer in May");
  await e.press("#cp-name", "Enter");
  ok(await until(() => e.isVisible("[data-testid=campaign]:has-text('Flyer in May')")), "a campaign link is made");
  const code = db.prepare("SELECT code FROM page_campaigns WHERE brand_id = ?").get(a.brandId).code;
  const visitor = await tab(null);
  await visitor.goto(`${B}/en/b/${a.slug}?c=${code}`);
  await visitor.evaluate(() => document.addEventListener("click", (x) => x.preventDefault(), true));
  await visitor.locator("a[href^='tel:']").first().click();
  const row = () => db.prepare("SELECT visits, leads FROM page_campaigns WHERE code = ?").get(code);
  ok(await until(() => row().visits === 1 && row().leads === 1), "the campaign counts the visit and the contact");
  await e.reload();
  ok((await e.textContent("[data-testid=campaign-visits]")) === "1" && (await e.textContent("[data-testid=campaign-leads]")) === "1", "the owner sees the campaign's results");
  ok((await a.c.get(`/api/qr/${a.slug}?c=${code}`)).ok(), "a campaign has its own QR code");

  // Every type, language and size
  const types = ["company", "shop", "menu", "services", "portfolio", "event", "links", "showcase", "landing"];
  const phone = await tab(null, { viewport: { width: 360, height: 760 } });
  const bad = [];
  for (const type of types) {
    await e.goto(`${B}/uz/dashboard/brand/${a.brandId}/site`);
    if ((await e.getAttribute(`[data-testid=type-${type}]`, "aria-pressed")) !== "true") {
      await e.click(`[data-testid=type-${type}]`);
      await e.click("[data-testid=save-page]");
      await until(async () => (await e.textContent("[data-testid=save-state]")).includes("Saqlandi"));
    }
    for (const lang of ["uz", "ru", "en"]) {
      const res = await phone.goto(`${B}/${lang}/b/${a.slug}`);
      const wide = await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      if (!res.ok() || wide > 0 || !(await phone.isVisible("h1"))) bad.push(`${type}/${lang} (+${wide}px)`);
    }
  }
  ok(!bad.length, `all 9 types fit a small phone in 3 languages${bad.length ? ": " + bad.join(", ") : ""}`);
  await phone.goto(`${B}/en/dashboard/brand/${a.brandId}/site`);

  // Reminder, then the plan simply ends
  db.prepare("UPDATE brands SET plus_until = NULL, pro_until = datetime('now', '+2 days') WHERE id = ?").run(a.brandId);
  const cron = async () => (await (await ctx()).post("/api/cron/daily", { headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? "cronsecret"}` } })).json();
  const first = await cron();
  const second = await cron();
  ok(first.planReminders === 1 && second.planReminders === 0, "owners are reminded once before a plan ends");
  await save(paid);
  db.prepare("UPDATE brands SET pro_until = datetime('now', '-1 minute') WHERE id = ?").run(a.brandId);
  html = await get(`/en/b/${a.slug}`);
  ok(html.includes("Two halls and a garden") && !html.includes("Our kitchen film"), "after the plan ends the free page stays");
  ok(JSON.parse(brand(a).page_design).type === "menu", "nothing the owner made is deleted");

  // Owner information
  const biz = await get("/uz/business");
  ok(biz.includes("Page Pro") && biz.includes("Biznesingiz uchun ishlaydigan sahifa"), "the page for businesses explains page plans (Uzbek)");
  await e.goto(`${B}/ru/dashboard/brand/${a.brandId}/site?tab=plan`);
  ok(await e.isVisible("text=Тарифы страницы") && await e.isVisible("[data-testid=buy-pro]"), "plans are translated (Russian)");
  ok(errors.length === 0, `no errors in the browser${errors.length ? ": " + errors.join("; ") : ""}`);
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} builder checks failed` : "\nAll builder checks passed");
process.exit(failed ? 1 : 0);
