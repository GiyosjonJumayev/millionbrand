import { db } from "./db";
import { HttpError } from "./auth";
import { AD_SLOTS, CATEGORIES } from "./config";
import { cyrToLat } from "@/i18n/translit";

/**
 * Paid ad slots: a brand rents one of a few places at the top of the directory, either for a
 * search word ("pizza", "non") or for its own business type. Each target has AD_SLOTS lanes;
 * a booking takes the lane that frees up first, so a full target queues the next week instead
 * of refusing money. Views and clicks are counted per slot for the owner.
 */

export type AdKind = "search" | "category";
export type AdSlot = {
  id: number; kind: AdKind; target: string; brand_id: number; order_id: number; lane: number;
  starts_at: string; ends_at: string; status: "held" | "active" | "cancelled"; views: number; clicks: number;
};

/** One spelling for a search word: lower case, single spaces, no punctuation around it. */
export function cleanKeyword(v: unknown) {
  const k = String(v ?? "").toLowerCase().normalize("NFC").replace(/[‘’ʻʼ`']/g, "‘").replace(/\s+/g, " ").trim();
  if (k.length < 2 || k.length > 40) throw new HttpError(400, "A search word must be 2 to 40 characters.");
  if (!/^[\p{L}\p{N}‘][\p{L}\p{N}‘ -]*$/u.test(k)) throw new HttpError(400, "A search word can only hold letters, numbers, spaces and hyphens.");
  return k;
}
/** Latin, lower case, apostrophes dropped: so "Нон", "non" and "no‘n" compare the way people mean them. */
const fold = (s: string) => cyrToLat(s.toLowerCase()).replace(/[‘’ʻʼ`']/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();

/** Checks a target and says whether this brand may advertise on it. */
export function checkTarget(brand: { id: number; category: string }, kind: unknown, target: unknown): { kind: AdKind; target: string } {
  if (kind === "category") {
    const t = String(target ?? brand.category);
    if (!CATEGORIES.some((c) => c.slug === t)) throw new HttpError(400, "Unknown action.");
    if (t !== brand.category) throw new HttpError(400, "Category ads are for your own business type.");
    return { kind, target: t };
  }
  if (kind !== "search") throw new HttpError(400, "Unknown action.");
  const k = cleanKeyword(target);
  // Another business's name is theirs: nobody can buy ads on it.
  const names = db().prepare("SELECT id, name FROM brands WHERE status = 'live' AND id != ?").all(brand.id) as { id: number; name: string }[];
  if (names.some((n) => fold(n.name) === fold(k))) throw new HttpError(400, "That search word is another business's name.");
  return { kind, target: k };
}

/** When a new booking can start on a target, and in which lane. */
export function nextAdStart(kind: AdKind, target: string) {
  const now = (db().prepare("SELECT datetime('now') t").get() as { t: string }).t;
  const rows = db().prepare(
    "SELECT lane, MAX(ends_at) e FROM ad_slots WHERE kind = ? AND target = ? AND status IN ('held','active') AND ends_at > datetime('now') GROUP BY lane"
  ).all(kind, target) as { lane: number; e: string }[];
  const ends = new Map(rows.map((r) => [r.lane, r.e]));
  let best = { lane: 0, start: ends.get(0) ?? now };
  for (let lane = 0; lane < AD_SLOTS; lane++) {
    const start = ends.get(lane) ?? now;
    if (start < best.start) best = { lane, start };
  }
  return best;
}

export function holdAd(orderId: number, brandId: number, kind: AdKind, target: string, weeks: number) {
  const mine = db().prepare(
    "SELECT 1 FROM ad_slots WHERE brand_id = ? AND kind = ? AND target = ? AND status IN ('held','active') AND ends_at > datetime('now') AND order_id != ?"
  ).get(brandId, kind, target, orderId);
  if (mine) throw new HttpError(409, "You already have an ad booked for this.");
  const { lane, start } = nextAdStart(kind, target);
  db().prepare("INSERT INTO ad_slots (kind, target, brand_id, order_id, lane, starts_at, ends_at, status) VALUES (?,?,?,?,?,?, datetime(?, ?), 'held')")
    .run(kind, target, brandId, orderId, lane, start, start, `+${weeks * 7} days`);
}

export const releaseAd = (orderId: number) => db().prepare("UPDATE ad_slots SET status = 'cancelled' WHERE order_id = ? AND status = 'held'").run(orderId);
export const cancelAd = (orderId: number) => db().prepare("UPDATE ad_slots SET status = 'cancelled' WHERE order_id = ?").run(orderId);
export const activateAd = (orderId: number) => db().prepare("UPDATE ad_slots SET status = 'active' WHERE order_id = ? AND status = 'held'").run(orderId);
export const hasHeldAd = (orderId: number) => !!db().prepare("SELECT 1 FROM ad_slots WHERE order_id = ? AND status = 'held'").get(orderId);

const live = `s.status = 'active' AND s.starts_at <= datetime('now') AND s.ends_at > datetime('now') AND b.status = 'live'`;
type AdRow = AdSlot & { slug: string };

/** The ads to show for a directory search, matched as whole words in either script. */
export function adsForSearch(q: string): AdRow[] {
  const words = ` ${fold(q)} `;
  if (words.trim().length < 2) return [];
  const rows = db().prepare(`SELECT s.*, b.slug FROM ad_slots s JOIN brands b ON b.id = s.brand_id WHERE s.kind = 'search' AND ${live}`).all() as AdRow[];
  return pick(rows.filter((r) => words.includes(` ${fold(r.target)} `)));
}

/** The ads to show at the top of a business type. */
export function adsForCategory(category: string): AdRow[] {
  return pick(db().prepare(`SELECT s.*, b.slug FROM ad_slots s JOIN brands b ON b.id = s.brand_id WHERE s.kind = 'category' AND s.target = ? AND ${live}`).all(category) as AdRow[]);
}

/** At most AD_SLOTS ads, one per brand, in a fresh order each time so every advertiser gets the top spot. */
function pick(rows: AdRow[]) {
  const seen = new Set<number>();
  const out = rows.filter((r) => !seen.has(r.brand_id) && seen.add(r.brand_id));
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out.slice(0, AD_SLOTS);
}

export function countViews(ids: number[]) {
  if (!ids.length) return;
  const st = db().prepare("UPDATE ad_slots SET views = views + 1 WHERE id = ?");
  db().transaction(() => ids.forEach((id) => st.run(id)))();
}

export function adById(id: number) {
  return db().prepare("SELECT s.*, b.slug FROM ad_slots s JOIN brands b ON b.id = s.brand_id WHERE s.id = ?").get(id) as AdRow | undefined;
}
export const countClick = (id: number) => db().prepare("UPDATE ad_slots SET clicks = clicks + 1 WHERE id = ?").run(id);

/** A brand's ads, newest first, for the Promote page. */
export function adsOf(brandId: number) {
  return db().prepare("SELECT * FROM ad_slots WHERE brand_id = ? AND status IN ('held','active') ORDER BY starts_at DESC, id DESC LIMIT 50").all(brandId) as AdSlot[];
}
