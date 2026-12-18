import { handle, requireUser } from "@/lib/auth";
import { cancelReservation } from "@/lib/inventory";

export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/orders/[id]">) => {
  const user = await requireUser();
  cancelReservation(user.id, Number((await ctx.params).id));
  return Response.json({ ok: true });
});
