import { db, audit } from "@/lib/db";
import { createSession, endAllSessions, handle, hashPassword, HttpError, requireUser, verifyPassword } from "@/lib/auth";
import { limit } from "@/lib/ratelimit";
import { passwordProblem } from "@/lib/password";
import { warnPasswordChanged } from "@/lib/security";

/**
 * Change password while signed in. Needs the current password, ends every other session
 * (this device gets a fresh one) and emails the owner.
 */
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  limit(req, "password-change", 10, 15 * 60, String(user.id));
  const { current, password } = await req.json();
  const d = db();
  const row = d.prepare("SELECT password_hash FROM users WHERE id = ?").get(user.id) as { password_hash: string };
  if (!verifyPassword(String(current ?? ""), row.password_hash)) throw new HttpError(400, "Your current password is not right.");
  if (String(password ?? "") === String(current)) throw new HttpError(400, "Choose a new password that is different from the current one.");
  const weak = passwordProblem(String(password ?? ""), user.email, user.name);
  if (weak) throw new HttpError(400, weak);
  d.transaction(() => {
    d.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(String(password)), user.id);
    d.prepare("DELETE FROM password_resets WHERE user_id = ?").run(user.id);
    endAllSessions(user.id);
  })();
  await createSession(user.id);
  audit(user.id, "password_change", "user", user.id);
  await warnPasswordChanged(user.id, req).catch(() => {});
  return Response.json({ ok: true });
});
