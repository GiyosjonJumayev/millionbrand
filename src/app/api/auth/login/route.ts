import { db } from "@/lib/db";
import { createSession, handle, HttpError, verifyPassword } from "@/lib/auth";

export const POST = handle(async (req: Request) => {
  const { email, password } = await req.json();
  const u = db().prepare("SELECT id, password_hash, status FROM users WHERE email = ?").get(String(email ?? "").trim().toLowerCase()) as
    | { id: number; password_hash: string; status: string }
    | undefined;
  if (!u || !verifyPassword(String(password ?? ""), u.password_hash)) throw new HttpError(401, "Email or password is incorrect.");
  if (u.status !== "active") throw new HttpError(403, "This account is suspended. Contact support.");
  await createSession(u.id);
  return Response.json({ ok: true });
});
