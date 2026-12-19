import { db, audit } from "./db";
import { GRID, RESERVATION_MINUTES, TOTAL_UNITS, centsToUzs, priceCents, units } from "./config";
import { HttpError } from "./auth";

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
  const stale = d
    .prepare("SELECT id FROM placements WHERE status = 'reserved' AND expires_at < ?")
    .all(now) as { id: number }[];
  if (!stale.length) return;
  d.transaction(() => {
    for (const { id } of stale) {
      d.prepare("DELETE FROM ad_units WHERE placement_id = ?").run(id);
      d.prepare("UPDATE placements SET status = 'expired' WHERE id = ?").run(id);
      d.prepare("UPDATE orders SET status = 'expired' WHERE placement_id = ? AND status = 'pending'").run(id);
    }
  })();
}

/** Inserts one ad_units row per unit. Throws 409 if any unit is already taken. */
function claimUnits(placementId: number, r: Rect) {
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
  return d.transaction(() => {
    const p = d
      .prepare("INSERT INTO placements (brand_id, x, y, w, h, status, expires_at) VALUES (?,?,?,?,?, 'reserved', ?)")
      .run(brandId, r.x, r.y, r.w, r.h, expires);
    const placementId = Number(p.lastInsertRowid);
    claimUnits(placementId, r);
    const o = d
      .prepare("INSERT INTO orders (user_id, placement_id, units, amount_cents, amount_uzs, status) VALUES (?,?,?,?,?, 'pending')")
      .run(userId, placementId, units(r.w, r.h), priceCents(r.w, r.h), centsToUzs(priceCents(r.w, r.h)));
    const orderId = Number(o.lastInsertRowid);
    audit(userId, "reserve", "placement", placementId, { ...r, orderId });
    return { orderId, placementId, expiresAt: expires };
  })();
}

/**
 * Called only after the payment provider has confirmed payment server-side.
 * Moves the placement into the moderation queue. Idempotent.
 */
export function markOrderPaid(orderId: number, provider: string, providerRef: string) {
  const d = db();
  return d.transaction(() => {
    const o = d.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as
      | { id: number; placement_id: number; amount_cents: number; status: string; user_id: number }
      | undefined;
    if (!o) throw new HttpError(404, "Order not found.");
    if (o.status === "paid") return { already: true };

    d.prepare(
      `INSERT INTO payments (order_id, provider, provider_ref, amount_cents, status) VALUES (?,?,?,?, 'succeeded')
       ON CONFLICT(provider, provider_ref) DO UPDATE SET status = 'succeeded', updated_at = datetime('now')`
    ).run(orderId, provider, providerRef, o.amount_cents);

    const p = d.prepare("SELECT * FROM placements WHERE id = ?").get(o.placement_id) as Rect & { status: string; id: number };
    if (p.status === "expired") {
      // Paid after the hold lapsed: try to take the units back; if someone else has them, flag for refund.
      try {
        claimUnits(p.id, p);
      } catch {
        d.prepare("UPDATE orders SET status = 'paid', paid_at = datetime('now') WHERE id = ?").run(orderId);
        d.prepare("UPDATE placements SET status = 'cancelled' WHERE id = ?").run(p.id);
        audit(o.user_id, "paid_after_expiry_needs_refund", "order", orderId, {});
        return { needsRefund: true };
      }
    }
    d.prepare("UPDATE orders SET status = 'paid', paid_at = datetime('now') WHERE id = ?").run(orderId);
    d.prepare("UPDATE placements SET status = 'in_review', expires_at = NULL WHERE id = ?").run(p.id);
    audit(o.user_id, "paid", "order", orderId, { provider, providerRef });
    return { ok: true };
  })();
}

/**
 * Called when a payment provider is about to take money. Keeps the order's spot held
 * for `minutes` more. If the hold already lapsed, takes the units back when they are
 * still free. Returns false when the order can no longer be fulfilled, so the provider
 * must not charge.
 */
export function ensureHeld(orderId: number, minutes = 30): boolean {
  const d = db();
  return d.transaction(() => {
    const o = d.prepare("SELECT status, placement_id FROM orders WHERE id = ?").get(orderId) as { status: string; placement_id: number } | undefined;
    if (!o) return false;
    const until = new Date(Date.now() + minutes * 60_000).toISOString();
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
    d.prepare("UPDATE placements SET status = 'reserved', expires_at = ? WHERE id = ?").run(until, p.id);
    d.prepare("UPDATE orders SET status = 'pending' WHERE id = ?").run(orderId);
    return true;
  })();
}

/** Cancels an unpaid order from a provider callback (no user check) and frees its units. */
export function cancelUnpaid(orderId: number) {
  const d = db();
  d.transaction(() => {
    const o = d.prepare("SELECT placement_id FROM orders WHERE id = ? AND status IN ('pending','expired')").get(orderId) as { placement_id: number } | undefined;
    if (!o) return;
    d.prepare("DELETE FROM ad_units WHERE placement_id = ?").run(o.placement_id);
    d.prepare("UPDATE placements SET status = 'cancelled' WHERE id = ? AND status IN ('reserved','expired')").run(o.placement_id);
    d.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(orderId);
  })();
}

