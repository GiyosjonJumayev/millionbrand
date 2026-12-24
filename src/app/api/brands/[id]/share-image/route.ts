import { handle, requireUser, HttpError } from "@/lib/auth";
import { brandById, isUnclaimed, placementsFor } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { limit } from "@/lib/ratelimit";
import { siteUrl } from "@/lib/mail";
import { shareImage } from "@/lib/shareImage";
import { isShareFormat } from "@/lib/shareFormats";
import { getDict } from "@/i18n/dict";
import { isLocale } from "@/i18n/config";

// The "We're on the wall" picture as a PNG, for the brand's own team to post.
export const GET = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/share-image">) => {
  const user = await requireUser();
  const b = brandById(Number((await ctx.params).id));
  if (!b || !canManage(user, b) || b.status !== "live" || isUnclaimed(b)) throw new HttpError(404, "Brand not found.");
  const q = new URL(req.url).searchParams;
  const format = q.get("format"), lang = q.get("lang");
  if (!isShareFormat(format)) throw new HttpError(404, "Not available.");
  limit(req, "share-image", 120, 600, String(user.id)); // drawing one is real work for the server
  const onWall = placementsFor(b.id).some((p) => p.status === "live");
  const address = `${new URL(siteUrl(req)).host}/b/${b.slug}`;
  const img = await shareImage(b, format, onWall, address, getDict(isLocale(lang) ? lang : "uz"));
  return new Response(await img.arrayBuffer(), {
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "private, max-age=86400",
      ...(q.has("download") ? { "Content-Disposition": `attachment; filename="${b.slug}-${format}.png"` } : {}),
    },
  });
});
