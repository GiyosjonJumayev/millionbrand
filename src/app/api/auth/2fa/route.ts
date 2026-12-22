import { db, audit } from "@/lib/db";
import { claimInvites } from "@/lib/team";
import { createSession, handle, HttpError, mfaUser, endMfa } from "@/lib/auth";
import { verifyCode } from "@/lib/totp";
import { limit } from "@/lib/ratelimit";
import { warnNewSignIn } from "@/lib/security";

// Second step of signing in: the 6-digit code from the authenticator app.
export const POST = handle(async (req: Request) => {
  limit(req, "2fa", 20, 15 * 60);
  const { code } = await req.json();
  const userId = await mfaUser();
  if (!userId) throw new HttpError(401, "Your sign-in timed out. Please enter your password again.");
  const u = db().prepare("SELECT id, email, status, totp_secret, totp_last_step FROM users WHERE id = ?").get(userId) as
    { id: number; email: string; status: string; totp_secret: string; totp_last_step: number };
  if (u.status !== "active") throw new HttpError(403, "This account is suspended. Contact support.");
  const step = verifyCode(u.totp_secret, String(code ?? ""), u.totp_last_step);
  if (step === null) {
    audit(u.id, "2fa_failed", "user", u.id);
    throw new HttpError(401, "That code is not right. Check the time on your phone and try again.");
  }
  db().prepare("UPDATE users SET totp_last_step = ? WHERE id = ?").run(step, u.id);
  await endMfa();
  claimInvites(u.id, u.email);
  if (await createSession(u.id)) await warnNewSignIn(u.id, req);
  audit(u.id, "login", "user", u.id, { twoStep: true });
  return Response.json({ ok: true });
});