/**
 * Refunds a paid order: frees its units, takes the placement off the wall and records it.
 * Returns the order's payment records so the caller can return money through the provider.
 */
export function refundOrder(orderId: number, actorId: number | null, note = "") {
  const d = db();
  return d.transaction(() => {
    const o = d.prepare("SELECT * FROM orders WHERE id = ?").get(orderId) as { id: number; status: string; placement_id: number; user_id: number } | undefined;
    if (!o) throw new HttpError(404, "Order not found.");
    if (o.status === "refunded") return { already: true, payments: [] as { provider: string; provider_ref: string }[] };
    if (o.status !== "paid") throw new HttpError(400, "Only paid orders can be refunded.");
    d.prepare("DELETE FROM ad_units WHERE placement_id = ?").run(o.placement_id);
    d.prepare("UPDATE placements SET status = 'cancelled' WHERE id = ?").run(o.placement_id);
    d.prepare("UPDATE orders SET status = 'refunded', refunded_at = datetime('now') WHERE id = ?").run(orderId);
    const payments = d.prepare("SELECT provider, provider_ref FROM payments WHERE order_id = ? AND status = 'succeeded'").all(orderId) as { provider: string; provider_ref: string }[];
    d.prepare("UPDATE payments SET status = 'refunded', refunded_at = datetime('now'), updated_at = datetime('now') WHERE order_id = ? AND status = 'succeeded'").run(orderId);
    // A brand with nothing left on the wall goes back to private.
    d.prepare(
      `UPDATE brands SET status = 'draft' WHERE status = 'live' AND id = (SELECT brand_id FROM placements WHERE id = ?)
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
      | { placement_id: number }
      | undefined;
    if (!o) throw new HttpError(404, "No open order to cancel.");
    d.prepare("DELETE FROM ad_units WHERE placement_id = ?").run(o.placement_id);
    d.prepare("UPDATE placements SET status = 'cancelled' WHERE id = ?").run(o.placement_id);
    d.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(orderId);
    audit(userId, "cancel", "order", orderId);
  })();
}

export function moderate(adminId: number, placementId: number, decision: "approved" | "rejected", notes: string) {
  const d = db();
  d.transaction(() => {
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
    } else {
      d.prepare("DELETE FROM ad_units WHERE placement_id = ?").run(placementId);
      d.prepare("UPDATE placements SET status = 'rejected' WHERE id = ?").run(placementId);
      d.prepare("UPDATE orders SET status = 'refunded' WHERE placement_id = ? AND status = 'paid'").run(placementId);
      d.prepare(
        `UPDATE payments SET status = 'refunded', refunded_at = datetime('now')
         WHERE order_id IN (SELECT id FROM orders WHERE placement_id = ?)`
      ).run(placementId);
    }
    audit(adminId, decision, "placement", placementId, { notes });
  })();
}

export function inventoryStats() {
  releaseExpired();
  const d = db();
  const sold = (d.prepare(
    "SELECT COALESCE(SUM(w*h),0) n FROM placements WHERE status IN ('live','in_review')"
  ).get() as { n: number }).n;
  const held = (d.prepare("SELECT COALESCE(SUM(w*h),0) n FROM placements WHERE status = 'reserved'").get() as { n: number }).n;
  const brands = (d.prepare("SELECT COUNT(*) n FROM brands WHERE status = 'live'").get() as { n: number }).n;
  return { sold, held, available: TOTAL_UNITS - sold - held, brands, total: TOTAL_UNITS };
}

/** Finds the free spot of size w x h nearest the given point, scanning outward. */
export function suggestSpot(w: number, h: number, cx = GRID / 2, cy = GRID / 2): Rect | null {
  releaseExpired();
  const taken = db()
    .prepare("SELECT x, y, w, h FROM placements WHERE status IN ('reserved','in_review','live')")
    .all() as Rect[];
  const hit = (x: number, y: number) =>
    taken.some((t) => x < t.x + t.w && x + w > t.x && y < t.y + t.h && y + h > t.y);
  // Walk square rings outward from the target so the nearest free spot wins.
  const x0 = Math.round(cx - w / 2), y0 = Math.round(cy - h / 2);
  const fits = (x: number, y: number) => x >= 0 && y >= 0 && x + w <= GRID && y + h <= GRID && !hit(x, y);
  for (let r = 0; r <= GRID; r++) {
    for (let d = -r; d <= r; d++) {
      const pts: [number, number][] = [[x0 + d, y0 - r], [x0 + d, y0 + r], [x0 - r, y0 + d], [x0 + r, y0 + d]];
      for (const [x, y] of pts) if (fits(x, y)) return { x, y, w, h };
    }
  }
  return null;
}
