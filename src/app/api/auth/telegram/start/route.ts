import { cookies } from "next/headers";
import { handle, HttpError } from "@/lib/auth";
import { needKnownCode } from "@/lib/growth";
import { limit } from "@/lib/ratelimit";
import { startTelegramLogin, telegramEnabled } from "@/lib/telegram";

const TG_COOKIE = "mb_tglogin";

// Starts "Sign in with Telegram": returns the bot link to open; this browser gets the matching secret.
export const POST = handle(async (req: Request) => {
  if (!telegramEnabled()) throw new HttpError(503, "Not available.");
  limit(req, "tg-login", 20, 15 * 60);
  needKnownCode((await req.json().catch(() => ({}))).code);
  const s = startTelegramLogin();
  (await cookies()).set(TG_COOKIE, s.browser, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/api/auth/telegram", expires: new Date(s.expires) });
  return Response.json({ token: s.token, url: s.url, expiresAt: s.expires });
});
