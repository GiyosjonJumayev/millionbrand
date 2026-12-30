import { handle, HttpError, langFrom } from "@/lib/auth";
import { bookingByToken, calendarFile } from "@/lib/booking";
import { siteUrl } from "@/lib/mail";

// The booking as a calendar file with alarms a day and two hours before.
export const GET = handle(async (req: Request, ctx: RouteContext<"/api/bookings/[token]/calendar">) => {
  const x = bookingByToken((await ctx.params).token);
  if (!x || !["pending", "confirmed"].includes(x.status)) throw new HttpError(404, "Booking not found.");
  return new Response(calendarFile(x, langFrom(req), siteUrl(req)), {
    headers: { "Content-Type": "text/calendar; charset=utf-8", "Content-Disposition": `attachment; filename="booking.ics"`, "Cache-Control": "no-store" },
  });
});
