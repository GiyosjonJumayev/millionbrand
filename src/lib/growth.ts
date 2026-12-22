import crypto from "node:crypto";
import { db, audit } from "./db";
import { HttpError } from "./auth";
import { REFERRAL_CREDIT_CENTS, centsToUzs } from "./config";

/*
 * Growth: account credit (from referrals), partner promo codes, and upgrades
 * (featured week, category sponsor) for brands already on the wall.
 */

export type OrderRow = {
  id: number; user_id: number; placement_id: number; units: number; amount_cents: number; amount_uzs: number;
  status: string; kind: "placement" | "featured" | "sponsor"; meta: string; list_cents: number | null;
  promo_code: string | null; discount_cents: number; credit_cents: number; expires_at: string | null;
};

// ---------- Credit ----------

export const creditBalance = (userId: number) =>
  (db().prepare("SELECT COALESCE(SUM(amount_cents),0) n FROM credits WHERE user_id = ?").get(userId) as { n: number }).n;

/** Spends up to `cents` of the user's credit on an order. Returns what was used. */
export function useCredit(orderId: number, userId: number, cents: number) {
  const used = Math.min(Math.max(0, creditBalance(userId)), Math.max(0, cents));
  if (used > 0) db().prepare("INSERT INTO credits (user_id, amount_cents, reason, order_id) VALUES (?,?, 'order', ?)").run(userId, -used, orderId);
  return used;
}

/** Gives back credit spent on an order that was cancelled, expired or refunded. Safe to call twice. */
export function returnCredit(orderId: number) {
  const d = db();
  const net = (d.prepare("SELECT COALESCE(SUM(amount_cents),0) n FROM credits WHERE order_id = ? AND reason IN ('order','order_returned')").get(orderId) as { n: number }).n;
  if (net >= 0) return;
  const o = d.prepare("SELECT user_id FROM orders WHERE id = ?").get(orderId) as { user_id: number };
  d.prepare("INSERT INTO credits (user_id, amount_cents, reason, order_id) VALUES (?,?, 'order_returned', ?)").run(o.user_id, -net, orderId);
}

/**
 * Takes the order's credit again when an expired order is revived by a late payment.
 * The amount to pay was fixed when the order was made, so the same credit must be available.
 */
export function reapplyCredit(orderId: number): boolean {
  const d = db();
  const o = d.prepare("SELECT user_id, credit_cents FROM orders WHERE id = ?").get(orderId) as { user_id: number; credit_cents: number };
  const net = (d.prepare("SELECT COALESCE(SUM(amount_cents),0) n FROM credits WHERE order_id = ? AND reason IN ('order','order_returned')").get(orderId) as { n: number }).n;
  if (o.credit_cents <= 0 || net < 0) return true;
  if (creditBalance(o.user_id) < o.credit_cents) return false;
  d.prepare("INSERT INTO credits (user_id, amount_cents, reason, order_id) VALUES (?,?, 'order', ?)").run(o.user_id, -o.credit_cents, orderId);
  return true;
}

// ---------- Referrals ----------

export function refCode(userId: number) {
  const d = db();
  const u = d.prepare("SELECT ref_code FROM users WHERE id = ?").get(userId) as { ref_code: string | null };
  if (u.ref_code) return u.ref_code;
  for (;;) {
    const code = crypto.randomBytes(4).toString("base64url").replace(/[-_]/g, "x").slice(0, 6).toUpperCase();
    try {
      d.prepare("UPDATE users SET ref_code = ? WHERE id = ? AND ref_code IS NULL").run(code, userId);
      return (d.prepare("SELECT ref_code FROM users WHERE id = ?").get(userId) as { ref_code: string }).ref_code;
    } catch { /* code taken: try another */ }
  }
}

/** On sign-up with someone's invite code. */
export function setReferrer(userId: number, code: unknown) {
  if (typeof code !== "string" || !/^[A-Z0-9]{4,12}$/i.test(code)) return;
  const r = db().prepare("SELECT id FROM users WHERE ref_code = ?").get(code.toUpperCase()) as { id: number } | undefined;
  if (!r || r.id === userId) return;
  db().prepare("UPDATE users SET referred_by = ? WHERE id = ? AND referred_by IS NULL").run(r.id, userId);
}

/** After any paid order: the first payment of an invited business rewards both sides once. */
export function rewardReferral(userId: number, orderId: number) {
  const d = db();
  const u = d.prepare("SELECT referred_by FROM users WHERE id = ?").get(userId) as { referred_by: number | null };
  if (!u?.referred_by) return;
  if (d.prepare("SELECT 1 FROM credits WHERE user_id = ? AND reason = 'referred'").get(userId)) return;
  d.prepare("INSERT INTO credits (user_id, amount_cents, reason, order_id) VALUES (?,?, 'referred', ?)").run(userId, REFERRAL_CREDIT_CENTS, orderId);
  d.prepare("INSERT INTO credits (user_id, amount_cents, reason, order_id) VALUES (?,?, 'referral', ?)").run(u.referred_by, REFERRAL_CREDIT_CENTS, orderId);
  audit(null, "referral_reward", "user", u.referred_by, { invited: userId, orderId });
}

export function referralStats(userId: number) {
  const d = db();
  const invited = (d.prepare("SELECT COUNT(*) n FROM users WHERE referred_by = ?").get(userId) as { n: number }).n;
  const rewarded = (d.prepare("SELECT COUNT(*) n FROM credits WHERE user_id = ? AND reason = 'referral'").get(userId) as { n: number }).n;
  const history = d.prepare("SELECT amount_cents, reason, order_id, created_at FROM credits WHERE user_id = ? ORDER BY id DESC LIMIT 20").all(userId) as
    { amount_cents: number; reason: string; order_id: number | null; created_at: string }[];
  return { invited, rewarded, balance: creditBalance(userId), history };
}

