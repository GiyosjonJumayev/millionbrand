import { db } from "@/lib/db";
import { handle, requireUser, HttpError } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";

// Marks a message read or unread. Only people who manage the brand can.
export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/enquiries/[id]">) => {
  const user = await requireUser();
  const id = Number((await ctx.params).id);
  const e = db().prepare("SELECT brand_id FROM enquiries WHERE id = ?").get(id) as { brand_id: number } | undefined;
  if (!e || !canManage(user, brandById(e.brand_id))) throw new HttpError(404, "Not available.");
  const { read } = await req.json();
  db().prepare("UPDATE enquiries SET read_at = ? WHERE id = ?").run(read ? new Date().toISOString() : null, id);
  return Response.json({ ok: true });
});
