// Trust and safety checks: bot trap, rate limits, password reset, verification,
// account suspension, audit history and two-step sign-in for admins.
// Start the app first (npm run build && npm start), then: npm run test:trust
// Reads emails from the app's database (DATA_DIR, default ./data), so run it on the same machine.
import crypto from "node:crypto";
import { wallLive } from "./wall-helper.mjs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import Database from "better-sqlite3";
import { chromium, request } from "playwright";

// Each test visitor gets its own network address, so rate limits apply per visitor and runs can repeat.
const fakeIp = () => ({ "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}` });
const B = process.env.BASE_URL ?? "http://localhost:3000";
const ADMIN = { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" };
const dbFile = path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db");
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const ctx = () => request.newContext({ baseURL: B, extraHTTPHeaders: fakeIp() });
const signedIn = async (c) => (await c.get("/en/dashboard", { maxRedirects: 0 })).status() === 200;
async function register(c, name = "Tester") {
  const email = `trust-${uniq()}@example.com`;
  await c.post("/api/auth/register", { data: { name, email, password: "blue tea at noon 7" } });
  return email;
}

// TOTP, same as src/lib/totp.ts
const ALPHA = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
function totp(secret, offset = 0) {
  let bits = "";
  for (const ch of secret) bits += ALPHA.indexOf(ch).toString(2).padStart(5, "0");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000) + offset));
  const h = crypto.createHmac("sha1", key).update(msg).digest();
  const o = h[h.length - 1] & 0xf;
  return String((h.readUInt32BE(o) & 0x7fffffff) % 1e6).padStart(6, "0");
}

