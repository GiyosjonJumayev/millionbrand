// Telegram checks: "Continue with Telegram" through the bot, the Mini App, accounts made through Telegram, and
// the bot's replies. Start the app with TELEGRAM_BOT_TOKEN=123:testtoken TELEGRAM_BOT_NAME=MillionBrandsTestBot
// TELEGRAM_WEBHOOK_SECRET=hooksecret TELEGRAM_API=http://127.0.0.1:3999, then: npm run test:telegram
// This script plays Telegram's API on port 3999 and records what the bot sends.
import crypto from "node:crypto";
import http from "node:http";
import path from "node:path";
import Database from "better-sqlite3";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? "123:testtoken";
const SECRET = process.env.TELEGRAM_WEBHOOK_SECRET ?? "hooksecret";
const db = new Database(path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db"));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const fakeIp = () => ({ "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}` });
const ctx = () => request.newContext({ baseURL: B, extraHTTPHeaders: fakeIp() });
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const tgId = () => String(5_000_000_000 + Math.floor(Math.random() * 1e9));

// Telegram's API, played locally.
const sent = [];
const api = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    try { sent.push({ path: req.url, ...JSON.parse(body || "{}") }); } catch { /* ignore */ }
    res.setHeader("Content-Type", "application/json");
    res.end(JSON.stringify({ ok: true, result: {} }));
  });
});
await new Promise((r) => api.listen(3999, "127.0.0.1", r));
const lastTo = (chat) => [...sent].reverse().find((m) => String(m.chat_id) === String(chat));

const hook = (c, message) => c.post("/api/telegram/webhook", { data: { update_id: 1, message }, headers: { "x-telegram-bot-api-secret-token": SECRET } });
const start = (c, id, text, extra = {}) => hook(c, { message_id: 1, text, chat: { id: Number(id), type: "private" }, from: { id: Number(id), first_name: "Dilnoza", username: "dilnoza_t", language_code: "uz", ...extra } });

function initData(user, { age = 0, startParam = "", tamper = false } = {}) {
  const p = new URLSearchParams({ auth_date: String(Math.floor(Date.now() / 1000) - age), query_id: "AAE1", user: JSON.stringify(user) });
  if (startParam) p.set("start_param", startParam);
  const check = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(TOKEN).digest();
  let hash = crypto.createHmac("sha256", secret).update(check).digest("hex");
  if (tamper) hash = hash.replace(/^./, (c) => (c === "a" ? "b" : "a"));
  p.set("hash", hash);
  return p.toString();
}

const browser = await chromium.launch();
try {
  const bot = await ctx();

  // The bot's plain /start
  const w = tgId();
  ok((await start(bot, w, "/start")).ok(), "bot answers /start");
  ok(/Million Brands/.test(lastTo(w)?.text ?? "") && /bot123:testtoken\/sendMessage/.test(lastTo(w)?.path ?? ""), "bot sends a welcome through the Telegram API");
  ok((await bot.post("/api/telegram/webhook", { data: { message: { text: "/start", chat: { id: 1 } } } })).status() === 403, "webhook still needs the secret");

  // Sign in through the bot, in the browser: a new account
  const page = await (await browser.newContext()).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("popup", (p) => p.close().catch(() => {}));
  await page.goto(`${B}/en/login`);
  ok(await page.isVisible("text=Continue with Telegram"), "login page offers Continue with Telegram");
  const [startRes] = await Promise.all([page.waitForResponse((r) => r.url().endsWith("/api/auth/telegram/start")), page.click("[data-testid=tg-signin]")]);
  const s = await startRes.json();
  ok(/^https:\/\/t\.me\/MillionBrandsTestBot\?start=login_[a-f0-9]{32}$/.test(s.url), "the button opens the bot with a one-time sign-in link");
  ok(await page.isVisible("text=Waiting for Telegram"), "the page waits for Telegram");
  const token = s.url.split("login_")[1];
  const other = await ctx();
  ok((await other.post("/api/auth/telegram/poll", { data: { token } })).status() === 410, "another browser can't use the sign-in link");
  const group = await hook(bot, { message_id: 2, text: `/start login_${token}`, chat: { id: -100123, type: "group" }, from: { id: 42, first_name: "X" } });
  const sha = (x) => crypto.createHash("sha256").update(x).digest("hex");
  ok(group.ok() && !db.prepare("SELECT approved_at FROM telegram_logins WHERE token_hash = ?").get(sha(token)).approved_at, "a sign-in link sent in a group does nothing");
  const id1 = tgId();
  await start(bot, id1, `/start login_${token}`);
  await page.waitForURL(/\/en\/dashboard/, { timeout: 10000 }).catch(() => {});
  ok(/\/en\/dashboard/.test(page.url()), "pressing Start in the bot signs the browser in");
  ok(await page.isVisible("text=Signed in with Telegram as Dilnoza"), "the dashboard greets the Telegram account");
  const u1 = db.prepare("SELECT * FROM users WHERE telegram_id = ?").get(id1);
  ok(u1 && u1.email === `tg${id1}@telegram.invalid` && u1.telegram_chat_id === id1 && u1.telegram_username === "dilnoza_t" && u1.lang === "uz", "a new account is made with the Telegram name, language and alerts on");
  ok(/Xush kelibsiz, Dilnoza/.test(lastTo(id1)?.text ?? ""), "the bot confirms in the person's language (Uzbek)");
  await start(bot, id1, `/start login_${token}`);
  ok(/eskirgan/.test(lastTo(id1)?.text ?? ""), "a used sign-in link can't be used again");
  ok(db.prepare("SELECT COUNT(*) n FROM mail_outbox WHERE to_email LIKE '%@telegram.invalid'").get().n === 0, "no email goes to the placeholder address");

  // API flow: pending, then signed in once
  const c2 = await ctx();
  const s2 = await (await c2.post("/api/auth/telegram/start", { data: {} })).json();
  const t2 = s2.url.split("login_")[1];
  ok((await (await c2.post("/api/auth/telegram/poll", { data: { token: t2 } })).json()).pending === true, "before Start, the sign-in is pending");
  const id2 = tgId();
  await start(bot, id2, `/start login_${t2}`, { first_name: "Ivan", language_code: "ru", username: undefined });
  ok((await (await c2.post("/api/auth/telegram/poll", { data: { token: t2 } })).json()).ok === true, "after Start, the browser is signed in");
  ok((await c2.post("/api/auth/telegram/poll", { data: { token: t2 } })).status() === 410, "the sign-in works only once");
  ok(/Добро пожаловать, Ivan/.test(lastTo(id2)?.text ?? ""), "the bot confirms in Russian");
  ok((await c2.get("/api/account/sessions")).ok(), "the session works");

  // A sales agent's or inviter's code survives sign-up through Telegram, but can't be pinned on an older account
  const typo = await ctx();
  const inviter = db.prepare("SELECT id FROM users WHERE telegram_id = ?").get(id2).id;
  const ref = `TG${id2.slice(-6)}`;
  db.prepare("UPDATE users SET ref_code = ? WHERE id = ?").run(ref, inviter);
  ok((await typo.post("/api/auth/telegram/start", { data: { code: "NOSUCH1" } })).status() === 400, "a mistyped code is caught before Telegram opens");
  const viaTg = async (tid) => {
    const c = await ctx(), tok = (await (await c.post("/api/auth/telegram/start", { data: { code: ref } })).json()).url.split("login_")[1];
    await start(bot, tid, `/start login_${tok}`);
    await c.post("/api/auth/telegram/poll", { data: { token: tok, ref } });
    return db.prepare("SELECT referred_by FROM users WHERE telegram_id = ?").get(tid).referred_by;
  };
  ok((await viaTg(tgId())) === inviter, "a new Telegram account keeps the code it came with");
  db.prepare("UPDATE users SET created_at = datetime('now', '-1 day') WHERE telegram_id = ?").run(id1);
  ok((await viaTg(id1)) === null, "an older account doesn't pick up a code by signing in");

  // An existing account whose alerts already go to this chat signs in to that account
  const c3 = await ctx();
  const email3 = `tgowner-${uniq()}@example.com`;
  await c3.post("/api/auth/register", { data: { name: "Owner Three", email: email3, password: "blue tea at noon 7" } });
  const id3 = tgId();
  db.prepare("UPDATE users SET telegram_chat_id = ? WHERE email = ?").run(id3, email3);
  const c3b = await ctx();
  const t3 = (await (await c3b.post("/api/auth/telegram/start", { data: {} })).json()).url.split("login_")[1];
  await start(bot, id3, `/start login_${t3}`, { language_code: "en" });
  await c3b.post("/api/auth/telegram/poll", { data: { token: t3 } });
  const owner = db.prepare("SELECT id, telegram_id FROM users WHERE email = ?").get(email3);
  ok(owner.telegram_id === id3 && db.prepare("SELECT COUNT(*) n FROM users WHERE telegram_id = ?").get(id3).n === 1, "an owner with Telegram alerts signs in to their own account");
  ok(/signed in/.test(lastTo(id3)?.text ?? ""), "the bot confirms in English");

  // Admin and two-step accounts must use the password
  const idA = tgId();
  db.prepare("UPDATE users SET telegram_chat_id = ? WHERE email = 'admin@millionbrands.test'").run(idA);
  const cA = await ctx();
  const tA = (await (await cA.post("/api/auth/telegram/start", { data: {} })).json()).url.split("login_")[1];
  await start(bot, idA, `/start login_${tA}`, { language_code: "en" });
  ok((await (await cA.post("/api/auth/telegram/poll", { data: { token: tA } })).json()).pending === true && /password/.test(lastTo(idA)?.text ?? ""), "admin accounts can't sign in with Telegram");
  db.prepare("UPDATE users SET telegram_chat_id = NULL, telegram_id = NULL WHERE email = 'admin@millionbrands.test'").run();

  // Telegram-only account adds an email and a password
  const sec = await (await browser.newContext({ storageState: await c2.storageState() })).newPage();
  sec.on("pageerror", (e) => errors.push(e.message));
  await sec.goto(`${B}/en/dashboard/security`);
  ok(await sec.isVisible("h2:has-text('Add an email and password')") && !(await sec.isVisible("#pw-current")), "security page asks a Telegram account for an email and password");
  ok(await sec.isVisible("[data-testid=tg-linked]"), "security page shows the linked Telegram");
  ok((await sec.locator("text=Two-step sign-in").count()) === 0, "two-step sign-in waits until there is a password");
  const taken = await c2.post("/api/account/password", { data: { email: "demo@millionbrands.test", password: "green kites over hills 4" }, headers: { cookie: `${(await c2.storageState()).cookies.map((k) => `${k.name}=${k.value}`).join("; ")}; mb_lang=en` } });
  ok(taken.status() === 400 && /already exists/.test((await taken.json()).error), "the email can't belong to another account");
  const email2 = `ivan-${uniq()}@example.com`;
  await sec.fill("#pw-email", email2);
  await sec.fill("#pw-new", "green kites over hills 4");
  await sec.click("button:has-text('Save email and password')");
  await sec.waitForSelector("text=You can now also sign in", { timeout: 8000 }).catch(() => {});
  const u2 = db.prepare("SELECT email FROM users WHERE telegram_id = ?").get(id2);
  ok(u2.email === email2, "the Telegram account now has the email");
  const c2c = await ctx();
  ok((await c2c.post("/api/auth/login", { data: { email: email2, password: "green kites over hills 4" } })).ok(), "and can sign in with email and password");

  // Mini App
  const silk = "silk-road-coffee";
  const idM = tgId();
  const m1 = await (await ctx()).post("/api/auth/telegram/webapp", { data: { initData: initData({ id: Number(idM), first_name: "Aziz", language_code: "uz" }, { startParam: `b_${silk}` }) } });
  const mj = await m1.json();
  ok(m1.ok() && mj.created === true && mj.open === `/b/${silk}`, "Mini App launch data signs in and can open a brand");
  ok((await (await ctx()).post("/api/auth/telegram/webapp", { data: { initData: initData({ id: Number(idM) }, { tamper: true }) } })).status() === 401, "tampered launch data is refused");
  ok((await (await ctx()).post("/api/auth/telegram/webapp", { data: { initData: initData({ id: Number(idM) }, { age: 2 * 86400 }) } })).status() === 401, "launch data older than a day is refused");
  ok((await (await ctx()).post("/api/auth/telegram/webapp", { data: { initData: "user=%7B%7D&hash=00" } })).status() === 401, "launch data without a valid signature is refused");
  const app = await (await browser.newContext()).newPage();
  app.on("pageerror", (e) => errors.push(e.message));
  await app.goto(`${B}/uz/tg#tgWebAppData=${encodeURIComponent(initData({ id: Number(tgId()), first_name: "Malika", language_code: "uz" }, { startParam: `b_${silk}` }))}&tgWebAppVersion=7.0`);
  await app.waitForURL(/\/uz\/b\/silk-road-coffee/, { timeout: 10000 }).catch(() => {});
  ok(/\/uz\/b\/silk-road-coffee/.test(app.url()), "the Mini App page signs in and opens the brand");
  await app.goto(`${B}/uz/dashboard`);
  ok(await app.isVisible("text=Malika"), "the Mini App session works on the site");
  const none = await (await browser.newContext()).newPage();
  await none.goto(`${B}/en/tg`);
  await none.waitForSelector("text=Open the bot", { timeout: 5000 }).catch(() => {});
  ok(await none.isVisible("text=Open the bot"), "the Mini App page without launch data points to the bot");
  const csp = (await (await ctx()).get("/uz/tg")).headers()["content-security-policy"] ?? "";
  const homeCsp = (await (await ctx()).get("/uz")).headers()["content-security-policy"] ?? "";
  ok(/frame-ancestors 'self' https:\/\/web\.telegram\.org/.test(csp) && /frame-ancestors 'none'/.test(homeCsp), "only the Mini App page may be framed, and only by Telegram Web");

  // Translations
  const tr = await (await browser.newContext()).newPage();
  await tr.goto(`${B}/ru/login`);
  ok(await tr.isVisible("text=Продолжить с Telegram"), "the button is translated (Russian)");
  await tr.goto(`${B}/uz/register`);
  ok(await tr.isVisible("text=Telegram orqali davom etish"), "the button is translated (Uzbek), also on sign-up");

  ok(errors.length === 0, `no errors in the browser${errors.length ? ": " + errors.join("; ") : ""}`);
} finally {
  await browser.close();
  api.close();
}
console.log(failed ? `\n${failed} Telegram checks failed` : "\nAll Telegram checks passed");
process.exit(failed ? 1 : 0);
