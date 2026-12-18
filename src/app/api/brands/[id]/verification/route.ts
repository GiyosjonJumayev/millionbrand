import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { submitVerification } from "@/lib/verification";
import { limit } from "@/lib/ratelimit";

// The owner (or a team member) sends the company's documents for the verified badge.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/verification">) => {
  const user = await requireUser();
  limit(req, "verify", 5, 60 * 60, String(user.id));
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  if (brand.verified) throw new HttpError(409, "This brand is already verified.");
  const id = await submitVerification(user, brand.id, await req.formData());
  return Response.json({ ok: true, id });
});
