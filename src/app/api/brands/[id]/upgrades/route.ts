import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { reserveUpgrade } from "@/lib/inventory";
import { ADDRESS_YEAR_CENTS, CATEGORY_AD_WEEK_CENTS, FEATURED_WEEK_CENTS, PAGE_PLANS, SEARCH_AD_WEEK_CENTS, SPONSOR_WEEK_CENTS, SPOTLIGHT_DAY_CENTS, type PaidPlan, type PlanPeriod } from "@/lib/config";
import { addressOffered } from "@/lib/domains";
import { checkTarget } from "@/lib/ads";
import { validSpotlightDay } from "@/lib/growth";
import { limit } from "@/lib/ratelimit";
import { isLocale, DEFAULT_LOCALE } from "@/i18n/config";

// Featured week, category sponsor, page plan (month or year) or a Brand of the day date for a brand already on the wall. Opens a checkout.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/upgrades">) => {
  const user = await requireUser();
  limit(req, "hold", 30, 60 * 60, String(user.id));
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  if (brand.status !== "live") throw new HttpError(400, "Upgrades are for brands that are already on the wall.");
  const { kind, weeks, lang, day, adKind, target, period } = await req.json();
  const base = `${new URL(req.url).origin}/${isLocale(lang) ? lang : DEFAULT_LOCALE}`;
  if (kind === "spotlight") {
    const r = reserveUpgrade(user.id, brand.id, "spotlight", 1, brand.category, SPOTLIGHT_DAY_CENTS, validSpotlightDay(day));
    return Response.json({ ...r, checkoutUrl: `${base}/checkout/${r.orderId}` });
  }
  if (kind === "plus" || kind === "pro") {
    const plan: PaidPlan = kind;
    const p: PlanPeriod = period === "month" ? "month" : "year";
    const r = reserveUpgrade(user.id, brand.id, kind, 1, brand.category, PAGE_PLANS[plan][p], undefined, undefined, p);
    return Response.json({ ...r, checkoutUrl: `${base}/checkout/${r.orderId}` });
  }
  if (kind === "address") {
    if (!addressOffered(brand.id)) throw new HttpError(409, "All places for own web addresses are taken right now. Please write to us.");
    const r = reserveUpgrade(user.id, brand.id, "address", 1, brand.category, ADDRESS_YEAR_CENTS);
    return Response.json({ ...r, checkoutUrl: `${base}/checkout/${r.orderId}` });
  }
  const n = Number(weeks);
  if (kind === "ad") {
    if (!Number.isInteger(n) || n < 1 || n > 4) throw new HttpError(400, "Unknown action.");
    const ad = checkTarget(brand, adKind, target);
    const r = reserveUpgrade(user.id, brand.id, "ad", n, brand.category, ad.kind === "search" ? SEARCH_AD_WEEK_CENTS : CATEGORY_AD_WEEK_CENTS, undefined, ad);
    return Response.json({ ...r, checkoutUrl: `${base}/checkout/${r.orderId}` });
  }
  if ((kind !== "featured" && kind !== "sponsor") || !Number.isInteger(n) || n < 1 || n > 4) throw new HttpError(400, "Unknown action.");
  const r = reserveUpgrade(user.id, brand.id, kind, n, brand.category, kind === "featured" ? FEATURED_WEEK_CENTS : SPONSOR_WEEK_CENTS);
  return Response.json({ ...r, checkoutUrl: `${base}/checkout/${r.orderId}` });
});
