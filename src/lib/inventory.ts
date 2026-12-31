import { db, audit } from "./db";
import { holdAd, type AdKind } from "./ads";
import { perWallVersion, throttled } from "./memo";
import { CENTRE, GRID, RESERVATION_MINUTES, TOTAL_UNITS, centsToUzs, priceStep, quoteCents, units, type PlanPeriod } from "./config";
import { HttpError } from "./auth";
import { announcePaid } from "./notices";
import { invoiced } from "./bank";
import { setupPayable } from "./setups";
import { addressOffered } from "./domains";
import { earnCommission, revokeCommission } from "./agents";
import { activateUpgrade, holdSpotlight, startLaunchBoost, undoLaunchBoost, reapplyCredit, releaseSponsorship, returnCredit, rewardReferral, revokeReferral, undoUpgrade, useCredit, holdSponsorship, type OrderRow } from "./growth";

export type Rect = { x: number; y: number; w: number; h: number };

const MAX_SIDE = 200; // largest self-service block: 200 x 200 = 40,000 units

export function validateRect(r: Rect) {
  const ok =
    [r.x, r.y, r.w, r.h].every(Number.isInteger) &&
    r.w >= 1 && r.h >= 1 && r.w <= MAX_SIDE && r.h <= MAX_SIDE &&
    r.x >= 0 && r.y >= 0 && r.x + r.w <= GRID && r.y + r.h <= GRID;
  if (!ok) throw new HttpError(400, "That area is outside the wall or too large.");
}

/** Releases reservations whose checkout window has passed. Cheap; called before reads that matter. */
export function releaseExpired() {
  const d = db();
  const now = new Date().toISOString();
  // Upgrade orders hold no wall space, only a sponsorship slot and credit.
  const staleUpgrades = d.prepare("SELECT id FROM orders WHERE kind != 'placement' AND status = 'pending' AND expires_at < ?").all(now) as { id: number }[];
  if (staleUpgrades.length)
    d.transaction(() => {
      for (const { id } of staleUpgrades) {
        d.prepare("UPDATE orders SET status = 'expired' WHERE id = ?").run(id);
        releaseSponsorship(id);
        returnCredit(id);
      }
    })();
  const stale = d
    .prepare("SELECT id FROM placements WHERE status = 'reserved' AND expires_at < ?")
    .all(now) as { id: number }[];
  if (!stale.length) return;
  d.transaction(() => {
    for (const { id } of stale) {
      d.prepare("DELETE FROM ad_units WHERE placement_id = ?").run(id);
      d.prepare("UPDATE placements SET status = 'expired' WHERE id = ?").run(id);
      const orders = d.prepare("SELECT id FROM orders WHERE placement_id = ? AND kind = 'placement' AND status = 'pending'").all(id) as { id: number }[];
      for (const o of orders) {
        d.prepare("UPDATE orders SET status = 'expired' WHERE id = ?").run(o.id);
        returnCredit(o.id);
      }
    }
  })();
}

/** Inserts one ad_units row per unit. Throws 409 if any unit is already taken. */
export function claimUnits(placementId: number, r: Rect) {
  const ins = db().prepare("INSERT INTO ad_units (unit, placement_id) VALUES (?, ?)");
  try {
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) ins.run(y * GRID + x, placementId);
  } catch (e) {
    if ((e as { code?: string }).code?.startsWith("SQLITE_CONSTRAINT"))
      throw new HttpError(409, "Part of that area was just taken. Please pick another spot.");
    throw e;
  }
}

export function isFree(r: Rect): boolean {
  releaseExpired();
  const q = db().prepare("SELECT 1 FROM ad_units WHERE unit BETWEEN ? AND ? LIMIT 1");
  for (let y = r.y; y < r.y + r.h; y++) {
    const start = y * GRID + r.x;
    if (q.get(start, start + r.w - 1)) return false;
  }
  return true;
}

