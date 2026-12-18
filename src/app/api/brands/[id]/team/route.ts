import { db, audit } from "@/lib/db";
import { handle, requireUser, HttpError } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { invite } from "@/lib/team";

async function ownerOnly(ctx: RouteContext<"/api/brands/[id]/team">) {
  const user = await requireUser();
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || (brand.user_id !== user.id && user.role !== "admin")) throw new HttpError(403, "Only the owner can manage the team.");
  return { user, brand };
}

// Invite by email. Existing users get access now; others when they sign up with that email.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/team">) => {
  const { user, brand } = await ownerOnly(ctx);
  const { email } = await req.json();
  return Response.json(invite(user, brand, String(email ?? "")));
});

export const DELETE = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/team">) => {
  const { user, brand } = await ownerOnly(ctx);
  const { userId, inviteId } = await req.json();
  if (userId) db().prepare("DELETE FROM brand_members WHERE brand_id = ? AND user_id = ?").run(brand.id, Number(userId));
  if (inviteId) db().prepare("DELETE FROM brand_invites WHERE brand_id = ? AND id = ?").run(brand.id, Number(inviteId));
  audit(user.id, "remove_member", "brand", brand.id);
  return Response.json({ ok: true });
});
