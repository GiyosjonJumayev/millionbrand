import type { MetadataRoute } from "next";
import { db } from "@/lib/db";
import { CATEGORIES } from "@/lib/config";
import { LOCALES } from "@/i18n/config";
import { cities, MIN_INDEXED, typeCount, typesIn } from "@/lib/places";

export const dynamic = "force-dynamic";

// Every public page in all three languages, with links between the language versions.
export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.SITE_URL ?? "http://localhost:3000";
  const entry = (path: string, lastModified?: string): MetadataRoute.Sitemap[number] => ({
    url: `${base}/uz${path}`,
    lastModified: lastModified ? new Date(lastModified.replace(" ", "T") + "Z") : undefined,
    alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `${base}/${l}${path}`])) },
  });
  // A page with its own web address has its own sitemap there (src/proxy.ts).
  const brands = db().prepare("SELECT slug, created_at FROM brands WHERE status = 'live' AND (listing != 1 OR description != '' OR (address != '' AND phone != '')) AND NOT EXISTS (SELECT 1 FROM brand_addresses a WHERE a.brand_id = brands.id AND a.status = 'live' AND a.down_since IS NULL AND brands.address_until > datetime('now')) ORDER BY id").all() as { slug: string; created_at: string }[];
  return [
    entry(""),
    entry("/brands"),
    entry("/map"),
    entry("/business"),
    entry("/help"),
    entry("/legal"),
    ...CATEGORIES.map((c) => entry(`/brands?category=${c.slug}`)),
    // City and business type pages, only where there is enough to show.
    entry("/cities"),
    ...CATEGORIES.filter((c) => typeCount(c.slug) >= MIN_INDEXED).map((c) => entry(`/type/${c.slug}`)),
    ...cities().filter((c) => c.n >= MIN_INDEXED).flatMap((c) => [
      entry(`/in/${c.slug}`),
      ...typesIn(c).filter((x) => x.n >= MIN_INDEXED).map((x) => entry(`/in/${c.slug}/${x.slug}`)),
    ]),
    ...brands.map((b) => entry(`/b/${b.slug}`, b.created_at)),
  ];
}
