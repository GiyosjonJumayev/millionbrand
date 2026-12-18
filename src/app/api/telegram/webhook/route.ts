import crypto from "node:crypto";
import { connectChat, sendTelegram } from "@/lib/telegram";
import { getDict } from "@/i18n/dict";
import { isLocale } from "@/i18n/config";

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
  const t = getDict(isLocale(code) ? code : "uz").tg;
  const m = msg.text.match(/^\/start\s+([a-f0-9]{32})$/);
  const linked = m ? connectChat(m[1], String(msg.chat.id)) : false;
  await sendTelegram(String(msg.chat.id), linked ? t.linked : t.howTo);
  return Response.json({ ok: true });
}
