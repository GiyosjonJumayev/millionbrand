import { handle, requireUser } from "@/lib/auth";
import { setLaunchBoost } from "@/lib/growth";
import { markOrderPaid } from "@/lib/inventory";
import { limit } from "@/lib/ratelimit";

// Adds ({ on: true }) or removes the launch week on a pending wall-space order.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/orders/[id]/boost">) => {
  const user = await requireUser();
  limit(req, "boost", 20, 15 * 60, String(user.id));
  const id = Number((await ctx.params).id);
  const { on } = await req.json();
  const r = setLaunchBoost(id, user.id, on === true);
  if (r.amount === 0) markOrderPaid(id, "credit", `credit_${id}`);
  return Response.json({ ok: true, ...r });
});
