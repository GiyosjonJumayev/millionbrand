import { handle, requireAdmin } from "@/lib/auth";
import { giveSpot } from "@/lib/gifts";
import { notifyBrandTeam } from "@/lib/telegram";
import { getDict } from "@/i18n/dict";
import { fill, isLocale } from "@/i18n/config";

// Puts a brand on the wall free of charge, live at once.
export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const { brandId, x, y, w, h, note } = await req.json();
  const { placementId, brand, token } = giveSpot(admin, Number(brandId), { x: Number(x), y: Number(y), w: Number(w), h: Number(h) }, String(note ?? ""));
  if (!token) {
    const site = process.env.SITE_URL ?? new URL(req.url).origin;
    await notifyBrandTeam(brand.id, (l) => {
      const lang = isLocale(l) ? l : "uz";
      return fill(getDict(lang).tg.approved, { brand: brand.name, url: `${site}/${lang}/b/${brand.slug}` });
    });
  }
  return Response.json({ placementId, slug: brand.slug, token });
});