/**
 * Atomically holds every unit in the rectangle and opens a pending order.
 * The whole thing runs in one transaction, so a clash rolls everything back.
 */
export function reserve(userId: number, brandId: number, r: Rect) {
  validateRect(r);
  releaseExpired();
  const d = db();
  const expires = new Date(Date.now() + RESERVATION_MINUTES * 60_000).toISOString();
  const list = quoteCents(r, priceStep(inventoryStats().sold).unitCents);
  const result = d.transaction(() => {
    const p = d
      .prepare("INSERT INTO placements (brand_id, x, y, w, h, status, expires_at) VALUES (?,?,?,?,?, 'reserved', ?)")
      .run(brandId, r.x, r.y, r.w, r.h, expires);
    const placementId = Number(p.lastInsertRowid);
    claimUnits(placementId, r);
    const o = d
      .prepare("INSERT INTO orders (user_id, placement_id, units, amount_cents, list_cents, amount_uzs, status) VALUES (?,?,?,?,?,?, 'pending')")
      .run(userId, placementId, units(r.w, r.h), list, list, centsToUzs(list));
    const orderId = Number(o.lastInsertRowid);
    const credit = useCredit(orderId, userId, list);
    if (credit) d.prepare("UPDATE orders SET credit_cents = ?, amount_cents = ?, amount_uzs = ? WHERE id = ?").run(credit, list - credit, centsToUzs(list - credit), orderId);
    audit(userId, "reserve", "placement", placementId, { ...r, orderId, list, credit });
    return { orderId, placementId, expiresAt: expires, amount: list - credit };
  })();
  // Fully paid with credit: nothing to collect.
  if (result.amount === 0) markOrderPaid(result.orderId, "credit", `credit_${result.orderId}`);
  return result;
}

/**
 * Opens an order for an upgrade of a brand already on the wall. The order points at the
 * brand's live placement only to keep one orders table; it never touches wall units.
 */
export function reserveUpgrade(userId: number, brandId: number, kind: "featured" | "sponsor" | "spotlight" | "plus" | "pro" | "ad" | "setup" | "address", weeks: number, category: string, weekCents: number, day?: string, ad?: { kind: AdKind; target: string }, period?: PlanPeriod, setupId?: number) {
  releaseExpired();
  const d = db();
  let p = d.prepare("SELECT id FROM placements WHERE brand_id = ? AND status = 'live' ORDER BY id DESC LIMIT 1").get(brandId) as { id: number } | undefined;
  // A page plan or page set-up is about the page, so a claimed starter page can buy one before it has a place on the wall. Orders
  // must point at a placement: an empty, cancelled one stands in, and nothing on the wall ever reads it.
  if (!p && (kind === "plus" || kind === "pro" || kind === "setup" || kind === "address")) {
    p = d.prepare("SELECT id FROM placements WHERE brand_id = ? AND w = 0 LIMIT 1").get(brandId) as { id: number } | undefined
      ?? { id: Number(d.prepare("INSERT INTO placements (brand_id, x, y, w, h, status) VALUES (?, 0, 0, 0, 0, 'cancelled')").run(brandId).lastInsertRowid) };
  }
  if (!p) throw new HttpError(400, "Upgrades are for brands that are already on the wall.");
  const list = weekCents * weeks;
  const expires = new Date(Date.now() + RESERVATION_MINUTES * 60_000).toISOString();
  const result = d.transaction(() => {
    const o = d.prepare(
      "INSERT INTO orders (user_id, placement_id, units, amount_cents, list_cents, amount_uzs, status, kind, meta, expires_at) VALUES (?,?,0,?,?,?, 'pending', ?, ?, ?)"
    ).run(userId, p.id, list, list, centsToUzs(list), kind, JSON.stringify(kind === "spotlight" ? { brandId, weeks: 1, day } : kind === "ad" ? { brandId, weeks, adKind: ad!.kind, target: ad!.target } : { brandId, weeks, category, ...(period ? { period } : {}), ...(setupId ? { setupId } : {}) }), expires);
    const orderId = Number(o.lastInsertRowid);
    if (kind === "sponsor") holdSponsorship(orderId, brandId, category, weeks);
    if (kind === "spotlight") holdSpotlight(orderId, brandId, day!);
    if (kind === "ad") holdAd(orderId, brandId, ad!.kind, ad!.target, weeks);
    const credit = useCredit(orderId, userId, list);
    if (credit) d.prepare("UPDATE orders SET credit_cents = ?, amount_cents = ?, amount_uzs = ? WHERE id = ?").run(credit, list - credit, centsToUzs(list - credit), orderId);
    audit(userId, `reserve_${kind}`, "brand", brandId, { orderId, weeks, category, list, credit });
    return { orderId, expiresAt: expires, amount: list - credit };
  })();
  if (result.amount === 0) markOrderPaid(result.orderId, "credit", `credit_${result.orderId}`);
  return result;
}

