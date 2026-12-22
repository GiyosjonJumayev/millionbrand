import { db } from "@/lib/db";
import { handle, requireUser, HttpError } from "@/lib/auth";
import { linkUrl, telegramEnabled } from "@/lib/telegram";

// Returns a t.me link that connects this account's alerts to the user's Telegram chat.
export const POST = handle(async () => {
  const user = await requireUser();
  if (!telegramEnabled()) throw new HttpError(503, "Not available.");
  return Response.json({ url: linkUrl(user.id) });
});

export const DELETE = handle(async () => {
  const user = await requireUser();
  db().prepare("UPDATE users SET telegram_chat_id = NULL, telegram_link_token = NULL WHERE id = ?").run(user.id);
  return Response.json({ ok: true });
});
