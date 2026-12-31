import { handle } from "@/lib/auth";
import { takeCoupon } from "@/lib/coupons";
import { botCheck, limit } from "@/lib/ratelimit";

// { offer }: a visitor takes a coupon. The answer is its code; the coupon's page is /coupon/<code>.
export const POST = handle(async (req: Request) => {
  // Phone networks put many people behind one address, so this only stops floods.
  limit(req, "coupon", 60, 60 * 60);
  const body = await req.json();
  botCheck(body);
  return Response.json({ code: await takeCoupon(body.offer) });
});
