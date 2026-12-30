import { after } from "next/server";
import { handle } from "@/lib/auth";
import { cancelByCustomer, tellCustomer, tellOwner } from "@/lib/booking";
import { siteUrl } from "@/lib/mail";
import { limit } from "@/lib/ratelimit";

// The customer cancels from their private link.
export const DELETE = handle(async (req: Request, ctx: RouteContext<"/api/bookings/[token]">) => {
  limit(req, "booking-cancel", 30, 60 * 60);
  const gone = cancelByCustomer((await ctx.params).token);
  const site = siteUrl(req);
  after(() => Promise.all([tellOwner(gone, "ownerCancelled", site), tellCustomer(gone, "cancelled", site)]));
  return Response.json({ ok: true });
});
