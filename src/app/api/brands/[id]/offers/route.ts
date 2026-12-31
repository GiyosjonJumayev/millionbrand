import { db, audit } from "@/lib/db";
import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById, type Brand } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { screenBrand } from "@/lib/screening";
import { followerCount } from "@/lib/followers";
import { hasContact } from "@/lib/links";
import { couponInput } from "@/lib/coupons";

async function managed(ctx: RouteContext<"/api/brands/[id]/offers">) {
  const user = await requireUser();
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  return { user, brand };
}

// An offer, promo code or coupon shown on the brand page, e.g. "10% off your first order".
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/offers">) => {
  const { user, brand } = await managed(ctx);
  const b = await req.json();
  const title = String(b.title ?? "").trim().slice(0, 80);
  const details = String(b.details ?? "").trim().slice(0, 400);
  const code = String(b.code ?? "").trim().slice(0, 30);
  const ends = /^\d{4}-\d{2}-\d{2}$/.test(String(b.ends_at ?? "")) ? String(b.ends_at) : null;
  if (title.length < 3) throw new HttpError(400, "Please give the offer a title.");
  if ((db().prepare("SELECT COUNT(*) n FROM brand_offers WHERE brand_id = ? AND active = 1 AND (ends_at IS NULL OR ends_at >= date('now'))").get(brand.id) as { n: number }).n >= 5)
    throw new HttpError(400, "A brand can show up to 5 offers at a time.");
  const c = couponInput(b, ends, brand);
  // The same prohibited-word check as the review queue.
  const flags = await screenBrand({ ...brand, name: "", tagline: title, description: details, website: "", i18n: "{}", verified: 1, logo_file: null } as Brand);
  if (flags.some((f) => f.kind === "banned")) throw new HttpError(400, "This offer mentions something that is not allowed on Million Brands.");
  // Followers get the offer as a message from our bot, so nothing may come along that an admin hasn't checked.
  const tell = b.tell === true && followerCount(brand.id) > 0;
  if (tell && hasContact(`${title}\n${details}\n${c.coupon ? "" : code}`)) throw new HttpError(400, "To send this offer to followers, leave out links, @names, and phone and card numbers. The message has a button that opens your page.");
  const id = Number(db().prepare("INSERT INTO brand_offers (brand_id, title, details, code, ends_at, coupon, days, max_coupons, tell) VALUES (?,?,?,?,?,?,?,?,?)").run(brand.id, title, details, c.coupon ? "" : code, ends, c.coupon, c.days, c.max, tell ? 1 : 0).lastInsertRowid);
  audit(user.id, "offer_create", "brand", brand.id, { offer: id });
  return Response.json({ ok: true, id });
});

export const DELETE = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/offers">) => {
  const { user, brand } = await managed(ctx);
  const offer = Number(new URL(req.url).searchParams.get("offer"));
  db().prepare("UPDATE brand_offers SET active = 0 WHERE id = ? AND brand_id = ?").run(offer, brand.id);
  audit(user.id, "offer_end", "brand", brand.id, { offer });
  return Response.json({ ok: true });
});
