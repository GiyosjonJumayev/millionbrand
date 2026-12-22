import type { MetadataRoute } from "next";
import { db } from "@/lib/db";
import { CATEGORIES } from "@/lib/config";
import { LOCALES } from "@/i18n/config";

export const dynamic = "force-dynamic";

// Every public page in all three languages, with links between the language versions.
export default function sitemap(): MetadataRoute.Sitemap {
  const base = process.env.SITE_URL ?? "http://localhost:3000";
  const entry = (path: string, lastModified?: string): MetadataRoute.Sitemap[number] => ({
    url: `${base}/uz${path}`,
    lastModified: lastModified ? new Date(lastModified.replace(" ", "T") + "Z") : undefined,
    alternates: { languages: Object.fromEntries(LOCALES.map((l) => [l, `${base}/${l}${path}`])) },
  });
  const brands = db().prepare("SELECT slug, created_at FROM brands WHERE status = 'live' ORDER BY id").all() as { slug: string; created_at: string }[];
  return [
    entry(""),
    entry("/brands"),
    entry("/map"),
    entry("/business"),
    entry("/legal"),
    ...CATEGORIES.map((c) => entry(`/brands?category=${c.slug}`)),
    ...brands.map((b) => entry(`/b/${b.slug}`, b.created_at)),
  ];
}
