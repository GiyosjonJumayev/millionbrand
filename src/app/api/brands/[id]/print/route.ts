import { handle, requireUser, HttpError } from "@/lib/auth";
import { brandById, isUnclaimed } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { limit } from "@/lib/ratelimit";
import { siteUrl } from "@/lib/mail";
import { isPrintFormat, type PrintSay } from "@/lib/printFormats";
import { printKit, printSays } from "@/lib/printKit";
import { getDict } from "@/i18n/dict";
import { isLocale } from "@/i18n/config";

// A poster, table card or sticker with the brand's QR code, for its own team: an A4 PDF, or `&preview` for a picture of one.
export const GET = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/print">) => {
  const user = await requireUser();
  const b = brandById(Number((await ctx.params).id));
  if (!b || !canManage(user, b) || b.status !== "live" || isUnclaimed(b)) throw new HttpError(404, "Brand not found.");
  const q = new URL(req.url).searchParams;
  const format = q.get("format"), l = q.get("lang"), preview = q.has("preview");
  const lang = isLocale(l) ? l : "uz";
  const say = (q.get("say") ?? "page") as PrintSay;
  // A headline about a menu or reviews the page doesn't show would send people to nothing.
  if (!isPrintFormat(format) || !printSays(b, lang).includes(say)) throw new HttpError(404, "Not available.");
  limit(req, "print", 200, 600, String(user.id)); // drawing one is real work for the server
  const file = await printKit(b, format, say, lang, siteUrl(req).replace(/\/+$/, ""), getDict(lang), preview ? "svg" : "pdf");
  return new Response(typeof file === "string" ? file : new Uint8Array(file), {
    headers: {
      "Content-Type": preview ? "image/svg+xml" : "application/pdf",
      "Cache-Control": "private, max-age=86400",
      ...(preview ? {} : { "Content-Disposition": `attachment; filename="${b.slug}-${format}-${lang}.pdf"` }),
    },
  });
});
