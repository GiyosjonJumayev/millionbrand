import type { Metadata } from "next";
import Link from "next/link";
import { cities, cityName } from "@/lib/places";
import { CATEGORIES } from "@/lib/config";
import { langOf, alternates } from "@/i18n/server";
import { countryName, fill, href, num } from "@/i18n/config";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/[lang]/cities">): Promise<Metadata> {
  const { lang, t } = await langOf(props.params);
  return { title: t.places.citiesTitle, description: t.places.citiesLead, alternates: alternates(lang, "/cities") };
}

export default async function Cities(props: PageProps<"/[lang]/cities">) {
  const { lang, t } = await langOf(props.params);
  const p = t.places;
  const all = cities();
  const cat = t.categories as Record<string, string>;
  return (
    <div className="wrap py-10">
      <h1 className="font-display text-[clamp(30px,4.5vw,48px)] font-extrabold leading-[1.05]">{p.citiesTitle}</h1>
      <p className="mt-3 max-w-3xl text-[17px] text-ink/80">{p.citiesLead}</p>
      {all.length === 0 && <p className="mt-6 rounded-xl bg-paper p-5 text-muted">{p.empty}</p>}
      <ul className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="city-list">
        {all.map((c) => (
          <li key={c.slug}>
            <Link href={href(lang, `/in/${c.slug}`)} className="card flex items-center justify-between gap-3 p-4 hover:border-brand-200">
              <span className="min-w-0"><span className="block truncate font-semibold">{cityName(c, lang)}</span><span className="text-sm text-muted">{countryName(c.country, lang)}</span></span>
              <span className="shrink-0 rounded-full bg-paper px-2.5 py-1 text-sm">{fill(p.countN, { n: num(c.n, lang) })}</span>
            </Link>
          </li>
        ))}
      </ul>
      <h2 className="mt-12 font-display text-2xl font-bold">{p.byType}</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        {CATEGORIES.map((c) => <Link key={c.slug} href={href(lang, `/type/${c.slug}`)} className="rounded-full border border-line px-3.5 py-2 text-sm font-medium hover:bg-paper">{cat[c.slug]}</Link>)}
      </div>
    </div>
  );
}
