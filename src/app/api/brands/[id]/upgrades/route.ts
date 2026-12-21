import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { reserveUpgrade } from "@/lib/inventory";
import { FEATURED_WEEK_CENTS, PAGE_PLUS_YEAR_CENTS, SPONSOR_WEEK_CENTS, SPOTLIGHT_DAY_CENTS } from "@/lib/config";
import { validSpotlightDay } from "@/lib/growth";
import { limit } from "@/lib/ratelimit";
import { isLocale, DEFAULT_LOCALE } from "@/i18n/config";

// Featured week, category sponsor, Page Plus year or a Brand of the day date for a brand already on the wall. Opens a checkout.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/upgrades">) => {
  const user = await requireUser();
  limit(req, "hold", 30, 60 * 60, String(user.id));
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  if (brand.status !== "live") throw new HttpError(400, "Upgrades are for brands that are already on the wall.");
  const { kind, weeks, lang, day } = await req.json();
  const base = `${new URL(req.url).origin}/${isLocale(lang) ? lang : DEFAULT_LOCALE}`;
  if (kind === "spotlight") {
    const r = reserveUpgrade(user.id, brand.id, "spotlight", 1, brand.category, SPOTLIGHT_DAY_CENTS, validSpotlightDay(day));
    return Response.json({ ...r, checkoutUrl: `${base}/checkout/${r.orderId}` });
  }
  if (kind === "plus") {
    const r = reserveUpgrade(user.id, brand.id, "plus", 1, brand.category, PAGE_PLUS_YEAR_CENTS);
    return Response.json({ ...r, checkoutUrl: `${base}/checkout/${r.orderId}` });
  }
  const n = Number(weeks);
  if ((kind !== "featured" && kind !== "sponsor") || !Number.isInteger(n) || n < 1 || n > 4) throw new HttpError(400, "Unknown action.");
  const r = reserveUpgrade(user.id, brand.id, kind, n, brand.category, kind === "featured" ? FEATURED_WEEK_CENTS : SPONSOR_WEEK_CENTS);
  return Response.json({ ...r, checkoutUrl: `${base}/checkout/${r.orderId}` });
});
