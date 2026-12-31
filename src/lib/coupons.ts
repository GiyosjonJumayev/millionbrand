import crypto from "node:crypto";
import { cookies } from "next/headers";
import { audit, db } from "./db";
import { HttpError } from "./auth";
import { brandById, type Brand } from "./brands";
import { settingsOf } from "./booking";
import { addDays, localAt, momentOf } from "./bookingRules";
import { marketOf } from "./markets";
import { cleanCode, COUPON_DAYS, type TillCoupon } from "./couponRules";
import type { Offer } from "./community";

/**
 * Coupons used in the shop. A visitor takes a personal coupon from an offer on the brand's page and shows its QR code.
 * The shop scans it on any phone that has the shop's private link (the "till") and marks it as used, once. Owners see how
 * many customers came this way and what they spent. Customers give no name or number: a random id in a cookie keeps
 * it to one coupon per offer and device.
 */

export type Coupon = { id: number; offer_id: number; brand_id: number; code: string; device: string; valid_until: string; used_at: string | null; amount: number | null; created_at: string };
export type CouponWithOffer = Coupon & { title: string; details: string };

const DEVICE = "mb_coupons";
const TILL = "mb_till";
const YEAR = 365 * 24 * 60 * 60;
const jarOptions = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: YEAR };
const UNDO_MINUTES = 10;

