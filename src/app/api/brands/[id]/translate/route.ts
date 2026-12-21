import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { limit } from "@/lib/ratelimit";
import { aiOn, autoTranslateBrand } from "@/lib/translate";
import { LOCALES } from "@/i18n/config";

export const maxDuration = 120;

// Translates the brand's texts now and says into which languages, so the editor can show it.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/translate">) => {
  const user = await requireUser();
  limit(req, "translate", 60, 60 * 60, String(user.id));
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  if (!aiOn() || !brand.auto_translate) return Response.json({ on: false, stored: 0, langs: [] });
  try {
    const stored = await autoTranslateBrand(brand.id);
    return Response.json({ on: true, stored, langs: LOCALES.filter((l) => l !== brand.main_lang) });
  } catch (e) {
    console.error("translate failed", brand.id, e instanceof Error ? e.message : e);
    throw new HttpError(502, "Automatic translation is not available right now. Please try again later.");
  }
});
