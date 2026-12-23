import { db } from "./db";
import { HttpError } from "./auth";
import { cyrToLat } from "@/i18n/translit";
import { logoUrl, type Brand } from "./brands";

/**
 * Brands on a map. An owner can drop an exact pin; otherwise the brand shows near the centre of its city, spread a
 * little so brands of one city don't sit on one point, and marked as approximate.
 */
const CITY: Record<string, [number, number]> = {
  // Uzbekistan
  tashkent: [41.3111, 69.2797], toshkent: [41.3111, 69.2797], samarkand: [39.6542, 66.9597], samarqand: [39.6542, 66.9597],
  bukhara: [39.7747, 64.4286], buxoro: [39.7747, 64.4286], namangan: [40.9983, 71.6726], andijan: [40.7821, 72.3442], andijon: [40.7821, 72.3442],
  fergana: [40.3842, 71.7843], fargona: [40.3842, 71.7843], "farg‘ona": [40.3842, 71.7843], margilan: [40.4711, 71.7246], margilon: [40.4711, 71.7246],
  kokand: [40.5286, 70.9425], qoqon: [40.5286, 70.9425], nukus: [42.4531, 59.6103], urgench: [41.55, 60.6333], urganch: [41.55, 60.6333],
  khiva: [41.3783, 60.3639], xiva: [41.3783, 60.3639], karshi: [38.8606, 65.7891], qarshi: [38.8606, 65.7891], termez: [37.2242, 67.2783], termiz: [37.2242, 67.2783],
  jizzakh: [40.1158, 67.8422], jizzax: [40.1158, 67.8422], navoi: [40.0844, 65.3792], navoiy: [40.0844, 65.3792], gulistan: [40.4897, 68.7842], guliston: [40.4897, 68.7842],
  chirchiq: [41.4689, 69.5822], angren: [41.0167, 70.1436], olmaliq: [40.8447, 69.5983], almalyk: [40.8447, 69.5983],
  // Kazakhstan, Kyrgyzstan, Turkey
  almaty: [43.2389, 76.8897], astana: [51.1694, 71.4491], shymkent: [42.3417, 69.5901], karaganda: [49.8047, 73.1094], aktobe: [50.2839, 57.1669],
  bishkek: [42.8746, 74.5698], osh: [40.5283, 72.7985], istanbul: [41.0082, 28.9784], ankara: [39.9334, 32.8597], izmir: [38.4237, 27.1428], antalya: [36.8969, 30.7133], bursa: [40.1885, 29.061],
  // Elsewhere (sample brands)
  moscow: [55.7558, 37.6173], dubai: [25.2048, 55.2708], tbilisi: [41.7151, 44.8271], baku: [40.4093, 49.8671], dushanbe: [38.5598, 68.787],
  mumbai: [19.076, 72.8777], bengaluru: [12.9716, 77.5946], munich: [48.1351, 11.582], berlin: [52.52, 13.405], jakarta: [-6.2088, 106.8456],
  austin: [30.2672, -97.7431], chicago: [41.8781, -87.6298], osaka: [34.6937, 135.5023], seoul: [37.5665, 126.978], lyon: [45.764, 4.8357],
  manchester: [53.4808, -2.2426], london: [51.5074, -0.1278], valencia: [39.4699, -0.3763], "são paulo": [-23.5505, -46.6333], "sao paulo": [-23.5505, -46.6333],
  nairobi: [-1.2921, 36.8219], monterrey: [25.6866, -100.3161], amsterdam: [52.3676, 4.9041], milan: [45.4642, 9.19], oslo: [59.9139, 10.7522],
  sydney: [-33.8688, 151.2093], toronto: [43.6532, -79.3832], warsaw: [52.2297, 21.0122],
};

