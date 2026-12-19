import sharp from "sharp";
import { db } from "./db";
import { GRID, CATEGORIES } from "./config";
import { releaseExpired } from "./inventory";
import { perWallVersion, throttled, wallVersion } from "./memo";

/**
 * Wall data built to stay fast with a full million-unit wall and many visitors at once.
 *
 * The browser gets three things:
 *   1. /api/wall          a small summary: the wall's version, held areas and the big blocks
 *                         (400 units or more, at most 2,500 of them on a full wall).
 *   2. /api/wall/overview a 1000 × 1000 PNG, one pixel per unit, drawn when zoomed out.
 *   3. /api/wall/tile/N   the blocks of 16 units or more in one 100 × 100 tile, fetched when
 *                         zoomed in, with a count of the smaller ones.
 *   4. /api/wall/fine/N   the blocks under 16 units in one 25 × 25 tile, fetched only when zoomed
 *                         in close. Until then the overview image shows them as coloured pixels,
 *                         so a wall of a million 1 × 1 brands never sends 10,000 rows at once.
 *
 * Overview and tiles are addressed by version, so browsers and CDNs can keep them forever;
 * a purchase going live bumps the version (database triggers in db.ts). The server keeps
 * one copy of each per version in memory, so 10,000 visitors cost one database read.
 */

export const TILE = 100;
export const TILES = GRID / TILE; // per side
export const BIG = 400; // units (20 × 20): blocks this size or larger are always sent
export const SMALL = 16; // units (4 × 4): smaller blocks come in fine tiles
export const FINE = 25;
export const FINES = GRID / FINE; // per side

/** [placementId, x, y, w, h, brandId, slug, name, color, logoVersion, category, city] */
export type WallRow = [number, number, number, number, number, number, string, string, string, number, string, string];
export type Rect = { x: number; y: number; w: number; h: number };

export { wallVersion };

const COLS = "p.id, p.x, p.y, p.w, p.h, b.id brandId, b.slug, b.name, b.color, b.logo_version v, b.category, b.city";
type Raw = { id: number; x: number; y: number; w: number; h: number; brandId: number; slug: string; name: string; color: string; v: number; category: string; city: string };
const row = (r: Raw): WallRow => [r.id, r.x, r.y, r.w, r.h, r.brandId, r.slug, r.name, r.color, r.v, r.category, r.city ?? ""];

/** A JSON body built once per wall version. (Next compresses responses itself and drops a
 * route's own Content-Encoding header, so bodies are kept as plain text.) */
export type Body = { json: string };
const pack = (json: string): Body => ({ json });
type Cache = { version: number; summary?: { at: number; body: Body }; tiles: Map<number, Body>; fines: Map<number, Body>; overview: Map<string, Buffer> };
const g = globalThis as typeof globalThis & { __mbwall?: Cache };

function cache(version: number): Cache {
  if (!g.__mbwall || g.__mbwall.version !== version) g.__mbwall = { version, tiles: new Map(), fines: new Map(), overview: new Map() };
  return g.__mbwall;
}

/** Frees lapsed holds at most every 10 seconds instead of on every visitor's request. */
const sweep = () => throttled(releaseExpired);

/** JSON text of the summary. Held areas change without a version bump, so it is kept 2 seconds. */
export function wallSummary(): { version: number; body: Body } {
  sweep();
  const version = wallVersion();
  const c = cache(version);
  if (c.summary && Date.now() - c.summary.at < 2000) return { version, body: c.summary.body };
  const big = (db()
    .prepare(`SELECT ${COLS} FROM placements p JOIN brands b ON b.id = p.brand_id
              WHERE p.status = 'live' AND b.status = 'live' AND p.w * p.h >= ?`)
    .all(BIG) as Raw[]).map(row);
  const held = db().prepare("SELECT x, y, w, h FROM placements WHERE status IN ('reserved','in_review')").all() as Rect[];
  const live = perWallVersion("liveBlocks", () => db().prepare("SELECT COUNT(*) n FROM placements p JOIN brands b ON b.id = p.brand_id WHERE p.status = 'live' AND b.status = 'live'").get() as { n: number });
  const body = pack(JSON.stringify({ version, grid: GRID, tile: TILE, big: BIG, count: live.n, bigItems: big, held }));
  c.summary = { at: Date.now(), body };
  return { version, body };
}

/** JSON text of the live blocks of SMALL units or more touching tile `t` (row-major, 0..TILES²-1),
 * with `small`: how many smaller blocks touch it (fetched as fine tiles). */
