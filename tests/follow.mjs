// Checks for following a brand on Telegram: the button, the bot's answers, one message a day in the daytime, ending an offer
// first, blocked bots, Telegram out of reach, stopping, and what owners see, in three languages.
// Start the app with CRON_SECRET=cronsecret and the TELEGRAM_* settings from tests/telegram.mjs, then: npm run test:follow.
// This script plays Telegram's API on port 3999. Reads and changes the app's database (DATA_DIR, default ./data).
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const SECRET = process.env.TELEGRAM_WEBHOOK_SECRET ?? "hooksecret";
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const db = new Database(path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db"));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const ip = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
const ctx = (lang = "en") => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": ip() },
  storageState: { cookies: [{ name: "mb_lang", value: lang, domain: new URL(B).hostname, path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }], origins: [] } });
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const until = async (fn, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const seen = (html) => html.replace(/<script[\s\S]*?<\/script>/g, "");
const why = async (r) => (await r.json().catch(() => ({}))).error ?? "";
const SHOTS = process.env.SHOTS;
if (SHOTS) fs.mkdirSync(SHOTS, { recursive: true });
let nextChat = 6_000_000_000 + Math.floor(Math.random() * 1e9);
const person = () => String(nextChat++);
/** A time zone where the clock shows about this hour now. */
const zoneAt = (hour) => { let o = hour - new Date().getUTCHours(); if (o < -12) o += 24; if (o > 14) o -= 24; return o === 0 ? "Etc/GMT" : `Etc/GMT${o > 0 ? "-" : "+"}${Math.abs(o)}`; };

// Telegram's API, played locally. `answer` can make it refuse.
const calls = [];
let answer = () => null;
const api = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const m = { method: req.url.split("/").pop(), ...JSON.parse(body || "{}") };
    const no = m.method === "sendMessage" && answer(String(m.chat_id));
    calls.push({ ...m, refused: !!no });
    res.statusCode = no ? no[0] : 200;
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify(no ? { ok: false, error_code: no[0], description: no[1] } : { ok: true, result: {} }));
  });
});
await new Promise((r) => api.listen(3999, "127.0.0.1", r));
const to = (chat) => calls.filter((c) => c.method === "sendMessage" && String(c.chat_id) === String(chat));
const last = (chat) => to(chat).at(-1);
const buttons = (m) => (m?.reply_markup?.inline_keyboard ?? []).flat();

const bot = await ctx();
const hook = (update, secret = SECRET) => bot.post("/api/telegram/webhook", { data: { update_id: 1, ...update }, headers: { "x-telegram-bot-api-secret-token": secret } });
const say = (chat, text, lang = "en", type = "private") => hook({ message: { message_id: 1, text, chat: { id: Number(chat), type }, from: { id: Number(chat), first_name: "Ali", language_code: lang } } });
const press = (chat, data, from = chat) => hook({ callback_query: { id: "77", data, from: { id: Number(from), language_code: "en" }, message: { message_id: 5, chat: { id: Number(chat), type: "private" } } } });
const cron = () => bot.post("/api/cron/reminders", { headers: { authorization: "Bearer cronsecret" } });
/** Lets the ten minutes pass, then sends what is due. */
const later = async (id) => { db.prepare("UPDATE brand_offers SET created_at = datetime(created_at, '-11 minutes') WHERE brand_id = ? AND tell = 1").run(id); await cron(); await cron(); };
/** Lets a day pass since the brand's last message. */
const nextDay = (id) => db.prepare("UPDATE follower_news SET created_at = datetime(created_at, '-21 hours') WHERE brand_id = ?").run(id);
const count = (id) => db.prepare("SELECT COUNT(*) n FROM brand_followers WHERE brand_id = ?").get(id).n;