/**
 * Called only after the payment provider has confirmed payment server-side.
 * Moves the placement into the moderation queue. Idempotent.
 */
export function markOrderPaid(orderId: number, provider: string, providerRef: string) {
  const d = db();
  const result = d.transaction(() => {
    const o = d.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as OrderRow | undefined;
    if (!o) throw new HttpError(404, "Order not found.");
    // Providers repeat their messages: a second one must not bring a refunded order back.
    if (o.status === "paid" || o.status === "refunded") return { already: true };
    if (o.status === "cancelled" || (o.status === "expired" && !reapplyCredit(orderId))) {
      // Paid after the buyer cancelled, or after the hold lapsed and the credit it used is gone:
      // record the money and flag for refund.
      d.prepare("INSERT OR IGNORE INTO payments (order_id, provider, provider_ref, amount_cents, status) VALUES (?,?,?,?, 'succeeded')").run(orderId, provider, providerRef, o.amount_cents);
      d.prepare("UPDATE orders SET status = 'paid', paid_at = datetime('now') WHERE id = ?").run(orderId);
      if (o.kind === "placement") d.prepare("UPDATE placements SET status = 'cancelled' WHERE id = ? AND status = 'expired'").run(o.placement_id);
      audit(o.user_id, "paid_after_expiry_needs_refund", "order", orderId, {});
      return { needsRefund: true };
    }

    d.prepare(
      `INSERT INTO payments (order_id, provider, provider_ref, amount_cents, status) VALUES (?,?,?,?, 'succeeded')
       ON CONFLICT(provider, provider_ref) DO UPDATE SET status = 'succeeded', updated_at = datetime('now')`
    ).run(orderId, provider, providerRef, o.amount_cents);

    if (o.kind !== "placement") {
      d.prepare("UPDATE orders SET status = 'paid', paid_at = datetime('now') WHERE id = ?").run(orderId);
      activateUpgrade(o);
      rewardReferral(o.user_id, orderId);
      earnCommission(orderId);
      audit(o.user_id, "paid", "order", orderId, { provider, providerRef, kind: o.kind });
      return { ok: true };
    }

    const p = d.prepare("SELECT * FROM placements WHERE id = ?").get(o.placement_id) as Rect & { status: string; id: number };
    if (p.status === "expired") {
      // Paid after the hold lapsed: try to take the units back; if someone else has them, flag for refund.
      try {
        claimUnits(p.id, p);
      } catch {
        d.prepare("UPDATE orders SET status = 'paid', paid_at = datetime('now') WHERE id = ?").run(orderId);
        d.prepare("UPDATE placements SET status = 'cancelled' WHERE id = ?").run(p.id);
        returnCredit(orderId);
        audit(o.user_id, "paid_after_expiry_needs_refund", "order", orderId, {});
        return { needsRefund: true };
      }
    }
    d.prepare("UPDATE orders SET status = 'paid', paid_at = datetime('now') WHERE id = ?").run(orderId);
    d.prepare("UPDATE placements SET status = 'in_review', expires_at = NULL WHERE id = ?").run(p.id);
    rewardReferral(o.user_id, orderId);
    earnCommission(orderId);
    audit(o.user_id, "paid", "order", orderId, { provider, providerRef });
    return { ok: true };
  })();
  if (!("already" in result)) announcePaid(orderId);
  return result;
}