// ---------- Promo codes ----------

export type Promo = { code: string; percent: number; partner: string; max_uses: number | null; expires_at: string | null; active: number };

export const promoUses = (code: string) =>
  (db().prepare("SELECT COUNT(*) n FROM orders WHERE promo_code = ? AND status IN ('pending','paid')").get(code) as { n: number }).n;

export function validPromo(raw: unknown): Promo {
  const code = String(raw ?? "").trim().toUpperCase();
  const p = db().prepare("SELECT * FROM promo_codes WHERE code = ?").get(code) as Promo | undefined;
  if (!p || !p.active || (p.expires_at && p.expires_at < new Date().toISOString().slice(0, 10)) || (p.max_uses != null && promoUses(code) >= p.max_uses))
    throw new HttpError(400, "That code is not valid or has run out.");
  return p;
}

/**
 * Applies a partner code to a pending order before any payment has started.
 * Credit is recalculated on the new total. Returns the new amount.
 */
export function applyPromo(orderId: number, userId: number, raw: unknown) {
  const d = db();
  return d.transaction(() => {
    const o = d.prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?").get(orderId, userId) as OrderRow | undefined;
    if (!o || o.status !== "pending") throw new HttpError(404, "No open order to cancel.");
    if (o.promo_code) throw new HttpError(409, "A code is already applied to this order.");
    const started =
      d.prepare("SELECT 1 FROM payme_transactions WHERE order_id = ?").get(orderId) || d.prepare("SELECT 1 FROM click_transactions WHERE order_id = ?").get(orderId);
    if (started) throw new HttpError(409, "A payment has already started for this order.");
    const p = validPromo(raw);
    const list = o.list_cents ?? o.amount_cents;
    const discount = Math.round((list * p.percent) / 100);
    returnCredit(orderId);
    const credit = useCredit(orderId, userId, list - discount);
    const amount = list - discount - credit;
    d.prepare("UPDATE orders SET promo_code = ?, discount_cents = ?, credit_cents = ?, amount_cents = ?, amount_uzs = ? WHERE id = ?")
      .run(p.code, discount, credit, amount, centsToUzs(amount), orderId);
    audit(userId, "promo_applied", "order", orderId, { code: p.code, discount });
    return { amount, discount, credit };
  })();
}

// ---------- Upgrades ----------

const sqlNow = () => (db().prepare("SELECT datetime('now') t").get() as { t: string }).t;

/** When a new sponsorship of this category can start: now, or when the last booked one ends. */
export function nextSponsorStart(category: string) {
  const r = db().prepare("SELECT MAX(ends_at) e FROM sponsorships WHERE category = ? AND status IN ('held','active') AND ends_at > datetime('now')").get(category) as { e: string | null };
  return r.e ?? sqlNow();
}

export function holdSponsorship(orderId: number, brandId: number, category: string, weeks: number) {
  const start = nextSponsorStart(category);
  db().prepare("INSERT INTO sponsorships (category, brand_id, order_id, starts_at, ends_at, status) VALUES (?,?,?,?, datetime(?, ?), 'held')")
    .run(category, brandId, orderId, start, start, `+${weeks * 7} days`);
}

export const releaseSponsorship = (orderId: number) =>
  db().prepare("UPDATE sponsorships SET status = 'cancelled' WHERE order_id = ? AND status = 'held'").run(orderId);

/** Gives the buyer what the upgrade order paid for. */
export function activateUpgrade(o: OrderRow) {
  const d = db();
  const meta = JSON.parse(o.meta || "{}") as { brandId: number; weeks: number; category?: string };
  if (o.kind === "featured") {
    d.prepare(
      `UPDATE brands SET featured_until = datetime(MAX(COALESCE(featured_until, datetime('now')), datetime('now')), ?), featured_reminded = NULL WHERE id = ?`
    ).run(`+${meta.weeks * 7} days`, meta.brandId);
  } else if (o.kind === "sponsor") {
    const held = d.prepare("SELECT id FROM sponsorships WHERE order_id = ? AND status = 'held'").get(o.id);
    if (!held) holdSponsorship(o.id, meta.brandId, meta.category!, meta.weeks); // paid after the hold lapsed
    d.prepare("UPDATE sponsorships SET status = 'active' WHERE order_id = ? AND status = 'held'").run(o.id);
  }
}

/** Takes an upgrade back after a refund. */
export function undoUpgrade(o: OrderRow) {
  const d = db();
  const meta = JSON.parse(o.meta || "{}") as { brandId: number; weeks: number };
  if (o.kind === "featured")
    d.prepare("UPDATE brands SET featured_until = datetime(featured_until, ?) WHERE id = ? AND featured_until IS NOT NULL").run(`-${meta.weeks * 7} days`, meta.brandId);
  else if (o.kind === "sponsor") d.prepare("UPDATE sponsorships SET status = 'cancelled' WHERE order_id = ?").run(o.id);
}

/** The current sponsor of each category. */
export function activeSponsors(): Record<string, { brandId: number; name: string; slug: string }> {
  const rows = db().prepare(
    `SELECT s.category, b.id brandId, b.name, b.slug FROM sponsorships s JOIN brands b ON b.id = s.brand_id
     WHERE s.status = 'active' AND s.starts_at <= datetime('now') AND s.ends_at > datetime('now') AND b.status = 'live'`
  ).all() as { category: string; brandId: number; name: string; slug: string }[];
  return Object.fromEntries(rows.map((r) => [r.category, { brandId: r.brandId, name: r.name, slug: r.slug }]));
}
