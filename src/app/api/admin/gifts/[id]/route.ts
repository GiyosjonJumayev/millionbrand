import { handle, requireAdmin } from "@/lib/auth";
import { renewLink, takeBackSpot } from "@/lib/gifts";

// A new hand-over link for the brand on this free spot; the old one stops working.
export const POST = handle(async (_req: Request, ctx: RouteContext<"/api/admin/gifts/[id]">) => {
  const admin = await requireAdmin();
  return Response.json({ token: renewLink(admin, Number((await ctx.params).id)) });
});

// Takes the free spot off the wall.
export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/admin/gifts/[id]">) => {
  const admin = await requireAdmin();
  takeBackSpot(admin, Number((await ctx.params).id));
  return Response.json({ ok: true });
});
