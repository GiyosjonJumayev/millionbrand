import crypto from "node:crypto";
import Link from "next/link";
import { BrandTabs } from "@/components/BrandTabs";
import { CopyField } from "@/components/CopyField";
import { UpgradeBuy } from "@/components/Upgrades";
import { activeSponsors, bookedSpotlightDays, nextSponsorStart, spotlightsOf } from "@/lib/growth";
import { AdBuy, SpotlightBuy } from "@/components/Upgrades";
import { adsOf } from "@/lib/ads";
import { AD_SLOTS, CATEGORY_AD_WEEK_CENTS, SEARCH_AD_WEEK_CENTS, CENTRE, FEATURED_WEEK_CENTS, SPONSOR_WEEK_CENTS, SPOTLIGHT_DAY_CENTS, SPOTLIGHT_MAX_DAYS, money } from "@/lib/config";
import { db } from "@/lib/db";
import { getDict } from "@/i18n/dict";
import { ShareImages } from "@/components/ShareImages";
import { PrintKit } from "@/components/PrintKit";
import { printSays } from "@/lib/printKit";
import { SpotNudge } from "@/components/SpotNudge";
import { placementsFor } from "@/lib/brands";
import { langOf } from "@/i18n/server";
import { fill, href, INTL, LOCALES, LOCALE_NAMES, isLocale } from "@/i18n/config";
import { brandPage } from "../guard";

const hash = (s: string) => crypto.createHash("sha256").update(s).digest("hex").slice(0, 10);
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]/promote">) {
  const { t } = await langOf(props.params);
  return { title: t.owner.promote, robots: { index: false } };
}

