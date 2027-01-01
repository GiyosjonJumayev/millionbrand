import { db, today } from "./db";
import { siteDay } from "./day";
import { perWallVersion } from "./memo";
import { spotlightFor } from "./growth";
import { HttpError } from "./auth";
import { CATEGORIES } from "./config";
import { LOCALES, isLocale, type Locale } from "@/i18n/config";
import { cyrToLat, latToCyr } from "@/i18n/translit";
import { tr as machine } from "./translate";

export type Brand = {
  id: number; user_id: number; slug: string; name: string; tagline: string; description: string;
  category: string; country: string; city: string; website: string; email: string; phone: string;
  address: string; socials: string; color: string; logo_file: string | null; logo_version: number;
  verified: number; featured: number; featured_until?: string | null; status: string; is_sample: number; created_at: string;
  main_lang: string; i18n: string;
  cover_file?: string | null; hours?: string; whatsapp?: string; plus_until?: string | null; lat?: number | null; lng?: number | null; orders_on?: number; auto_translate?: number;
  pro_until?: string | null; page_design?: string;
  /** Page links an admin has checked, as JSON (lib/links.ts). */
  ok_links?: string | null;
  page_rev?: number;
  /** Booking settings as JSON (lib/booking.ts). */
  booking?: string;
  /** AI assistant settings as JSON (lib/assistant.ts). */
  assistant?: string;
  profile_rev?: number;
  /** Own web address paid until (lib/domains.ts). */
  address_until?: string | null;
  /** 0: made by its owner. 1: a free starter page nobody has claimed yet. 2: a starter page its owner claimed. */
  listing?: number; claimed_at?: string | null;
};
/** A page made from a list of businesses that its owner hasn't claimed: never shown as if the business had joined. */
export const isUnclaimed = (b: { listing?: number }) => b.listing === 1;
export type Item = { id: number; kind: "product" | "service"; name: string; description: string; price_text: string; i18n: string };

type Tr = Partial<Record<Locale, Record<string, string>>>;
const parse = (s: string | undefined): Tr => { try { return JSON.parse(s || "{}"); } catch { return {}; } };

/**
 * A brand's text in the visitor's language: the owner's own translation first, then an
 * automatic one (when the owner allows it), then the brand's main language. `fallback` names
 * the language shown when it isn't the visitor's; `auto` says a machine translated it.
 */
export function localize(b: Pick<Brand, "tagline" | "description" | "main_lang" | "i18n"> & { auto_translate?: number }, lang: Locale) {
  const tr = parse(b.i18n)[lang] ?? {};
  const own = b.main_lang === lang;
  if (own) return { tagline: b.tagline, description: b.description, fallback: null, auto: false };
  const tg = tr.tagline ? { text: tr.tagline, auto: false } : machine(b.auto_translate, b.main_lang, b.tagline, lang);
  const ds = tr.description ? { text: tr.description, auto: false } : machine(b.auto_translate, b.main_lang, b.description, lang);
  const fallback = !tr.description && !ds.auto && !!b.description ? (isLocale(b.main_lang) ? b.main_lang : null) : null;
  return { tagline: tg.text, description: ds.text, fallback, auto: ds.auto || (!b.description && tg.auto) };
}

export function localizeItem<T extends Item & { grp?: string }>(i: T, lang: Locale, mainLang: string, auto?: number): T {
  if (mainLang === lang) return i;
  const tr = parse(i.i18n)[lang] ?? {};
  return {
    ...i,
    name: tr.name || machine(auto, mainLang, i.name, lang).text,
    description: tr.description || machine(auto, mainLang, i.description, lang).text,
    ...(i.grp ? { grp: machine(auto, mainLang, i.grp, lang).text } : {}),
  };
}

export const logoUrl = (b: Pick<Brand, "id" | "logo_version">) => `/api/logo/${b.id}?v=${b.logo_version}`;

