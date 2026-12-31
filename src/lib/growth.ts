import crypto from "node:crypto";
import { activateAd, cancelAd, hasHeldAd, holdAd, releaseAd, type AdKind } from "./ads";
import { db, audit } from "./db";
import { HttpError } from "./auth";
import { agentByCode, joinAgent } from "./agents";
import { extendAddress, takeBackAddress } from "./domains";
import { activateSetup, undoSetup } from "./setups";
import { invoiced } from "./bank";
import { LAUNCH_BOOST_CENTS, PLAN_DAYS, type PlanPeriod, REFERRAL_CREDIT_CENTS, REFERRAL_MIN_CENTS, SPOTLIGHT_MAX_DAYS, centsToUzs } from "./config";

/*
 * Growth: account credit (from referrals), partner promo codes, and upgrades
 * (featured week, category sponsor) for brands already on the wall.
 */

export type OrderRow = {
  id: number; user_id: number; placement_id: number; units: number; amount_cents: number; amount_uzs: number;
  status: string; kind: "placement" | "featured" | "sponsor" | "spotlight" | "plus" | "pro" | "ad" | "setup" | "address"; meta: string; list_cents: number | null;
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
    if (d.prepare("SELECT 1 FROM agents WHERE code = ?").get(code)) continue;
    try {
      d.prepare("UPDATE users SET ref_code = ? WHERE id = ? AND ref_code IS NULL").run(code, userId);
      return (d.prepare("SELECT ref_code FROM users WHERE id = ?").get(userId) as { ref_code: string }).ref_code;
    } catch { /* code taken: try another */ }
  }
}

/** On sign-up: ties the new account to a sales agent or, failing that, to whoever's invite code it is. */
export function applySignupCode(userId: number, code: unknown) {
  const agent = agentByCode(code);
  if (agent) joinAgent(userId, agent);
  else setReferrer(userId, code);
}

/** A code the person typed at sign-up: empty, or one of a working agent or of someone who invites businesses. */
export function needKnownCode(raw: unknown) {
  const code = String(raw ?? "").trim().toUpperCase();
  if (code && agentByCode(code) === null && !db().prepare("SELECT 1 FROM users WHERE ref_code = ? AND status = 'active'").get(code))
    throw new HttpError(400, "We don't know that code. Check it with the person who gave it to you, or leave it empty.");
  return code;
}

/** Someone's invite code. */
function setReferrer(userId: number, code: unknown) {
  if (typeof code !== "string" || !/^[A-Z0-9]{4,12}$/i.test(code)) return;
  const r = db().prepare("SELECT id FROM users WHERE ref_code = ?").get(code.toUpperCase()) as { id: number } | undefined;
  if (!r || r.id === userId) return;
  db().prepare("UPDATE users SET referred_by = ? WHERE id = ? AND referred_by IS NULL").run(r.id, userId);
}

/** After any paid order: the first payment of REFERRAL_MIN_CENTS or more by an invited business rewards both sides once. */
export function rewardReferral(userId: number, orderId: number) {
  const d = db();
  const u = d.prepare("SELECT referred_by FROM users WHERE id = ?").get(userId) as { referred_by: number | null };
  if (!u?.referred_by) return;
  // Money only: what credit or a promo code covered doesn't count.
  const paid = d.prepare("SELECT amount_cents FROM orders WHERE id = ?").get(orderId) as { amount_cents: number };
  if (paid.amount_cents < REFERRAL_MIN_CENTS) return;
  if (d.prepare("SELECT 1 FROM credits WHERE user_id = ? AND reason = 'referred'").get(userId)) return;
  d.prepare("INSERT INTO credits (user_id, amount_cents, reason, order_id) VALUES (?,?, 'referred', ?)").run(userId, REFERRAL_CREDIT_CENTS, orderId);
  d.prepare("INSERT INTO credits (user_id, amount_cents, reason, order_id) VALUES (?,?, 'referral', ?)").run(u.referred_by, REFERRAL_CREDIT_CENTS, orderId);
  audit(null, "referral_reward", "user", u.referred_by, { invited: userId, orderId });
}