export default async function Promote(props: PageProps<"/[lang]/dashboard/brand/[id]/promote">) {
  const { lang, t, brand } = await brandPage(props.params, "/promote");
  const o = t.owner;
  const sp = await props.searchParams;
  const qrLang = isLocale(sp.qr) ? sp.qr : lang;
  const site = process.env.SITE_URL ?? "http://localhost:3000";
  const page = `${site}/${qrLang}/b/${brand.slug}`;
  const g = t.growth;
  const m = (c: number) => money(c, INTL[lang]);
  const featuredUntil = (db().prepare("SELECT CASE WHEN featured_until > datetime('now') THEN featured_until END f FROM brands WHERE id = ?").get(brand.id) as { f: string | null }).f;
  const sponsor = activeSponsors()[brand.category];
  const nextStart = nextSponsorStart(brand.category);
  const dayStr = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
  const taken = [...bookedSpotlightDays()];
  const mySpotlights = spotlightsOf(brand.id).map((r) => r.day);
  const catName = (t.categories as Record<string, string>)[brand.category];
  const myAds = adsOf(brand.id);
  const ad = t.ads;
  const onWall = placementsFor(brand.id).some((p) => p.status === "live");
  const captions = Object.fromEntries(LOCALES.map((l) => {
    const p = getDict(l).posts;
    return [l, fill(onWall ? p.captionWall : p.captionPage, { name: brand.name, url: `${site}/${l}/b/${brand.slug}` })];
  }));
  const badge = `<a href="${site}/${lang}/b/${brand.slug}" target="_blank" rel="noopener"><img src="${site}/api/badge/${brand.slug}?lang=${lang}" width="240" height="56" alt="${esc(`${o.badgeLine}: ${brand.name}`)}"></a>`;

  return (
    <>
      <BrandTabs lang={lang} t={t} id={brand.id} active="promote" />
      <div className="mx-auto max-w-5xl px-4 py-8">
        <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{fill(o.promoteTitle, { name: brand.name })}</h1>
        {brand.status !== "live" ? (
          <p className="mt-6 rounded-xl bg-paper p-5">{t.dashboard.private}</p>
        ) : (
          <>
          {brand.listing === 2 && !onWall && <div className="mt-6"><SpotNudge lang={lang} t={t} id={brand.id} /></div>}
          <h2 className="mt-8 font-display text-2xl font-bold">{g.boostTitle}</h2>
          <p className="mt-1 text-muted">{g.boostLead}</p>
          <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
            <section className="card p-5">
              <h3 className="font-display text-xl font-bold">{g.featuredTitle}</h3>
              <p className="mt-1 text-[15px] text-muted">{g.featuredText}</p>
              {featuredUntil && <p role="status" className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{fill(g.featuredUntil, { date: featuredUntil.slice(0, 10) })}</p>}
              <UpgradeBuy brandId={brand.id} kind="featured" weekPrice={m(FEATURED_WEEK_CENTS)} />
            </section>
            <section className="card p-5">
              <h3 className="font-display text-xl font-bold">{fill(g.sponsorTitle, { category: catName })}</h3>
              <p className="mt-1 text-[15px] text-muted">{g.sponsorText}</p>
              <p className="mt-3 text-sm">{sponsor ? fill(sponsor.brandId === brand.id ? g.sponsorYou : g.sponsorNow, { name: sponsor.name, date: nextStart.slice(0, 10) }) : g.sponsorFree}</p>
              <UpgradeBuy brandId={brand.id} kind="sponsor" weekPrice={m(SPONSOR_WEEK_CENTS)} />
            </section>
            <section className="card p-5 md:col-span-2" data-testid="ads-card">
              <h3 className="font-display text-xl font-bold">{ad.title}</h3>
              <p className="mt-1 text-[15px] text-muted">{fill(ad.text, { n: AD_SLOTS })}</p>
              <AdBuy brandId={brand.id} category={brand.category} wordPrice={m(SEARCH_AD_WEEK_CENTS)} categoryPrice={m(CATEGORY_AD_WEEK_CENTS)} />
              {myAds.length > 0 && (
                <div className="mt-5 overflow-x-auto">
                  <table className="w-full text-left text-sm" data-testid="my-ads">
                    <thead className="text-muted"><tr><th className="py-2 pr-3 font-medium">{ad.colTarget}</th><th className="py-2 pr-3 font-medium">{ad.colDates}</th><th className="py-2 pr-3 font-medium">{ad.colStatus}</th><th className="py-2 pr-3 text-right font-medium">{ad.colViews}</th><th className="py-2 pr-3 text-right font-medium">{ad.colClicks}</th></tr></thead>
                    <tbody>
                      {myAds.map((s) => {
                        const now = new Date().toISOString().replace("T", " ").slice(0, 19);
                        const state = s.status === "held" ? ad.stateUnpaid : s.starts_at > now ? ad.stateBooked : ad.stateRunning;
                        return (
                          <tr key={s.id} className="border-t border-line">
                            <td className="py-2 pr-3 font-semibold">{s.kind === "search" ? `“${s.target}”` : (t.categories as Record<string, string>)[s.target] ?? s.target}</td>
                            <td className="py-2 pr-3 whitespace-nowrap">{s.starts_at.slice(0, 10)} – {s.ends_at.slice(0, 10)}</td>
                            <td className="py-2 pr-3">{state}</td>
                            <td className="py-2 pr-3 text-right tabular-nums">{s.views}</td>
                            <td className="py-2 pr-3 text-right tabular-nums">{s.clicks}{s.views ? ` (${Math.round((s.clicks / s.views) * 1000) / 10}%)` : ""}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
            <section className="card p-5">
              <h3 className="font-display text-xl font-bold">{t.revenue.spotlightTitle}</h3>
              <p className="mt-1 text-[15px] text-muted">{fill(t.revenue.spotlightText, { price: m(SPOTLIGHT_DAY_CENTS) })}</p>
              <SpotlightBuy brandId={brand.id} price={m(SPOTLIGHT_DAY_CENTS)} taken={taken} mine={mySpotlights} min={dayStr(1)} max={dayStr(SPOTLIGHT_MAX_DAYS)} />
            </section>
            <section className="card p-5">
              <h3 className="font-display text-xl font-bold">{g.growTitle}</h3>
              <p className="mt-1 text-[15px] text-muted">{g.growText}</p>
              <Link href={href(lang, `/advertise?brand=${brand.id}&grow=1&pkg=medium`)} className="btn btn-ghost mt-4">{g.growCta}</Link>
            </section>
            <section className="card p-5">
              <h3 className="font-display text-xl font-bold">{g.centreTitle}</h3>
              <p className="mt-1 text-[15px] text-muted">{fill(g.centreText, { x: CENTRE.multiplier })}</p>
              <Link href={href(lang, `/advertise?brand=${brand.id}&zone=centre&pkg=medium`)} className="btn btn-ghost mt-4">{g.centreCta}</Link>
            </section>
          </div>
          <h2 className="mt-12 font-display text-2xl font-bold">{g.shareTitle}</h2>
          {brand.listing !== 1 && (
            <div className="mt-4 space-y-6">
              <ShareImages brandId={brand.id} slug={brand.slug} version={`${brand.logo_version}-${onWall ? 1 : 0}-${hash(`${brand.name}|${brand.color}|${site}`)}`} captions={captions} />
              <PrintKit brandId={brand.id} says={printSays(brand, lang)} version={`${brand.logo_version}-${hash(`${brand.name}|${brand.color}|${site}`)}`} />
            </div>
          )}
          <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <section className="card p-5">
              <h2 className="font-display text-xl font-bold">{o.qrTitle}</h2>
              <p className="mt-1 text-[15px] text-muted">{o.qrText}</p>
              <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={t.nav.language}>
                {LOCALES.map((l) => (
                  <Link key={l} href={href(lang, `/dashboard/brand/${brand.id}/promote?qr=${l}`)} aria-current={l === qrLang ? "true" : undefined}
                    className={`rounded-full border px-3 py-1.5 text-sm font-medium ${l === qrLang ? "border-brand-600 bg-brand-600 text-white" : "border-line hover:bg-paper"}`}>{LOCALE_NAMES[l]}</Link>
                ))}
              </div>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/qr/${brand.slug}?lang=${qrLang}`} alt={o.qrTitle} width={220} height={220} className="mt-4 h-[220px] w-[220px] rounded-xl border border-line" />
              <a href={`/api/qr/${brand.slug}?lang=${qrLang}&download`} download className="btn btn-primary mt-4">{o.qrDownload}</a>
            </section>
            <div className="space-y-6">
              <section className="card p-5">
                <h2 className="font-display text-xl font-bold">{o.linkTitle}</h2>
                <p className="mt-1 mb-3 text-[15px] text-muted">{o.linkText}</p>
                <CopyField id="page-link" value={page} label={o.linkTitle} />
              </section>
              <section className="card p-5">
                <h2 className="font-display text-xl font-bold">{o.badgeTitle}</h2>
                <p className="mt-1 text-[15px] text-muted">{o.badgeText}</p>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/badge/${brand.slug}?lang=${lang}`} alt="" width={240} height={56} className="my-4" />
                <CopyField id="badge-code" value={badge} label={o.badgeTitle} multiline />
              </section>
            </div>
          </div>
          </>
        )}
      </div>
    </>
  );
}
