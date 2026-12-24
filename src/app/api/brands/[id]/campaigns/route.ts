import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { limit } from "@/lib/ratelimit";
import { addCampaign, campaignsOf, removeCampaign } from "@/lib/campaigns";

async function owned(req: Request, ctx: RouteContext<"/api/brands/[id]/campaigns">) {
  const user = await requireUser();
  limit(req, "campaign", 120, 60 * 60, String(user.id));
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  return { user, brand };
}

// { name } makes a campaign link. Returns the brand's campaigns, newest first.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/campaigns">) => {
  const { user, brand } = await owned(req, ctx);
  addCampaign(brand, user.id, (await req.json()).name);
  return Response.json({ campaigns: campaignsOf(brand.id) });
});

// ?id=N removes one. Its link keeps opening the page.
export const DELETE = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/campaigns">) => {
  const { user, brand } = await owned(req, ctx);
  removeCampaign(brand.id, user.id, Number(new URL(req.url).searchParams.get("id")));
  return Response.json({ campaigns: campaignsOf(brand.id) });
});
