import crypto from "node:crypto";
import { approveTelegramLogin, connectChat, sendTelegram } from "@/lib/telegram";
import { connectBooking } from "@/lib/booking";
import { siteUrl } from "@/lib/mail";
import { getDict } from "@/i18n/dict";
import { fill, isLocale } from "@/i18n/config";

// Telegram calls this for every message to the bot. Telegram sends back the secret we set
// with setWebhook, so requests from anyone else are refused.
export async function POST(req: Request) {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET ?? "";
  const got = req.headers.get("x-telegram-bot-api-secret-token") ?? "";
  if (!secret || got.length !== secret.length || !crypto.timingSafeEqual(Buffer.from(got), Buffer.from(secret)))
    return new Response("forbidden", { status: 403 });
  const update = await req.json().catch(() => null);
  const msg = update?.message;
  if (!msg?.chat?.id || typeof msg.text !== "string") return Response.json({ ok: true });
  const code = String(msg.from?.language_code ?? "").slice(0, 2);
  const lang = isLocale(code) ? code : "uz";
  const t = getDict(lang).tg;
  const chat = String(msg.chat.id);
  const site = siteUrl(req);
  // Mini App button: Telegram only opens https addresses, so it is left out on a local http site.
  const open = site.startsWith("https://") ? { reply_markup: { inline_keyboard: [[{ text: t.openApp, web_app: { url: `${site}/${lang}/tg` } }]] } } : {};

  // Sign in with Telegram: /start login_<token>, only from a private chat with the person themselves.
  const login = msg.text.match(/^\/start\s+login_([a-f0-9]{32})$/);
  if (login) {
    if (msg.chat.type !== "private" || !msg.from?.id || String(msg.from.id) !== chat) return Response.json({ ok: true });
    const r = approveTelegramLogin(login[1], msg.from, lang);
    const text = "error" in r
      ? r.error === "password" ? t.loginPassword : r.error === "suspended" ? t.loginSuspended : t.loginExpired
      : fill(r.created ? t.loginNew : t.loginOk, { name: msg.from.first_name ?? "" });
    await sendTelegram(chat, text, "error" in r ? {} : open);
    return Response.json({ ok: true });
  }

  // A customer wants booking reminders here: /start bk_<token>, from the button on their booking.
  const bk = msg.text.match(/^\/start\s+bk_([a-f0-9]{32})$/);
  if (bk) {
    if (msg.chat.type !== "private") return Response.json({ ok: true });
    await sendTelegram(chat, connectBooking(bk[1], chat) ?? getDict(lang).booking.mail.gone);
    return Response.json({ ok: true });
  }

  const m = msg.text.match(/^\/start\s+([a-f0-9]{32})$/);
  const linked = m ? connectChat(m[1], chat) : false;
  await sendTelegram(chat, linked ? t.linked : t.welcome, linked ? {} : open);
  return Response.json({ ok: true });
}
