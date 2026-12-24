import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { withdrawChange } from "@/lib/changes";

// Takes back a new name, logo or link that is waiting for a check.
export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/brands/[id]/changes">) => {
  const user = await requireUser();
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  withdrawChange(user, brand);
  return Response.json({ ok: true });
});
