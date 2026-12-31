import crypto from "node:crypto";
import { db, audit } from "./db";
import { HttpError, sha256, type User } from "./auth";
import { FREE_SPOT_MAX_SIDE } from "./config";
import { claimUnits, releaseExpired, validateRect, type Rect } from "./inventory";
import { isUnclaimed, type Brand } from "./brands";

/*
 * Free spots: an admin puts a business on the wall without payment, one spot per business and
 * FREE_SPOT_MAX_SIDE units a side at most. No order is made, so revenue and customer numbers
 * stay true. A brand the admin entered is handed to its real owner with a private link.
 */

const LINK_DAYS = 30;

export function giveSpot(admin: User, brandId: number, r: Rect, noteRaw: string) {
  validateRect(r);
  if (r.w > FREE_SPOT_MAX_SIDE || r.h > FREE_SPOT_MAX_SIDE) throw new HttpError(400, "A free spot can be 10 × 10 units at most.");
  releaseExpired();
  const d = db();
  const note = noteRaw.trim().slice(0, 200);
  return d.transaction(() => {
    const brand = d.prepare("SELECT * FROM brands WHERE id = ?").get(brandId) as Brand | undefined;
    // A starter page nobody has claimed never goes on the wall, not even as a gift.
    if (!brand || isUnclaimed(brand)) throw new HttpError(404, "Brand not found.");
    if (!brand.logo_file) throw new HttpError(400, "Please upload your logo.");
    if (brand.status === "hidden") throw new HttpError(400, "This brand is hidden. Unhide it before giving it a spot.");
    if (d.prepare("SELECT 1 FROM placements WHERE brand_id = ? AND free = 1 AND status = 'live'").get(brandId))
      throw new HttpError(409, "This business already has a free spot.");
    const id = Number(d.prepare(
      `INSERT INTO placements (brand_id, x, y, w, h, status, published_at, free, free_note, given_by)
       VALUES (?,?,?,?,?, 'live', datetime('now'), 1, ?, ?)`
    ).run(brandId, r.x, r.y, r.w, r.h, note, admin.id).lastInsertRowid);
    claimUnits(id, r);
    d.prepare("UPDATE brands SET status = 'live' WHERE id = ? AND status = 'draft'").run(brandId);
    audit(admin.id, "give_free_spot", "placement", id, { brandId, ...r, note });
    // The admin holds the page for now: make the link that passes it on.
    return { placementId: id, brand, token: brand.user_id === admin.id ? newLink(admin, brandId) : null };
  })();
}

/** Takes a free spot off the wall. The page goes private unless it has another spot or began as a free starter page. */
export function takeBackSpot(admin: User, placementId: number) {
  const d = db();
  d.transaction(() => {
    const p = d.prepare("SELECT brand_id FROM placements WHERE id = ? AND free = 1 AND status = 'live'").get(placementId) as { brand_id: number } | undefined;
    if (!p) throw new HttpError(404, "Not available.");
    d.prepare("DELETE FROM ad_units WHERE placement_id = ?").run(placementId);
    d.prepare("UPDATE placements SET status = 'cancelled' WHERE id = ?").run(placementId);
    d.prepare(
      `UPDATE brands SET status = 'draft' WHERE id = ? AND status = 'live' AND listing = 0
       AND NOT EXISTS (SELECT 1 FROM placements WHERE brand_id = brands.id AND status = 'live')`
    ).run(p.brand_id);
    d.prepare("DELETE FROM brand_handovers WHERE brand_id = ? AND used_at IS NULL").run(p.brand_id);
    audit(admin.id, "take_back_free_spot", "placement", placementId, { brandId: p.brand_id });
  })();
}

/** A new private link that makes whoever opens it (signed in) the brand's owner. Older unused links stop working. */
function newLink(admin: User, brandId: number) {
  const d = db();
  const token = crypto.randomBytes(24).toString("base64url");
  d.prepare("DELETE FROM brand_handovers WHERE brand_id = ? AND used_at IS NULL").run(brandId);
  d.prepare("INSERT INTO brand_handovers (token_hash, brand_id, from_user, expires_at) VALUES (?,?,?,?)")
    .run(sha256(token), brandId, admin.id, new Date(Date.now() + LINK_DAYS * 864e5).toISOString());
  return token;
}

export function renewLink(admin: User, placementId: number) {
  const p = db().prepare(
    `SELECT b.id, b.user_id FROM placements p JOIN brands b ON b.id = p.brand_id WHERE p.id = ? AND p.free = 1 AND p.status = 'live'`
  ).get(placementId) as { id: number; user_id: number } | undefined;
  if (!p) throw new HttpError(404, "Not available.");
  if (p.user_id !== admin.id) throw new HttpError(400, "This page already has its owner.");
  audit(admin.id, "handover_link", "brand", p.id);
  return newLink(admin, p.id);
}

/** The brand a link passes on, or null if the link is wrong, used, expired or out of date. */
export function handoverBrand(token: string) {
  return (db().prepare(
    `SELECT b.* FROM brand_handovers h JOIN brands b ON b.id = h.brand_id
     WHERE h.token_hash = ? AND h.used_at IS NULL AND h.expires_at > ? AND b.user_id = h.from_user`
  ).get(sha256(token), new Date().toISOString()) as Brand | undefined) ?? null;
}

export function acceptHandover(user: User, token: string) {
  const d = db();
  return d.transaction(() => {
    const brand = handoverBrand(token);
    if (!brand) throw new HttpError(404, "This link has expired or was already used. Ask for a new one.");
    if (brand.user_id === user.id) throw new HttpError(400, "This link is for the business owner. Send it to them.");
    d.prepare("UPDATE brands SET user_id = ? WHERE id = ?").run(user.id, brand.id);
    d.prepare("DELETE FROM brand_members WHERE brand_id = ? AND user_id = ?").run(brand.id, user.id);
    // The person who prepared the page may still have the shop's coupon link open.
    d.prepare("DELETE FROM coupon_tills WHERE brand_id = ?").run(brand.id);
    d.prepare("UPDATE brand_handovers SET used_at = datetime('now') WHERE token_hash = ?").run(sha256(token));
    audit(user.id, "accept_handover", "brand", brand.id, { from: brand.user_id });
    return { brandId: brand.id };
  })();
}

export type Gift = {
  id: number; x: number; y: number; w: number; h: number; free_note: string; published_at: string;
  slug: string; name: string; user_id: number; owner: string;
};
export const giftList = () => db().prepare(
  `SELECT p.id, p.x, p.y, p.w, p.h, p.free_note, p.published_at, b.slug, b.name, b.user_id, u.email owner
   FROM placements p JOIN brands b ON b.id = p.brand_id JOIN users u ON u.id = b.user_id
   WHERE p.free = 1 AND p.status = 'live' ORDER BY p.id DESC`
).all() as Gift[];

/** Real brands that could get a free spot, newest first. */
export const giftableBrands = () => db().prepare(
  `SELECT b.id, b.name, b.slug, b.logo_version, u.email owner FROM brands b JOIN users u ON u.id = b.user_id
   WHERE b.is_sample = 0 AND b.listing != 1 AND b.status != 'hidden' AND b.logo_file IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM placements p WHERE p.brand_id = b.id AND p.free = 1 AND p.status = 'live')
   ORDER BY b.id DESC LIMIT 500`
).all() as (Pick<Brand, "id" | "name" | "slug" | "logo_version"> & { owner: string })[];