const browser = await chromium.launch();
const errors = [];
const open = async (state, opts = {}) => {
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": ip() }, ...(state ? { storageState: await state.storageState() } : {}), ...opts })).newPage();
  p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message.slice(0, 200)}`));
  return p;
};
const phone = { viewport: { width: 375, height: 800 }, deviceScaleFactor: 2 };
try {
  const admin = await ctx();
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  const shop = async (title) => {
    const c = await ctx(), mail = `follow-${uniq()}@example.com`, name = SHOTS ? `${title} Bahor` : `${title} ${uniq()}`;
    await c.post("/api/auth/register", { data: { name: "Cafe Owner", email: mail, password: "blue tea at noon 7" } });
    const id = (await (await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "food-drink", tagline: "Coffee and cakes", phone: "+998 71 200 00 33", address: "Navoi 7", city: "Tashkent", country: "Uzbekistan", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } })).json()).id;
    const spot = await (await c.get("/api/wall/suggest?w=4&h=4")).json();
    const o = await (await c.post("/api/orders", { data: { brandId: id, ...spot, lang: "en" } })).json();
    await c.post("/api/payments/demo/confirm", { data: { orderId: o.orderId } });
    await admin.post("/api/admin/moderate", { data: { placementId: o.placementId, decision: "approved" } });
    db.prepare("UPDATE users SET lang = 'en' WHERE email = ?").run(mail);
    const clock = (hour) => db.prepare("UPDATE brands SET booking = ? WHERE id = ?").run(JSON.stringify({ tz: zoneAt(hour) }), id);
    clock(13);
    return { c, id, mail, name, clock, slug: db.prepare("SELECT slug FROM brands WHERE id = ?").get(id).slug,
      offer: (v) => c.post(`/api/brands/${id}/offers`, { data: { coupon: false, tell: true, ...v } }) };
  };
  const a = await shop("Cafe"), b = await shop("Bakery");

  // The button
  const page = seen(await (await bot.get(`/ru/b/${a.slug}`)).text());
  ok(page.includes(`https://t.me/MillionBrandsTestBot?start=f_${a.id}_ru`) && page.includes("Подписаться в Telegram"), "the brand's page has a button that opens the bot, in the page's language");
  const free = db.prepare("SELECT slug, id FROM brands WHERE listing = 1 AND status = 'live' LIMIT 1").get();
  if (free) ok(!(await (await bot.get(`/en/b/${free.slug}`)).text()).includes('data-testid="follow"'), "a page nobody has claimed has none");
  const host = `www.kuzat-${uniq()}.uz`;
  db.prepare("INSERT INTO brand_addresses (brand_id, host, token, status) VALUES (?,?,?,'live')").run(a.id, host, crypto.randomBytes(16).toString("hex"));
  db.prepare("UPDATE brands SET address_until = datetime('now', '+1 day') WHERE id = ?").run(a.id);
  const own = await new Promise((done, fail) => http.get(`${B}/en`, { headers: { host } }, (r) => { let s = ""; r.on("data", (x) => (s += x)); r.on("end", () => done(s)); }).on("error", fail));
  ok(own.includes(`start=f_${a.id}_en`), "the button is on the owner's own web address too");

  // Following
  const [p1, p2, p3] = [person(), person(), person()];
  ok((await hook({ message: { text: `/start f_${a.id}_en`, chat: { id: 1, type: "private" } } }, "wrongsecret")).status() === 403, "only Telegram can talk to the bot's address");
  await say(p1, `/start f_${a.id}_en`, "ru");
  ok(last(p1).text.includes(`You now follow ${a.name}`) && count(a.id) === 1, "pressing Start follows the brand and answers in the page's language");
  ok(buttons(last(p1)).some((x) => x.callback_data === `stop_${a.id}`), "with a button to stop");
  await say(p1, `/start f_${a.id}_en`);
  ok(last(p1).text.includes("already follow") && count(a.id) === 1, "pressing it again changes nothing");
  await say("-100200300", `/start f_${a.id}_en`, "en", "group");
  ok(count(a.id) === 1, "a group can't follow");
  await say(p1, "/start f_999999999_en");
  ok(last(p1).text.includes("isn't open"), "a made-up brand can't be followed");
  await say(p2, `/start f_${a.id}`, "ru"); await say(p3, `/start f_${a.id}_uz`);
  ok(last(p2).text.includes("Вы подписались") && last(p3).text.includes("kuzatyapsiz"), "Russian and Uzbek answers");

  // An offer reaches followers
  for (const [title, text] of [["10% off at www.best-price.com", ""], ["10% off", "Pay to 8600 1234 5678 9012"], ["10% off", "Write to @cafe_sale"], ["10% off", "Call +998 90 123 45 67"]])
    ok((await why(await a.offer({ title, details: text }))).includes("leave out links"), `not sent to followers: “${title} ${text}”`);
  ok((await a.offer({ title: "See www.best-price.com", tell: false })).ok(), "the same text may still be only on the page");
  db.prepare("UPDATE brand_offers SET active = 0 WHERE brand_id = ?").run(a.id);
  const before = to(p1).length;
  const end = new Date(Date.now() + 9 * 864e5).toISOString().slice(0, 10);
  const o1 = (await (await a.offer({ title: "Second coffee free", details: "Every day until noon, 25 000 so'm and more.", ends_at: end })).json()).id;
  await cron();
  ok(to(p1).length === before, "nothing goes out in the first ten minutes");
  await a.offer({ title: "Free cake", coupon: true, days: 7 });
  await Promise.all([later(a.id), cron(), cron()]);
  await until(() => to(p3).some((m) => m.text.includes("Free cake")));
  const m1 = last(p1);
  ok(to(p1).length === before + 1 && m1.text.startsWith(`New offers from ${a.name}`) && m1.text.includes("Second coffee free") && m1.text.includes("Free cake"), "offers added together come in one message, once");
  ok(m1.text.includes(end.split("-").reverse().join(".")) && m1.text.includes("Take your coupon") && m1.text.includes(`/en/b/${a.slug}#offers-title`), "with the end date, the coupon and the way to the page");
  ok(last(p2).text.startsWith("Новые акции от") && last(p3).text.includes("yangi aksiyalar"), "each in their own language");
  ok(buttons(m1).some((x) => x.callback_data === `stop_${a.id}`), "every message can stop the next ones");
  await until(() => db.prepare("SELECT done_at FROM follower_news WHERE brand_id = ?").get(a.id)?.done_at);
  await a.offer({ title: "Tea for two" });
  await later(a.id);
  ok(!to(p1).some((m) => m.text.includes("Tea for two")), "a second message the same day waits");
  nextDay(a.id); a.clock(3); await cron();
  ok(!to(p1).some((m) => m.text.includes("Tea for two")), "and never goes out at night");
  a.clock(10); await cron();
  ok(last(p1).text.startsWith(`New offer from ${a.name}`) && last(p1).text.includes("Tea for two") && !last(p1).text.includes("Free cake"), "it goes the next morning, without the old offers");
  nextDay(a.id);
  const o4 = (await (await a.offer({ title: "Typing mistake" })).json()).id;
  await a.c.delete(`/api/brands/${a.id}/offers?offer=${o4}`); await later(a.id);
  ok(!to(p1).some((m) => m.text.includes("Typing mistake")), "ending an offer in the first minutes sends nothing");
  db.prepare("UPDATE brand_offers SET active = 0 WHERE brand_id = ? AND id != ?").run(a.id, o1);
  await a.offer({ title: "Hidden page" });
  db.prepare("UPDATE brands SET status = 'hidden' WHERE id = ?").run(a.id); await later(a.id);
  ok(!to(p1).some((m) => m.text.includes("Hidden page")), "a page an admin hid sends nothing");
  db.prepare("UPDATE brands SET status = 'live' WHERE id = ?").run(a.id);
  db.prepare("UPDATE brand_offers SET tell = 0 WHERE brand_id = ?").run(a.id);
  await a.offer({ title: "Quiet offer", tell: false }); await later(a.id);
  ok(!to(p1).some((m) => m.text.includes("Quiet offer")), "without the tick, the offer is only on the page");

  // Telegram says no
  const many = Array.from({ length: 120 }, person);
  const add = db.prepare("INSERT INTO brand_followers (brand_id, chat_id, lang) VALUES (?,?,'en')");
  db.transaction(() => many.forEach((x) => add.run(b.id, x)))();
  await say(many[3], `/start f_${a.id}_en`);
  await b.offer({ title: "Warm bread" });
  answer = (chat) => (chat === many[3] ? [403, "Forbidden: bot was blocked by the user"] : null);
  await later(b.id);
  ok(await until(() => to(many[119]).some((m) => m.text.includes("Warm bread")), 30000), "a long list is sent to the end");
  ok(many.every((x) => to(x).filter((m) => m.text.includes("Warm bread")).length === 1), "everyone gets it once");
  ok(!db.prepare("SELECT 1 FROM brand_followers WHERE chat_id = ?").get(many[3]), "someone who blocked the bot is taken off every list");
  await until(() => db.prepare("SELECT done_at FROM follower_news WHERE brand_id = ?").get(b.id).done_at);
  ok(db.prepare("SELECT sent FROM follower_news WHERE brand_id = ?").get(b.id).sent === 119, "and isn't counted");
  nextDay(b.id);
  const got = (title) => many.filter((x) => to(x).some((m) => !m.refused && m.text.includes(title))).length;
  await b.offer({ title: "Rye bread" });
  answer = (chat) => (chat === many[10] ? [429, "Too Many Requests: retry after 5"] : null);
  await later(b.id);
  ok(got("Rye bread") === 9, "when Telegram asks to slow down, sending stops there");
  answer = () => null; await cron();
  ok(await until(() => got("Rye bread") === 119, 30000) && many.every((x) => to(x).filter((m) => !m.refused && m.text.includes("Rye bread")).length <= 1), "and goes on later, nobody missed or told twice");
  await until(() => db.prepare("SELECT COUNT(*) n FROM follower_news WHERE done_at IS NULL").get().n === 0);
  nextDay(b.id); await b.offer({ title: "Flat bread" });
  answer = () => [401, "Unauthorized"]; await later(b.id);
  const problem = () => db.prepare("SELECT fixed_at FROM problems WHERE key = 'followers' ORDER BY id DESC LIMIT 1").get();
  ok(problem() && !problem().fixed_at, "admins hear about it when Telegram refuses the bot");
  answer = () => null; await cron();
  ok(await until(() => got("Flat bread") === 119, 30000) && !!problem().fixed_at, "once the bot works again, the offer goes out and the problem closes");

  // Seeing and stopping
  await say(p1, `/start f_${b.id}_en`); await say(p1, "/following");
  ok(buttons(last(p1)).map((x) => x.callback_data).join() === `stop_${b.id},stop_${a.id},stop_all`, "/following lists the brands, each with a button to stop");
  await press(p1, `stop_${a.id}`, p2);
  ok(db.prepare("SELECT 1 FROM brand_followers WHERE brand_id = ? AND chat_id = ?").get(a.id, p1), "nobody can press for someone else");
  await press(p1, `stop_${a.id}`);
  ok(!db.prepare("SELECT 1 FROM brand_followers WHERE brand_id = ? AND chat_id = ?").get(a.id, p1) && last(p1).text.includes("won't get offers") && calls.some((c) => c.method === "answerCallbackQuery"), "one press stops a brand");
  await press(p1, buttons(last(p1))[0].callback_data);
  ok(db.prepare("SELECT 1 FROM brand_followers WHERE brand_id = ? AND chat_id = ?").get(a.id, p1), "and one press follows it again");
  await say(p1, "/stop");
  ok(!db.prepare("SELECT 1 FROM brand_followers WHERE chat_id = ?").get(p1) && last(p1).text.includes("no longer follow"), "/stop ends them all");
  await say(p1, "/start following");
  ok(last(p1).text.includes("don't follow any"), "then the list is empty");
  await press(p1, "drop_everything"); await press(p1, "stop_999999999");
  ok((await say(p1, "/start")).ok() && last(p1).text.includes("Million Brands"), "the plain /start still works");

  // The owner's page, and the visitor's
  nextDay(a.id);
  const w = await open(a.c, { deviceScaleFactor: 2 });
  await w.goto(`${B}/en/dashboard/brand/${a.id}/offers`);
  ok((await w.textContent("[data-testid=followers-total]")) === "2" && (await w.inputValue("#follow-link")).includes(`start=f_${a.id}_en`), "the owner sees how many follow, and a link to share");
  ok(!(await w.content()).includes(p2), "but not who they are");
  await w.fill("#of-title", "Morning croissant"); await w.click("form button.btn-primary");
  ok(await w.waitForSelector("[data-testid=offer-row]:has-text('Will be sent to followers soon')").then(() => true, () => false), "a new offer says it will be sent");
  if (SHOTS) for (const lang of ["en", "ru", "uz"]) { await w.goto(`${B}/${lang}/dashboard/brand/${a.id}/offers`); await w.screenshot({ path: `${SHOTS}/2-owner-${lang}.png`, fullPage: true }); }
  await later(a.id); await until(() => last(p2).text.includes("Morning croissant"));
  await until(() => db.prepare("SELECT COUNT(*) n FROM follower_news WHERE done_at IS NULL").get().n === 0);
  await w.goto(`${B}/en/dashboard/brand/${a.id}/offers`);
  ok(await w.isVisible("[data-testid=offer-row]:has-text('Sent to followers: 2')"), "then to how many it went");
  await w.fill("#of-title", "Only on the page"); await w.click("[data-testid=tell] input"); await w.click("form button.btn-primary");
  await w.waitForSelector("[data-testid=offer-row]:has-text('Only on the page')");
  ok((await w.locator("[data-testid=offer-row]:has-text('Only on the page') [data-testid=offer-news]").count()) === 0, "the tick can be taken off");
  await w.goto(`${B}/en/dashboard/brand/${a.id}/stats`);
  ok(await w.isVisible("[data-testid=stats-followers]"), "statistics have the followers");
  const v = await open(null, phone);
  for (const lang of ["uz", "ru", "en"]) {
    await v.goto(`${B}/${lang}/b/${a.slug}`);
    ok(await v.locator("[data-testid=follow]").first().isVisible() && (await v.evaluate(() => document.documentElement.scrollWidth)) <= 375, `${lang}: the button fits a phone`);
    if (SHOTS) await v.screenshot({ path: `${SHOTS}/1-page-phone-${lang}.png` });
    await v.goto(`${B}/${lang}/help#follow`);
    ok(await v.waitForSelector("#follow[open] p", { timeout: 5000 }).then(() => true, () => false), `${lang}: Help explains it`);
  }
  await v.goto(`${B}/en/saved`);
  ok((await v.getAttribute("[data-testid=following] a", "href")).endsWith("?start=following"), "Saved brands leads to the list in the bot");
  const m = await open(a.c, phone);
  for (const lang of ["uz", "ru", "en"]) { await m.goto(`${B}/${lang}/dashboard/brand/${a.id}/offers`); ok((await m.evaluate(() => document.documentElement.scrollWidth)) <= 375, `${lang}: the owner's page fits a phone`); }
  db.prepare("UPDATE users SET telegram_id = ? WHERE email = ?").run(p3, b.mail);
  ok(seen(await (await b.c.get(`/en/b/${a.slug}`)).text()).includes("You follow"), "signed in with the same Telegram, the page says you follow it");

  // The weekly summary, the owner's data, and closing accounts
  db.prepare("UPDATE users SET digest_sent_at = NULL WHERE email = ?").run(a.mail);
  await bot.post("/api/cron/daily", { headers: { authorization: "Bearer cronsecret" } });
  ok(db.prepare("SELECT body FROM mail_outbox WHERE to_email = ?").all(a.mail).some((x) => x.body.includes("New followers on Telegram: 2, 2 in all")), "the weekly summary counts new followers");
  const data = await (await a.c.get("/api/me/export")).text();
  ok(JSON.parse(data).followers[0].on_telegram === 2 && !data.includes(p2), "the owner's data has the number, not the people");
  ok(JSON.parse(await (await b.c.get("/api/me/export")).text()).brands_i_follow[0]?.name === a.name, "a person's own data lists what they follow");
  ok((await b.c.post("/api/me/delete", { data: { password: "blue tea at noon 7", confirm: true } })).ok() && count(b.id) === 0 && count(a.id) === 1, "closing an account removes its followers, and what its Telegram follows");
  ok(errors.length === 0, `no script errors ${errors.join(" | ")}`);
} catch (e) {
  console.error(e); failed++;
} finally {
  await browser.close(); db.close(); api.close();
}
console.log(failed ? `\n${failed} FAILED` : "\nAll follow checks passed");
process.exit(failed ? 1 : 0);
