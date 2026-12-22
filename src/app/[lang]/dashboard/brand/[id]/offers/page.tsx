import { BrandTabs } from "@/components/BrandTabs";
import { OfferManager } from "@/components/OfferManager";
import { activeOffers } from "@/lib/community";
import { langOf } from "@/i18n/server";
import { fill } from "@/i18n/config";
import { brandPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]/offers">) {
  const { t } = await langOf(props.params);
  return { title: t.growth.offersTab, robots: { index: false } };
}

export default async function Offers(props: PageProps<"/[lang]/dashboard/brand/[id]/offers">) {
  const { lang, t, brand } = await brandPage(props.params, "/offers");
  return (
    <>
      <BrandTabs lang={lang} t={t} id={brand.id} active="offers" />
      <div className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{fill(t.growth.offersPageTitle, { name: brand.name })}</h1>
        <p className="mt-2 text-muted">{t.growth.offersLead}</p>
        <OfferManager brandId={brand.id} offers={activeOffers(brand.id)} />
      </div>
    </>
  );
}
