import { isUnclaimed, localize, logoUrl, placementsFor, type Brand } from "./brands";
import { publicBooking } from "./booking";
import { publicCatalog } from "./catalog";
import { reviewSummary } from "./community";
import { citySlug } from "./places";
import { limitsFor, photosOf, photoUrl } from "./pages";
import type { PageData } from "@/components/page/types";
import type { Dict } from "@/i18n/dict/en";
import { countryName, fill, href, isLocale, LOCALE_NAMES, type Locale } from "@/i18n/config";

/** Collects what a brand's page shows, in the visitor's language. `auto`: some sections were translated by machine. */
export function pageData(b: Brand, lang: Locale, t: Dict, auto = false): PageData {
  const l = localize(b, lang);
  const open = isUnclaimed(b);
  const category = (t.categories as Record<string, string>)[b.category];
  const country = countryName(b.country, lang);
  const notes: PageData["notes"] = [];
  if (l.fallback) notes.push({ text: fill(t.brand.otherLang, { lang: LOCALE_NAMES[l.fallback] }), auto: false });
  if ((l.auto || auto) && isLocale(b.main_lang)) notes.push({ text: fill(t.ai.autoNote, { lang: LOCALE_NAMES[b.main_lang] }), auto: true });
  return {
    id: b.id, slug: b.slug, name: b.name, color: b.color, logo: logoUrl(b), cover: b.cover_file ? photoUrl(b.cover_file) : null,
    live: b.status === "live", unclaimed: open, verified: !!b.verified, sample: !!b.is_sample,
    category, categoryHref: href(lang, b.city ? `/in/${citySlug(b.city)}/${b.category}` : `/type/${b.category}`),
    city: b.city, cityHref: b.city ? href(lang, `/in/${citySlug(b.city)}`) : "", country,
    tagline: l.tagline,
    about: l.description || l.tagline || (open ? fill(t.listings.auto, { name: b.name, category, city: b.city }) : ""),
    aboutLang: l.fallback ?? lang, notes,
    website: b.website, email: open ? "" : b.email, phone: b.phone, address: b.address, whatsapp: b.whatsapp ?? "", hours: b.hours ?? "",
    place: [b.address, b.city, country].filter(Boolean).join(", "), mapHref: href(lang, `/map?brand=${b.slug}`),
    socials: Object.entries(JSON.parse(b.socials || "{}") as Record<string, string>),
    photos: photosOf(b.id).slice(0, limitsFor(b).photos).map((p) => ({ file: p.file, url: photoUrl(p.file), caption: p.caption, w: p.w, h: p.h })),
    items: publicCatalog(b, lang).map((i) => ({
      id: i.id, kind: i.kind, name: i.name, description: i.description, price: i.price, currency: i.currency || "UZS", price_text: i.price_text, grp: i.grp, available: !!i.available, photo: i.photo ? photoUrl(i.photo) : null,
    })),
    orders: b.status === "live" && b.orders_on !== 0,
    booking: publicBooking(b, lang),
    rating: reviewSummary(b.id),
    onWall: placementsFor(b.id).some((p) => p.status === "live"),
  };
}
