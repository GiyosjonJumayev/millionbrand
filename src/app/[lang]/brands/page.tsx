import type { Metadata } from "next";
import Link from "next/link";
import { BrandCard } from "@/components/BrandCard";
import { brandById, categoryCounts, countries, searchBrands, topCities } from "@/lib/brands";
import { activeSponsors } from "@/lib/growth";
import { adsForCategory, adsForSearch, countViews } from "@/lib/ads";
import { headers } from "next/headers";
import { brandsWithOffers } from "@/lib/community";
import { langOf, alternates } from "@/i18n/server";
import { countryName, fill, href, num } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/brands">): Promise<Metadata> {
  const { lang, t } = await langOf(props.params);
  return { title: t.directory.title, alternates: alternates(lang, "/brands") };
}

const PER = 24;

export default async function Directory(props: PageProps<"/[lang]/brands">) {
  const { lang, t } = await langOf(props.params);
  const d = t.directory;
  const cat = t.categories as Record<string, string>;
  const sp = await props.searchParams;
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
  const q = one(sp.q), category = one(sp.category), country = one(sp.country), city = one(sp.city);
  const sort = (one(sp.sort) || "size") as "size" | "new" | "name";
  const verified = one(sp.verified) === "1", photos = one(sp.photos) === "1";
  const page = Math.max(1, Number(one(sp.page)) || 1);
  const { rows, total } = searchBrands({ q, category, country, city, sort, verified, photos, limit: PER, offset: (page - 1) * PER });
  const cats = categoryCounts();
  const offers = brandsWithOffers();
  // The category sponsor leads its category, on the first page only.
  const sp0 = category && page === 1 ? activeSponsors()[category] : undefined;
  const sponsorBrand = sp0 ? brandById(sp0.brandId) : undefined;
  const list = sponsorBrand ? [sponsorBrand, ...rows.filter((r) => r.id !== sponsorBrand.id)] : rows;
  // Paid places on the first page: for the search words, else for the business type. Never the sponsor twice.
  const adRows = page === 1 ? (q.trim() ? adsForSearch(q) : category ? adsForCategory(category) : []) : [];
  const ads = adRows.map((a) => ({ a, b: brandById(a.brand_id)! })).filter((x) => x.b && x.b.id !== sponsorBrand?.id);
  const ua = (await headers()).get("user-agent") ?? "";
  if (ads.length && !/bot|crawl|spider|preview|slurp/i.test(ua)) countViews(ads.map((x) => x.a.id));
  const pages = Math.ceil(total / PER);
  const link = (o: Record<string, string | number>) => {
    const p = new URLSearchParams(Object.entries({ q, category, country, city, sort, verified: verified ? "1" : "", photos: photos ? "1" : "", page: 1, ...o }).filter(([, v]) => v !== "" && v !== 1 && v !== "size").map(([k, v]) => [k, String(v)]));
    return href(lang, `/brands${p.size ? `?${p}` : ""}`);
  };

  return (
    <div className="wrap py-10">
      <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">
        {category ? cat[category] ?? d.title : q ? fill(d.results, { q }) : d.title}
      </h1>
      <p className="mt-2 text-muted">{total === 1 ? d.countOne : fill(d.count, { n: num(total, lang) })}</p>

      <form action={href(lang, "/brands")} className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-[minmax(0,1fr)_190px_160px_160px_170px_auto]">
        <div><label htmlFor="dq" className="sr-only">{d.searchLabel}</label><input id="dq" name="q" type="search" defaultValue={q} placeholder={d.search} className="input" /></div>
        <div>
          <label htmlFor="dtype" className="sr-only">{d.type}</label>
          <select id="dtype" name="category" defaultValue={category} className="input">
            <option value="">{d.allTypes}</option>
            {cats.map((c) => <option key={c.slug} value={c.slug}>{cat[c.slug]}{c.n ? ` (${c.n})` : ""}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="dc" className="sr-only">{d.country}</label>
          <select id="dc" name="country" defaultValue={country} className="input">
            <option value="">{d.allCountries}</option>
            {countries().map((c) => <option key={c} value={c}>{countryName(c, lang)}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="dcity" className="sr-only">{d.city}</label>
          <select id="dcity" name="city" defaultValue={city} className="input">
            <option value="">{d.allCities}</option>
            {topCities(50).map((c) => <option key={c.city} value={c.city}>{c.city}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ds" className="sr-only">{d.sort}</label>
          <select id="ds" name="sort" defaultValue={sort} className="input">
            <option value="size">{d.sortSize}</option>
            <option value="new">{d.sortNew}</option>
            <option value="name">{d.sortName}</option>
          </select>
        </div>
        <button className="btn btn-primary">{d.go}</button>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-[15px] sm:col-span-2 lg:col-span-6">
          <label className="inline-flex items-center gap-2"><input type="checkbox" name="verified" value="1" defaultChecked={verified} className="h-4 w-4 accent-brand-600" /> {d.onlyVerified}</label>
          <label className="inline-flex items-center gap-2"><input type="checkbox" name="photos" value="1" defaultChecked={photos} className="h-4 w-4 accent-brand-600" /> {d.withPhotos}</label>
        </div>
      </form>

      <div className="mt-5 flex gap-2 overflow-x-auto pb-2">
        <Link href={link({ category: "" })} className={`shrink-0 rounded-full border px-3.5 py-2 text-sm font-medium ${!category ? "border-brand-600 bg-brand-600 text-white" : "border-line hover:bg-paper"}`}>{d.all}</Link>
        {cats.filter((c) => c.n > 0).map((c) => (
          <Link key={c.slug} href={link({ category: c.slug })} className={`shrink-0 rounded-full border px-3.5 py-2 text-sm font-medium ${category === c.slug ? "border-brand-600 bg-brand-600 text-white" : "border-line hover:bg-paper"}`}>
            {cat[c.slug]} <span className="opacity-70">{c.n}</span>
          </Link>
        ))}
      </div>

      {ads.length > 0 && (
        <section className="mt-6 rounded-2xl border border-line bg-paper/60 p-3 sm:p-4" aria-labelledby="ads-title" data-testid="ads">
          <h2 id="ads-title" className="mb-3 text-xs font-bold uppercase tracking-wide text-muted">{t.ads.heading}</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {ads.map(({ a, b }) => <BrandCard key={a.id} b={b} lang={lang} t={t} offer={offers.has(b.id)} adHref={`/api/ad/${a.id}?lang=${lang}`} />)}
          </div>
        </section>
      )}

      {rows.length ? (
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">{list.map((b) => <BrandCard key={b.id} b={b} lang={lang} t={t} offer={offers.has(b.id)} sponsor={b.id === sponsorBrand?.id} />)}</div>
      ) : (
        <div className="mt-10 rounded-2xl bg-paper p-10 text-center">
          <h2 className="font-display text-2xl font-bold">{d.emptyTitle}</h2>
          <p className="mt-2 text-muted">{d.emptyText}</p>
          <Link href={href(lang, "/advertise")} className="btn btn-primary mt-5">{t.nav.getSpot}</Link>
        </div>
      )}

      {pages > 1 && (
        <nav className="mt-8 flex items-center justify-center gap-3" aria-label={d.pages}>
          {page > 1 && <Link className="btn btn-ghost" href={link({ page: page - 1 })}>{d.prev}</Link>}
          <span className="text-muted">{fill(d.page, { p: page, n: pages })}</span>
          {page < pages && <Link className="btn btn-ghost" href={link({ page: page + 1 })}>{d.next}</Link>}
        </nav>
      )}
    </div>
  );
}
