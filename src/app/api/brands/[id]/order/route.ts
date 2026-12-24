import { handle, HttpError } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { botCheck, limit } from "@/lib/ratelimit";
import { siteUrl } from "@/lib/mail";
import { placeOrder } from "@/lib/catalog";
import { campaignLead } from "@/lib/campaigns";

// A visitor's order request from the brand's catalog. No account needed; prices come from the catalog.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/order">) => {
  limit(req, "order", 5, 10 * 60);
  const body = await req.json();
  botCheck(body);
  const brand = brandById(Number((await ctx.params).id));
  if (!brand) throw new HttpError(404, "Brand not found.");
  await placeOrder(brand, body, siteUrl(req));
  campaignLead(brand.id, body.campaign);
  return Response.json({ ok: true });
});
