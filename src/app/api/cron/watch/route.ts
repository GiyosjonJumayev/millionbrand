import { handle, HttpError } from "@/lib/auth";
import { setState } from "@/lib/ops";
import { safeEqual } from "@/lib/payments";
import { openCount } from "@/lib/problems";
import { runChecks } from "@/lib/watch";

/**
 * Looks for problems now. The outside watcher (scripts/uptime.mjs) calls this with
 *   Authorization: Bearer $CRON_SECRET
 * so the admin page can show that someone is watching from outside too. The site also checks itself on a timer.
 */
export const POST = handle(async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new HttpError(404, "Not available.");
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) throw new HttpError(401, "Not available.");
  if (!runChecks()) return Response.json({ ok: false }, { status: 503 });
  if (new URL(req.url).searchParams.get("from") === "outside") setState("outside_check", new Date().toISOString());
  return Response.json({ ok: true, open: openCount() });
});
