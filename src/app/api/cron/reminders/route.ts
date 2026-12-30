import { handle, HttpError } from "@/lib/auth";
import { sendReminders } from "@/lib/booking";
import { siteUrl } from "@/lib/mail";
import { safeEqual } from "@/lib/payments";

// Sends the booking reminders that are due. The server does this every five minutes by itself; hosts that put it to
// sleep can call this instead, with Authorization: Bearer $CRON_SECRET. Calling it more often is harmless.
export const POST = handle(async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new HttpError(404, "Not available.");
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) throw new HttpError(401, "Not available.");
  return Response.json({ ok: true, sent: await sendReminders(siteUrl(req)) });
});
