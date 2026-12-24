import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { limit } from "@/lib/ratelimit";
import { savePage } from "@/lib/pages";
import { holdLinks } from "@/lib/changes";
import { beingSetUp, touchSetup } from "@/lib/setups";
import { after } from "next/server";
import { translateLater } from "@/lib/translate";

// Saves the brand page's text: { hours, whatsapp, sections: [{ title, body }] }.
export const PUT = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/page">) => {
  const user = await requireUser();
  limit(req, "page", 120, 60 * 60, String(user.id));
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  const body = await req.json();
  if (user.role !== "admin" && beingSetUp(brand.id)) throw new HttpError(409, "Our team is working on this page right now. You can change it as soon as they finish.");
  const waiting = holdLinks(user, brand, body?.whatsapp !== undefined, () => savePage(brandById(brand.id)!, user.id, body));
  touchSetup(user, brand.id);
  after(() => translateLater(brand.id));
  return Response.json({ ok: true, waiting, rev: brandById(brand.id)!.page_rev });
});
