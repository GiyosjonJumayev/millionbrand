import { CopyCode } from "@/components/Community";
import type { Offer } from "@/lib/community";
import type { Dict } from "@/i18n/dict/en";
import { fill } from "@/i18n/config";

/** The brand's current offers and codes. */
export function OffersList({ offers, t }: { offers: Offer[]; t: Dict }) {
  const g = t.growth;
  if (!offers.length) return null;
  return (
    <section aria-labelledby="offers-title">
      <h2 id="offers-title" className="font-display text-2xl font-bold @3xl:text-3xl">{g.offersTitle}</h2>
      <ul className="mt-4 grid gap-3 @lg:grid-cols-2">
        {offers.map((o) => (
          <li key={o.id} className="rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50 p-4">
            <h3 className="font-display text-lg font-bold">{o.title}</h3>
            {o.details && <p className="mt-1 text-[15px] text-ink/80">{o.details}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-3">
              {o.code && <CopyCode code={o.code} />}
              {o.ends_at && <span className="text-sm text-muted">{fill(g.until, { date: o.ends_at })}</span>}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
