import { db, audit } from "@/lib/db";
import { handle, HttpError, requireAdmin } from "@/lib/auth";

export const POST = handle(async (req: Request, ctx: RouteContext<"/api/admin/reviews/[id]">) => {
  const admin = await requireAdmin();
  const id = Number((await ctx.params).id);
  const { decision } = await req.json();
  if (decision !== "approved" && decision !== "rejected") throw new HttpError(400, "Choose approve or reject.");
  const r = db().prepare("UPDATE reviews SET status = ?, decided_by = ? WHERE id = ?").run(decision, admin.id, id);
  if (!r.changes) throw new HttpError(404, "Not available.");
  audit(admin.id, `review_${decision}`, "review", id);
  return Response.json({ ok: true });
});
