import { db } from "./db";

/** Offers, reviews and the treasure hunt: what visitors see on brand pages and the home page. */

export type Offer = { id: number; title: string; details: string; code: string; ends_at: string | null; coupon: number; days: number; max_coupons: number | null };
export const activeOffers = (brandId: number) =>
  db().prepare(
    `SELECT id, title, details, code, ends_at, coupon, days, max_coupons FROM brand_offers WHERE brand_id = ? AND active = 1 AND (ends_at IS NULL OR ends_at >= date('now')) ORDER BY id DESC`
  ).all(brandId) as Offer[];

export const brandsWithOffers = () =>
  new Set((db().prepare("SELECT DISTINCT brand_id FROM brand_offers WHERE active = 1 AND (ends_at IS NULL OR ends_at >= date('now'))").all() as { brand_id: number }[]).map((r) => r.brand_id));

export type Review = { id: number; rating: number; body: string; reply: string | null; created_at: string; author: string; user_id: number; status: string };

export function reviewSummary(brandId: number) {
  const r = db().prepare("SELECT AVG(rating) avg, COUNT(*) n FROM reviews WHERE brand_id = ? AND status = 'approved'").get(brandId) as { avg: number | null; n: number };
  return { avg: r.avg ? Math.round(r.avg * 10) / 10 : 0, count: r.n };
}

/** Public reviews show the first name and initial only. */
export const approvedReviews = (brandId: number, limit = 20) =>
  db().prepare(
    `SELECT r.id, r.rating, r.body, r.reply, r.created_at, r.user_id, r.status, u.name author FROM reviews r JOIN users u ON u.id = r.user_id
     WHERE r.brand_id = ? AND r.status = 'approved' ORDER BY r.id DESC LIMIT ?`
  ).all(brandId, limit).map((r) => ({ ...(r as Review), author: shortName((r as Review).author) })) as Review[];

export const myReview = (brandId: number, userId: number) =>
  db().prepare("SELECT id, rating, body, status FROM reviews WHERE brand_id = ? AND user_id = ?").get(brandId, userId) as
    | { id: number; rating: number; body: string; status: string }
    | undefined;

export function shortName(name: string) {
  const [first, second] = name.trim().split(/\s+/);
  return second ? `${first} ${second[0]}.` : first;
}

export type Hunt = { id: number; name: string; starts_at: string; ends_at: string; hints: { id: number; hint: string }[] };

export function activeHunt(): Hunt | null {
  const h = db().prepare("SELECT id, name, starts_at, ends_at FROM hunts WHERE active = 1 AND starts_at <= datetime('now') AND ends_at >= datetime('now') ORDER BY id DESC LIMIT 1").get() as
    | Omit<Hunt, "hints">
    | undefined;
  if (!h) return null;
  const hints = db().prepare("SELECT s.id, s.hint FROM hunt_spots s JOIN brands b ON b.id = s.brand_id WHERE s.hunt_id = ? AND b.status = 'live' ORDER BY s.id").all(h.id) as { id: number; hint: string }[];
  return hints.length ? { ...h, hints } : null;
}

/** The prize hidden on this brand's page, if a hunt is running. */
export function prizeOn(brandId: number) {
  return db().prepare(
    `SELECT s.id, s.prize, s.code, h.name hunt, h.id hunt_id FROM hunt_spots s JOIN hunts h ON h.id = s.hunt_id
     WHERE s.brand_id = ? AND h.active = 1 AND h.starts_at <= datetime('now') AND h.ends_at >= datetime('now') LIMIT 1`
  ).get(brandId) as { id: number; prize: string; code: string; hunt: string; hunt_id: number } | undefined;
}
