import { db } from "./db";
import { perWallVersion } from "./memo";
import { CATEGORIES } from "./config";
import type { Brand } from "./brands";
import { cyrToLat } from "@/i18n/translit";
import type { Locale } from "@/i18n/config";

/**
 * Pages for each city and business type, for people who search "dentist in Samarkand" or
 * "Toshkentdagi restoranlar". Owners type their city freely ("Tashkent", "Toshkent", "Ташкент"),
 * so cities are grouped by a Latin slug, with the usual spellings of the region's big cities
 * folded together and shown with their proper name in each language.
 */

type Known = { slug: string; names: Partial<Record<Locale, string>> & { en: string }; also: string[] };
const KNOWN: Known[] = [
  { slug: "tashkent", names: { uz: "Toshkent", ru: "Ташкент", en: "Tashkent", kk: "Ташкент", tr: "Taşkent" }, also: ["toshkent", "tashkent", "tashkent city", "toshkent shahri"] },
  { slug: "samarkand", names: { uz: "Samarqand", ru: "Самарканд", en: "Samarkand", kk: "Самарқанд", tr: "Semerkant" }, also: ["samarqand", "samarkand", "samarkand"] },
  { slug: "bukhara", names: { uz: "Buxoro", ru: "Бухара", en: "Bukhara", kk: "Бұхара", tr: "Buhara" }, also: ["buxoro", "bukhara", "buhara", "bukhoro"] },
  { slug: "andijan", names: { uz: "Andijon", ru: "Андижан", en: "Andijan" }, also: ["andijon", "andijan", "andizhan"] },
  { slug: "namangan", names: { uz: "Namangan", ru: "Наманган", en: "Namangan" }, also: ["namangan"] },
  { slug: "fergana", names: { uz: "Farg‘ona", ru: "Фергана", en: "Fergana" }, also: ["fargona", "fergana", "farg ona", "ferghana"] },
  { slug: "margilan", names: { uz: "Marg‘ilon", ru: "Маргилан", en: "Margilan" }, also: ["margilon", "margilan", "marg ilon"] },
  { slug: "kokand", names: { uz: "Qo‘qon", ru: "Коканд", en: "Kokand" }, also: ["qoqon", "kokand", "qo qon", "qokand"] },
  { slug: "nukus", names: { uz: "Nukus", ru: "Нукус", en: "Nukus" }, also: ["nukus"] },
  { slug: "karshi", names: { uz: "Qarshi", ru: "Карши", en: "Karshi" }, also: ["qarshi", "karshi"] },
  { slug: "termez", names: { uz: "Termiz", ru: "Термез", en: "Termez" }, also: ["termiz", "termez"] },
  { slug: "urgench", names: { uz: "Urganch", ru: "Ургенч", en: "Urgench" }, also: ["urganch", "urgench", "urgench"] },
  { slug: "khiva", names: { uz: "Xiva", ru: "Хива", en: "Khiva" }, also: ["xiva", "khiva", "hiva"] },
  { slug: "navoi", names: { uz: "Navoiy", ru: "Навои", en: "Navoi" }, also: ["navoiy", "navoi"] },
  { slug: "jizzakh", names: { uz: "Jizzax", ru: "Джизак", en: "Jizzakh" }, also: ["jizzax", "jizzakh", "djizak", "dzhizak", "jizak"] },
  { slug: "almaty", names: { uz: "Olmaota", ru: "Алматы", en: "Almaty", kk: "Алматы", tr: "Almatı" }, also: ["almaty", "olmaota", "alma ata"] },
  { slug: "astana", names: { uz: "Astana", ru: "Астана", en: "Astana", kk: "Астана" }, also: ["astana", "nur sultan"] },
  { slug: "bishkek", names: { uz: "Bishkek", ru: "Бишкек", en: "Bishkek" }, also: ["bishkek"] },
  { slug: "osh", names: { uz: "O‘sh", ru: "Ош", en: "Osh" }, also: ["osh", "o sh"] },
  { slug: "istanbul", names: { uz: "Istanbul", ru: "Стамбул", en: "Istanbul", tr: "İstanbul" }, also: ["istanbul", "stambul"] },
  { slug: "ankara", names: { uz: "Anqara", ru: "Анкара", en: "Ankara", tr: "Ankara" }, also: ["ankara", "anqara"] },
];

