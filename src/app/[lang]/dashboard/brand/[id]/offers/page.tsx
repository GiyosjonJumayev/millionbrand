import QRCode from "qrcode";
import { BrandTabs } from "@/components/BrandTabs";
import { CopyField } from "@/components/CopyField";
import { CouponNumbers } from "@/components/CouponNumbers";
import { FollowerNumbers } from "@/components/FollowerNumbers";
import { OfferManager } from "@/components/OfferManager";
import { RenewTill } from "@/components/RenewTill";
import { settingsOf } from "@/lib/booking";
import { clock, localAt } from "@/lib/bookingRules";
import { activeOffers } from "@/lib/community";
import { couponTotals, currencyOf, lastUsed, tillKey, totalsByOffer } from "@/lib/coupons";
import { showCode, showDate } from "@/lib/couponRules";
import { canFollow, followerCount, followUrl, newFollowers, newsByOffer } from "@/lib/followers";
import { siteUrl } from "@/lib/mail";
import { formatPrice } from "@/lib/price";
import { langOf } from "@/i18n/server";
import { fill, href, parseTime } from "@/i18n/config";
import { brandPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]/offers">) {
  const { t } = await langOf(props.params);
  return { title: t.growth.offersTab, robots: { index: false } };
}

export default async function Offers(props: PageProps<"/[lang]/dashboard/brand/[id]/offers">) {
  const { lang, t, brand } = await brandPage(props.params, "/offers");
  const g = t.coupons;
  const totals = totalsByOffer(brand.id);
  const used = lastUsed(brand.id);
  const followers = canFollow(brand) ? followerCount(brand.id) : 0;
  const currency = currencyOf(brand);
  const { tz } = settingsOf(brand);
  const till = totals.length ? href(lang, `/till/${tillKey(brand.id)}`) : "";
  const link = `${siteUrl()}${till}`;
  const qr = till && await QRCode.toDataURL(link, { margin: 1, width: 480, errorCorrectionLevel: "M", color: { dark: "#0b1220", light: "#ffffff" } });
  const day = (s: string) => { const l = localAt(parseTime(s), tz); return `${showDate(l.date)}, ${clock(l.min)}`; };
  return (
    <>
      <BrandTabs lang={lang} t={t} id={brand.id} active="offers" />
      <div className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{fill(t.growth.offersPageTitle, { name: brand.name })}</h1>
        <p className="mt-2 text-muted">{t.growth.offersLead}</p>
        {totals.length > 0 && (
          <section className="mt-8" aria-labelledby="coupon-results" data-testid="coupon-results">
            <h2 id="coupon-results" className="mb-3 font-display text-2xl font-bold">{g.results} <span className="text-base font-medium text-muted">· {g.period}</span></h2>
            <CouponNumbers n={couponTotals(brand.id, 30)} currency={currency} lang={lang} t={t} />
          </section>
        )}
        <OfferManager brandId={brand.id} offers={activeOffers(brand.id)} counts={Object.fromEntries(totals.map((o) => [o.id, { taken: o.taken, used: o.used }]))} followers={followers} news={newsByOffer(brand.id)} />
        {canFollow(brand) && (
          <section className="mt-8" aria-labelledby="followers-title" data-testid="followers">
            <h2 id="followers-title" className="font-display text-2xl font-bold">{t.follow.title}</h2>
            <p className="mb-3 mt-1 text-muted">{t.follow.lead}</p>
            <FollowerNumbers total={followers} fresh={newFollowers(brand.id, 30)} days={30} lang={lang} t={t} />
            <div className="card mt-4 p-5">
              <h3 className="mb-2 font-semibold">{t.follow.link}</h3>
              <CopyField id="follow-link" value={followUrl(brand.id, lang)} label={t.follow.link} />
              <p className="mt-2 text-sm text-muted">{t.follow.linkHint}</p>
            </div>
          </section>
        )}
        {totals.length > 0 && (
          <>
            <section className="card mt-6 p-6" aria-labelledby="till-title" data-testid="till-box">
              <h2 id="till-title" className="font-display text-xl font-bold">{g.shopTitle}</h2>
              <p className="mt-1 text-muted">{g.shopText}</p>
              <div className="mt-4 flex flex-wrap items-center gap-5">
                <div className="w-40 shrink-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={qr} alt="" className="w-full rounded-xl border border-line" />
                  <p className="mt-1 text-center text-sm text-muted">{g.shopScan}</p>
                </div>
                <div className="min-w-0 flex-1 basis-64 space-y-3">
                  <CopyField id="till-link" value={link} label={g.shopLink} />
                  {/* A full page load: only then may the page use the camera. */}
                  <a href={till} className="btn btn-primary" data-testid="open-till">{g.open}</a>
                </div>
              </div>
              <RenewTill brandId={brand.id} />
            </section>
            <section className="mt-8" aria-labelledby="last-title">
              <h2 id="last-title" className="font-display text-xl font-bold">{g.last}</h2>
              {!used.length ? <p className="mt-2 text-muted">{g.noneYet}</p> : (
                <ul className="mt-3 divide-y divide-line border-y border-line" data-testid="last-used">
                  {used.map((c) => (
                    <li key={c.id} className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 py-3">
                      <span className="min-w-0 break-words font-semibold">{c.title}</span>
                      <span className="text-[15px] text-muted">{[day(c.used_at!), showCode(c.code), c.amount != null && formatPrice(c.amount, currency, lang)].filter(Boolean).join(" · ")}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </div>
    </>
  );
}
