import { activeHunt, brandsWithOffers } from "@/lib/community";
import { HuntBanner } from "@/components/Community";
import Link from "next/link";
import { Suspense } from "react";
import { WallExplorer } from "@/components/WallExplorer";
import { BrandCard } from "@/components/BrandCard";
import { inventoryStats } from "@/lib/inventory";
import { brandOfDay, categoryCounts, featuredBrands, localize, logoUrl, newestBrands, topCities } from "@/lib/brands";
import { Verified } from "@/components/Verified";
import { PACKAGES, centsToUzs, money, priceCents, priceStep, units } from "@/lib/config";
import { langOf, alternates } from "@/i18n/server";
import { fill, href, INTL, num } from "@/i18n/config";

// Same for every visitor: rendered at most every 10 seconds and served from cache.
export const revalidate = 10;

export async function generateMetadata(props: PageProps<"/[lang]">) {
  const { lang } = await langOf(props.params);
  return { alternates: alternates(lang, "/") };
}

export default async function Home(props: PageProps<"/[lang]">) {
  const { lang, t } = await langOf(props.params);
  const h = t.home;
  const fmt = (n: number) => num(n, lang);
  const m = (c: number) => money(c, INTL[lang]);
  const cat = t.categories as Record<string, string>;
  const pk = t.packages as Record<string, string[]>;
  const s = inventoryStats();
  const featured = featuredBrands(6);
  const newest = newestBrands(6);
  const today = brandOfDay();
  const todayText = today ? localize(today, lang) : null;
  const cities = topCities(6, true);
  const cats = categoryCounts();
  const soldPct = (s.sold / s.total) * 100;
  const step = priceStep(s.sold);
  const offers = brandsWithOffers();
  const hunt = activeHunt();

  return (
    <>
      <section className="bg-brand-900 text-white">
        <div className="wrap flex flex-wrap items-end justify-between gap-6 pb-6 pt-8">
          <div className="max-w-2xl">
            <h1 className="font-display text-[clamp(32px,5vw,52px)] font-extrabold leading-[1.05]">{h.title}</h1>
            <p className="mt-3 text-lg text-white/80">{fill(h.lead, { price: m(100) })}</p>
          </div>
          <dl className="grid grid-cols-3 gap-3 text-right sm:gap-6">
            <div><dt className="text-sm text-white/70">{h.brandsLive}</dt><dd className="font-display text-3xl font-bold">{fmt(s.brands)}</dd></div>
            <div><dt className="text-sm text-white/70">{h.unitsTaken}</dt><dd className="font-display text-3xl font-bold">{fmt(s.sold + s.held)}</dd></div>
            <div><dt className="text-sm text-white/70">{h.unitsFree}</dt><dd className="font-display text-2xl font-bold text-sun sm:text-3xl">{fmt(s.available)}</dd></div>
          </dl>
        </div>
        <div className="h-1.5 w-full bg-white/10" title={fill(h.takenTitle, { pct: soldPct.toFixed(2) })}>
          <div className="h-full bg-sun" style={{ width: `${Math.max(soldPct, 0.4)}%` }} />
        </div>
      </section>

      <section id="wall" aria-label={h.wallLabel} className="border-b border-line">
        <Suspense><WallExplorer categories={categoryCounts(true)} cities={cities} /></Suspense>
      </section>

      {hunt && <HuntBanner huntId={hunt.id} name={hunt.name} hints={hunt.hints} ends={hunt.ends_at} />}

      {today && todayText && (
        <section className="wrap pt-14">
          <Link href={href(lang, `/b/${today.slug}`)} className="group grid overflow-hidden rounded-3xl border border-line sm:grid-cols-[220px_minmax(0,1fr)] hover:shadow-lg">
            <div className="grid place-items-center p-8" style={{ background: today.color }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logoUrl(today)} alt="" width={140} height={140} className="h-32 w-32 rounded-2xl bg-white object-contain shadow-lg" />
            </div>
            <div className="p-6 sm:p-8">
              <p className="text-sm font-semibold uppercase tracking-wide text-brand-600">{h.brandOfDay}{today.promoted && <span className="ml-2 rounded-full bg-paper px-2 py-0.5 text-[11px] font-semibold normal-case tracking-normal text-muted">{t.revenue.promoted}</span>}</p>
              <h2 className="mt-1 flex items-center gap-2 font-display text-3xl font-bold group-hover:text-brand-700">{today.name}{today.verified ? <Verified size={22} label={t.brand.verified} /> : null}</h2>
              <p className="mt-1 text-muted">{cat[today.category]}{today.city ? ` · ${today.city}` : ""}</p>
              <p className="mt-3 line-clamp-3 text-[17px] text-ink/85">{todayText.tagline || todayText.description}</p>
            </div>
          </Link>
        </section>
      )}

      {featured.length > 0 && (
        <section className="wrap py-14">
          <div className="flex items-end justify-between gap-4">
            <h2 className="font-display text-3xl font-bold">{h.featured}</h2>
            <Link href={href(lang, "/brands")} className="font-semibold text-brand-600 hover:underline">{h.browse}</Link>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {featured.map((b) => <BrandCard key={b.id} b={b} lang={lang} t={t} offer={offers.has(b.id)} />)}
          </div>
        </section>
      )}

      {newest.length > 0 && (
        <section className="wrap pb-14">
          <div className="flex items-end justify-between gap-4">
            <h2 className="font-display text-3xl font-bold">{h.newest}</h2>
            <Link href={href(lang, "/brands?sort=new")} className="font-semibold text-brand-600 hover:underline">{h.seeAll}</Link>
          </div>
          <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {newest.map((b) => <BrandCard key={b.id} b={b} lang={lang} t={t} offer={offers.has(b.id)} />)}
          </div>
        </section>
      )}

      <section className="bg-paper py-14">
        <div className="wrap">
          <h2 className="font-display text-3xl font-bold">{h.categories}</h2>
          <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {cats.map((c) => (
              <Link key={c.slug} href={href(lang, `/brands?category=${c.slug}`)} className="card flex min-w-0 items-center justify-between gap-2 px-4 py-4 font-semibold hover:border-brand-200 hover:text-brand-700">
                <span className="min-w-0 break-words">{cat[c.slug]}</span><span className="shrink-0 text-sm font-normal text-muted">{c.n}</span>
              </Link>
            ))}
          </div>
        </div>
      </section>

      <section id="how" className="wrap grid gap-10 py-16 lg:grid-cols-2">
        {[
          { t: h.visitors, steps: h.visitorSteps, more: null },
          { t: h.businesses, steps: h.businessSteps, more: "/business" },
        ].map((col) => (
          <div key={col.t}>
            <h2 className="font-display text-3xl font-bold">{col.t}</h2>
            <ol className="mt-6 space-y-4">
              {col.steps.map((s, i) => (
                <li key={s} className="flex gap-4">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 font-bold text-white">{i + 1}</span>
                  <span className="pt-1.5 text-[17px]">{s}</span>
                </li>
              ))}
            </ol>
            {col.more && <Link href={href(lang, col.more)} className="mt-6 inline-flex font-semibold text-brand-600 hover:underline">{t.biz.seeAll} →</Link>}
          </div>
        ))}
      </section>

      <section id="pricing" className="bg-ink py-16 text-white">
        <div className="wrap">
          <div className="max-w-2xl">
            <h2 className="font-display text-[clamp(30px,4vw,44px)] font-extrabold leading-[1.05]">{h.pricingTitle}</h2>
            <p className="mt-3 text-lg text-white/75">{h.pricingLead}</p>
            <p className="mt-3 inline-block rounded-full bg-white/10 px-4 py-1.5 text-sm text-sun" data-testid="price-step">
              {fill(step.next ? t.growth.stepNote : t.growth.stepLast, { price: m(step.unitCents), until: fmt(step.until), left: fmt(step.left), next: step.next ? m(step.next) : "" })}
            </p>
          </div>
          <div className="mt-10 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {PACKAGES.map((p) => {
              const side = Math.min(72, 10 + Math.sqrt(units(p.w, p.h)) * 0.62 * (p.w > p.h ? 1 : 1));
              return (
                <div key={p.id} className={`flex flex-col rounded-2xl p-4 sm:p-5 ${p.id === "business" ? "bg-brand-600" : "bg-white/5 ring-1 ring-white/10"}`}>
                  <div className="flex h-12 items-end sm:h-20">
                    <div className="rounded-[3px] bg-sun" style={{ width: side * (p.w / Math.max(p.w, p.h)), height: side * (p.h / Math.max(p.w, p.h)) }} />
                  </div>
                  <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-2">
                    <h3 className="min-w-0 font-display text-lg font-bold [overflow-wrap:anywhere] hyphens-auto sm:text-xl">{pk[p.id]?.[0] ?? p.name}</h3>
                    <span className="font-display text-xl font-extrabold sm:text-2xl">{m(priceCents(p.w, p.h, step.unitCents))}</span>
                  </div>
                  <p className="text-sm text-white/60">{fill(t.pay.approx, { amount: fmt(centsToUzs(priceCents(p.w, p.h, step.unitCents))) })}</p>
                  <p className="text-sm text-white/70">{fill(h.unitsSize, { n: fmt(units(p.w, p.h)), w: p.w, h: p.h })}</p>
                  <p className="mt-2 flex-1 text-sm text-white/85 sm:text-[15px]">{pk[p.id]?.[1] ?? p.blurb}</p>
                  <Link href={href(lang, `/advertise?pkg=${p.id}`)} className={`btn mt-4 !px-3 whitespace-normal text-center text-sm leading-tight sm:text-base ${p.id === "business" ? "btn-sun" : "bg-white text-ink hover:bg-white/90"}`}>{fill(h.choose, { name: pk[p.id]?.[0] ?? p.name })}</Link>
                </div>
              );
            })}
            <div className="col-span-2 flex flex-col justify-center rounded-2xl border border-dashed border-white/30 p-5 sm:col-span-1">
              <h3 className="font-display text-xl font-bold">{h.anySize}</h3>
              <p className="mt-2 text-[15px] text-white/80">{h.anySizeText}</p>
              <Link href={href(lang, "/advertise?pkg=free")} className="btn btn-ghost mt-4 !bg-transparent !text-white">{h.customSize}</Link>
            </div>
          </div>
          <p className="mt-6 text-sm text-white/60">{h.pricingNote}</p>
        </div>
      </section>

      <section className="wrap grid gap-6 py-16 md:grid-cols-3">
        {h.trust.map(([title, d]) => (
          <div key={title} className="border-t-2 border-brand-600 pt-5">
            <h3 className="font-display text-xl font-bold">{title}</h3>
            <p className="mt-2 text-[16px] text-muted">{d}</p>
          </div>
        ))}
      </section>

      <section className="bg-sun">
        <div className="wrap flex flex-wrap items-center justify-between gap-6 py-12">
          <h2 className="font-display text-[clamp(28px,4vw,40px)] font-extrabold leading-[1.05] text-ink">{fill(h.free, { n: fmt(s.available) })}</h2>
          <Link href={href(lang, "/advertise")} className="btn bg-ink px-6 text-lg text-white hover:bg-black">{h.claim}</Link>
        </div>
      </section>
    </>
  );
}
