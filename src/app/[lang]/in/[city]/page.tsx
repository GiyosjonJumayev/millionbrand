import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlacePage } from "@/components/PlacePage";
import { brandsIn, cities, cityBySlug, cityName, MIN_INDEXED, typesIn } from "@/lib/places";
import { siteUrl } from "@/lib/mail";
import { langOf, alternates } from "@/i18n/server";
import { fill, num } from "@/i18n/config";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/[lang]/in/[city]">): Promise<Metadata> {
  const { lang, t } = await langOf(props.params);
  const c = cityBySlug((await props.params).city);
  if (!c) return {};
  const name = cityName(c, lang);
  return {
    title: fill(t.places.cityTitle, { city: name }),
    description: fill(t.places.cityMeta, { city: name, n: num(c.n, lang) }),
    alternates: alternates(lang, `/in/${c.slug}`),
    robots: c.n < MIN_INDEXED ? { index: false, follow: true } : undefined,
  };
}

export default async function CityPage(props: PageProps<"/[lang]/in/[city]">) {
  const { lang, t } = await langOf(props.params);
  const p = t.places;
  const c = cityBySlug((await props.params).city);
  if (!c) notFound();
  const name = cityName(c, lang);
  const cat = t.categories as Record<string, string>;
  const types = typesIn(c);
  const brands = brandsIn(c, undefined, 24);
  return (
    <PlacePage lang={lang} t={t} site={siteUrl()}
      crumbs={[{ name: p.home, path: "/" }, { name: p.citiesTitle, path: "/cities" }, { name, path: `/in/${c.slug}` }]}
      title={fill(p.cityTitle, { city: name })}
      lead={fill(c.n === 1 ? p.cityLeadOne : p.cityLead, { city: name, n: num(c.n, lang), types: num(types.length, lang) })}
      chipsTitle={p.byType} chips={types.map((x) => ({ label: cat[x.slug], n: x.n, path: `/in/${c.slug}/${x.slug}` }))}
      brands={brands}
      more={c.n > brands.length ? { label: fill(p.seeAll, { n: num(c.n, lang) }), path: `/brands?city=${encodeURIComponent(c.name)}` } : undefined}
      relatedTitle={p.otherCities}
      related={cities().filter((x) => x.slug !== c.slug).slice(0, 12).map((x) => ({ label: cityName(x, lang), n: x.n, path: `/in/${x.slug}` }))}
      empty={p.empty} />
  );
}