/** When the order that earned a reward is refunded, both sides' credit goes back; the next payment can earn it again. */
export function revokeReferral(orderId: number) {
  const r = db().prepare("DELETE FROM credits WHERE order_id = ? AND reason IN ('referral','referred')").run(orderId);
  if (r.changes) audit(null, "referral_revoked", "order", orderId);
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
      d.prepare("SELECT 1 FROM payme_transactions WHERE order_id = ?").get(orderId) || d.prepare("SELECT 1 FROM click_transactions WHERE order_id = ?").get(orderId) || invoiced(orderId);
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

/** Frees whatever slot an unpaid upgrade order was holding: a sponsorship week or a Brand of the day date. */
export function releaseSponsorship(orderId: number) {
  db().prepare("UPDATE sponsorships SET status = 'cancelled' WHERE order_id = ? AND status = 'held'").run(orderId);
  db().prepare("UPDATE spotlights SET status = 'cancelled' WHERE order_id = ? AND status = 'held'").run(orderId);
  releaseAd(orderId);
}

// ---------- Brand of the day (spotlight) ----------

const today = () => new Date().toISOString().slice(0, 10);

/** Dates (YYYY-MM-DD) already booked or held, from today on. */
export const bookedSpotlightDays = () =>
  new Set((db().prepare("SELECT day FROM spotlights WHERE status IN ('held','active') AND day >= ?").all(today()) as { day: string }[]).map((r) => r.day));

/** Checks a requested date: from tomorrow up to SPOTLIGHT_MAX_DAYS ahead. */
export function validSpotlightDay(raw: unknown): string {
  const day = String(raw ?? "");
  const t = Date.parse(day + "T00:00:00Z");
  const start = Date.parse(today() + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(t) || t <= start || t > start + SPOTLIGHT_MAX_DAYS * 864e5)
    throw new HttpError(400, "Choose a date from tomorrow up to two months ahead.");
  return day;
}

/** Holds a date for an order. Throws 409 if someone else has it. */
export function holdSpotlight(orderId: number, brandId: number, day: string) {
  try {
    db().prepare("INSERT INTO spotlights (day, brand_id, order_id, status) VALUES (?,?,?, 'held')").run(day, brandId, orderId);
  } catch (e) {
    if ((e as { code?: string }).code?.startsWith("SQLITE_CONSTRAINT")) throw new HttpError(409, "That date was just booked. Please pick another.");
    throw e;
  }
}

/** The brand booked as Brand of the day for a date, if any. */
export const spotlightFor = (day = today()) =>
  (db().prepare("SELECT s.brand_id FROM spotlights s JOIN brands b ON b.id = s.brand_id WHERE s.day = ? AND s.status = 'active' AND b.status = 'live'").get(day) as { brand_id: number } | undefined)?.brand_id ?? null;

export const spotlightsOf = (brandId: number) =>
  db().prepare("SELECT day FROM spotlights WHERE brand_id = ? AND status = 'active' AND day >= ? ORDER BY day").all(brandId, today()) as { day: string }[];

// ---------- Launch boost (featured week added at checkout) ----------

type PlacementMeta = { launchBoost?: boolean; boostApplied?: boolean };

/**
 * Adds or removes the launch boost on a pending wall-space order, before any payment has
 * started. Promo discount and credit are worked out again on the new total.
 */
export function setLaunchBoost(orderId: number, userId: number, on: boolean) {
  const d = db();
  return d.transaction(() => {
    const o = d.prepare("SELECT * FROM orders WHERE id = ? AND user_id = ?").get(orderId, userId) as OrderRow | undefined;
    if (!o || o.status !== "pending" || o.kind !== "placement") throw new HttpError(404, "No open order to cancel.");
    const started =
      d.prepare("SELECT 1 FROM payme_transactions WHERE order_id = ?").get(orderId) || d.prepare("SELECT 1 FROM click_transactions WHERE order_id = ?").get(orderId) || invoiced(orderId);
    if (started) throw new HttpError(409, "A payment has already started for this order.");
    const meta = JSON.parse(o.meta || "{}") as PlacementMeta;
    if (!!meta.launchBoost === on) return { amount: o.amount_cents };
    const list = (o.list_cents ?? o.amount_cents) + (on ? LAUNCH_BOOST_CENTS : -LAUNCH_BOOST_CENTS);
    const percent = o.promo_code ? ((d.prepare("SELECT percent FROM promo_codes WHERE code = ?").get(o.promo_code) as { percent: number } | undefined)?.percent ?? 0) : 0;
    const discount = Math.round((list * percent) / 100);
    returnCredit(orderId);
    const credit = useCredit(orderId, userId, list - discount);
    const amount = list - discount - credit;
    d.prepare("UPDATE orders SET meta = ?, list_cents = ?, discount_cents = ?, credit_cents = ?, amount_cents = ?, amount_uzs = ? WHERE id = ?")
      .run(JSON.stringify({ ...meta, launchBoost: on }), list, discount, credit, amount, centsToUzs(amount), orderId);
    audit(userId, on ? "launch_boost_on" : "launch_boost_off", "order", orderId, { list });
    return { amount };
  })();
}

/** When wall space goes live: starts the featured week its order paid for. Safe to call twice. */
export function startLaunchBoost(placementId: number) {
  const d = db();
  const o = d.prepare("SELECT o.id, o.meta, p.brand_id FROM orders o JOIN placements p ON p.id = o.placement_id WHERE o.placement_id = ? AND o.kind = 'placement' AND o.status = 'paid'")
    .get(placementId) as { id: number; meta: string; brand_id: number } | undefined;
  const meta = JSON.parse(o?.meta || "{}") as PlacementMeta;
  if (!o || !meta.launchBoost || meta.boostApplied) return;
  d.prepare(`UPDATE brands SET featured_until = datetime(MAX(COALESCE(featured_until, datetime('now')), datetime('now')), '+7 days'), featured_reminded = NULL WHERE id = ?`).run(o.brand_id);
  d.prepare("UPDATE orders SET meta = ? WHERE id = ?").run(JSON.stringify({ ...meta, boostApplied: true }), o.id);
}

/** After a refund of wall space: takes back a launch week that already started. */
export function undoLaunchBoost(o: OrderRow, brandId: number) {
  const meta = JSON.parse(o.meta || "{}") as PlacementMeta;
  if (meta.boostApplied)
    db().prepare("UPDATE brands SET featured_until = datetime(featured_until, '-7 days') WHERE id = ? AND featured_until IS NOT NULL").run(brandId);
}

/** Days a page plan order paid for. Orders from before monthly plans were all for a year. */
const planDays = (meta: string) => PLAN_DAYS[(JSON.parse(meta || "{}") as { period?: PlanPeriod }).period ?? "year"] ?? PLAN_DAYS.year;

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
  } else if (o.kind === "spotlight") {
    const day = (meta as unknown as { day: string }).day;
    const held = d.prepare("SELECT id FROM spotlights WHERE order_id = ? AND status = 'held'").get(o.id);
    if (!held) {
      // Paid after the hold lapsed: take the date if it is still free, otherwise flag for refund.
      try { holdSpotlight(o.id, meta.brandId, day); } catch { audit(o.user_id, "spotlight_taken_needs_refund", "order", o.id, { day }); return; }
    }
    d.prepare("UPDATE spotlights SET status = 'active' WHERE order_id = ? AND status = 'held'").run(o.id);
  } else if (o.kind === "ad") {
    const m = meta as unknown as { brandId: number; weeks: number; adKind: AdKind; target: string };
    if (!hasHeldAd(o.id)) {
      // Paid after the hold lapsed: book the next free week, or flag for refund if the brand already has one.
      try { holdAd(o.id, m.brandId, m.adKind, m.target, m.weeks); } catch { audit(o.user_id, "ad_taken_needs_refund", "order", o.id, { target: m.target }); return; }
    }
    activateAd(o.id);
  } else if (o.kind === "setup") {
    activateSetup(o);
  } else if (o.kind === "address") {
    extendAddress(meta.brandId);
  } else if (o.kind === "plus" || o.kind === "pro") {
    // The paid time goes on top of any time left. While Page Pro runs, unused Page Plus time waits for it to end.
    const days = `+${planDays(o.meta)} days`;
    const add = (col: "plus_until" | "pro_until") =>
      d.prepare(`UPDATE brands SET ${col} = datetime(MAX(COALESCE(${col}, datetime('now')), datetime('now')), ?), plan_reminded = NULL WHERE id = ?`).run(days, meta.brandId);
    if (o.kind === "pro") {
      const waits = d.prepare("UPDATE brands SET plus_until = datetime(plus_until, ?) WHERE id = ? AND plus_until > datetime('now')").run(days, meta.brandId).changes > 0;
      d.prepare("UPDATE orders SET meta = ? WHERE id = ?").run(JSON.stringify({ ...meta, plusWaits: waits }), o.id);
      add("pro_until");
    } else {
      // Page Plus bought while Page Pro runs starts when Page Pro ends.
      d.prepare("UPDATE brands SET plus_until = pro_until WHERE id = ? AND pro_until > datetime('now') AND COALESCE(plus_until, '') < pro_until").run(meta.brandId);
      add("plus_until");
    }
  }
}

