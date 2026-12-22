import { handle, requireUser, HttpError } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { reserve } from "@/lib/inventory";
import { canManage } from "@/lib/team";
import { limit } from "@/lib/ratelimit";
import { isLocale, DEFAULT_LOCALE } from "@/i18n/config";

// Holds the chosen area for 15 minutes and opens a checkout.
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  // Holds block space for 15 minutes, so cap them to stop anyone locking up the wall.
  limit(req, "hold", 30, 60 * 60, String(user.id));
  const { brandId, x, y, w, h, lang } = await req.json();
  const brand = brandById(Number(brandId));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  const r = reserve(user.id, brand.id, { x: Number(x), y: Number(y), w: Number(w), h: Number(h) });
  // Payment pages come back to the buyer's language.
  const base = `${new URL(req.url).origin}/${isLocale(lang) ? lang : DEFAULT_LOCALE}`;
  return Response.json({ ...r, checkoutUrl: `${base}/checkout/${r.orderId}` });
});
