import { BrandTabs } from "@/components/BrandTabs";
import { ImportOffer } from "@/components/ImportOffer";
import { CatalogEditor } from "@/components/CatalogEditor";
import { CATALOG_LIMITS, CURRENCIES } from "@/lib/config";
import { catalogLimit, catalogOf } from "@/lib/catalog";
import { isPlus, photoUrl } from "@/lib/pages";
import { marketOf } from "@/lib/markets";
import { langOf } from "@/i18n/server";
import { isLocale } from "@/i18n/config";
import { brandPage } from "../guard";

const tr = (s: string) => { try { return JSON.parse(s || "{}"); } catch { return {}; } };

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]/catalog">) {
  const { t } = await langOf(props.params);
  return { title: t.catalog.tab, robots: { index: false } };
}

export default async function CatalogPage(props: PageProps<"/[lang]/dashboard/brand/[id]/catalog">) {
  const { lang, t, brand: b, helper } = await brandPage(props.params, "/catalog");
  const items = catalogOf(b.id).map((i) => ({
    id: i.id, kind: i.kind, name: i.name, description: i.description, price: i.price, currency: i.currency || marketOf(b.country).currency,
    price_text: i.price_text, grp: i.grp, available: i.available, photo: i.photo ? photoUrl(i.photo) : null, i18n: tr(i.i18n),
  }));
  return (
    <>
      <BrandTabs lang={lang} t={t} id={b.id} active="catalog" />
      <ImportOffer lang={lang} t={t} brand={b} place="catalog" />
      <CatalogEditor
        brandId={b.id} helper={helper} slug={b.slug} mainLang={isLocale(b.main_lang) ? b.main_lang : lang} items={items}
        limit={catalogLimit(b)} free={CATALOG_LIMITS.free} plusMax={CATALOG_LIMITS.plus} plus={isPlus(b)}
        ordersOn={b.orders_on !== 0} currency={marketOf(b.country).currency} currencies={CURRENCIES}
      />
    </>
  );
}
