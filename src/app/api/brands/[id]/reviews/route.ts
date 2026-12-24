import { db, audit } from "@/lib/db";
import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById, isUnclaimed } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { limit, botCheck } from "@/lib/ratelimit";

// A signed-in visitor rates a brand. Reviews wait for moderation before they show.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/reviews">) => {
  const user = await requireUser();
  limit(req, "review", 5, 60 * 60, String(user.id));
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || brand.status !== "live" || isUnclaimed(brand)) throw new HttpError(404, "Brand not found.");
  if (canManage(user, brand) && user.role !== "admin") throw new HttpError(403, "You can't review a brand you manage.");
  const b = await req.json();
  botCheck(b);
  const rating = Number(b.rating);
  const body = String(b.body ?? "").trim().slice(0, 1500);
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) throw new HttpError(400, "Choose 1 to 5 stars.");
  if (body.length < 10) throw new HttpError(400, "Please write a few words about your experience.");
  const r = db().prepare(
    `INSERT INTO reviews (brand_id, user_id, rating, body) VALUES (?,?,?,?)
     ON CONFLICT(brand_id, user_id) DO UPDATE SET rating = excluded.rating, body = excluded.body, status = 'pending', reply = NULL, reply_at = NULL, created_at = datetime('now')`
  ).run(brand.id, user.id, rating, body);
  audit(user.id, "review", "brand", brand.id, { rating });
  return Response.json({ ok: true, id: Number(r.lastInsertRowid) });
});