export function brandBySlug(slug: string) {
  return db().prepare("SELECT * FROM brands WHERE slug = ?").get(slug) as Brand | undefined;
}
export function brandById(id: number) {
  return db().prepare("SELECT * FROM brands WHERE id = ?").get(id) as Brand | undefined;
}
export function itemsFor(brandId: number) {
  return db().prepare("SELECT * FROM products_services WHERE brand_id = ? ORDER BY position, id").all(brandId) as Item[];
}
export function placementsFor(brandId: number) {
  return db()
    .prepare("SELECT id, x, y, w, h, status, created_at, published_at, (SELECT notes FROM moderation_reviews m WHERE m.placement_id = placements.id ORDER BY m.id DESC LIMIT 1) notes FROM placements WHERE brand_id = ? AND status NOT IN ('expired','cancelled') ORDER BY id")
    .all(brandId) as { id: number; x: number; y: number; w: number; h: number; status: string; created_at: string; published_at: string | null; notes: string | null }[];
}

export type SearchOpts = { q?: string; category?: string; verified?: boolean; photos?: boolean; country?: string; city?: string; limit?: number; offset?: number; sort?: "size" | "new" | "name" };

/** Directory search across name, tagline, description, location and products/services. */
export function searchBrands(o: SearchOpts) {
  const where = ["b.status = 'live'"];
  const args: (string | number)[] = [];
  if (o.q?.trim()) {
    // Match the query as typed and in the other script, so "Toshkent" also finds "Тошкент".
    const q = o.q.trim().toLowerCase();
    const forms = [...new Set([q, cyrToLat(q), latToCyr(q)])];
    const one = `(ulower(b.name) LIKE ? OR ulower(b.tagline) LIKE ? OR ulower(b.description) LIKE ? OR ulower(b.city) LIKE ? OR ulower(b.country) LIKE ? OR ulower(b.i18n) LIKE ?
      OR EXISTS (SELECT 1 FROM products_services p WHERE p.brand_id = b.id AND (ulower(p.name) LIKE ? OR ulower(p.description) LIKE ? OR ulower(p.i18n) LIKE ?)))`;
    where.push(`(${forms.map(() => one).join(" OR ")})`);
    for (const f of forms) args.push(...Array(9).fill(`%${f}%`));
  }
  if (o.category) { where.push("b.category = ?"); args.push(o.category); }
  if (o.country) { where.push("b.country = ?"); args.push(o.country); }
  if (o.verified) where.push("b.verified = 1");
  if (o.photos) where.push("EXISTS (SELECT 1 FROM brand_photos ph WHERE ph.brand_id = b.id)");
  if (o.city) { where.push("ulower(b.city) = ?"); args.push(o.city.toLowerCase()); }
  const order = o.sort === "new" ? "(b.listing = 1), COALESCE(b.claimed_at, b.created_at) DESC, b.id DESC" : o.sort === "name" ? "b.name" : "(b.listing = 1), (MAX(COALESCE(b.plus_until, ''), COALESCE(b.pro_until, '')) > datetime('now')) DESC, size DESC, b.verified DESC, b.name";
  const sql = `SELECT b.*, COALESCE((SELECT SUM(w*h) FROM placements p WHERE p.brand_id = b.id AND p.status = 'live'),0) size
    FROM brands b WHERE ${where.join(" AND ")} ORDER BY ${order} LIMIT ? OFFSET ?`;
  const rows = db().prepare(sql).all(...args, o.limit ?? 24, o.offset ?? 0) as (Brand & { size: number })[];
  const total = (db().prepare(`SELECT COUNT(*) n FROM brands b WHERE ${where.join(" AND ")}`).get(...args) as { n: number }).n;
  return { rows, total };
}

export function featuredBrands(limit = 8) {
  return db()
    .prepare(
      `SELECT * FROM brands WHERE status = 'live' AND listing != 1 AND (featured = 1 OR featured_until > datetime('now'))
       ORDER BY (featured_until > datetime('now')) DESC, verified DESC, id LIMIT ?`
    )
    .all(limit) as Brand[];
}

/** Up to three brands with a featured week running, for the foot of free pages. Never a competitor of the page's owner. */
export function promotedBeside(b: Pick<Brand, "id" | "category">, limit = 3) {
  return db().prepare(
    `SELECT * FROM brands WHERE status = 'live' AND listing != 1 AND featured_until > datetime('now') AND category != ? AND id != ? ORDER BY RANDOM() LIMIT ?`
  ).all(b.category, b.id, limit) as Brand[];
}

