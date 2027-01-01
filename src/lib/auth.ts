import crypto from "node:crypto";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { ownAddress } from "./hosts";
import { db } from "./db";
import { demoMode } from "./mode";
import { reportError } from "./problems";
import { tError } from "@/i18n/dict";
import { isLocale, LANG_COOKIE, DEFAULT_LOCALE } from "@/i18n/config";

export type User = { id: number; email: string; name: string; role: "advertiser" | "admin"; totp_enabled: number };

const COOKIE = "mb_session";
/**
 * Not a credential: a readable hint ("u" or "a" for admins) so the header can show account
 * links without the server reading the session, which keeps public pages cacheable.
 */
export const WHO_COOKIE = "mb_who";
const SESSION_DAYS = 30;

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

/** A real hash of nothing, checked when an email is unknown so both cases take as long. */
const DUMMY = hashPassword(crypto.randomBytes(12).toString("hex"));
export const burnPasswordCheck = (password: string) => void verifyPassword(password, DUMMY);

export function verifyPassword(password: string, stored: string): boolean {
  const [, saltHex, hashHex] = stored.split("$");
  if (!saltHex || !hashHex) return false;
  const hash = crypto.scryptSync(password, Buffer.from(saltHex, "hex"), 64);
  return crypto.timingSafeEqual(hash, Buffer.from(hashHex, "hex"));
}

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

/** Where a request comes from: the client address (as rate limits read it) and browser. */
async function origin() {
  const h = await headers();
  const req = new Request("http://x", { headers: h });
  const { clientIp } = await import("./ratelimit");
  return { ip: clientIp(req).slice(0, 64), ua: (h.get("user-agent") ?? "").slice(0, 200) };
}

/**
 * Signs a user in. Returns true when this is a new address for an account that has signed in
 * before, so the caller can warn the owner by email.
 */
export async function createSession(userId: number): Promise<boolean> {
  const role = (db().prepare("SELECT role FROM users WHERE id = ?").get(userId) as { role: string } | undefined)?.role;
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  const { ip, ua } = await origin();
  const now = new Date().toISOString();
  db()
    .prepare("INSERT INTO sessions (token_hash, user_id, expires_at, ip, ua, created_at, last_seen) VALUES (?,?,?,?,?,?,?)")
    .run(sha(token), userId, expires.toISOString(), ip, ua, now, now);
  const seenBefore = (db().prepare("SELECT COUNT(*) n FROM login_ips WHERE user_id = ?").get(userId) as { n: number }).n > 0;
  const newIp = db().prepare("INSERT OR IGNORE INTO login_ips (user_id, ip) VALUES (?,?)").run(userId, ip).changes > 0;
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires,
  });
  (await cookies()).set(WHO_COOKIE, role === "admin" ? "a" : "u", { sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", expires });
  return seenBefore && newIp;
}

/** The hash of the current session's token, to tell "this device" apart in the sessions list. */
export async function currentSessionHash(): Promise<string | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  return token ? sha(token) : null;
}

export type SessionRow = { token_hash: string; ip: string; ua: string; created_at: string; last_seen: string };
export const sessionsOf = (userId: number) =>
  db().prepare("SELECT token_hash, ip, ua, created_at, last_seen FROM sessions WHERE user_id = ? AND expires_at > ? ORDER BY last_seen DESC")
    .all(userId, new Date().toISOString()) as SessionRow[];

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha(token));
  jar.delete(COOKIE);
  jar.delete(WHO_COOKIE);
}

export async function currentUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const row = db()
    .prepare(
      `SELECT u.id, u.email, u.name, u.role, u.totp_enabled FROM sessions s JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ? AND s.expires_at > ? AND u.status = 'active'`
    )
    .get(sha(token), new Date().toISOString()) as User | undefined;
  if (row) {
    // Keep "last active" in the sessions list fresh, writing at most every 10 minutes.
    const cutoff = new Date(Date.now() - 10 * 60_000).toISOString();
    db().prepare("UPDATE sessions SET last_seen = ? WHERE token_hash = ? AND last_seen < ?").run(new Date().toISOString(), sha(token), cutoff);
  }
  return row ?? null;
}

export class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export async function requireUser(): Promise<User> {
  const u = await currentUser();
  if (!u) throw new HttpError(401, "Please sign in first.");
  return u;
}

/**
 * Admins must turn on two-step sign-in when ADMIN_2FA=required, which is the default
 * on the real site (lib/mode.ts). ADMIN_2FA=optional turns the rule off.
 */
export const twoFactorRequired = () =>
  process.env.ADMIN_2FA === "required" || (process.env.ADMIN_2FA !== "optional" && !demoMode());

export const needsTwoFactorSetup = (u: User) => u.role === "admin" && !u.totp_enabled && twoFactorRequired();

export async function requireAdmin(): Promise<User> {
  const u = await requireUser();
  if (u.role !== "admin") throw new HttpError(403, "Admins only.");
  if (needsTwoFactorSetup(u)) throw new HttpError(403, "Turn on two-step sign-in to use admin tools.");
  return u;
}

/** Ends every session of a user, e.g. after a password change or suspension. */
export function endAllSessions(userId: number) {
  db().prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
}

