import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PlacePage } from "@/components/PlacePage";
import { brandsOfType, cityName, citiesWith, MIN_INDEXED, typeCount } from "@/lib/places";
import { CATEGORIES } from "@/lib/config";
import { siteUrl } from "@/lib/mail";
import { langOf, alternates } from "@/i18n/server";
import { fill, num } from "@/i18n/config";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/[lang]/type/[type]">): Promise<Metadata> {
  const { lang, t } = await langOf(props.params);
  const type = (await props.params).type;
  if (!CATEGORIES.some((x) => x.slug === type)) return {};
  const name = (t.categories as Record<string, string>)[type];
  const n = typeCount(type);
  return {
    title: fill(t.places.typeTitle, { type: name }),
    description: fill(t.places.typeMeta, { type: name.toLowerCase(), n: num(n, lang) }),
    alternates: alternates(lang, `/type/${type}`),
    robots: n < MIN_INDEXED ? { index: false, follow: true } : undefined,
  };
}

export default async function TypePage(props: PageProps<"/[lang]/type/[type]">) {
  const { lang, t } = await langOf(props.params);
  const p = t.places;
  const type = (await props.params).type;
  if (!CATEGORIES.some((x) => x.slug === type)) notFound();
  const name = (t.categories as Record<string, string>)[type];
  const n = typeCount(type);
  const brands = brandsOfType(type, 24);
  const where = citiesWith(type);
  return (
    <PlacePage lang={lang} t={t} site={siteUrl()}
      crumbs={[{ name: p.home, path: "/" }, { name: t.directory.title, path: "/brands" }, { name, path: `/type/${type}` }]}
      title={fill(p.typeTitle, { type: name })}
      lead={n ? fill(p.typeLead, { type: name.toLowerCase(), n: num(n, lang), cities: num(where.length, lang) }) : fill(p.typeNone, { type: name.toLowerCase() })}
      chipsTitle={p.byCity} chips={where.map((c) => ({ label: cityName(c, lang), n: c.n, path: `/in/${c.slug}/${type}` }))}
      brands={brands} empty={p.emptyType}
      more={n > brands.length ? { label: fill(p.seeAll, { n: num(n, lang) }), path: `/brands?category=${type}` } : undefined}
      relatedTitle={p.otherTypes}
      related={CATEGORIES.filter((x) => x.slug !== type).map((x) => ({ label: (t.categories as Record<string, string>)[x.slug], n: typeCount(x.slug), path: `/type/${x.slug}` })).filter((x) => x.n > 0)} />
  );
}
