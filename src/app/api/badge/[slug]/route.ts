import { brandBySlug } from "@/lib/brands";
import { getDict } from "@/i18n/dict";
import { isLocale } from "@/i18n/config";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// "Find us on Million Brands" badge for a brand's own website.
export async function GET(req: Request, ctx: RouteContext<"/api/badge/[slug]">) {
  const b = brandBySlug((await ctx.params).slug);
  if (!b || b.status !== "live") return new Response("not found", { status: 404 });
  const lang = new URL(req.url).searchParams.get("lang");
  const t = getDict(isLocale(lang) ? lang : "uz").owner;
  const label = esc(t.badgeLine), name = esc(b.name.length > 28 ? b.name.slice(0, 27) + "…" : b.name);
  const w = 240;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="56" viewBox="0 0 ${w} 56" role="img" aria-label="${label}: ${name}">
  <rect width="${w}" height="56" rx="12" fill="#0d1d5c"/>
  <g transform="translate(14 14)">
    <rect width="12" height="12" rx="2" fill="#fff"/><rect x="15" width="12" height="12" rx="2" fill="#ffc21a"/>
    <rect y="15" width="12" height="12" rx="2" fill="#fff"/><rect x="15" y="15" width="12" height="12" rx="2" fill="#fff"/>
  </g>
  <text x="54" y="24" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="11" fill="#b8caff">${label}</text>
  <text x="54" y="41" font-family="Inter,Segoe UI,Arial,sans-serif" font-size="14" font-weight="700" fill="#fff">${name}</text>
</svg>`;
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=3600" } });
}
