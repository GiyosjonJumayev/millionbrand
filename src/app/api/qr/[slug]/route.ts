import QRCode from "qrcode";
import { brandBySlug } from "@/lib/brands";
import { CODE } from "@/lib/campaigns";
import { isLocale } from "@/i18n/config";

// QR code (SVG) that opens a brand's page, for shop windows, menus and business cards.
export async function GET(req: Request, ctx: RouteContext<"/api/qr/[slug]">) {
  const b = brandBySlug((await ctx.params).slug);
  if (!b || b.status !== "live") return new Response("not found", { status: 404 });
  const u = new URL(req.url);
  const lang = u.searchParams.get("lang");
  // A campaign code, so scans of this poster or flyer are counted apart.
  const c = CODE.exec(u.searchParams.get("c") ?? "")?.[0];
  const site = process.env.SITE_URL ?? u.origin;
  const svg = await QRCode.toString(`${site}/${isLocale(lang) ? lang : "uz"}/b/${b.slug}${c ? `?c=${c}` : ""}`, { type: "svg", margin: 2, errorCorrectionLevel: "M", color: { dark: "#0b1220", light: "#ffffff" } });
  return new Response(svg, {
    headers: {
      "Content-Type": "image/svg+xml",
      "Cache-Control": "public, max-age=86400",
      ...(u.searchParams.has("download") ? { "Content-Disposition": `attachment; filename="${b.slug}-qr.svg"` } : {}),
    },
  });
}
