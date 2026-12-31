import crypto from "node:crypto";
import { db } from "./db";

// Telegram alerts for business owners. Optional: set TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_NAME
// and TELEGRAM_WEBHOOK_SECRET, then point the bot's webhook at /api/telegram/webhook
// with that secret (see README). Without them, everything here quietly does nothing.

const TOKEN = () => process.env.TELEGRAM_BOT_TOKEN;
export const telegramEnabled = () => !!(TOKEN() && process.env.TELEGRAM_BOT_NAME);

/** Telegram's API address; tests point TELEGRAM_API at a local stand-in. */
const API = () => (process.env.TELEGRAM_API ?? "https://api.telegram.org").replace(/\/$/, "");

/** `status` is 0 when Telegram couldn't be reached; `error` is Telegram's own explanation. */
export type TelegramResult = { ok: boolean; status: number; error: string };

/** Calls one method of the bot API. Never throws. */
export async function callTelegram(method: string, body: Record<string, unknown>): Promise<TelegramResult> {
  if (!TOKEN()) return { ok: false, status: 0, error: "no bot" };
  try {
    const res = await fetch(`${API()}/bot${TOKEN()}/${method}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
    });
    if (res.ok) return { ok: true, status: res.status, error: "" };
    const j = (await res.json().catch(() => null)) as { description?: string } | null;
    console.error("telegram call failed", method, res.status);
    return { ok: false, status: res.status, error: j?.description ?? "" };
  } catch (e) {
    const error = e instanceof Error ? e.message : String(e);
    console.error("telegram call failed", method, error);
    return { ok: false, status: 0, error };
  }
}

/** Sends one message. Never throws; returns false when Telegram didn't take it (no bot, blocked bot, no connection). */
export const sendTelegram = async (chatId: string, text: string, extra: Record<string, unknown> = {}): Promise<boolean> =>
  (await callTelegram("sendMessage", { chat_id: chatId, text, disable_web_page_preview: true, ...extra })).ok;

/** A one-time link that connects the signed-in user's Telegram chat when they press Start. */
export function linkUrl(userId: number) {
  const token = crypto.randomBytes(16).toString("hex");
  db().prepare("UPDATE users SET telegram_link_token = ? WHERE id = ?").run(token, userId);
  return `https://t.me/${process.env.TELEGRAM_BOT_NAME}?start=${token}`;
}

export function connectChat(token: string, chatId: string) {
  const u = db().prepare("SELECT id FROM users WHERE telegram_link_token = ?").get(token) as { id: number } | undefined;
  if (!u) return false;
  db().prepare("UPDATE users SET telegram_chat_id = ?, telegram_link_token = NULL WHERE id = ?").run(chatId, u.id);
  return true;
}

/** Sends a message to everyone who manages a brand and has Telegram connected, in their language. */
export async function notifyBrandTeam(brandId: number, message: (lang: string) => string, only?: (u: { lead_alerts: string }) => boolean) {
  const people = db()
    .prepare(
      `SELECT DISTINCT u.telegram_chat_id chat, u.lang, u.lead_alerts FROM users u
       WHERE u.telegram_chat_id IS NOT NULL AND (u.id = (SELECT user_id FROM brands WHERE id = ?) OR u.id IN (SELECT user_id FROM brand_members WHERE brand_id = ?))`
    )
    .all(brandId, brandId) as { chat: string; lang: string; lead_alerts: string }[];
  await Promise.all(people.filter((p) => !only || only(p)).map((p) => sendTelegram(p.chat, message(p.lang))));
}

// ---------- Sign in with Telegram ----------
//
// Two ways in, neither needs a script from telegram.org:
// 1. Through the bot: the page opens t.me/<bot>?start=login_<token>; pressing Start approves the request and
//    the page, which holds a matching secret in a cookie, signs in. Works on phones and computers.
// 2. Inside Telegram (Mini App): Telegram puts signed launch data in the page address; the server checks
//    its signature with the bot token.

export const TG_PLACEHOLDER = "@telegram.invalid";
/** Accounts made through Telegram have no email until the owner adds one. */
export const hasRealEmail = (email: string) => !email.endsWith(TG_PLACEHOLDER);

export type TgUser = { id: number | string; first_name?: string; last_name?: string; username?: string; language_code?: string };
const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");
const LOGIN_MINUTES = 10;

/**
 * The account for a Telegram user: the one linked to this Telegram id, else the one whose alerts already go to
 * this chat (a private chat's id is the user's id), else a new account. Admin accounts and accounts with
 * two-step sign-in must use their password, so Telegram can't be the weaker way in.
 */
export function telegramAccount(tg: TgUser, lang: string) {
  const id = String(tg.id);
  if (!/^\d{1,20}$/.test(id)) return { error: "bad" as const };
  const d = db();
  const name = [tg.first_name, tg.last_name].filter(Boolean).join(" ").trim().slice(0, 80) || (tg.username ? `@${tg.username}` : "Telegram user");
  const username = tg.username ? String(tg.username).slice(0, 64) : null;
  const u = d.prepare("SELECT id, role, status, totp_enabled FROM users WHERE telegram_id = ? OR telegram_chat_id = ? ORDER BY telegram_id = ? DESC LIMIT 1").get(id, id, id) as
    | { id: number; role: string; status: string; totp_enabled: number } | undefined;
  if (u) {
    if (u.status !== "active") return { error: "suspended" as const };
    if (u.role === "admin" || u.totp_enabled) return { error: "password" as const };
    d.prepare("UPDATE users SET telegram_id = ?, telegram_username = ?, telegram_chat_id = COALESCE(telegram_chat_id, ?) WHERE id = ?").run(id, username, id, u.id);
    return { userId: u.id, created: false };
  }
  // A random password nobody knows: the account signs in through Telegram until an email and password are added.
  const hash = `tg$${crypto.randomBytes(32).toString("hex")}`;
  const userId = Number(d.prepare("INSERT INTO users (email, name, password_hash, lang, telegram_id, telegram_username, telegram_chat_id) VALUES (?,?,?,?,?,?,?)")
    .run(`tg${id}${TG_PLACEHOLDER}`, name, hash, lang, id, username, id).lastInsertRowid);
  return { userId, created: true };
}

/** Starts a sign-in through the bot. The browser keeps `browser` in a cookie; only it can finish the sign-in. */
export function startTelegramLogin() {
  const token = crypto.randomBytes(16).toString("hex");
  const browser = crypto.randomBytes(24).toString("base64url");
  const expires = new Date(Date.now() + LOGIN_MINUTES * 60_000).toISOString();
  db().prepare("DELETE FROM telegram_logins WHERE expires_at < ?").run(new Date().toISOString());
  db().prepare("INSERT INTO telegram_logins (token_hash, browser_hash, expires_at) VALUES (?,?,?)").run(sha(token), sha(browser), expires);
  return { token, browser, url: `https://t.me/${process.env.TELEGRAM_BOT_NAME}?start=login_${token}`, expires };
}

/** The bot got /start login_<token>: ties the request to this Telegram user's account. */
export function approveTelegramLogin(token: string, tg: TgUser, lang: string) {
  const row = db().prepare("SELECT token_hash FROM telegram_logins WHERE token_hash = ? AND approved_at IS NULL AND expires_at > ?").get(sha(token), new Date().toISOString());
  if (!row) return { error: "expired" as const };
  const acct = telegramAccount(tg, lang);
  if ("error" in acct) return acct;
  db().prepare("UPDATE telegram_logins SET user_id = ?, approved_at = datetime('now') WHERE token_hash = ?").run(acct.userId, sha(token));
  return acct;
}

/** The page asks whether its sign-in was approved. Returns the account once, to the browser that started it. */
export function claimTelegramLogin(token: string, browser: string): { state: "pending" | "expired" } | { state: "ok"; userId: number; isNew: boolean } {
  const row = db().prepare("SELECT browser_hash, user_id, created_at, expires_at, approved_at, used_at FROM telegram_logins WHERE token_hash = ?").get(sha(String(token))) as
    | { browser_hash: string; user_id: number | null; created_at: string; expires_at: string; approved_at: string | null; used_at: string | null } | undefined;
  if (!row || row.used_at || row.expires_at < new Date().toISOString()) return { state: "expired" };
  const a = Buffer.from(row.browser_hash), b = Buffer.from(sha(String(browser)));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return { state: "expired" };
  if (!row.approved_at || !row.user_id) return { state: "pending" };
  const used = db().prepare("UPDATE telegram_logins SET used_at = datetime('now') WHERE token_hash = ? AND used_at IS NULL").run(sha(String(token)));
  if (!used.changes) return { state: "expired" };
  // The account was made by this very sign-in, so a code the browser brought may still count.
  const isNew = !!db().prepare("SELECT 1 FROM users WHERE id = ? AND created_at >= ?").get(row.user_id, row.created_at);
  return { state: "ok", userId: row.user_id, isNew };
}

/**
 * Checks Mini App launch data (Telegram's "initData"): its hash must be the HMAC of the other fields, keyed with
 * HMAC("WebAppData", bot token), and it must be less than a day old. Returns the Telegram user and start parameter.
 */
export function verifyWebAppData(initData: string, maxAgeSeconds = 86400): { user: TgUser; startParam: string } | null {
  const token = TOKEN();
  if (!token || typeof initData !== "string" || initData.length > 4096) return null;
  const p = new URLSearchParams(initData);
  const hash = p.get("hash") ?? "";
  p.delete("hash");
  const check = [...p.entries()].map(([k, v]) => `${k}=${v}`).sort().join("\n");
  const secret = crypto.createHmac("sha256", "WebAppData").update(token).digest();
  const want = crypto.createHmac("sha256", secret).update(check).digest("hex");
  if (hash.length !== want.length || !crypto.timingSafeEqual(Buffer.from(hash), Buffer.from(want))) return null;
  const age = Date.now() / 1000 - Number(p.get("auth_date"));
  if (!(age >= -60 && age <= maxAgeSeconds)) return null;
  try {
    const user = JSON.parse(p.get("user") ?? "") as TgUser;
    return user?.id ? { user, startParam: p.get("start_param") ?? "" } : null;
  } catch { return null; }
}
