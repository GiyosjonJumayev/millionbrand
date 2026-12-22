import { db, audit } from "@/lib/db";
import { claimInvites } from "@/lib/team";
import { createSession, langFrom, handle, HttpError, verifyPassword, startMfa, burnPasswordCheck } from "@/lib/auth";
import { warnNewSignIn } from "@/lib/security";
import { hit, count, clear, clientIp, TOO_MANY } from "@/lib/ratelimit";

const FAILS = 5, WINDOW = 15 * 60;

export const POST = handle(async (req: Request) => {
  const lang = langFrom(req);
  const { email, password } = await req.json();
  const e = String(email ?? "").trim().toLowerCase();
  // Lock an address for 15 minutes after 5 wrong passwords, whoever tries,
  // and a network address after 30 wrong passwords across any accounts.
  const failKey = `loginfail:${e}`, ipKey = `loginfailip:${clientIp(req)}`;
  if (process.env.RATE_LIMITS !== "off" && (count(failKey) >= FAILS || count(ipKey) >= 30)) throw new HttpError(429, TOO_MANY);
  const u = db().prepare("SELECT id, password_hash, status, totp_enabled FROM users WHERE email = ?").get(e) as
    | { id: number; password_hash: string; status: string; totp_enabled: number }
    | undefined;
  if (!u) burnPasswordCheck(String(password ?? "")); // same time for unknown emails
  if (!u || !verifyPassword(String(password ?? ""), u.password_hash)) {
    hit(failKey, Infinity, WINDOW);
    hit(ipKey, Infinity, WINDOW);
    if (u) audit(u.id, "login_failed", "user", u.id);
    throw new HttpError(401, "Email or password is incorrect.");
  }
  clear(failKey);
  if (u.status !== "active") throw new HttpError(403, "This account is suspended. Contact support.");
  db().prepare("UPDATE users SET lang = ? WHERE id = ?").run(lang, u.id);
  if (u.totp_enabled) {
    await startMfa(u.id);
    return Response.json({ ok: true, mfa: true });
  }
  claimInvites(u.id, e);
  if (await createSession(u.id)) await warnNewSignIn(u.id, req);
  audit(u.id, "login", "user", u.id);
  return Response.json({ ok: true });
});
