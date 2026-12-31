import { handle, HttpError } from "@/lib/auth";
import { brandByTill, checkCoupon, redeemCoupon, rememberTill, undoCoupon, usedToday } from "@/lib/coupons";
import { limit } from "@/lib/ratelimit";

// The shop's phone, with the key from its private link. { action: "open" | "check" | "use" | "undo", code, amount }
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/till/[key]">) => {
  limit(req, "till", 600, 10 * 60);
  const { key } = await ctx.params;
  const brand = brandByTill(key);
  if (!brand) throw new HttpError(404, "This link no longer works. Ask the owner for the new one.");
  const { action, code, amount } = await req.json();
  if (action === "open") { await rememberTill(key); return Response.json({ ok: true }); }
  let coupon;
  if (action === "check") coupon = checkCoupon(brand, code);
  else if (action === "use") coupon = redeemCoupon(brand, code, amount);
  else if (action === "undo") coupon = undoCoupon(brand, code);
  else throw new HttpError(400, "Unknown action.");
  return Response.json({ coupon, today: usedToday(brand) });
});
