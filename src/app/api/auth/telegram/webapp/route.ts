import { audit, db } from "@/lib/db";
import { createSession, handle, HttpError, langFrom } from "@/lib/auth";
import { limit } from "@/lib/ratelimit";
import { telegramAccount, verifyWebAppData } from "@/lib/telegram";
import { isLocale } from "@/i18n/config";

// Signs in from inside Telegram (the Mini App) with the launch data Telegram signed.
export const POST = handle(async (req: Request) => {
  limit(req, "tg-webapp", 60, 15 * 60);
  const { initData } = await req.json();
  const v = verifyWebAppData(String(initData ?? ""));
  if (!v) throw new HttpError(401, "Telegram could not confirm who you are. Please open the app from the bot again.");
  const code = String(v.user.language_code ?? "").slice(0, 2);
  const acct = telegramAccount(v.user, isLocale(code) ? code : langFrom(req));
  if ("error" in acct) throw new HttpError(403, acct.error === "suspended" ? "This account is suspended. Contact support." : "This account signs in with its password.");
  await createSession(acct.userId);
  audit(acct.userId, acct.created ? "register_telegram" : "login_telegram", "user", acct.userId, { via: "mini_app" });
  // A start parameter like "b_<slug>" opens that brand's page.
  const m = v.startParam.match(/^b_([a-z0-9-]{1,80})$/);
  const slug = m && db().prepare("SELECT slug FROM brands WHERE slug = ? AND status = 'live'").get(m[1]) ? m[1] : null;
  return Response.json({ ok: true, created: acct.created, open: slug ? `/b/${slug}` : null });
});