export function wallTile(t: number): { version: number; body: Body } {
  const version = wallVersion();
  const c = cache(version);
  let body = c.tiles.get(t);
  if (!body) {
    const x0 = (t % TILES) * TILE, y0 = Math.floor(t / TILES) * TILE;
    // Blocks are at most 200 units tall, so the y range keeps this on the (status, y, x) index.
    const where = `p.status = 'live' AND p.y >= ? AND p.y < ? AND p.x < ? AND p.x + p.w > ? AND p.y + p.h > ? AND b.status = 'live'`;
    const items = (db()
      .prepare(`SELECT ${COLS} FROM placements p JOIN brands b ON b.id = p.brand_id WHERE ${where} AND p.w * p.h >= ?`)
      .all(y0 - 200, y0 + TILE, x0 + TILE, x0, y0, SMALL) as Raw[]).map(row);
    const small = (db()
      .prepare(`SELECT COUNT(*) n FROM placements p JOIN brands b ON b.id = p.brand_id WHERE ${where} AND p.w * p.h < ?`)
      .get(y0 - SMALL, y0 + TILE, x0 + TILE, x0, y0, SMALL) as { n: number }).n;
    body = pack(JSON.stringify({ version, tile: t, items, small }));
    c.tiles.set(t, body);
  }
  return { version, body };
}

/** JSON text of the live blocks under SMALL units touching fine tile `f` (row-major, 0..FINES²-1). */
export function wallFine(f: number): { version: number; body: Body } {
  const version = wallVersion();
  const c = cache(version);
  let body = c.fines.get(f);
  if (!body) {
    const x0 = (f % FINES) * FINE, y0 = Math.floor(f / FINES) * FINE;
    const items = (db()
      .prepare(`SELECT ${COLS} FROM placements p JOIN brands b ON b.id = p.brand_id
                WHERE p.status = 'live' AND p.y >= ? AND p.y < ? AND p.x < ? AND p.x + p.w > ? AND p.y + p.h > ? AND b.status = 'live' AND p.w * p.h < ?`)
      .all(y0 - SMALL, y0 + FINE, x0 + FINE, x0, y0, SMALL) as Raw[]).map(row);
    body = pack(JSON.stringify({ version, fine: f, items }));
    c.fines.set(f, body);
  }
  return { version, body };
}

export type Lens = { category?: string; city?: string };

/** Normalises a lens from query parameters; unknown categories are ignored. */
export function lensOf(params: URLSearchParams): Lens {
  const category = params.get("category") ?? "";
  const city = (params.get("city") ?? "").trim().toLowerCase().slice(0, 60);
  return { category: CATEGORIES.some((c) => c.slug === category) ? category : undefined, city: city || undefined };
}

function hex(c: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(c);
  const n = m ? parseInt(m[1], 16) : 0x1f47d6;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/**
 * The whole wall as a PNG, one pixel per unit, transparent where free. With a lens, blocks
 * outside it are drawn faint. Cached per version and lens (a few dozen lenses at most).
 */
export async function wallOverview(lens: Lens): Promise<{ version: number; png: Buffer }> {
  const version = wallVersion();
  const c = cache(version);
  const key = `${lens.category ?? ""}|${lens.city ?? ""}`;
  const hit = c.overview.get(key);
  if (hit) return { version, png: hit };
  const px = Buffer.alloc(GRID * GRID * 4);
  const st = db().prepare(
    `SELECT p.x, p.y, p.w, p.h, b.color, b.category, b.city FROM placements p JOIN brands b ON b.id = p.brand_id
     WHERE p.status = 'live' AND b.status = 'live'`
  );
  for (const r of st.iterate() as Iterable<{ x: number; y: number; w: number; h: number; color: string; category: string; city: string }>) {
    const inLens = (!lens.category || r.category === lens.category) && (!lens.city || (r.city ?? "").toLowerCase() === lens.city);
    const [R, G, B] = hex(r.color);
    const A = inLens ? 255 : 31;
    for (let y = r.y; y < r.y + r.h; y++) {
      let i = (y * GRID + r.x) * 4;
      for (let x = 0; x < r.w; x++, i += 4) { px[i] = R; px[i + 1] = G; px[i + 2] = B; px[i + 3] = A; }
    }
  }
  // A 256-colour palette keeps a crowded wall's overview near 1 MB instead of 3.4 MB; at one
  // pixel per unit the small shift in colour doesn't show. No dithering, so empty units stay
  // fully transparent (the client reads alpha as "taken").
  const png = await sharp(px, { raw: { width: GRID, height: GRID, channels: 4 } })
    .png({ palette: true, colors: 256, dither: 0, compressionLevel: 9, effort: 7 }).toBuffer();
  if (c.overview.size >= 40) c.overview.delete(c.overview.keys().next().value!);
  c.overview.set(key, png);
  return { version, png };
}

/** Response headers: a versioned URL never changes, so it may be cached for a year. */
export function cacheHeaders(req: Request, version: number, type: string): Record<string, string> {
  const pinned = new URL(req.url).searchParams.get("v") === String(version);
  return {
    "Content-Type": type,
    ETag: `"w${version}"`,
    "Cache-Control": pinned ? "public, max-age=31536000, immutable" : "public, max-age=5",
  };
}

export const notModified = (req: Request, version: number) => req.headers.get("if-none-match") === `"w${version}"`;

/** A JSON response from a cached body. */
export const jsonResponse = (body: Body, headers: Record<string, string>) =>
  new Response(body.json, { headers: { ...headers, "Content-Type": "application/json" } });
