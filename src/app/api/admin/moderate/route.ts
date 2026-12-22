import { handle, requireAdmin, HttpError } from "@/lib/auth";
import { moderate } from "@/lib/inventory";
import { db } from "@/lib/db";
import { notifyBrandTeam } from "@/lib/telegram";
import { getDict } from "@/i18n/dict";
import { fill, isLocale } from "@/i18n/config";

export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const { placementId, decision, notes } = await req.json();
  if (decision !== "approved" && decision !== "rejected") throw new HttpError(400, "Choose approve or reject.");
  if (decision === "rejected" && !String(notes ?? "").trim()) throw new HttpError(400, "Please give the advertiser a reason.");
  moderate(admin.id, Number(placementId), decision, String(notes ?? "").slice(0, 1000));
  const b = db().prepare("SELECT b.id, b.name, b.slug FROM placements p JOIN brands b ON b.id = p.brand_id WHERE p.id = ?").get(Number(placementId)) as { id: number; name: string; slug: string };
  const site = process.env.SITE_URL ?? new URL(req.url).origin;
  await notifyBrandTeam(b.id, (l) => {
    const lang = isLocale(l) ? l : "uz";
    const tg = getDict(lang).tg;
    return decision === "approved"
      ? fill(tg.approved, { brand: b.name, url: `${site}/${lang}/b/${b.slug}` })
      : fill(tg.rejected, { brand: b.name, notes: String(notes ?? "") });
  });
  return Response.json({ ok: true });
});
