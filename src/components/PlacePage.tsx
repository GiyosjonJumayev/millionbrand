import Link from "next/link";
import { BrandCard } from "./BrandCard";
import { brandsWithOffers } from "@/lib/community";
import type { Brand } from "@/lib/brands";
import { logoUrl } from "@/lib/brands";
import { href, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dict/en";

type Crumb = { name: string; path: string };
type Chip = { label: string; n: number; path: string };

/** The shared layout of the city and business type pages: breadcrumbs, heading, chips, brands, and data for search engines. */
export function PlacePage({ lang, t, crumbs, title, lead, chips, chipsTitle, brands, more, ads, empty, related, relatedTitle, site }: {
  lang: Locale; t: Dict; crumbs: Crumb[]; title: string; lead: string; chips?: Chip[]; chipsTitle?: string; brands: Brand[];
  more?: { label: string; path: string }; ads?: React.ReactNode; empty?: string; related?: Chip[]; relatedTitle?: string; site: string;
}) {
  const offers = brandsWithOffers();
  const abs = (p: string) => `${site}${href(lang, p)}`;
  const ld = [
    {
      "@context": "https://schema.org", "@type": "BreadcrumbList",
      itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, name: c.name, item: abs(c.path) })),
    },
    brands.length ? {
      "@context": "https://schema.org", "@type": "ItemList", name: title, numberOfItems: brands.length,
      itemListElement: brands.slice(0, 30).map((b, i) => ({ "@type": "ListItem", position: i + 1, url: abs(`/b/${b.slug}`), name: b.name, image: `${site}${logoUrl(b)}` })),
    } : null,
  ].filter(Boolean);
  const chipRow = (list: Chip[], id: string) => (
    <div className="mt-3 flex flex-wrap gap-2" data-testid={id}>
      {list.map((c) => (
        <Link key={c.path} href={href(lang, c.path)} className="rounded-full border border-line px-3.5 py-2 text-sm font-medium hover:border-brand-200 hover:bg-paper">
          {c.label} <span className="opacity-60">{c.n}</span>
        </Link>
      ))}
    </div>
  );
  return (
    <div className="wrap py-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(ld).replace(/</g, "\\u003c") }} />
      <nav aria-label={t.places.breadcrumbs} className="text-sm text-muted">
        <ol className="flex flex-wrap items-center gap-1.5">
          {crumbs.map((c, i) => (
            <li key={c.path} className="flex items-center gap-1.5">
              {i > 0 && <span aria-hidden>›</span>}
              {i < crumbs.length - 1 ? <Link href={href(lang, c.path)} className="hover:underline">{c.name}</Link> : <span aria-current="page">{c.name}</span>}
            </li>
          ))}
        </ol>
      </nav>
      <h1 className="mt-3 font-display text-[clamp(30px,4.5vw,48px)] font-extrabold leading-[1.05]">{title}</h1>
      <p className="mt-3 max-w-3xl text-[17px] text-ink/80">{lead}</p>
      {chips && chips.length > 0 && (
        <section className="mt-6">
          <h2 className="text-sm font-bold uppercase tracking-wide text-muted">{chipsTitle}</h2>
          {chipRow(chips, "place-chips")}
        </section>
      )}
      {ads}
      {brands.length ? (
        <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3" data-testid="place-brands">
          {brands.map((b) => <BrandCard key={b.id} b={b} lang={lang} t={t} offer={offers.has(b.id)} />)}
        </div>
      ) : (
        <div className="mt-8 rounded-2xl bg-paper p-8 text-center">
          <p className="text-[17px]">{empty}</p>
          <Link href={href(lang, "/advertise")} className="btn btn-primary mt-4">{t.nav.getSpot}</Link>
        </div>
      )}
      {more && <p className="mt-6"><Link href={href(lang, more.path)} className="font-semibold text-brand-600 hover:underline">{more.label} →</Link></p>}
      {related && related.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-2xl font-bold">{relatedTitle}</h2>
          {chipRow(related, "place-related")}
        </section>
      )}
      <section className="mt-12 rounded-2xl bg-ink p-6 text-white sm:p-8">
        <h2 className="font-display text-2xl font-bold">{t.places.ctaTitle}</h2>
        <p className="mt-2 max-w-2xl text-white/80">{t.places.ctaText}</p>
        <Link href={href(lang, "/business")} className="btn btn-sun mt-4">{t.places.ctaBtn}</Link>
      </section>
    </div>
  );
}
