import { handle, HttpError, requireUser } from "@/lib/auth";
import { lookAtAddress } from "@/lib/addressJobs";
import { brandById } from "@/lib/brands";
import { addressOf, askAddress, giveUpAddress } from "@/lib/domains";
import { tellAddressAdmins } from "@/lib/notices";
import { limit } from "@/lib/ratelimit";
import { canManage } from "@/lib/team";

type Ctx = RouteContext<"/api/brands/[id]/address">;

async function mine(ctx: Ctx) {
  const user = await requireUser();
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  return { user, brand };
}

// { host } names the page's own web address; an admin then connects it.
export const PUT = handle(async (req: Request, ctx: Ctx) => {
  const { user, brand } = await mine(ctx);
  limit(req, "address", 20, 60 * 60, String(user.id));
  const asked = askAddress(user, brand, (await req.json()).host);
  if (asked) await tellAddressAdmins(asked.host, brand.name);
  return Response.json({ ok: true });
});

// Looks at the records and the address now.
export const POST = handle(async (req: Request, ctx: Ctx) => {
  const { user, brand } = await mine(ctx);
  limit(req, "address-check", 30, 60 * 60, String(user.id));
  const a = addressOf(brand.id);
  if (!a) throw new HttpError(404, "Not available.");
  const now = await lookAtAddress(a.id);
  return Response.json({ ok: true, status: now?.status ?? a.status, seen: JSON.parse(now?.seen ?? a.seen) });
});

export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  const { user, brand } = await mine(ctx);
  giveUpAddress(user, brand.id);
  return Response.json({ ok: true });
});
