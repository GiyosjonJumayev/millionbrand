import { handle, HttpError } from "@/lib/auth";
import { couponByCode } from "@/lib/coupons";
import { limit } from "@/lib/ratelimit";

// Whether the shop has marked it as used: the customer's screen asks while it is being scanned.
export const GET = handle(async (req: Request, ctx: RouteContext<"/api/coupons/[code]">) => {
  limit(req, "coupon-look", 1200, 10 * 60);
  const c = couponByCode((await ctx.params).code);
  if (!c) throw new HttpError(404, "Not available.");
  return Response.json({ used: !!c.used_at }, { headers: { "Cache-Control": "no-store" } });
});
