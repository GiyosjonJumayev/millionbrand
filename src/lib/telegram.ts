import crypto from "node:crypto";
import { db } from "./db";

// Telegram alerts for business owners. Optional: set TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_NAME
// and TELEGRAM_WEBHOOK_SECRET, then point the bot's webhook at /api/telegram/webhook
// with that secret (see README). Without them, everything here quietly does nothing.

const TOKEN = () => process.env.TELEGRAM_BOT_TOKEN;
export const telegramEnabled = () => !!(TOKEN() && process.env.TELEGRAM_BOT_NAME);

export async function sendTelegram(chatId: string, text: string) {
  if (!TOKEN()) return;
  try {
    await fetch(`https://api.telegram.org/bot${TOKEN()}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ chat_id: chatId, text, disable_web_page_preview: true }),
      signal: AbortSignal.timeout(5000),
    });
  } catch (e) {
    console.error("telegram send failed", e);
  }
}

/** A one-time link that connects the signed-in user's Telegram chat when they press Start. */
export function linkUrl(userId: number) {
  const token = crypto.randomBytes(16).toString("hex");
  db().prepare("UPDATE users SET telegram_link_token = ? WHERE id = ?").run(token, userId);
  return `https://t.me/${process.env.TELEGRAM_BOT_NAME}?start=${token}`;
}

export function connectChat(token: string, chatId: string) {
  const u = db().prepare("SELECT id FROM users WHERE telegram_link_token = ?").get(token) as { id: number } | undefined;
  if (!u) return false;
  db().prepare("UPDATE users SET telegram_chat_id = ?, telegram_link_token = NULL WHERE id = ?").run(chatId, u.id);
  return true;
}

/** Sends a message to everyone who manages a brand and has Telegram connected, in their language. */
export async function notifyBrandTeam(brandId: number, message: (lang: string) => string) {
  const people = db()
    .prepare(
      `SELECT DISTINCT u.telegram_chat_id chat, u.lang FROM users u
       WHERE u.telegram_chat_id IS NOT NULL AND (u.id = (SELECT user_id FROM brands WHERE id = ?) OR u.id IN (SELECT user_id FROM brand_members WHERE brand_id = ?))`
    )
    .all(brandId, brandId) as { chat: string; lang: string }[];
  await Promise.all(people.map((p) => sendTelegram(p.chat, message(p.lang))));
}
