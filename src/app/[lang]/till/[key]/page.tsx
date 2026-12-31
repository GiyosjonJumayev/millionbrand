import { Till } from "@/components/Till";
import { logoUrl } from "@/lib/brands";
import { brandByTill, currencyOf, usedToday } from "@/lib/coupons";
import { cleanCode } from "@/lib/couponRules";
import { settingsOf } from "@/lib/booking";
import { langOf } from "@/i18n/server";
import { fill } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/till/[key]">) {
  const { t } = await langOf(props.params);
  const b = brandByTill((await props.params).key);
  return { title: b ? fill(t.coupons.tillTitle, { brand: b.name }) : t.coupons.badLink, robots: { index: false }, referrer: "no-referrer" as const };
}

// The shop's phone: scan or type a customer's coupon and mark it as used. The link itself is the key; no account needed.
export default async function TillPage(props: PageProps<"/[lang]/till/[key]">) {
  const { t } = await langOf(props.params);
  const g = t.coupons;
  const { key } = await props.params;
  const b = brandByTill(key);
  if (!b) return (
    <div className="mx-auto w-full max-w-lg px-4 py-14">
      <h1 className="font-display text-3xl font-extrabold leading-[1.05]">{g.badLink}</h1>
      <p className="mt-3 text-muted">{g.badLinkText}</p>
    </div>
  );
  return (
    <div className="mx-auto w-full max-w-lg px-4 py-6 sm:py-10">
      <div className="flex items-center gap-3">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoUrl(b)} alt="" className="h-12 w-12 rounded-xl border border-line object-contain" />
        <h1 className="min-w-0 break-words font-display text-2xl font-extrabold leading-tight">{fill(g.tillTitle, { brand: b.name })}</h1>
      </div>
      <Till tillKey={key} currency={currencyOf(b)} tz={settingsOf(b).tz} today={usedToday(b)} first={cleanCode((await props.searchParams).code)} />
    </div>
  );
}
