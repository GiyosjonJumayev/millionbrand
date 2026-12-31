import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { renewTill } from "@/lib/coupons";
import { canManage } from "@/lib/team";

// A new private link for the shop's phones. The old one stops working at once.
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/brands/[id]/till">) => {
  const user = await requireUser();
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  renewTill(brand.id, user.id);
  return Response.json({ ok: true });
});
