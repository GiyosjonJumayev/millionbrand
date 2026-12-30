import Link from "next/link";
import { aiOn } from "@/lib/translate";
import { catalogOf } from "@/lib/catalog";
import { href, type Locale } from "@/i18n/config";
import type { Brand } from "@/lib/brands";
import type { Dict } from "@/i18n/dict/en";

/** "Fill the page from your Instagram or Telegram", where a page is still empty: on the dashboard card, the page editor and the catalog. */
export function ImportOffer({ lang, t, brand: b, place }: { lang: Locale; t: Dict; brand: Brand; place: "card" | "site" | "catalog" }) {
  if (!aiOn() || b.status === "hidden" || b.is_sample || (place !== "catalog" && catalogOf(b.id).length > 0)) return null;
  const g = t.imports;
  return (
    <div className={place === "card" ? "border-b border-line px-5 py-3" : place === "site" ? "mx-auto max-w-[1500px] px-4 pt-6" : "mx-auto max-w-3xl px-4 pt-8"} data-testid="import-offer">
      <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 ${place === "card" ? "" : "rounded-xl bg-brand-50 px-4 py-3"}`}>
        <p className="min-w-0 flex-1 basis-64 text-[15px]"><strong>{place === "catalog" ? g.offerCatalog : g.offer}</strong> {g.offerText}</p>
        <Link href={href(lang, `/dashboard/brand/${b.id}/import`)} className="btn btn-ghost !min-h-10">{g.offerBtn}</Link>
      </div>
    </div>
  );
}
