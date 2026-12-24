import { cookies } from "next/headers";
import { audit } from "@/lib/db";
import { createSession, handle, HttpError } from "@/lib/auth";
import { limit } from "@/lib/ratelimit";
import { claimTelegramLogin } from "@/lib/telegram";
import { applySignupCode } from "@/lib/growth";
import { warnNewSignIn } from "@/lib/security";

// The sign-in page asks every few seconds whether the bot approved it. Signs in once it has.
export const POST = handle(async (req: Request) => {
  limit(req, "tg-poll", 200, 15 * 60);
  const { token, ref } = await req.json();
  const jar = await cookies();
  const r = claimTelegramLogin(String(token ?? ""), jar.get("mb_tglogin")?.value ?? "");
  if (r.state !== "ok") {
    if (r.state === "pending") return Response.json({ pending: true });
    throw new HttpError(410, "This sign-in link has expired. Please try again.");
  }
  if (r.isNew) applySignupCode(r.userId, ref);
  jar.delete({ name: "mb_tglogin", path: "/api/auth/telegram" });
  if (await createSession(r.userId)) await warnNewSignIn(r.userId, req);
  audit(r.userId, "login_telegram", "user", r.userId);
  return Response.json({ ok: true });
});
