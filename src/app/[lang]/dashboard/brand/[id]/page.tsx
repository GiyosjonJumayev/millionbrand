import { itemsFor, logoUrl } from "@/lib/brands";
import { EditBrand } from "@/components/EditBrand";
import { BrandTabs } from "@/components/BrandTabs";
import { langOf } from "@/i18n/server";
import { isLocale } from "@/i18n/config";
import { brandPage } from "./guard";

const tr = (s: string) => { try { return JSON.parse(s || "{}"); } catch { return {}; } };

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]">) {
  const { t } = await langOf(props.params);
  return { title: t.dashboard.edit, robots: { index: false } };
}

export default async function EditPage(props: PageProps<"/[lang]/dashboard/brand/[id]">) {
  const { lang, t, brand: b } = await brandPage(props.params);
  const s = JSON.parse(b.socials || "{}");
  const initial = {
    name: b.name, tagline: b.tagline, description: b.description, category: b.category, country: b.country, city: b.city,
    website: b.website, email: b.email, phone: b.phone, address: b.address,
    socials: { instagram: s.instagram ?? "", telegram: s.telegram ?? "", facebook: s.facebook ?? "", linkedin: s.linkedin ?? "" },
    items: itemsFor(b.id).map((i) => ({ kind: i.kind, name: i.name, description: i.description, price_text: i.price_text, i18n: tr(i.i18n) })),
    main_lang: isLocale(b.main_lang) ? b.main_lang : lang,
    i18n: tr(b.i18n),
    rights_confirmed: true,
  };
  return (
    <>
      <BrandTabs lang={lang} t={t} id={b.id} active="edit" />
      <EditBrand id={b.id} slug={b.slug} initial={initial} logo={logoUrl(b)} />
    </>
  );
}
