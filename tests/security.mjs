// Account security checks: security headers, cross-site lock, password rules, change password,
// sessions list and sign-out, new sign-in alerts, and the account security page in three languages.
// Start the app first (npm run build && npm start), then: npm run test:security
// Reads emails from the app's database (DATA_DIR, default ./data), so run it on the same machine.
import crypto from "node:crypto";
import path from "node:path";
import Database from "better-sqlite3";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const dbFile = path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db");
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const ip = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
const ctx = (addr = ip(), ua = "Mozilla/5.0 (Windows NT 10.0) Chrome/130.0 Safari/537.36") =>
  request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": addr, "user-agent": ua } });
const signedIn = async (c) => (await c.get("/en/dashboard", { maxRedirects: 0 })).status() === 200;
const GOOD = "green lamp by the river";
const lastMail = (db, email) => db.prepare("SELECT subject, body FROM mail_outbox WHERE to_email = ? ORDER BY id DESC LIMIT 1").get(email);

const browser = await chromium.launch();
try {
  // Headers
  const anon = await ctx();
  for (const p of ["/en", "/api/wall"]) {
    const h = (await anon.get(p)).headers();
    ok(/frame-ancestors 'none'/.test(h["content-security-policy"] ?? "") && /object-src 'none'/.test(h["content-security-policy"] ?? ""), `${p}: Content-Security-Policy is sent`);
    ok(h["x-content-type-options"] === "nosniff" && h["x-frame-options"] === "DENY", `${p}: nosniff and no framing`);
    ok(!!h["referrer-policy"] && !!h["permissions-policy"], `${p}: referrer and permissions policies`);
    ok(!h["x-powered-by"], `${p}: no X-Powered-By`);
  }

  // Cross-site lock
  const evil = await anon.post("/api/auth/login", { data: { email: "demo@millionbrands.test", password: "demo1234" }, headers: { origin: "https://evil.example" } });
  ok(evil.status() === 403, "a sign-in posted from another website is refused");
  const same = await anon.post("/api/auth/login", { data: { email: "nobody@example.com", password: "x" }, headers: { origin: B } });
  ok(same.status() !== 403, "the same request from this site is allowed");

  // Password rules
  const reg = async (password, email = `sec-${uniq()}@example.com`, name = "Sec Tester") =>
    (await ctx()).post("/api/auth/register", { data: { name, email, password }, headers: { cookie: "mb_lang=en" } });
  for (const [pw, why] of [["password123", "a common password"], ["aaaaaaaaaa", "one repeated character"], ["12345678", "a number run"], ["short", "a short password"], ["x".repeat(201), "a very long password"]]) {
    ok((await reg(pw)).status() === 400, `${why} is refused`);
  }
  const mailLocal = `river${uniq()}`;
  ok((await reg(`${mailLocal}99`, `${mailLocal}@example.com`)).status() === 400, "a password containing the email is refused");
  const weakMsg = await (await reg("qwertyuiop")).json();
  ok(/guess/.test(weakMsg.error ?? ""), "the refusal explains why");
  const ruWeak = await (await ctx()).post("/api/auth/register", { data: { name: "Sec Tester", email: `ru-${uniq()}@example.com`, password: "password123" }, headers: { cookie: "mb_lang=ru" } });
  ok(/угадать/.test((await ruWeak.json()).error ?? ""), "the refusal is translated (Russian)");

  // Account, sessions, alerts
  const db = new Database(dbFile, { readonly: true });
  const email = `sec-${uniq()}@example.com`;
  const home = await ctx("10.9.9.9");
  ok((await home.post("/api/auth/register", { data: { name: "Account Owner", email, password: GOOD } })).ok(), "a strong password is accepted");
  ok(await signedIn(home), "new account is signed in");
  const phone = await ctx("10.9.9.9", "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/605.1");
  await phone.post("/api/auth/login", { data: { email, password: GOOD } });
  ok(!/New sign-in/.test(lastMail(db, email)?.subject ?? ""), "no alert for a sign-in from a known address");
  const away = await ctx("10.77.77.77", "Mozilla/5.0 (Linux; Android 14) Firefox/131.0");
  await away.post("/api/auth/login", { data: { email, password: GOOD } });
  const alert = lastMail(db, email);
  ok(/sign-in|kirish|вход/i.test(alert?.subject ?? "") && /10\.77\.77\.77/.test(alert?.body ?? "") && /Firefox · Android/.test(alert?.body ?? ""), "a sign-in from a new address emails the owner with device and address");
  ok(/\/dashboard\/security/.test(alert?.body ?? ""), "the alert links to the security page");

  const list = await (await home.get("/api/account/sessions")).json();
  ok(list.sessions?.length === 3, "the sessions list shows all three devices");
  ok(list.sessions?.filter((s) => s.current).length === 1, "exactly one is marked as this device");
  ok(list.sessions?.every((s) => /^[0-9a-f]{16}$/.test(s.id)), "sessions are listed by a short id, not the token");
  const phoneId = list.sessions.find((s) => /iOS/.test(s.device))?.id;
  ok((await home.delete("/api/account/sessions", { data: { id: phoneId } })).ok(), "one device can be signed out");
  ok(!(await signedIn(phone)), "that device is signed out");
  ok(await signedIn(away), "other devices stay signed in");
  const stranger = await ctx();
  await stranger.post("/api/auth/register", { data: { name: "Stranger", email: `str-${uniq()}@example.com`, password: GOOD } });
  const awayId = list.sessions.find((s) => /Firefox/.test(s.device))?.id;
  ok((await stranger.delete("/api/account/sessions", { data: { id: awayId } })).status() === 404, "nobody can sign out someone else's device");
  ok(await signedIn(away), "the owner's device is still signed in");
  ok((await home.delete("/api/account/sessions", { data: { others: true } })).ok(), "sign out everywhere else");
  ok(!(await signedIn(away)) && (await signedIn(home)), "only this device stays signed in");

  // Change password
  ok((await home.post("/api/account/password", { data: { current: "wrong one here", password: "a brand new phrase" } })).status() === 400, "change password needs the current one");
  ok((await home.post("/api/account/password", { data: { current: GOOD, password: "password123" } })).status() === 400, "the new password follows the rules");
  ok((await home.post("/api/account/password", { data: { current: GOOD, password: GOOD } })).status() === 400, "the new password must differ");
  const again = await ctx("10.9.9.9");
  await again.post("/api/auth/login", { data: { email, password: GOOD } });
  ok((await home.post("/api/account/password", { data: { current: GOOD, password: "a brand new phrase" } })).ok(), "password changes");
  ok(await signedIn(home), "this device stays signed in after the change");
  ok(!(await signedIn(again)), "other devices are signed out after the change");
  ok(/password was changed|parolingiz o['‘]zgartirildi|Пароль .* изменён/.test(lastMail(db, email)?.subject ?? ""), "the owner gets a password-changed email");
  ok((await (await ctx()).post("/api/auth/login", { data: { email, password: GOOD } })).status() >= 400, "the old password no longer works");
  ok((await (await ctx("10.9.9.9")).post("/api/auth/login", { data: { email, password: "a brand new phrase" } })).ok(), "the new password works");
  ok((await anon.get("/api/account/sessions")).status() === 401, "the sessions list needs sign-in");
  db.close();

  // Page in three languages
  const state = await home.storageState();
  for (const [lang, title] of [["en", "Account security"], ["ru", "Безопасность аккаунта"], ["uz", "Hisob xavfsizligi"]]) {
    const bc = await browser.newContext({ storageState: state, extraHTTPHeaders: { "x-forwarded-for": "10.9.9.9" } });
    const p = await bc.newPage();
    await p.goto(`${B}/${lang}/dashboard/security`);
    ok(await p.isVisible(`h1:has-text("${title}")`), `/${lang}/dashboard/security shows its title`);
    ok(await p.isVisible("[data-testid=sessions] li"), `/${lang}: sessions are listed`);
    await bc.close();
  }
  const bc = await browser.newContext({ storageState: state, extraHTTPHeaders: { "x-forwarded-for": "10.9.9.9" } });
  const p = await bc.newPage();
  await p.goto(`${B}/en/dashboard`);
  ok(await p.isVisible(`a[href="/en/dashboard/security"]`), "the dashboard links to the security page");
  await p.goto(`${B}/en/dashboard/security`); await p.waitForLoadState("networkidle");
  await p.fill("#pw-current", "a brand new phrase"); await p.fill("#pw-new", "qwertyuiop"); await p.click("form button.btn-primary");
  await p.waitForSelector("form [role=alert]", { timeout: 5000 }).catch(() => {});
  ok(await p.isVisible("text=too easy to guess"), "the page shows why a weak password is refused");
  const anonPage = await (await browser.newContext()).newPage();
  await anonPage.goto(`${B}/en/dashboard/security`);
  ok(/\/en\/login/.test(anonPage.url()), "the page sends signed-out visitors to sign in");
} catch (e) {
  console.error(e);
  failed++;
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll security checks passed");
process.exit(failed ? 1 : 0);
