import { db } from "@/lib/db";
import { claimInvites } from "@/lib/team";
import { createSession, langFrom, handle, HttpError, verifyPassword } from "@/lib/auth";

export const POST = handle(async (req: Request) => {
  const lang = langFrom(req);
  const { email, password } = await req.json();
  const u = db().prepare("SELECT id, password_hash, status FROM users WHERE email = ?").get(String(email ?? "").trim().toLowerCase()) as
    | { id: number; password_hash: string; status: string }
    | undefined;
  if (!u || !verifyPassword(String(password ?? ""), u.password_hash)) throw new HttpError(401, "Email or password is incorrect.");
  if (u.status !== "active") throw new HttpError(403, "This account is suspended. Contact support.");
  db().prepare("UPDATE users SET lang = ? WHERE id = ?").run(lang, u.id);
  claimInvites(u.id, String(email).trim().toLowerCase());
  await createSession(u.id);
  return Response.json({ ok: true });
});
