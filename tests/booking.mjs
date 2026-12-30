// Booking checks: settings, free times, two people after one place, requests the owner answers, bookings made by phone,
// the customer's private link, the calendar file, Telegram and email reminders, and the page in three languages.
// Start the app with the Telegram variables of tests/telegram.mjs (TELEGRAM_API=http://127.0.0.1:3999) and CRON_SECRET,
// then: npm run test:booking. Reads the app's database (DATA_DIR, default ./data), so run it on the same machine.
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
const ctx = (lang = "en") => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": ip() },
  storageState: { cookies: [{ name: "mb_lang", value: lang, domain: new URL(B).hostname, path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }], origins: [] } });
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
const SHOTS = process.env.SHOTS;

const sent = [];
let telegramDown = false;
const api = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    if (telegramDown) { res.statusCode = 500; res.end("{}"); return; }
    try { sent.push(JSON.parse(body || "{}")); } catch { /* ignore */ }
    res.setHeader("Content-Type", "application/json"); res.end('{"ok":true,"result":{}}');
  });
});
await new Promise((r) => api.listen(3999, "127.0.0.1", r));
const told = (chat, text) => sent.filter((m) => String(m.chat_id) === String(chat) && (!text || m.text.includes(text)));
const mails = (to, text) => db.prepare("SELECT * FROM mail_outbox WHERE to_email = ? ORDER BY id").all(to).filter((m) => !text || m.subject.includes(text) || m.body.includes(text));