const browser = await chromium.launch();
try {
  // Bot trap
  const bot = await ctx();
  const r1 = await bot.post("/api/auth/register", { data: { name: "Bot", email: `bot-${uniq()}@example.com`, password: "blue tea at noon 7", company_site: "http://spam.example" } });
  ok(r1.status() === 400, "a sign-up that fills the hidden field is turned away");

  // Rate limit on the contact form
  const brandId = (await wallLive(bot)).find((x) => x.slug === "silk-road-coffee").brandId;
  const codes = [];
  for (let i = 0; i < 8; i++) codes.push((await bot.post("/api/enquiries", { data: { brandId, name: "Visitor", email: "v@example.com", message: "Hello there, is this open?" } })).status());
  ok(codes.includes(429), `contact form slows down after 5 messages in 10 minutes (${codes.join(",")})`);

  // Login lock after 5 wrong passwords
  const lk = await ctx();
  const lockEmail = await register(lk);
  for (let i = 0; i < 5; i++) await bot.post("/api/auth/login", { data: { email: lockEmail, password: "wrong-password" } });
  const locked = await bot.post("/api/auth/login", { data: { email: lockEmail, password: "blue tea at noon 7" } });
  ok(locked.status() === 429, "5 wrong passwords lock the address for 15 minutes, even for the right password");

  // Password reset
  const db = new Database(dbFile, { readonly: true });
  const u = await ctx();
  const email = await register(u, "Reset Me");
  ok(await signedIn(u), "new account is signed in");
  ok((await bot.post("/api/auth/forgot", { data: { email: `nobody-${uniq()}@example.com` } })).status() === 200, "reset answers the same for an unknown address");
  ok((await bot.post("/api/auth/forgot", { data: { email, lang: "ru" } })).status() === 200, "reset link requested");
  const mail = db.prepare("SELECT subject, body FROM mail_outbox WHERE to_email = ? ORDER BY id DESC LIMIT 1").get(email);
  ok(mail && /Million Brands/.test(mail.subject) && /\/ru\/reset\?token=/.test(mail.body), "reset email is sent in the asked language with a link");
  const token = mail?.body.match(/token=([\w-]+)/)?.[1];
  ok((await bot.post("/api/auth/reset", { data: { token, password: "short" } })).status() === 400, "a short new password is refused");
  ok((await bot.post("/api/auth/reset", { data: { token, password: "new-password-1" } })).status() === 200, "password is reset with the link");
  ok(!(await signedIn(u)), "resetting signs the account out everywhere");
  ok((await bot.post("/api/auth/reset", { data: { token, password: "new-password-2" } })).status() === 400, "a reset link works only once");
  ok((await u.post("/api/auth/login", { data: { email, password: "new-password-1" } })).ok(), "the new password signs in");

  // Admin session (2FA is off for now)
  const admin = await ctx();
  ok((await admin.post("/api/auth/login", { data: ADMIN })).ok(), "admin signs in");

  // Verification
  await admin.post(`/api/admin/brands/${brandId}`, { data: { verified: false } });
  const owner = await ctx();
  await owner.post("/api/auth/login", { data: { email: "demo@millionbrands.test", password: "demo1234" } });
  const txt = await owner.post(`/api/brands/${brandId}/verification`, { multipart: { legal_name: "Silk Road Coffee LLC", tax_id: "301234567", document: { name: "doc.pdf", mimeType: "application/pdf", buffer: Buffer.from("not really a pdf") } } });
  ok(txt.status() === 400, "a document that is not really a PDF or image is refused");
  const pdf = Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF");
  const sub = await owner.post(`/api/brands/${brandId}/verification`, { multipart: { legal_name: "Silk Road Coffee LLC", tax_id: "301 234 567", document: { name: "doc.pdf", mimeType: "application/pdf", buffer: pdf } } });
  const vid = (await sub.json()).id;
  ok(sub.ok() && vid, "owner sends documents for verification");
  ok((await owner.post(`/api/brands/${brandId}/verification`, { multipart: { legal_name: "X LLC", tax_id: "301234567", document: { name: "d.pdf", mimeType: "application/pdf", buffer: pdf } } })).status() === 409, "only one request can wait at a time");
  ok((await u.post(`/api/brands/${brandId}/verification`, { multipart: { legal_name: "X LLC", tax_id: "301234567", document: { name: "d.pdf", mimeType: "application/pdf", buffer: pdf } } })).status() === 404, "someone else can't send documents for this brand");
  ok((await owner.get(`/api/admin/verifications/${vid}/file`)).status() === 403, "the owner can't open documents through the admin link");
  const file = await admin.get(`/api/admin/verifications/${vid}/file`);
  ok(file.ok() && file.headers()["content-type"] === "application/pdf" && file.headers()["x-content-type-options"] === "nosniff", "admin opens the document, served safely");
  ok((await admin.post(`/api/admin/verifications/${vid}`, { data: { decision: "rejected" } })).status() === 400, "declining needs a reason");
  ok((await admin.post(`/api/admin/verifications/${vid}`, { data: { decision: "approved" } })).ok(), "admin verifies the brand");
  ok((await (await owner.get(`/en/dashboard/brand/${brandId}/verify`)).text()).includes("This brand is verified."), "the owner sees the brand is verified");
  const vmail = db.prepare("SELECT subject FROM mail_outbox WHERE to_email = 'demo@millionbrands.test' ORDER BY id DESC LIMIT 1").get();
  ok(vmail && /verified|проверен|tasdiqlangan/.test(vmail.subject), "the owner gets an email about it");
  const adminHtml = await (await admin.get("/en/admin/review")).text();
  ok(adminHtml.includes("Verification requests"), "admin page lists verification requests");

  // Suspend and reactivate
  const victimId = db.prepare("SELECT id FROM users WHERE email = ?").get(email).id;
  ok((await u.post(`/api/admin/users/${victimId}`, { data: { status: "suspended" } })).status() === 403, "only admins can suspend accounts");
  ok((await admin.post(`/api/admin/users/${victimId}`, { data: { status: "suspended" } })).ok(), "admin suspends an account");
  ok(!(await signedIn(u)), "suspension signs the person out");
  ok((await u.post("/api/auth/login", { data: { email, password: "new-password-1" } })).status() === 403, "a suspended account can't sign in");
  await admin.post(`/api/admin/users/${victimId}`, { data: { status: "active" } });
  ok((await u.post("/api/auth/login", { data: { email, password: "new-password-1" } })).ok(), "a reactivated account signs in again");
  const adminId = db.prepare("SELECT id FROM users WHERE email = ?").get(ADMIN.email).id;
  ok((await admin.post(`/api/admin/users/${adminId}`, { data: { status: "suspended" } })).status() === 400, "an admin can't suspend themselves");
  ok((await (await admin.get(`/en/admin/users?q=${encodeURIComponent(email)}`)).text()).includes(email), "admin finds the account by email");
  const audit = await (await admin.get("/en/admin/audit?action=suspend")).text();
  ok(audit.includes(">suspend<") && audit.includes(ADMIN.email), "the audit history shows who suspended whom");

  // Two-step sign-in
  const start = await (await admin.post("/api/account/2fa", { data: { action: "start" } })).json();
  ok(/^[A-Z2-7]{32}$/.test(start.secret) && start.qr?.includes("<svg"), "two-step setup shows a key and a QR code");
  ok((await admin.post("/api/account/2fa", { data: { action: "enable", code: "000000" } })).status() === 400, "a wrong code doesn't turn it on");
  ok((await admin.post("/api/account/2fa", { data: { action: "enable", code: totp(start.secret) } })).ok(), "the code from the app turns two-step sign-in on");
  const a2 = await ctx();
  const first = await (await a2.post("/api/auth/login", { data: ADMIN })).json();
  ok(first.mfa === true, "the password alone now asks for a code");
  ok((await a2.get("/en/admin", { maxRedirects: 0 })).headers().location?.includes("/en/login"), "and does not open the admin area");
  ok((await a2.post("/api/auth/2fa", { data: { code: "123456" } })).status() === 401, "a wrong code is refused");

  const p = await (await browser.newContext({ locale: "en-US", extraHTTPHeaders: fakeIp() })).newPage();
  await p.goto(B + "/en/login");
  await p.fill("#email", ADMIN.email); await p.fill("#password", ADMIN.password);
  await p.click("form button");
  await p.waitForSelector("#code");
  ok(true, "the sign-in page asks for the 6-digit code");
  const code = totp(start.secret, 1);
  await p.fill("#code", code); await p.click("form button");
  await p.waitForURL("**/en/admin");
  ok(true, "the right code signs the admin in");
  ok((await a2.post("/api/auth/2fa", { data: { code } })).status() === 401, "a code can't be used twice");

  execFileSync("node", ["scripts/reset-2fa.mjs", ADMIN.email], { stdio: "ignore" });
  const a3 = await ctx();
  const again = await (await a3.post("/api/auth/login", { data: ADMIN })).json();
  ok(again.ok && !again.mfa, "the server script turns two-step sign-in off for a lost phone");

  // Forgot-password page in Uzbek
  const fp = await (await browser.newContext({ locale: "uz-UZ", extraHTTPHeaders: fakeIp() })).newPage();
  await fp.goto(B + "/uz/login");
  await fp.click("a[href='/uz/forgot']"); await fp.waitForURL("**/uz/forgot"); await fp.waitForLoadState("networkidle");
  await fp.fill("#email", email); await fp.click("form button");
  await fp.waitForSelector("p[role=status]", { timeout: 5000 }).catch(() => {});
  ok(await fp.isVisible("text=havola yuborildi"), "the Uzbek forgot-password page confirms the link was sent");
  db.close();
} catch (e) {
  console.error(e);
  failed++;
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll trust checks passed");
process.exit(failed ? 1 : 0);