/**
 * Called when a payment provider is about to take money. Keeps the order's spot held
 * for `minutes` more. If the hold already lapsed, takes the units back when they are
 * still free. Returns false when the order can no longer be fulfilled, so the provider
 * must not charge. An order with an invoice is paid by bank transfer only: a provider that
 * later cancels its own transaction would otherwise cancel the order under the invoice.
 */
export function ensureHeld(orderId: number, minutes = 30, transfer = false): boolean {
  const d = db();
  return d.transaction(() => {
    const o = d.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as OrderRow | undefined;
    if (!o || (!transfer && invoiced(orderId))) return false;
    const until = new Date(Date.now() + minutes * 60_000).toISOString();
    if (o.kind !== "placement") {
      if (o.status === "pending") {
        d.prepare("UPDATE orders SET expires_at = MAX(expires_at, ?) WHERE id = ?").run(until, orderId);
        return true;
      }
      if (o.status !== "expired") return false;
      const meta = JSON.parse(o.meta) as { brandId: number; weeks: number; category: string; day: string; adKind: AdKind; target: string };
      if (o.kind === "spotlight") {
        try { holdSpotlight(orderId, meta.brandId, meta.day); } catch { return false; }
      }
      if (o.kind === "setup" && !setupPayable(o)) return false;
      if (o.kind === "address" && !addressOffered(meta.brandId)) return false;
      if (!reapplyCredit(orderId)) { releaseSponsorship(orderId); return false; }
      if (o.kind === "sponsor") holdSponsorship(orderId, meta.brandId, meta.category, meta.weeks);
      if (o.kind === "ad") {
        try { holdAd(orderId, meta.brandId, meta.adKind, meta.target, meta.weeks); } catch { returnCredit(orderId); return false; }
      }
      d.prepare("UPDATE orders SET status = 'pending', expires_at = ? WHERE id = ?").run(until, orderId);
      return true;
    }
    if (o.status === "pending") {
      d.prepare("UPDATE placements SET expires_at = MAX(expires_at, ?) WHERE id = ? AND status = 'reserved'").run(until, o.placement_id);
      return true;
    }
    if (o.status !== "expired") return false;
    const p = d.prepare("SELECT * FROM placements WHERE id = ?").get(o.placement_id) as Rect & { id: number };
    try {
      claimUnits(p.id, p);
    } catch {
      return false;
    }
    if (!reapplyCredit(orderId)) throw new HttpError(409, "This order can no longer be paid."); // rolls back the units
    d.prepare("UPDATE placements SET status = 'reserved', expires_at = ? WHERE id = ?").run(until, p.id);
    d.prepare("UPDATE orders SET status = 'pending' WHERE id = ?").run(orderId);
    return true;
  })();
}

/** Cancels an unpaid order from a provider callback (no user check) and frees its units. */
export function cancelUnpaid(orderId: number) {
  const d = db();
  d.transaction(() => {
    const o = d.prepare("SELECT placement_id, kind FROM orders WHERE id = ? AND status IN ('pending','expired')").get(orderId) as { placement_id: number; kind: string } | undefined;
    if (!o) return;
    if (o.kind === "placement") {
      d.prepare("DELETE FROM ad_units WHERE placement_id = ?").run(o.placement_id);
      d.prepare("UPDATE placements SET status = 'cancelled' WHERE id = ? AND status IN ('reserved','expired')").run(o.placement_id);
    } else releaseSponsorship(orderId);
    d.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(orderId);
    returnCredit(orderId);
  })();
}

