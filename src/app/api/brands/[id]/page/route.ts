import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { limit } from "@/lib/ratelimit";
import { savePage } from "@/lib/pages";

// Saves the brand page's text: { hours, whatsapp, sections: [{ title, body }] }.
export const PUT = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/page">) => {
  const user = await requireUser();
  limit(req, "page", 120, 60 * 60, String(user.id));
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  savePage(brand, user.id, await req.json());
  return Response.json({ ok: true });
});