/** Live brands per business type. `joined` leaves out unclaimed starter pages, which are never on the wall. */
export function categoryCounts(joined = false) {
  return perWallVersion(joined ? "categoryCountsJoined" : "categoryCounts", () => {
  const rows = db().prepare(`SELECT category, COUNT(*) n FROM brands WHERE status = 'live' ${joined ? "AND listing != 1" : ""} GROUP BY category`).all() as { category: string; n: number }[];
  return CATEGORIES.map((c) => ({ ...c, n: rows.find((r) => r.category === c.slug)?.n ?? 0 }));
  });
}

/** Cities with the most live brands, for the wall's city lens and the directory filter. */
export function topCities(limit = 8, joined = false) {
  return perWallVersion(joined ? "topCitiesJoined" : "topCities", () => db()
    .prepare(`SELECT city, COUNT(*) n FROM brands WHERE status = 'live' AND city != '' ${joined ? "AND listing != 1" : ""} GROUP BY ulower(city) ORDER BY n DESC, city LIMIT ?`)
    .all(limit) as { city: string; n: number }[], String(limit));
}

export function newestBrands(limit = 6) {
  return perWallVersion("newestBrands", () =>
    db().prepare("SELECT * FROM brands WHERE status = 'live' AND listing != 1 ORDER BY COALESCE(claimed_at, created_at) DESC, id DESC LIMIT ?").all(limit) as Brand[], String(limit));
}

/** One live brand per calendar day, the same for every visitor, rotating through all brands. */
/** Today's Brand of the day: a booked date first, otherwise a fair daily rotation. */
export function brandOfDay(date = new Date()) {
  const booked = spotlightFor(date.toISOString().slice(0, 10));
  if (booked) {
    const b = brandById(booked);
    if (b) return { ...b, promoted: true };
  }
  const id = perWallVersion("brandOfDay", () => brandOfDayId(date), date.toISOString().slice(0, 10));
  const b = id ? brandById(id) : undefined;
  return b ? { ...b, promoted: false } : null;
}

function brandOfDayId(date: Date) {
  const ids = (db().prepare("SELECT id FROM brands WHERE status = 'live' AND listing != 1 AND description != '' ORDER BY id").all() as { id: number }[]).map((r) => r.id);
  if (!ids.length) return null;
  const day = Math.floor(date.getTime() / 86_400_000);
  // Multiply by a large prime so neighbouring days are far apart in the list.
  return ids[(day * 7919) % ids.length];
}

export function brandsBySlugs(slugs: string[]) {
  const list = slugs.filter((x) => /^[a-z0-9-]{1,100}$/.test(x)).slice(0, 100);
  if (!list.length) return [];
  return db().prepare(`SELECT * FROM brands WHERE status = 'live' AND slug IN (${list.map(() => "?").join(",")})`).all(...list) as Brand[];
}

export function countries() {
  return (db().prepare("SELECT DISTINCT country FROM brands WHERE status = 'live' AND country != '' ORDER BY country").all() as { country: string }[]).map((r) => r.country);
}

/** Everything the wall needs: live placements with brand info, plus held areas drawn as taken. */
const EVENT_TYPES = new Set(["impression", "wall_click", "profile_view", "website_click", "contact_click", "whatsapp_click", "call_click", "map_click", "telegram_click", "link_click"]);

/** Search engines and link previews, which open pages but are not visitors. */
export const isRobot = (userAgent: string | null) => /bot|crawl|spider|preview|slurp|facebookexternalhit/i.test(userAgent ?? "");

export function track(brandIds: number[], type: string) {
  if (!EVENT_TYPES.has(type)) throw new HttpError(400, "Unknown event.");
  const st = db().prepare(
    `INSERT INTO analytics_events (brand_id, day, type, count) VALUES (?,?,?,1)
     ON CONFLICT(brand_id, day, type) DO UPDATE SET count = count + 1`
  );
  const d = today();
  db().transaction(() => {
    for (const id of brandIds.slice(0, 500)) st.run(id, d, type);
  })();
}