// No 0/O, 1/I/L: people read these out and type them in.
const LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from({ length: 8 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join("");

/** Today's date on the business's own clock. */
export const shopToday = (b: Pick<Brand, "country" | "booking">) => localAt(Date.now(), settingsOf(b).tz).date;

const WITH_OFFER = "SELECT c.*, o.title, o.details FROM coupons c JOIN brand_offers o ON o.id = c.offer_id";
export const couponByCode = (code: unknown) => {
  const c = cleanCode(code);
  return c ? (db().prepare(`${WITH_OFFER} WHERE c.code = ?`).get(c) as CouponWithOffer | undefined) : undefined;
};

// ---------- Customers ----------

export const deviceId = async () => (await cookies()).get(DEVICE)?.value ?? null;

/** Coupons that count against an offer's limit: used ones, and ones somebody can still use. */
const countTaken = (offerId: number, today: string) =>
  (db().prepare("SELECT COUNT(*) n FROM coupons WHERE offer_id = ? AND (used_at IS NOT NULL OR valid_until >= ?)").get(offerId, today) as { n: number }).n;

export type CouponState = { mine: { code: string; used: boolean } | null; gone: boolean };
/** For each coupon offer: whether this visitor has one already, and whether any are left. */
export function couponStates(b: Brand, offers: Offer[], device: string | null): Record<number, CouponState> {
  const today = shopToday(b);
  return Object.fromEntries(offers.filter((o) => o.coupon).map((o) => {
    const c = device ? (db().prepare("SELECT code, used_at, valid_until FROM coupons WHERE offer_id = ? AND device = ?").get(o.id, device) as Pick<Coupon, "code" | "used_at" | "valid_until"> | undefined) : undefined;
    const mine = c && (c.used_at || c.valid_until >= today) ? { code: c.code, used: !!c.used_at } : null;
    return [o.id, { mine, gone: o.max_coupons != null && countTaken(o.id, today) >= o.max_coupons }];
  }));
}

/** Gives this device its coupon, or the one it already has. */
export async function takeCoupon(offerId: unknown): Promise<string> {
  const jar = await cookies();
  const known = jar.get(DEVICE)?.value;
  const device = known && /^[0-9a-f]{32}$/.test(known) ? known : crypto.randomBytes(16).toString("hex");
  const d = db();
  const code = d.transaction(() => {
    const o = d.prepare("SELECT * FROM brand_offers WHERE id = ? AND coupon = 1").get(Number(offerId)) as (Offer & { brand_id: number; active: number }) | undefined;
    const b = o && brandById(o.brand_id);
    if (!o || !b || b.status !== "live") throw new HttpError(404, "This offer has ended.");
    const today = shopToday(b);
    const had = d.prepare("SELECT * FROM coupons WHERE offer_id = ? AND device = ?").get(o.id, device) as Coupon | undefined;
    if (had && (had.used_at || had.valid_until >= today)) return had.code;
    if (!o.active || (o.ends_at && o.ends_at < today)) throw new HttpError(409, "This offer has ended.");
    if (o.max_coupons != null && countTaken(o.id, today) >= o.max_coupons) throw new HttpError(409, "All coupons for this offer are taken.");
    // The last one ran out unused. It stays in the owner's numbers, and this device gets a new one.
    if (had) d.prepare("UPDATE coupons SET device = device || ':' || id WHERE id = ?").run(had.id);
    const last = addDays(today, o.days);
    const until = o.ends_at && o.ends_at < last ? o.ends_at : last;
    const fresh = newCode();
    d.prepare("INSERT INTO coupons (offer_id, brand_id, code, device, valid_until) VALUES (?,?,?,?,?)").run(o.id, b.id, fresh, device, until);
    return fresh;
  }).immediate();
  jar.set(DEVICE, device, jarOptions);
  return code;
}

/** This device's coupons that can still be used, soonest to run out first. */
export function couponsOn(device: string | null) {
  if (!device) return [];
  const rows = db().prepare(`${WITH_OFFER} WHERE c.device = ? AND c.used_at IS NULL AND c.valid_until >= date('now', '-1 day') ORDER BY c.valid_until, c.id LIMIT 100`).all(device) as CouponWithOffer[];
  return rows.flatMap((c) => {
    const brand = brandById(c.brand_id);
    return brand?.status === "live" && c.valid_until >= shopToday(brand) ? [{ ...c, brand }] : [];
  });
}

// ---------- The shop ----------

/** The key in the shop's private link. Made the first time it is needed. */
export function tillKey(brandId: number): string {
  const d = db();
  d.prepare("INSERT OR IGNORE INTO coupon_tills (brand_id, key) VALUES (?,?)").run(brandId, crypto.randomBytes(18).toString("base64url"));
  return (d.prepare("SELECT key FROM coupon_tills WHERE brand_id = ?").get(brandId) as { key: string }).key;
}
/** A lost phone or a former employee: the old link stops working. */
export function renewTill(brandId: number, userId: number) {
  db().prepare("DELETE FROM coupon_tills WHERE brand_id = ?").run(brandId);
  audit(userId, "till_renew", "brand", brandId);
  return tillKey(brandId);
}
export function brandByTill(key: string | undefined): Brand | undefined {
  if (!key || !/^[\w-]{24}$/.test(key)) return undefined;
  const r = db().prepare("SELECT brand_id FROM coupon_tills WHERE key = ?").get(key) as { brand_id: number } | undefined;
  const b = r && brandById(r.brand_id);
  return b && b.status !== "hidden" ? b : undefined;
}
/** Remembers the shop on this phone, so a coupon scanned with the phone's own camera opens the till too. */
export const rememberTill = async (key: string) => void (await cookies()).set(TILL, key, jarOptions);
export const tillOnDevice = async () => (await cookies()).get(TILL)?.value;

const forTill = (c: CouponWithOffer, b: Brand): TillCoupon => ({
  code: c.code, title: c.title, details: c.details, until: c.valid_until, usedAt: c.used_at, amount: c.amount,
  state: c.used_at ? "used" : c.valid_until < shopToday(b) ? "expired" : "ok",
});
function own(b: Brand, code: unknown) {
  const c = couponByCode(code);
  if (!c || c.brand_id !== b.id) throw new HttpError(404, "We didn't find this coupon. It may be for another business, or the code has a typing mistake.");
  return c;
}
export const checkCoupon = (b: Brand, code: unknown) => forTill(own(b, code), b);

/** Marks a coupon as used. Two phones pressing at once: only the first one counts. */
export function redeemCoupon(b: Brand, code: unknown, amount: unknown): TillCoupon {
  const c = own(b, code);
  const text = String(amount ?? "").replace(/[\s,.'’]/g, "");
  if (text && !/^\d{1,11}$/.test(text)) throw new HttpError(400, "Write the bill as a whole number, without letters.");
  const r = db().prepare("UPDATE coupons SET used_at = datetime('now'), amount = ? WHERE id = ? AND used_at IS NULL AND valid_until >= ?").run(Number(text) || null, c.id, shopToday(b));
  if (!r.changes) throw new HttpError(409, own(b, code).used_at ? "This coupon was already used." : "This coupon has run out.");
  return checkCoupon(b, code);
}
/** The cashier pressed the wrong button. */
export function undoCoupon(b: Brand, code: unknown): TillCoupon {
  const c = own(b, code);
  const r = db().prepare(`UPDATE coupons SET used_at = NULL, amount = NULL WHERE id = ? AND used_at > datetime('now', '-${UNDO_MINUTES} minutes')`).run(c.id);
  if (!r.changes) throw new HttpError(409, "It's too late to undo this.");
  return checkCoupon(b, code);
}

// ---------- Numbers for the owner ----------

export const currencyOf = (b: Pick<Brand, "country">) => marketOf(b.country).currency;

const sqlTime = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");
export function usedToday(b: Brand) {
  const { tz } = settingsOf(b);
  return (db().prepare("SELECT COUNT(*) n FROM coupons WHERE brand_id = ? AND used_at >= ?").get(b.id, sqlTime(momentOf(shopToday(b), 0, tz))) as { n: number }).n;
}

export type CouponTotals = { taken: number; used: number; sum: number };
/** Coupons taken and used, and the bills written down, between two moments counted in days before now. */
export function couponTotals(brandId: number, from: number, to = 0): CouponTotals {
  const a = sqlTime(Date.now() - from * 864e5), b = sqlTime(Date.now() - to * 864e5 + (to ? 0 : 1000));
  return db().prepare(
    `SELECT COALESCE(SUM(created_at >= @a AND created_at < @b), 0) taken, COALESCE(SUM(used_at >= @a AND used_at < @b), 0) used,
       COALESCE(SUM(CASE WHEN used_at >= @a AND used_at < @b THEN amount END), 0) sum FROM coupons WHERE brand_id = @id`
  ).get({ a, b, id: brandId }) as CouponTotals;
}

export type OfferTotals = CouponTotals & { id: number; title: string; active: number };
/** Every coupon offer the brand has made, ended ones included. */
export const totalsByOffer = (brandId: number) => db().prepare(
  `SELECT o.id, o.title, o.active AND (o.ends_at IS NULL OR o.ends_at >= date('now')) active, COUNT(c.id) taken, COUNT(c.used_at) used, COALESCE(SUM(c.amount), 0) sum
   FROM brand_offers o LEFT JOIN coupons c ON c.offer_id = o.id WHERE o.brand_id = ? AND o.coupon = 1 GROUP BY o.id ORDER BY o.id DESC LIMIT 50`
).all(brandId) as OfferTotals[];

export const lastUsed = (brandId: number, limit = 20) =>
  db().prepare(`${WITH_OFFER} WHERE c.brand_id = ? AND c.used_at IS NOT NULL ORDER BY c.used_at DESC, c.id DESC LIMIT ?`).all(brandId, limit) as CouponWithOffer[];

/** The coupon part of a new offer, checked. */
export function couponInput(input: Record<string, unknown>, ends: string | null, b: Brand) {
  if (!input.coupon) return { coupon: 0, days: 14, max: null };
  const days = COUPON_DAYS.find((n) => n === Number(input.days)) ?? 14;
  const raw = String(input.max_coupons ?? "").trim();
  const max = raw ? Number(raw) : null;
  if (max !== null && !(Number.isInteger(max) && max >= 1 && max <= 100_000)) throw new HttpError(400, "The number of coupons must be between 1 and 100,000.");
  if (ends && ends < shopToday(b)) throw new HttpError(400, "The end date has already passed.");
  return { coupon: 1, days, max };
}