/** Latin letters and single hyphens: "Farg‘ona" → "fargona", "Нью-Йорк" → "nyu-york". */
export function placeSlug(s: string) {
  const plain = cyrToLat(s.toLowerCase().trim()).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[‘’ʻʼ`']/g, "");
  return plain.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);
}
const known = new Map<string, Known>();
for (const k of KNOWN) for (const a of [k.slug, ...k.also]) known.set(placeSlug(a), k);
/** The page slug for whatever the owner typed as their city. */
export const citySlug = (city: string) => { const s = placeSlug(city); return known.get(s)?.slug ?? s; };

export type City = { slug: string; name: string; n: number; country: string; spellings: string[] };

/** Every city with a live brand, biggest first. Recomputed only when the wall changes. */
export function cities(): City[] {
  return perWallVersion("cities", () => {
    const rows = db().prepare("SELECT city, country, COUNT(*) n FROM brands WHERE status = 'live' AND city != '' GROUP BY city, country").all() as { city: string; country: string; n: number }[];
    const by = new Map<string, City & { best: number }>();
    for (const r of rows) {
      const slug = citySlug(r.city);
      if (!slug) continue;
      const c = by.get(slug) ?? { slug, name: r.city, n: 0, country: r.country, spellings: [], best: 0 };
      c.n += r.n;
      c.spellings.push(r.city.toLowerCase());
      if (r.n > c.best) { c.best = r.n; c.name = r.city.trim(); c.country = r.country; }
      by.set(slug, c);
    }
    return [...by.values()].map(({ best: _best, ...c }) => { void _best; return c; }).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
  }, (db().prepare("SELECT COUNT(*) || ':' || COALESCE(MAX(updated_at), '') v FROM brands WHERE status = 'live'").get() as { v: string }).v);
}
export const cityBySlug = (slug: string) => cities().find((c) => c.slug === slug);
/** The city's name in the page language for the big cities we know, else as owners write it. */
export const cityName = (c: Pick<City, "slug" | "name">, lang: Locale) => {
  const k = KNOWN.find((x) => x.slug === c.slug);
  return k ? k.names[lang] ?? k.names.en : c.name;
};

const ORDER = "(b.listing = 1), (MAX(COALESCE(b.plus_until, ''), COALESCE(b.pro_until, '')) > datetime('now')) DESC, size DESC, b.verified DESC, b.name";
const SIZE = "COALESCE((SELECT SUM(w*h) FROM placements p WHERE p.brand_id = b.id AND p.status = 'live'),0) size";

/** Live brands in a city, optionally of one business type, in the directory's order. */
export function brandsIn(c: City, category?: string, limit = 60) {
  const marks = c.spellings.map(() => "?").join(",");
  return db().prepare(`SELECT b.*, ${SIZE} FROM brands b WHERE b.status = 'live' AND ulower(b.city) IN (${marks}) ${category ? "AND b.category = ?" : ""} ORDER BY ${ORDER} LIMIT ?`)
    .all(...c.spellings, ...(category ? [category] : []), limit) as Brand[];
}

/** How many live brands of each type a city has. */
export function typesIn(c: City) {
  const marks = c.spellings.map(() => "?").join(",");
  const rows = db().prepare(`SELECT category, COUNT(*) n FROM brands WHERE status = 'live' AND ulower(city) IN (${marks}) GROUP BY category`).all(...c.spellings) as { category: string; n: number }[];
  const m = new Map(rows.map((r) => [r.category, r.n]));
  return CATEGORIES.map((x) => ({ slug: x.slug, n: m.get(x.slug) ?? 0 })).filter((x) => x.n > 0).sort((a, b) => b.n - a.n);
}

/** For a business type: the cities that have it, with counts. */
export function citiesWith(category: string) {
  const rows = db().prepare("SELECT city, COUNT(*) n FROM brands WHERE status = 'live' AND category = ? AND city != '' GROUP BY city").all(category) as { city: string; n: number }[];
  const by = new Map<string, number>();
  for (const r of rows) by.set(citySlug(r.city), (by.get(citySlug(r.city)) ?? 0) + r.n);
  return cities().filter((c) => by.has(c.slug)).map((c) => ({ ...c, n: by.get(c.slug)! })).sort((a, b) => b.n - a.n);
}

/** Live brands of one type everywhere, in the directory's order. */
export function brandsOfType(category: string, limit = 60) {
  return db().prepare(`SELECT b.*, ${SIZE} FROM brands b WHERE b.status = 'live' AND b.category = ? ORDER BY ${ORDER} LIMIT ?`).all(category, limit) as Brand[];
}
export const typeCount = (category: string) => (db().prepare("SELECT COUNT(*) n FROM brands WHERE status = 'live' AND category = ?").get(category) as { n: number }).n;

/** Pages with fewer brands than this are kept out of search engines, so thin pages don't count against the site. */
export const MIN_INDEXED = 2;