export function analyticsFor(brandId: number, days = 30) {
  const since = siteDay(days - 1);
  const rows = db()
    .prepare("SELECT day, type, count FROM analytics_events WHERE brand_id = ? AND day >= ? ORDER BY day")
    .all(brandId, since) as { day: string; type: string; count: number }[];
  const totals: Record<string, number> = { impression: 0, wall_click: 0, profile_view: 0, website_click: 0, contact_click: 0 };
  const byDay = new Map<string, Record<string, number>>();
  for (let i = days - 1; i >= 0; i--) byDay.set(siteDay(i), {});
  for (const r of rows) {
    totals[r.type] += r.count;
    const d = byDay.get(r.day);
    if (d) d[r.type] = r.count;
  }
  return { totals, days: [...byDay.entries()].map(([day, v]) => ({ day, impression: v.impression ?? 0, wall_click: v.wall_click ?? 0 })) };
}

const clean = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
export const httpsOrEmpty = (v: unknown) => {
  const s = clean(v, 300);
  if (!s) return "";
  const withProto = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withProto);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : "";
  } catch {
    return "";
  }
};

export type BrandInput = Partial<Record<"name" | "tagline" | "description" | "category" | "country" | "city" | "website" | "email" | "phone" | "address" | "main_lang", string>> & {
  socials?: Record<string, string>;
  items?: { kind?: string; name?: string; description?: string; price_text?: string; i18n?: Tr }[];
  i18n?: Tr;
  rights_confirmed?: boolean;
};

/** Keeps only known languages and fields, trimmed to size. */
function cleanTr(input: unknown, fields: Record<string, number>): string {
  const out: Tr = {};
  const src = (input && typeof input === "object" ? input : {}) as Record<string, Record<string, unknown>>;
  for (const l of LOCALES) {
    const row: Record<string, string> = {};
    for (const [f, max] of Object.entries(fields)) {
      const v = clean(src[l]?.[f], max);
      if (v) row[f] = v;
    }
    if (Object.keys(row).length) out[l] = row;
  }
  return JSON.stringify(out);
}

export function sanitizeBrand(input: BrandInput) {
  const name = clean(input.name, 80);
  if (name.length < 2) throw new HttpError(400, "Please enter your business name.");
  const category = CATEGORIES.some((c) => c.slug === input.category) ? input.category! : "";
  if (!category) throw new HttpError(400, "Please choose a category.");
  const email = clean(input.email, 120);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "That email address doesn't look right.");
  const socials: Record<string, string> = {};
  for (const k of ["instagram", "facebook", "telegram", "linkedin", "youtube", "x"]) {
    const v = httpsOrEmpty(input.socials?.[k]);
    if (v) socials[k] = v;
  }
  const items = (input.items ?? [])
    .map((i) => ({ kind: i.kind === "service" ? "service" : "product", name: clean(i.name, 80), description: clean(i.description, 300), price_text: clean(i.price_text, 40), i18n: cleanTr(i.i18n, { name: 80, description: 300 }) }))
    .filter((i) => i.name)
    .slice(0, 12);
  return {
    name, category, email, items, socials: JSON.stringify(socials),
    main_lang: isLocale(input.main_lang) ? input.main_lang : "uz",
    i18n: cleanTr(input.i18n, { tagline: 120, description: 3000 }),
    tagline: clean(input.tagline, 120), description: clean(input.description, 3000),
    country: clean(input.country, 60), city: clean(input.city, 60), website: httpsOrEmpty(input.website),
    phone: clean(input.phone, 40), address: clean(input.address, 200),
  };
}

export function uniqueSlug(name: string) {
  // Cyrillic names (Uzbek or Russian) get a readable Latin slug.
  const base = cyrToLat(name).normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "brand";
  let slug = base, n = 1;
  while (db().prepare("SELECT 1 FROM brands WHERE slug = ?").get(slug)) slug = `${base}-${++n}`;
  return slug;
}

export function saveItems(brandId: number, items: ReturnType<typeof sanitizeBrand>["items"]) {
  const d = db();
  d.prepare("DELETE FROM products_services WHERE brand_id = ?").run(brandId);
  const ins = d.prepare("INSERT INTO products_services (brand_id, kind, name, description, price_text, position, i18n) VALUES (?,?,?,?,?,?,?)");
  items.forEach((i, k) => ins.run(brandId, i.kind, i.name, i.description, i.price_text, k, i.i18n));
}