/**
 * Refunds a paid order: frees its units, takes the placement off the wall and records it.
 * Returns the order's payment records so the caller can return money through the provider.
 */
export function refundOrder(orderId: number, actorId: number | null, note = "") {
  const d = db();
  return d.transaction(() => {
    const o = d.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as OrderRow | undefined;
    if (!o) throw new HttpError(404, "Order not found.");
    if (o.status === "refunded") return { already: true, payments: [] as { provider: string; provider_ref: string }[] };
    if (o.status !== "paid") throw new HttpError(400, "Only paid orders can be refunded.");
    if (o.kind === "placement") {
      d.prepare("DELETE FROM ad_units WHERE placement_id = ?").run(o.placement_id);
      d.prepare("UPDATE placements SET status = 'cancelled' WHERE id = ?").run(o.placement_id);
      undoLaunchBoost(o, (d.prepare("SELECT brand_id FROM placements WHERE id = ?").get(o.placement_id) as { brand_id: number }).brand_id);
    } else if (!d.prepare("SELECT 1 FROM audit_log WHERE entity = 'order' AND entity_id = ? AND action = 'paid_after_expiry_needs_refund'").get(orderId)) undoUpgrade(o);
    // Otherwise the money came too late and nothing was given for it: taking days away would shorten what another order paid for.
    d.prepare("UPDATE orders SET status = 'refunded', refunded_at = datetime('now') WHERE id = ?").run(orderId);
    returnCredit(orderId);
    revokeReferral(orderId);
    revokeCommission(orderId);
    const payments = d.prepare("SELECT provider, provider_ref FROM payments WHERE order_id = ? AND status = 'succeeded'").all(orderId) as { provider: string; provider_ref: string }[];
    d.prepare("UPDATE payments SET status = 'refunded', refunded_at = datetime('now'), updated_at = datetime('now') WHERE order_id = ? AND status = 'succeeded'").run(orderId);
    // A brand with nothing left on the wall goes back to private; a claimed starter page stays, it was free to begin with.
    if (o.kind === "placement") d.prepare(
      `UPDATE brands SET status = 'draft' WHERE status = 'live' AND listing = 0 AND id = (SELECT brand_id FROM placements WHERE id = ?)
       AND NOT EXISTS (SELECT 1 FROM placements WHERE brand_id = brands.id AND status = 'live')`
    ).run(o.placement_id);
    audit(actorId, "refund", "order", orderId, { note });
    return { already: false, payments };
  })();
}

export function cancelReservation(userId: number, orderId: number) {
  const d = db();
  d.transaction(() => {
    const o = d.prepare("SELECT * FROM orders WHERE id = ? AND user_id = ? AND status = 'pending'").get(orderId, userId) as
      | { placement_id: number; kind: string }
      | undefined;
    if (!o) throw new HttpError(404, "No open order to cancel.");
    if (o.kind === "placement") {
      d.prepare("DELETE FROM ad_units WHERE placement_id = ?").run(o.placement_id);
      d.prepare("UPDATE placements SET status = 'cancelled' WHERE id = ?").run(o.placement_id);
    } else releaseSponsorship(orderId);
    d.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(orderId);
    returnCredit(orderId);
    audit(userId, "cancel", "order", orderId);
  })();
}

