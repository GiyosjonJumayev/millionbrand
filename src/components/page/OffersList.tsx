import { CopyCode } from "@/components/Community";
import { TakeCoupon } from "@/components/CouponButtons";
import type { Offer } from "@/lib/community";
import type { CouponState } from "@/lib/coupons";
import type { Dict } from "@/i18n/dict/en";
import { fill, href, type Locale } from "@/i18n/config";

/**
 * The brand's current offers, codes and coupons. `takeAt` is the page on the main site, for a page shown on its owner's own
 * web address: a coupon is kept in the browser for the main site. With neither, it is the owner's preview.
 */
export function OffersList({ offers, t, lang, coupons, takeAt }: { offers: Offer[]; t: Dict; lang: Locale; coupons?: Record<number, CouponState>; takeAt?: string }) {
  const g = t.growth;
  const c = t.coupons;
  if (!offers.length) return null;
  const action = (o: Offer) => {
    if (takeAt) return <a href={`${takeAt}#offers-title`} className="btn btn-primary" data-testid="take-there">{c.get}</a>;
    const s = coupons?.[o.id];
    if (!s) return <span className="text-sm text-muted">{c.preview}</span>;
    if (s.mine?.used) return <span className="font-semibold text-emerald-700">✓ {c.usedHere}</span>;
    // A plain link: the full page load keeps a copy on the phone.
    if (s.mine) return <a href={href(lang, `/coupon/${s.mine.code}`)} className="btn btn-primary" data-testid="my-coupon">{c.show}</a>;
    return s.gone ? <span className="font-semibold text-muted">{c.gone}</span> : <TakeCoupon offer={o.id} />;
  };
  return (
    <section aria-labelledby="offers-title">
      <h2 id="offers-title" className="scroll-mt-24 font-display text-2xl font-bold @3xl:text-3xl">{g.offersTitle}</h2>
      <ul className="mt-4 grid gap-3 @lg:grid-cols-2">
        {offers.map((o) => (
          <li key={o.id} className="rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50 p-4">
            <h3 className="break-words font-display text-lg font-bold">{o.title}</h3>
            {o.details && <p className="mt-1 break-words text-[15px] text-ink/80">{o.details}</p>}
            {!!o.coupon && <p className="mt-1 text-sm text-muted">{c.inShop} · {o.days === 1 ? c.goodForOne : fill(c.goodFor, { n: o.days })}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {o.coupon ? action(o) : o.code && <CopyCode code={o.code} />}
              {o.ends_at && <span className="text-sm text-muted">{fill(g.until, { date: o.ends_at })}</span>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
