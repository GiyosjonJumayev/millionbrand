import { db, audit } from "@/lib/db";
import { handle, requireAdmin } from "@/lib/auth";

// Toggle verification badge, featured placement, or hide a brand after a report.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/admin/brands/[id]">) => {
  const admin = await requireAdmin();
  const id = Number((await ctx.params).id);
  const body = await req.json();
  const d = db();
  if (typeof body.verified === "boolean") d.prepare("UPDATE brands SET verified = ? WHERE id = ?").run(body.verified ? 1 : 0, id);
  if (typeof body.featured === "boolean") d.prepare("UPDATE brands SET featured = ? WHERE id = ?").run(body.featured ? 1 : 0, id);
  if (body.status === "hidden" || body.status === "live") d.prepare("UPDATE brands SET status = ? WHERE id = ?").run(body.status, id);
  if (typeof body.closeReport === "number") d.prepare("UPDATE reports SET status = 'closed', closed_at = datetime('now'), closed_by = ? WHERE id = ?").run(admin.id, body.closeReport);
  audit(admin.id, "admin_update", "brand", id, body);
  return Response.json({ ok: true });
});