/** Publishes or declines a paid placement. Declining refunds it; returns the payments whose money must go back. */
export function moderate(adminId: number, placementId: number, decision: "approved" | "rejected", notes: string) {
  const d = db();
  return d.transaction(() => {
    const refunds: { provider: string; provider_ref: string }[] = [];
    const p = d.prepare("SELECT * FROM placements WHERE id = ? AND status = 'in_review'").get(placementId) as
      | { brand_id: number }
      | undefined;
    if (!p) throw new HttpError(404, "That placement is not waiting for review.");
    d.prepare("INSERT INTO moderation_reviews (placement_id, reviewer_id, decision, notes) VALUES (?,?,?,?)").run(
      placementId, adminId, decision, notes
    );
    if (decision === "approved") {
      d.prepare("UPDATE placements SET status = 'live', published_at = datetime('now') WHERE id = ?").run(placementId);
      d.prepare("UPDATE brands SET status = 'live' WHERE id = ? AND status = 'draft'").run(p.brand_id);
      startLaunchBoost(placementId);
    } else {
      d.prepare("DELETE FROM ad_units WHERE placement_id = ?").run(placementId);
      d.prepare("UPDATE placements SET status = 'rejected' WHERE id = ?").run(placementId);
      const paid = d.prepare("SELECT id FROM orders WHERE placement_id = ? AND kind = 'placement' AND status = 'paid'").all(placementId) as { id: number }[];
      for (const o of paid) {
        d.prepare("UPDATE orders SET status = 'refunded', refunded_at = datetime('now') WHERE id = ?").run(o.id);
        refunds.push(...(d.prepare("SELECT provider, provider_ref FROM payments WHERE order_id = ? AND status = 'succeeded'").all(o.id) as typeof refunds));
        d.prepare("UPDATE payments SET status = 'refunded', refunded_at = datetime('now') WHERE order_id = ? AND status = 'succeeded'").run(o.id);
        returnCredit(o.id);
        revokeReferral(o.id);
        revokeCommission(o.id);
      }
    }
    audit(adminId, decision, "placement", placementId, { notes });
    return refunds;
  })();
}

export function inventoryStats() {
  throttled(releaseExpired);
  const d = db();
  // Running totals kept by triggers (db.ts), so this stays instant on a full wall.
  const c = Object.fromEntries((d.prepare("SELECT key, value FROM counters WHERE key IN ('sold','held')").all() as { key: string; value: number }[]).map((r) => [r.key, r.value]));
  const sold = c.sold ?? 0, held = c.held ?? 0;
  const brands = perWallVersion("liveBrands", () => (d.prepare("SELECT COUNT(*) n FROM brands WHERE status = 'live' AND listing != 1").get() as { n: number }).n);
  return { sold, held, available: TOTAL_UNITS - sold - held, brands, total: TOTAL_UNITS };
}

/** Finds the free spot of size w x h nearest the given point, scanning outward. */
export function suggestSpot(w: number, h: number, cx = GRID / 2, cy = GRID / 2, zone: "standard" | "centre" = "standard"): Rect | null {
  releaseExpired();
  const taken = db()
    .prepare("SELECT x, y, w, h FROM placements WHERE status IN ('reserved','in_review','live')")
    .all() as Rect[];
  // Standard spots stay out of the centre zone so nobody pays the centre price by surprise;
  // centre spots must sit fully inside it.
  if (zone === "standard") taken.push(CENTRE);
  const inZone = (x: number, y: number) =>
    zone === "standard" || (x >= CENTRE.x && y >= CENTRE.y && x + w <= CENTRE.x + CENTRE.w && y + h <= CENTRE.y + CENTRE.h);
  const hit = (x: number, y: number) =>
    taken.some((t) => x < t.x + t.w && x + w > t.x && y < t.y + t.h && y + h > t.y);
  // Walk square rings outward from the target so the nearest free spot wins.
  const x0 = Math.round(cx - w / 2), y0 = Math.round(cy - h / 2);
  const fits = (x: number, y: number) => x >= 0 && y >= 0 && x + w <= GRID && y + h <= GRID && inZone(x, y) && !hit(x, y);
  for (let r = 0; r <= GRID; r++) {
    for (let d = -r; d <= r; d++) {
      const pts: [number, number][] = [[x0 + d, y0 - r], [x0 + d, y0 + r], [x0 - r, y0 + d], [x0 + r, y0 + d]];
      for (const [x, y] of pts) if (fits(x, y)) return { x, y, w, h };
    }
  }
  return null;
}