/** Takes an upgrade back after a refund. */
export function undoUpgrade(o: OrderRow) {
  const d = db();
  const meta = JSON.parse(o.meta || "{}") as { brandId: number; weeks: number };
  if (o.kind === "featured")
    d.prepare("UPDATE brands SET featured_until = datetime(featured_until, ?) WHERE id = ? AND featured_until IS NOT NULL").run(`-${meta.weeks * 7} days`, meta.brandId);
  else if (o.kind === "sponsor") d.prepare("UPDATE sponsorships SET status = 'cancelled' WHERE order_id = ?").run(o.id);
  else if (o.kind === "spotlight") d.prepare("UPDATE spotlights SET status = 'cancelled' WHERE order_id = ?").run(o.id);
  else if (o.kind === "ad") cancelAd(o.id);
  else if (o.kind === "setup") undoSetup(o);
  else if (o.kind === "address") takeBackAddress(meta.brandId);
  else if (o.kind === "plus" || o.kind === "pro") {
    const days = `-${planDays(o.meta)} days`;
    const back = (col: "plus_until" | "pro_until") => d.prepare(`UPDATE brands SET ${col} = datetime(${col}, ?) WHERE id = ? AND ${col} IS NOT NULL`).run(days, meta.brandId);
    back(o.kind === "pro" ? "pro_until" : "plus_until");
    if (o.kind === "pro" && (meta as { plusWaits?: boolean }).plusWaits) back("plus_until");
  }
}

/** The current sponsor of each category. */
export function activeSponsors(): Record<string, { brandId: number; name: string; slug: string }> {
  const rows = db().prepare(
    `SELECT s.category, b.id brandId, b.name, b.slug FROM sponsorships s JOIN brands b ON b.id = s.brand_id
     WHERE s.status = 'active' AND s.starts_at <= datetime('now') AND s.ends_at > datetime('now') AND b.status = 'live'`
  ).all() as { category: string; brandId: number; name: string; slug: string }[];
  return Object.fromEntries(rows.map((r) => [r.category, { brandId: r.brandId, name: r.name, slug: r.slug }]));
}
