import { handle, requireUser } from "@/lib/auth";
import { applyPromo } from "@/lib/growth";
import { markOrderPaid } from "@/lib/inventory";
import { limit } from "@/lib/ratelimit";

export const POST = handle(async (req: Request, ctx: RouteContext<"/api/orders/[id]/promo">) => {
  const user = await requireUser();
  limit(req, "promo", 10, 15 * 60, String(user.id));
  const id = Number((await ctx.params).id);
  const { code } = await req.json();
  const r = applyPromo(id, user.id, code);
  if (r.amount === 0) markOrderPaid(id, "promo", `promo_${id}`);
  return Response.json({ ok: true, ...r });
});
