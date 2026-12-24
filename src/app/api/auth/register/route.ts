import { db, audit } from "@/lib/db";
import { claimInvites } from "@/lib/team";
import { applySignupCode, needKnownCode } from "@/lib/growth";
import { createSession, langFrom, handle, hashPassword, HttpError } from "@/lib/auth";
import { limit, botCheck } from "@/lib/ratelimit";
import { passwordProblem } from "@/lib/password";

export const POST = handle(async (req: Request) => {
  const lang = langFrom(req);
  limit(req, "register", 20, 60 * 60);
  const body = await req.json();
  botCheck(body);
  const { name, email, password } = body;
  const e = String(email ?? "").trim().toLowerCase();
  const n = String(name ?? "").trim().slice(0, 80);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e)) throw new HttpError(400, "Please enter a valid email address.");
  if (n.length < 2) throw new HttpError(400, "Please enter your name.");
  const weak = passwordProblem(String(password ?? ""), e, n);
  if (weak) throw new HttpError(400, weak);
  if (db().prepare("SELECT 1 FROM users WHERE email = ?").get(e)) throw new HttpError(409, "An account with this email already exists. Try signing in.");
  // A code from a link is taken if it still works; one the person typed must be right, or the agent loses the sale.
  const typed = needKnownCode(body.code);
  const id = Number(db().prepare("INSERT INTO users (email, name, password_hash) VALUES (?,?,?)").run(e, n, hashPassword(password)).lastInsertRowid);
  audit(id, "register", "user", id);
  db().prepare("UPDATE users SET lang = ? WHERE id = ?").run(lang, id);
  claimInvites(id, e);
  applySignupCode(id, typed || body.ref);
  await createSession(id);
  return Response.json({ ok: true });
});