const key = (city: string) => cyrToLat(city.trim().toLowerCase()).replace(/[ʻʼ'`’]/g, "").replace(/\s+/g, " ");
export function cityPoint(city: string): [number, number] | null {
  const k = key(city);
  return CITY[k] ?? CITY[city.trim().toLowerCase()] ?? null;
}

/** A small, stable offset per brand (up to about 2 km) so brands of one city spread out. */
function spread(id: number): [number, number] {
  const a = ((id * 2654435761) % 4294967296) / 4294967296 * Math.PI * 2;
  const r = 0.004 + (((id * 40503) % 1000) / 1000) * 0.014;
  return [Math.sin(a) * r, Math.cos(a) * r];
}

export type Point = { id: number; slug: string; name: string; category: string; city: string; lat: number; lng: number; exact: boolean; logo: string; km?: number; unclaimed?: boolean };

export function brandPoint(b: Pick<Brand, "id" | "slug" | "name" | "category" | "city" | "logo_version"> & { lat?: number | null; lng?: number | null; listing?: number }): Point | null {
  const unclaimed = b.listing === 1 || undefined;
  if (b.lat != null && b.lng != null) return { id: b.id, slug: b.slug, name: b.name, category: b.category, city: b.city, lat: b.lat, lng: b.lng, exact: true, logo: logoUrl(b), unclaimed };
  const c = cityPoint(b.city || "");
  if (!c) return null;
  const [dy, dx] = spread(b.id);
  return { id: b.id, slug: b.slug, name: b.name, category: b.category, city: b.city, lat: c[0] + dy, lng: c[1] + dx, exact: false, logo: logoUrl(b), unclaimed };
}

export function km(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const validLatLng = (lat: unknown, lng: unknown) => {
  const a = Number(lat), o = Number(lng);
  return lat !== null && lat !== "" && lng !== null && lng !== "" && Number.isFinite(a) && Number.isFinite(o) && a >= -90 && a <= 90 && o >= -180 && o <= 180 ? { lat: a, lng: o } : null;
};

/** Live brands as map points, filtered, and sorted by distance when the visitor shared where they are. */
export function mapPoints(o: { category?: string; q?: string; near?: { lat: number; lng: number } | null; limit?: number }) {
  const where = ["status = 'live'"];
  const args: (string | number)[] = [];
  if (o.category) { where.push("category = ?"); args.push(o.category); }
  if (o.q?.trim()) {
    const q = o.q.trim().toLowerCase();
    const forms = [...new Set([q, cyrToLat(q)])];
    where.push(`(${forms.map(() => "(ulower(name) LIKE ? OR ulower(tagline) LIKE ? OR ulower(city) LIKE ?)").join(" OR ")})`);
    for (const f of forms) args.push(`%${f}%`, `%${f}%`, `%${f}%`);
  }
  const rows = db().prepare(`SELECT id, slug, name, category, city, logo_version, lat, lng, listing FROM brands WHERE ${where.join(" AND ")}`).all(...args) as
    (Pick<Brand, "id" | "slug" | "name" | "category" | "city" | "logo_version"> & { lat: number | null; lng: number | null; listing: number })[];
  let pts = rows.map(brandPoint).filter((p): p is Point => !!p);
  if (o.near) {
    for (const p of pts) p.km = Math.round(km(o.near, p) * 10) / 10;
    pts.sort((a, b) => a.km! - b.km!);
  } else pts.sort((a, b) => Number(!!a.unclaimed) - Number(!!b.unclaimed) || Number(b.exact) - Number(a.exact) || a.name.localeCompare(b.name));
  return { points: pts.slice(0, o.limit ?? 2000), total: pts.length };
}

export function setLocation(brandId: number, lat: unknown, lng: unknown) {
  if (lat === null && lng === null) { db().prepare("UPDATE brands SET lat = NULL, lng = NULL WHERE id = ?").run(brandId); return; }
  const p = validLatLng(lat, lng);
  if (!p) throw new HttpError(400, "Choose a point on the map.");
  db().prepare("UPDATE brands SET lat = ?, lng = ?, updated_at = datetime('now') WHERE id = ?").run(Math.round(p.lat * 1e6) / 1e6, Math.round(p.lng * 1e6) / 1e6, brandId);
}
