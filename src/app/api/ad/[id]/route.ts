import { adById, countClick } from "@/lib/ads";
import { clientIp, hit } from "@/lib/ratelimit";
import { isLocale, DEFAULT_LOCALE } from "@/i18n/config";

// A click on an ad: counted once per visitor per hour, then on to the brand's page.
export async function GET(req: Request, ctx: RouteContext<"/api/ad/[id]">) {
  const id = Number((await ctx.params).id);
  const url = new URL(req.url);
  const lang = isLocale(url.searchParams.get("lang")) ? url.searchParams.get("lang")! : DEFAULT_LOCALE;
  const ad = Number.isInteger(id) ? adById(id) : undefined;
  if (!ad) return Response.redirect(new URL(`/${lang}/brands`, url), 303);
  const bot = /bot|crawl|spider|preview|slurp/i.test(req.headers.get("user-agent") ?? "");
  if (!bot && hit(`adclick:${id}:${clientIp(req)}`, 1, 3600)) countClick(id);
  return new Response(null, { status: 303, headers: { Location: `/${lang}/b/${ad.slug}`, "Cache-Control": "no-store" } });
}
