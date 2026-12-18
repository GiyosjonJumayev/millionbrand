import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { reserveUpgrade } from "@/lib/inventory";
import { FEATURED_WEEK_CENTS, SPONSOR_WEEK_CENTS } from "@/lib/config";
import { limit } from "@/lib/ratelimit";
import { isLocale, DEFAULT_LOCALE } from "@/i18n/config";

// Featured week or category sponsor for a brand already on the wall. Opens a checkout.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/upgrades">) => {
  const user = await requireUser();
  limit(req, "hold", 30, 60 * 60, String(user.id));
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  if (brand.status !== "live") throw new HttpError(400, "Upgrades are for brands that are already on the wall.");
  const { kind, weeks, lang } = await req.json();
  const n = Number(weeks);
  if ((kind !== "featured" && kind !== "sponsor") || !Number.isInteger(n) || n < 1 || n > 4) throw new HttpError(400, "Unknown action.");
  const r = reserveUpgrade(user.id, brand.id, kind, n, brand.category, kind === "featured" ? FEATURED_WEEK_CENTS : SPONSOR_WEEK_CENTS);
  const base = `${new URL(req.url).origin}/${isLocale(lang) ? lang : DEFAULT_LOCALE}`;
  return Response.json({ ...r, checkoutUrl: `${base}/checkout/${r.orderId}` });
});
