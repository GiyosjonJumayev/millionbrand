import { logoUrl } from "@/lib/brands";
import { showDate } from "@/lib/couponRules";
import { couponsOn } from "@/lib/coupons";
import type { Dict } from "@/i18n/dict/en";
import { fill, href, type Locale } from "@/i18n/config";

/** The coupons this device can still use, on the Saved page. */
export function MyCoupons({ device, lang, t }: { device: string | null; lang: Locale; t: Dict }) {
  const list = couponsOn(device);
  if (!list.length) return null;
  return (
    <section className="mt-8" aria-labelledby="my-coupons" data-testid="my-coupons">
      <h2 id="my-coupons" className="font-display text-2xl font-bold">{t.coupons.savedTitle}</h2>
      <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((c) => (
          <li key={c.id}>
            {/* A plain link: the full page load keeps a copy that opens without internet. */}
            <a href={href(lang, `/coupon/${c.code}`)} className="card flex h-full items-center gap-4 p-4 hover:border-brand-200">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={logoUrl(c.brand)} alt="" width={56} height={56} className="h-14 w-14 shrink-0 rounded-xl border border-line object-contain" />
              <span className="min-w-0"><span className="block break-words font-semibold">{c.title}</span><span className="block text-sm text-muted">{c.brand.name}</span><span className="block text-sm text-muted">{fill(t.coupons.until, { date: showDate(c.valid_until) })}</span></span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
