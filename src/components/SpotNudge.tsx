import Link from "next/link";
import { href, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dict/en";

/** For an owner who claimed a free starter page and isn't on the wall yet. */
export function SpotNudge({ lang, t, id }: { lang: Locale; t: Dict; id: number }) {
  return (
    <div className="mt-2 rounded-2xl bg-brand-50 p-4" data-testid="spot-nudge">
      <p className="font-semibold">{t.listings.spotTitle}</p>
      <p className="mt-1 text-[15px] text-ink/80">{t.listings.spotText}</p>
      <Link href={href(lang, `/advertise?brand=${id}`)} className="btn btn-primary mt-3">{t.listings.spotBtn}</Link>
    </div>
  );
}