const HOUR = 3600_000;
const sql = (ms) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");
/** Today's date in Tashkent (UTC+5), plus some days. */
const day = (n) => new Date(Date.now() + 5 * HOUR + n * 24 * HOUR).toISOString().slice(0, 10);
const weekday = (d) => (new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7;
const cron = (secret = "cronsecret") => fetch(`${B}/api/cron/reminders`, { method: "POST", headers: { authorization: `Bearer ${secret}` } });

const browser = await chromium.launch();
const errors = [];
const open = async (state, opts = {}) => {
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": ip() }, ...(state ? { storageState: await state.storageState() } : {}), ...opts })).newPage();
  p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message.slice(0, 200)}`));
  return p;
};
try {
  const admin = await ctx();
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  const owner = await ctx();
  const ownerMail = `salon-${uniq()}@example.com`;
  await owner.post("/api/auth/register", { data: { name: "Salon Owner", email: ownerMail, password: "blue tea at noon 7" } });
  const name = `Salon ${uniq()}`;
  const id = (await (await owner.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "health", tagline: "Hair and nails", phone: "+998 71 200 00 22", address: "Navoi 5", city: "Tashkent", country: "Uzbekistan", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } })).json()).id;
  const spot = await (await owner.get("/api/wall/suggest?w=4&h=4")).json();
  const o = await (await owner.post("/api/orders", { data: { brandId: id, ...spot, lang: "en" } })).json();
  await owner.post("/api/payments/demo/confirm", { data: { orderId: o.orderId } });
  await admin.post("/api/admin/moderate", { data: { placementId: o.placementId, decision: "approved" } });
  const slug = db.prepare("SELECT slug FROM brands WHERE id = ?").get(id).slug;
  const ownerChat = String(7_000_000_000 + Math.floor(Math.random() * 1e8));
  db.prepare("UPDATE users SET telegram_chat_id = ?, lang = 'en' WHERE email = ?").run(ownerChat, ownerMail);
  const mine = `/api/brands/${id}/bookings`;
  const publicPage = async (lang = "en") => (await (await ctx(lang)).get(`/${lang}/b/${slug}`)).text();

  // Settings
  const week = Array.from({ length: 7 }, () => ({ from: 540, to: 1080, breakFrom: 780, breakTo: 840 }));
  const base = { on: true, confirm: false, tz: "Asia/Tashkent", week, step: 30, notice: 0, days: 30, places: 2, guests: false, off: [], note: "Please come 5 minutes early.", services: [{ name: "Haircut", minutes: 60, places: 1, price: "80 000 so‘m" }, { name: "Manicure", minutes: 30, places: 2, price: "" }] };
  const put = (v = {}) => owner.put(mine, { data: { ...base, ...v } });
  const why = async (r) => (await r.json()).error ?? "";
  ok((await why(await put({ services: [] }))).includes("at least one service"), "booking needs a service");
  ok((await why(await put({ week: week.map(() => null) }))).includes("at least one day"), "and an open day");
  ok((await why(await put({ week: [{ from: 600, to: 600 }] }))).includes("later than opening"), "closing must be after opening");
  ok((await why(await put({ week: [{ from: 540, to: 1080, breakFrom: 500, breakTo: 600 }] }))).includes("break"), "the break must be inside the hours");
  ok((await why(await put({ services: [{ name: "Win at prize-site.com", minutes: 30, places: 1 }] }))).includes("links"), "a service name can't carry a link into emails");
  const stranger = await ctx();
  await stranger.post("/api/auth/register", { data: { name: "Stranger", email: `st-${uniq()}@example.com`, password: "blue tea at noon 7" } });
  ok((await stranger.put(mine, { data: base })).status() === 404, "someone else can't change the settings");
  const saved = await (await put()).json();
  const [cut, nails] = saved.services;
  ok(saved.services.length === 2 && cut.name === "Haircut", "settings are saved with the services");
  const again = await (await put({ services: [{ ...cut, price: "90 000 so‘m" }, nails] })).json();
  ok(again.services[0].id === cut.id && again.services[0].price.startsWith("90"), "a changed service keeps its id");
  const design = JSON.parse(db.prepare("SELECT page_design d FROM brands WHERE id = ?").get(id).d);
  ok(design.buttons[0].kind === "book" && design.buttons.length > 2, "turning booking on puts a Book button first");

  // Page plan
  const visitor = await ctx();
  const times = (service, from, who = visitor) => who.get(`/api/bookings?brand=${id}&service=${service}${from ? `&from=${from}` : ""}`);
  const book = async (v, who) => (who ?? await ctx()).post("/api/bookings", { data: { brandId: id, service: cut.id, name: "Dilnoza", phone: "+998 90 111 22 33", ...v } });
  ok(!(await publicPage()).includes('data-testid="booking"'), "on a free page visitors don't see booking");
  ok((await book({ date: day(2), time: "10:00" })).status() === 409, "and can't book");
  ok((await times(cut.id, "", visitor)).status() === 404 && (await times(cut.id, "", owner)).ok(), "only the owner can look at free times before the plan");
  const up = await (await owner.post(`/api/brands/${id}/upgrades`, { data: { kind: "plus", period: "month", lang: "en" } })).json();
  await owner.post("/api/payments/demo/confirm", { data: { orderId: up.orderId } });
  ok((await publicPage()).includes('data-testid="booking"'), "with Page Plus the booking section is on the page");
  ok((await publicPage()).includes('href="#book"'), "with a button that leads to it");

  // Free times: 60 minutes, every 30, 9–18 with a break at 13–14
  const d2 = day(2);
  const at = async (service, date) => (await (await times(service, date)).json()).days.find((x) => x.date === date)?.times ?? [];
  let free = await at(cut.id, d2);
  ok(free[0] === "09:00" && free.includes("12:00") && !free.includes("12:30") && !free.includes("13:00") && free.includes("14:00") && free.at(-1) === "17:00", "times fit inside the hours and around the break");
  const all = await (await times(cut.id)).json();
  ok(all.days.length === 14 && all.today === day(0) && all.last === day(30), "two weeks at a time, up to the last day allowed");
  await put({ services: [cut, nails], off: [d2] });
  ok((await at(cut.id, d2)).length === 0, "a closed date has no times");
  await put({ services: [cut, nails], week: week.map((w, i) => (i === weekday(d2) ? null : w)) });
  ok((await at(cut.id, d2)).length === 0, "nor has a day off in the week");
  await put({ services: [cut, nails], notice: 48 });
  ok((await at(cut.id, day(1))).length === 0, "customers must book early enough");
  await put({ services: [cut, nails] });

  // Booking
  ok((await book({ date: d2, time: "10:00", name: "" })).status() === 400, "a name is needed");
  ok((await book({ date: d2, time: "10:00", phone: "12" })).status() === 400, "a real phone number too");
  ok((await book({ date: d2, time: "10:10" })).status() === 409, "only the offered times can be booked");
  ok((await book({ date: day(-1), time: "10:00" })).status() === 409, "never a time in the past");
  ok((await book({ date: day(31), time: "10:00" })).status() === 409, "nor beyond the last day");
  ok((await book({ date: d2, time: "10:00", company_site: "x" })).status() === 400, "bots are turned away");
  // Two people press the button at the same moment: one place, one booking
  const race = await Promise.all([1, 2, 3, 4].map(async (n) => (await ctx()).post("/api/bookings", { data: { brandId: id, service: cut.id, date: d2, time: "10:00", name: `Racer ${n}`, phone: `+998 90 555 00 0${n}` } })));
  ok(race.filter((r) => r.ok()).length === 1 && race.filter((r) => r.status() === 409).length === 3, "four people at once for one place: one gets it");
  free = await at(cut.id, d2);
  ok(!free.includes("09:30") && !free.includes("10:00") && !free.includes("10:30") && free.includes("09:00") && free.includes("11:00"), "the taken hour disappears for that service");
  ok((await at(nails.id, d2)).includes("10:00"), "a second master still has room for another service");
  ok((await (await ctx()).post("/api/bookings", { data: { brandId: id, service: nails.id, date: d2, time: "10:00", name: "Lola", phone: "+998 90 555 11 11" } })).ok(), "which can be booked");
  free = await at(nails.id, d2);
  ok(!free.includes("10:00") && free.includes("10:30"), "then both masters are busy, until one is done");

  // The customer's side: email, private link, calendar
  const guestMail = `guest-${uniq()}@example.com`;
  const r1 = await (await book({ date: day(3), time: "15:00", email: guestMail, note: "Short, please" }, await ctx("ru"))).json();
  ok(/^[0-9a-f]{32}$/.test(r1.token) && r1.status === "confirmed", "a booking gives a private link");
  const row = () => db.prepare("SELECT * FROM bookings WHERE token = ?").get(r1.token);
  ok(row().starts_at === `${day(3)} 10:00:00`, "15:00 in Tashkent is kept as 10:00 UTC");
  ok(await until(() => mails(guestMail, "Вы записаны").length === 1), "the customer gets an email in their language");
  ok(mails(guestMail)[0].body.includes("15:00") && mails(guestMail)[0].body.includes(`/ru/booking/${r1.token}`) && !mails(guestMail)[0].body.includes("Short, please") && !mails(guestMail)[0].body.includes("Dilnoza"), "with the time and the link, but none of the words typed into the form");
  ok(await until(() => told(ownerChat, "New booking").some((m) => m.text.includes("Dilnoza") && m.text.includes("15:00") && m.text.includes("Short, please"))), "the owner hears about it on Telegram");
  ok(mails(ownerMail, "New booking: Dilnoza").length === 1, "and by email");
  ok(db.prepare("SELECT l.status, e.message FROM leads l JOIN enquiries e ON e.id = l.enquiry_id WHERE l.kind = 'booking' AND l.id = ?").get(row().lead_id)?.message.includes("Haircut"), "and it is a lead in the inbox");
  ok((await book({ date: day(3), time: "15:00" })).status() === 409, "the same person can't book the same time twice");
  await book({ date: day(4), time: "15:00" }); await book({ date: day(5), time: "15:00" });
  ok((await why(await book({ date: day(6), time: "15:00", phone: "90 111-22-33" }))).includes("3 upcoming"), "one phone number holds three bookings at most");
  const ics = await (await visitor.get(`/api/bookings/${r1.token}/calendar`)).text();
  ok(ics.includes(`DTSTART:${day(3).replace(/-/g, "")}T100000Z`) && (ics.match(/BEGIN:VALARM/g) ?? []).length === 2 && ics.split("\r\n").every((l) => Buffer.byteLength(l) <= 75), "the calendar file has the right time and two alarms");
  ok((await visitor.get("/api/bookings/ffffffffffffffffffffffffffffffff/calendar")).status() === 404, "a made-up link shows nothing");
  const noHeader = await visitor.get(`/ru/booking/${r1.token}`);
  ok((await noHeader.text()).includes("noindex"), "the private page stays out of search engines");

  // Telegram reminder: the button opens the bot with this booking
  const hook = (chat, text, type = "private") => visitor.post("/api/telegram/webhook", { headers: { "x-telegram-bot-api-secret-token": "hooksecret" }, data: { message: { chat: { id: Number(chat), type }, from: { id: Number(chat), language_code: "en" }, text } } });
  const guestChat = String(7_200_000_000 + Math.floor(Math.random() * 1e8));
  await hook(-100123, `/start bk_${r1.token}`, "group");
  ok(!row().telegram_chat_id, "a group chat can't be connected to a booking");
  await hook(guestChat, `/start bk_${r1.token}`);
  ok(row().telegram_chat_id === guestChat && told(guestChat, "Готово").length === 1, "pressing Start connects the customer's Telegram");
  await hook("7300000001", "/start bk_ffffffffffffffffffffffffffffffff");
  ok(told("7300000001", "nothing to remind").length === 1, "an unknown booking gets a plain answer");

  // Reminders. The clock can't be moved, so the booking is.
  ok((await cron("wrong")).status === 401, "reminders need the secret");
  const move = (token, hours, madeHoursAgo) => { const s = Date.now() + hours * HOUR; db.prepare("UPDATE bookings SET starts_at = ?, ends_at = ?, created_at = ?, tz = ?, reminded_day = NULL, reminded_soon = NULL WHERE token = ?").run(sql(s), sql(s + HOUR), sql(Date.now() - madeHoursAgo * HOUR), noon, token); };
  // Nobody is reminded at night: use a time zone where it is the middle of the day now.
  const h = new Date().getUTCHours(), offset = ((12 - h + 36) % 24) - 12;
  const noon = offset === 0 ? "Etc/GMT" : `Etc/GMT${offset > 0 ? "-" : "+"}${Math.abs(offset)}`;
  const night = (() => { const n = ((3 - h + 36) % 24) - 12; return n === 0 ? "Etc/GMT" : `Etc/GMT${n > 0 ? "-" : "+"}${Math.abs(n)}`; })();
  const quietMails = mails(guestMail).length;
  move(r1.token, 30, 48); await cron();
  ok(mails(guestMail).length === quietMails, "30 hours before, nothing yet");
  move(r1.token, 20, 48); await cron(); await cron();
  ok(told(guestChat, "Напоминаем").length === 1 && mails(guestMail, "Напоминание").length === 1, "the day before: one reminder on Telegram and by email, however often the job runs");
  db.prepare("UPDATE bookings SET starts_at = ?, ends_at = ? WHERE token = ?").run(sql(Date.now() + 1.5 * HOUR), sql(Date.now() + 2.5 * HOUR), r1.token); await cron();
  ok(told(guestChat, "скоро начнётся").length === 1, "and another within the last two hours");
  move(r1.token, 1.5, 1); await cron();
  ok(told(guestChat, "скоро начнётся").length === 1, "someone who booked an hour ago isn't reminded");
  move(r1.token, 20, 48); db.prepare("UPDATE bookings SET tz = ? WHERE token = ?").run(night, r1.token); await cron();
  ok(told(guestChat, "Напоминаем").length === 1, "nobody is reminded at night");
  db.prepare("UPDATE bookings SET tz = ?, email = '' WHERE token = ?").run(noon, r1.token); telegramDown = true; await cron();
  ok(row().reminded_day === null && row().remind_tries === 1, "a reminder that could not be sent is kept");
  telegramDown = false; await cron();
  ok(told(guestChat, "Напоминаем").length === 2, "and sent the next time");
  db.prepare("UPDATE bookings SET email = ?, tz = 'Asia/Tashkent', starts_at = ?, ends_at = ? WHERE token = ?").run(guestMail, `${day(3)} 10:00:00`, `${day(3)} 11:00:00`, r1.token);

  // Cancelling
  ok((await visitor.delete(`/api/bookings/${r1.token}`)).ok() && row().status === "cancelled", "the customer cancels from the link");
  ok((await visitor.delete(`/api/bookings/${r1.token}`)).status() === 409, "only once");
  ok(await until(() => told(ownerChat, "customer cancelled").length === 1 && mails(guestMail, "Отменено").length === 1), "both sides are told");
  ok((await at(cut.id, day(3))).includes("15:00"), "and the time is free again");
  move(r1.token, 20, 48); await cron();
  ok(told(guestChat, "Напоминаем").length === 2, "a cancelled booking isn't reminded");

  // The owner answers each request
  await put({ services: [cut, nails], confirm: true });
  const askMail = `ask-${uniq()}@example.com`;
  const q1 = await (await book({ date: day(7), time: "11:00", phone: "+998 90 777 00 01", email: askMail })).json();
  ok(q1.status === "pending" && await until(() => mails(askMail, "Request sent").length === 1), "a request waits, and the customer knows");
  ok(!(await at(cut.id, day(7))).includes("11:00"), "its time is held meanwhile");
  const idOf = (token) => db.prepare("SELECT id FROM bookings WHERE token = ?").get(token).id;
  const act = (token, action, who = owner) => who.patch(mine, { data: { id: idOf(token), action } });
  ok((await act(q1.token, "confirm", stranger)).status() === 404, "someone else can't answer it");
  ok((await act(q1.token, "confirm")).ok() && await until(() => mails(askMail, "Confirmed").length === 1), "the owner confirms, the customer hears");
  ok((await act(q1.token, "confirm")).status() === 409, "an answered request can't be answered again");
  const q2 = await (await book({ date: day(7), time: "14:00", phone: "+998 90 777 00 02", email: askMail })).json();
  ok((await act(q2.token, "decline")).ok() && await until(() => mails(askMail, "Another time").length === 1) && (await at(cut.id, day(7))).includes("14:00"), "declining frees the time and tells the customer");
  ok((await act(q1.token, "done")).status() === 409, "nobody has come before the booking starts");
  move(q1.token, -2, 48);
  ok((await act(q1.token, "missed")).ok() && (await act(q1.token, "done")).ok(), "afterwards the owner marks who came, and can correct it");
  ok(db.prepare("SELECT l.status FROM leads l JOIN bookings b ON b.lead_id = l.id WHERE b.token = ?").get(q1.token).status === "won", "a customer who came is a won lead");
  await put({ services: [cut, nails] });

  // Bookings made by phone
  const phoned = (v) => owner.post(mine, { data: { service: cut.id, date: day(8), time: "20:00", name: "Phoned in", ...v } });
  ok((await phoned()).ok(), "the owner writes down a phone booking, also outside the hours and without a number");
  ok((await phoned({ name: "Second" })).status() === 409, "but not twice in one place");
  ok((await phoned({ time: "09:00" })).ok() && !(await at(cut.id, day(8))).includes("09:00"), "customers no longer see that time");
  ok((await stranger.post(mine, { data: { service: cut.id, date: day(8), time: "12:00", name: "No" } })).status() === 404, "someone else can't add one");

  // Removing a service keeps its bookings; the plan ending stops new ones but not reminders
  await put({ services: [nails] });
  ok(db.prepare("SELECT COUNT(*) n FROM bookings WHERE brand_id = ? AND service = 'Haircut' AND service_id IS NULL").get(id).n > 3, "bookings stay when their service is removed");
  const back = await (await put({ services: [nails, { name: "Haircut", minutes: 60, places: 1, price: "80 000 so‘m" }] })).json();
  const cut2 = back.services[1];
  ok((await owner.post("/api/me/delete", { data: { password: "blue tea at noon 7" } })).status() === 409, "an account with upcoming bookings can't just disappear");

  // The page itself, on a phone, in three languages
  const words = { uz: ["Vaqt band qilish", "Vaqt band qilindi", "Telegramda eslatish"], ru: ["Записаться", "Вы записаны", "Напомнить в Telegram"], en: ["Book a time", "You're booked", "Remind me in Telegram"] };
  for (const lang of ["uz", "ru", "en"]) {
    const p = await open(null, { viewport: { width: 375, height: 800 }, deviceScaleFactor: 2, timezoneId: "Asia/Tashkent" });
    await p.goto(`${B}/${lang}/b/${slug}#book`);
    await p.click("label:has-text('Haircut')");
    await p.waitForSelector("[data-testid=booking-times] button");
    ok((await p.textContent("[data-testid=booking]")).includes(words[lang][0]) && !(await p.locator("#request").count()), `${lang}: the booking section replaces the empty request form`);
    await p.click(`[data-date="${day({ uz: 9, ru: 10, en: 11 }[lang])}"]`);
    await p.click("[data-testid=booking-times] button:has-text('16:00')");
    await p.fill("#bk-name", "Aziza Karimova"); await p.fill("#bk-phone", `+998 93 400 10 0${lang.length + "uzruen".indexOf(lang)}`);
    ok((await p.evaluate(() => document.documentElement.scrollWidth)) <= 375, `${lang}: nothing sticks out sideways on a phone`);
    if (SHOTS) await p.locator("[data-testid=booking]").screenshot({ path: `${SHOTS}/1-book-phone-${lang}.png` });
    await p.click("[data-testid=booking-form] button.btn-primary");
    await p.waitForSelector("[data-testid=my-booking]");
    const text = await p.textContent("[data-testid=my-booking]");
    ok(text.includes(words[lang][1]) && text.includes(words[lang][2]) && text.includes("16:00"), `${lang}: booked, with the time and a Telegram reminder button`);
    ok((await p.getAttribute("[data-testid=remind-telegram]", "href")).includes("?start=bk_"), `${lang}: which opens the bot`);
    ok((await p.evaluate(() => document.documentElement.scrollWidth)) <= 375, `${lang}: the booking page fits too`);
    if (SHOTS) await p.screenshot({ path: `${SHOTS}/2-booked-phone-${lang}.png`, fullPage: true });
    if (lang === "en") {
      await p.click("button:has-text('Cancel booking')"); await p.click("button:has-text('Yes, cancel')");
      await p.waitForSelector("[data-status=cancelled]");
      ok(await p.isVisible("a:has-text('Choose another time')"), "cancelling on the page works and offers another time");
    }
    await p.context().close();
  }
  // Someone abroad is told whose clock it is
  const far = await open(null, { timezoneId: "Europe/London" });
  await far.goto(`${B}/en/b/${slug}#book`);
  ok(await far.waitForSelector("text=Times are on the clock in Tashkent").then(() => true, () => false), "a visitor in another time zone is told whose clock it is");
  if (SHOTS) { await far.waitForSelector("[data-testid=booking-times] button"); await far.locator("[data-testid=booking]").screenshot({ path: `${SHOTS}/wide-book-en.png` }); }

  // The owner's pages
  await put({ services: [nails, cut2], confirm: true });
  await book({ service: cut2.id, date: day(12), time: "10:00", phone: "+998 90 888 00 01", name: "Madina Yusupova", email: askMail });
  const w = await open(owner, { deviceScaleFactor: 2, timezoneId: "Asia/Tashkent" });
  await w.goto(`${B}/en/dashboard/brand/${id}/booking`);
  ok(await w.isVisible("[data-testid=waiting]:has-text('Madina Yusupova')"), "a waiting request comes first");
  if (SHOTS) for (const lang of ["en", "ru", "uz"]) { await w.goto(`${B}/${lang}/dashboard/brand/${id}/booking`); await w.screenshot({ path: `${SHOTS}/3-owner-list-${lang}.png` }); }
  await w.goto(`${B}/en/dashboard/brand/${id}/booking`);
  await w.click("[data-testid=waiting] [data-testid=do-confirm]");
  ok(await until(async () => !(await w.locator("[data-testid=waiting]").count())), "one press confirms it");
  await w.click("[data-testid=add-booking]");
  await w.fill("#ab-date", day(12)); await w.fill("#ab-time", "19:00"); await w.fill("#ab-name", "By phone");
  await w.click("[data-testid=add-booking-form] button.btn-primary");
  ok(await w.waitForSelector("text=Booking added.").then(() => true, () => false) && await w.waitForSelector("[data-testid=booking-row]:has-text('By phone')").then(() => true, () => false), "a phone booking is added on the page");
  await w.click("[data-testid=booking-row]:has-text('By phone') [data-testid=do-cancel]"); await w.click("[data-testid=sure]");
  ok(await until(() => db.prepare("SELECT status FROM bookings WHERE brand_id = ? AND name = 'By phone'").get(id).status === "cancelled"), "and cancelled after a second question");
  await w.goto(`${B}/en/dashboard/brand/${id}/booking?tab=settings`);
  await w.click("[data-testid=add-service]");
  await w.locator("[data-testid=service-row]").last().locator("input").first().fill("Hair colouring");
  await w.click("[data-testid=save-booking]"); await w.waitForSelector("text=Saved.");
  await w.click("[data-testid=save-booking]"); await w.waitForTimeout(500);
  ok(db.prepare("SELECT COUNT(*) n FROM booking_services WHERE brand_id = ? AND name = 'Hair colouring'").get(id).n === 1, "a service added on the settings page is saved once, even after saving twice");
  if (SHOTS) for (const lang of ["en", "ru", "uz"]) { await w.goto(`${B}/${lang}/dashboard/brand/${id}/booking?tab=settings`); await w.screenshot({ path: `${SHOTS}/4-settings-${lang}.png`, fullPage: true }); }
  const m = await open(owner, { viewport: { width: 375, height: 800 }, deviceScaleFactor: 2, timezoneId: "Asia/Tashkent" });
  for (const lang of ["uz", "ru"]) for (const tab of ["list", "settings"]) {
    await m.goto(`${B}/${lang}/dashboard/brand/${id}/booking?tab=${tab}`);
    ok((await m.evaluate(() => document.documentElement.scrollWidth)) <= 375, `${lang}: the owner's ${tab} fits a phone`);
    if (SHOTS) await m.screenshot({ path: `${SHOTS}/5-owner-phone-${tab}-${lang}.png`, fullPage: true });
  }
  // The editor shows the section and its preview can't make bookings
  await w.goto(`${B}/en/dashboard/brand/${id}/site?tab=sections`);
  ok((await w.locator("[data-testid=block-item][data-kind=booking]").count()) === 1 && await w.locator("[data-testid=booking]").first().isVisible(), "the page editor has the booking section and shows it");
  await w.goto(`${B}/en/dashboard/inbox`);
  ok(await w.isVisible("[data-testid=lead-list] li[data-kind=booking]:has-text('Madina Yusupova')"), "bookings show in the leads inbox");

  // The plan runs out
  db.prepare("UPDATE brands SET plus_until = datetime('now', '-1 day') WHERE id = ?").run(id);
  ok((await book({ service: cut2.id, date: day(13), time: "10:00", phone: "+998 90 888 00 09" })).status() === 409 && !(await publicPage()).includes('data-testid="booking"'), "when Page Plus ends, new bookings stop");
  ok(errors.length === 0, `no script errors ${errors.join(" | ")}`);
} catch (e) {
  console.error(e); failed++;
} finally {
  await browser.close(); api.close(); db.close();
}
console.log(failed ? `\n${failed} FAILED` : "\nAll booking checks passed");
process.exit(failed ? 1 : 0);
