import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlacePage } from "@/components/PlacePage";
import { BrandCard } from "@/components/BrandCard";
import { brandsIn, cityBySlug, cityName, citiesWith, MIN_INDEXED, typesIn } from "@/lib/places";
import { adsForCategory, countViews } from "@/lib/ads";
import { brandById } from "@/lib/brands";
import { CATEGORIES } from "@/lib/config";
import { siteUrl } from "@/lib/mail";
import { langOf, alternates } from "@/i18n/server";
import { fill, num } from "@/i18n/config";
import { headers } from "next/headers";

export const dynamic = "force-dynamic";

async function load(props: PageProps<"/[lang]/in/[city]/[type]">) {
  const { lang, t } = await langOf(props.params);
  const prm = await props.params;
  const c = cityBySlug(prm.city);
  if (!c || !CATEGORIES.some((x) => x.slug === prm.type)) notFound();
  return { lang, t, c, type: prm.type, name: cityName(c, lang), typeName: (t.categories as Record<string, string>)[prm.type] };
}

export async function generateMetadata(props: PageProps<"/[lang]/in/[city]/[type]">): Promise<Metadata> {
  const { lang, t, c, type, name, typeName } = await load(props);
  const n = brandsIn(c, type, 200).length;
  return {
    title: fill(t.places.typeInCity, { type: typeName, city: name }),
    description: fill(t.places.typeInCityMeta, { type: typeName.toLowerCase(), city: name, n: num(n, lang) }),
    alternates: alternates(lang, `/in/${c.slug}/${type}`),
    robots: n < MIN_INDEXED ? { index: false, follow: true } : undefined,
  };
}

export default async function TypeInCity(props: PageProps<"/[lang]/in/[city]/[type]">) {
  const { lang, t, c, type, name, typeName } = await load(props);
  const p = t.places;
  const cat = t.categories as Record<string, string>;
  const brands = brandsIn(c, type, 60);
  // Business type ads, for advertisers in this city.
  const ads = adsForCategory(type).map((a) => ({ a, b: brandById(a.brand_id)! })).filter((x) => x.b && c.spellings.includes(x.b.city.toLowerCase()));
  if (ads.length && !/bot|crawl|spider|preview|slurp/i.test((await headers()).get("user-agent") ?? "")) countViews(ads.map((x) => x.a.id));
  const adBlock = ads.length ? (
    <section className="mt-6 rounded-2xl border border-line bg-paper/60 p-3 sm:p-4" data-testid="ads">
      <h2 className="mb-3 text-xs font-bold uppercase tracking-wide text-muted">{t.ads.heading}</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ads.map(({ a, b }) => <BrandCard key={a.id} b={b} lang={lang} t={t} adHref={`/api/ad/${a.id}?lang=${lang}`} />)}
      </div>
    </section>
  ) : null;
  const others = typesIn(c).filter((x) => x.slug !== type);
  return (
    <PlacePage lang={lang} t={t} site={siteUrl()}
      crumbs={[{ name: p.home, path: "/" }, { name, path: `/in/${c.slug}` }, { name: typeName, path: `/in/${c.slug}/${type}` }]}
      title={fill(p.typeInCity, { type: typeName, city: name })}
      lead={brands.length ? fill(brands.length === 1 ? p.typeInCityLeadOne : p.typeInCityLead, { type: typeName.toLowerCase(), city: name, n: num(brands.length, lang) }) : fill(p.typeInCityNone, { type: typeName.toLowerCase(), city: name })}
      chipsTitle={fill(p.moreIn, { city: name })} chips={others.map((x) => ({ label: cat[x.slug], n: x.n, path: `/in/${c.slug}/${x.slug}` }))}
      ads={adBlock} brands={brands} empty={p.emptyType}
      relatedTitle={fill(p.typeElsewhere, { type: typeName })}
      related={citiesWith(type).filter((x) => x.slug !== c.slug).slice(0, 12).map((x) => ({ label: cityName(x, lang), n: x.n, path: `/in/${x.slug}/${type}` }))} />
  );
}
