import { db, audit } from "@/lib/db";
import { handle, HttpError, hashPassword, sha256, endAllSessions } from "@/lib/auth";
import { limit } from "@/lib/ratelimit";
import { passwordProblem } from "@/lib/password";
import { warnPasswordChanged } from "@/lib/security";

export const POST = handle(async (req: Request) => {
  limit(req, "reset", 10, 60 * 60);
  const { token, password } = await req.json();
  const d = db();
  const row = d.prepare("SELECT user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?").get(sha256(String(token ?? ""))) as
    | { user_id: number; expires_at: string; used_at: string | null }
    | undefined;
  if (!row || row.used_at || row.expires_at < new Date().toISOString()) throw new HttpError(400, "This reset link has expired or was already used. Ask for a new one.");
  const owner = d.prepare("SELECT email, name FROM users WHERE id = ?").get(row.user_id) as { email: string; name: string };
  const weak = passwordProblem(String(password ?? ""), owner.email, owner.name);
  if (weak) throw new HttpError(400, weak);
  d.transaction(() => {
    d.prepare("UPDATE users SET password_hash = ? WHERE id = ?").run(hashPassword(String(password)), row.user_id);
    d.prepare("DELETE FROM password_resets WHERE user_id = ?").run(row.user_id);
    endAllSessions(row.user_id);
  })();
  audit(row.user_id, "password_reset", "user", row.user_id);
  await warnPasswordChanged(row.user_id, req).catch(() => {});
  return Response.json({ ok: true });
});
