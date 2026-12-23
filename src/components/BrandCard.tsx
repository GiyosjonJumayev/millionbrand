import Link from "next/link";
import { isUnclaimed, localize, logoUrl, type Brand } from "@/lib/brands";
import { href, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dict/en";
import { Verified } from "./Verified";
import { isPlus, photoUrl } from "@/lib/pages";

/** `adHref` makes it an ad: labelled, and its link counts the click first. */
export function BrandCard({ b, lang, t, offer, sponsor, adHref }: { b: Brand; lang: Locale; t: Dict; offer?: boolean; sponsor?: boolean; adHref?: string }) {
  const { tagline } = localize(b, lang);
  // An ad's link is a plain one to the click counter, which then sends the visitor on.
  const Go = (p: { className?: string; tabIndex?: number; "aria-hidden"?: "true"; children: React.ReactNode }) =>
    adHref ? <a href={adHref} rel="sponsored nofollow" data-ad="1" {...p} /> : <Link href={href(lang, `/b/${b.slug}`)} {...p} />;
  // Page Plus brands show their cover photo on the card.
  const cover = b.cover_file && isPlus(b) ? photoUrl(b.cover_file) : null;
  const card = (
    <Go className={cover ? "group flex gap-4 p-4" : "card group flex gap-4 p-4 transition hover:border-brand-200 hover:shadow-md"}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={logoUrl(b)} alt="" width={64} height={64} loading="lazy" className="h-16 w-16 shrink-0 rounded-xl border border-line object-contain" />
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 font-semibold group-hover:text-brand-700">
          <span className="truncate">{b.name}</span>
          {b.verified ? <Verified label={t.brand.verified} /> : null}
        </div>
        <div className="text-sm text-muted">{(t.categories as Record<string, string>)[b.category] ?? b.category}{b.city ? ` · ${b.city}` : ""}</div>
        {(offer || sponsor || adHref || isUnclaimed(b)) && (
          <div className="mt-1 flex gap-1.5">
            {isUnclaimed(b) && <span className="rounded-full bg-paper px-2 py-0.5 text-xs font-semibold text-muted" data-testid="unclaimed-tag">{t.listings.badge}</span>}
            {adHref && <span className="rounded-full bg-ink px-2 py-0.5 text-xs font-bold text-white">{t.ads.label}</span>}
            {sponsor && <span className="rounded-full bg-sun px-2 py-0.5 text-xs font-bold text-ink">{t.growth.sponsored}</span>}
            {offer && <span className="rounded-full bg-brand-50 px-2 py-0.5 text-xs font-bold text-brand-700">{t.growth.offerBadge}</span>}
          </div>
        )}
        <p className="mt-1 line-clamp-2 text-[15px] text-ink/80">{tagline || (isUnclaimed(b) ? b.address : "")}</p>
      </div>
    </Go>
  );
  if (!cover) return card;
  return (
    <div className="card overflow-hidden transition hover:border-brand-200 hover:shadow-md" data-plus="1">
      <Go tabIndex={-1} aria-hidden="true">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={cover} alt="" loading="lazy" className="aspect-[3/1] w-full object-cover" />
      </Go>
      {card}
    </div>
  );
}