const MFA_COOKIE = "mb_mfa";

/** After a correct password for an account with two-step sign-in: remember who is half signed in for 5 minutes. */
export async function startMfa(userId: number) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + 5 * 60_000);
  db().prepare("DELETE FROM mfa_challenges WHERE user_id = ? OR expires_at < ?").run(userId, new Date().toISOString());
  db().prepare("INSERT INTO mfa_challenges (token_hash, user_id, expires_at) VALUES (?,?,?)").run(sha(token), userId, expires.toISOString());
  (await cookies()).set(MFA_COOKIE, token, { httpOnly: true, sameSite: "strict", secure: process.env.NODE_ENV === "production", path: "/api/auth", expires });
}

/** The user waiting for a code, counting this attempt. Null if there is none, it expired, or 5 codes were wrong. */
export async function mfaUser(): Promise<number | null> {
  const token = (await cookies()).get(MFA_COOKIE)?.value;
  if (!token) return null;
  const d = db();
  const row = d.prepare("SELECT user_id, expires_at, attempts FROM mfa_challenges WHERE token_hash = ?").get(sha(token)) as
    | { user_id: number; expires_at: string; attempts: number }
    | undefined;
  if (!row || row.expires_at < new Date().toISOString() || row.attempts >= 5) return null;
  d.prepare("UPDATE mfa_challenges SET attempts = attempts + 1 WHERE token_hash = ?").run(sha(token));
  return row.user_id;
}

export async function endMfa() {
  const jar = await cookies();
  const token = jar.get(MFA_COOKIE)?.value;
  if (token) db().prepare("DELETE FROM mfa_challenges WHERE token_hash = ?").run(sha(token));
  jar.delete(MFA_COOKIE);
}

export { sha as sha256 };

/** The visitor's language for API responses, from the cookie the language proxy sets. */
export function langFrom(req: unknown) {
  const cookie = req instanceof Request ? req.headers.get("cookie") ?? "" : "";
  const m = cookie.match(new RegExp(`(?:^|; )${LANG_COOKIE}=([a-z]{2})`));
  return m && isLocale(m[1]) ? m[1] : DEFAULT_LOCALE;
}

/** Wraps a route handler so thrown HttpErrors become JSON responses in the visitor's language. */
// Changes made through these APIs can show on the home page, which is cached for everyone
// (src/app/[lang]/page.tsx): refresh it on the next visit after one succeeds.
const HOME_INPUTS = /^\/api\/(admin|brands|listings|orders|payments|cron)\//;

/** What a page on its owner's own web address needs. Everything else, signing in first of all, stays on the main site. */
const OWN_ADDRESS_APIS = /^\/api\/(assistant|leads|enquiries|reports|bookings(\/.*)?|brands\/\d+\/order)$/;
const closedHere = (req: Request) => !OWN_ADDRESS_APIS.test(new URL(req.url).pathname) && !!ownAddress(req.headers.get("host"));

/**
 * Refuses a state-changing request sent from another website. Cookies are SameSite=Lax, which
 * already stops most of these; this is a second lock. Requests without an Origin header (curl,
 * server-to-server callbacks) are not browsers acting for a signed-in visitor, so they pass.
 */
function crossSite(req: Request): boolean {
  if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return false;
  const o = req.headers.get("origin");
  if (!o || o === "null") return o === "null";
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? new URL(req.url).host;
  try {
    const from = new URL(o).host;
    const site = process.env.SITE_URL ? new URL(process.env.SITE_URL).host : null;
    return from !== host && from !== site;
  } catch {
    return true;
  }
}

export function handle<A extends unknown[]>(fn: (...args: A) => Promise<Response>) {
  return async (...args: A): Promise<Response> => {
    try {
      if (args[0] instanceof Request && crossSite(args[0])) throw new HttpError(403, "This request came from another website.");
      if (args[0] instanceof Request && closedHere(args[0])) throw new HttpError(404, "Not available.");
      const res = await fn(...args);
      const req = args[0];
      if (req instanceof Request && req.method !== "GET" && res.ok && HOME_INPUTS.test(new URL(req.url).pathname)) revalidatePath("/[lang]", "page");
      return res;
    } catch (e) {
      const lang = langFrom(args[0]);
      if (e instanceof HttpError) return Response.json({ error: tError(e.message, lang) }, { status: e.status });
      // A body that isn't JSON is the caller's mistake, not ours.
      if (e instanceof SyntaxError && args[0] instanceof Request && args[0].method !== "GET") return Response.json({ error: tError("Something went wrong. Please try again.", lang) }, { status: 400 });
      // One JSON line per unexpected error, easy to search in any host's logs.
      const req = args[0] instanceof Request ? args[0] : null;
      console.error(JSON.stringify({
        level: "error", time: new Date().toISOString(), method: req?.method, path: req ? new URL(req.url).pathname : undefined,
        message: e instanceof Error ? e.message : String(e), stack: e instanceof Error ? e.stack?.split("\n").slice(0, 6).join(" | ") : undefined,
      }));
      reportError(e, req?.method, req ? new URL(req.url).pathname : "?");
      return Response.json({ error: tError("Something went wrong. Please try again.", lang) }, { status: 500 });
    }
  };
}
