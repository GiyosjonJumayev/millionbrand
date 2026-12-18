import crypto from "node:crypto";
import { db, audit } from "@/lib/db";
import { handle, HttpError, langFrom, sha256 } from "@/lib/auth";
import { limit, botCheck } from "@/lib/ratelimit";
import { sendMail, siteUrl } from "@/lib/mail";
import { getDict } from "@/i18n/dict";
import { fill, isLocale } from "@/i18n/config";

// Sends a one-hour reset link. Answers the same whether or not the address has an account.
export const POST = handle(async (req: Request) => {
  limit(req, "forgot", 5, 60 * 60);
  const body = await req.json();
  botCheck(body);
  const e = String(body.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new HttpError(400, "Please enter a valid email address.");
  limit(req, "forgot-email", 3, 60 * 60, e);
  const u = db().prepare("SELECT id, email, lang, status FROM users WHERE email = ?").get(e) as
    | { id: number; email: string; lang: string; status: string }
    | undefined;
  if (u && u.status === "active") {
    const token = crypto.randomBytes(32).toString("base64url");
    db().prepare("DELETE FROM password_resets WHERE user_id = ?").run(u.id);
    db().prepare("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?,?,?)")
      .run(sha256(token), u.id, new Date(Date.now() + 60 * 60_000).toISOString());
    const lang = isLocale(body.lang) ? body.lang : isLocale(u.lang) ? u.lang : langFrom(req);
    const m = getDict(lang).mail;
    await sendMail(u.email, m.resetSubject, fill(m.resetBody, { url: `${siteUrl(req)}/${lang}/reset?token=${token}` }));
    audit(u.id, "password_reset_requested", "user", u.id);
  }
  return Response.json({ ok: true });
});
