import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { setLocation } from "@/lib/geo";

// The owner's pin on the map: { lat, lng }, or both null to go back to the city centre.
export const PUT = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/location">) => {
  const user = await requireUser();
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  const { lat, lng } = await req.json();
  setLocation(brand.id, lat, lng);
  return Response.json({ ok: true });
});
