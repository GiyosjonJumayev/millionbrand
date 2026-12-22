import { db, audit } from "@/lib/db";
import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";

// The brand answers a published review once (editing the answer is allowed).
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/reviews/[id]">) => {
  const user = await requireUser();
  const id = Number((await ctx.params).id);
  const r = db().prepare("SELECT brand_id, status FROM reviews WHERE id = ?").get(id) as { brand_id: number; status: string } | undefined;
  if (!r || r.status !== "approved" || !canManage(user, brandById(r.brand_id))) throw new HttpError(404, "Not available.");
  const reply = String((await req.json()).reply ?? "").trim().slice(0, 1000);
  if (reply.length < 2) throw new HttpError(400, "Please write a reply.");
  db().prepare("UPDATE reviews SET reply = ?, reply_at = datetime('now') WHERE id = ?").run(reply, id);
  audit(user.id, "review_reply", "brand", r.brand_id, { review: id });
  return Response.json({ ok: true });
});
