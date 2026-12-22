import { logoUrl } from "@/lib/brands";
import { EditBrand } from "@/components/EditBrand";
import { BrandTabs } from "@/components/BrandTabs";
import { langOf } from "@/i18n/server";
import { isLocale, LOCALES } from "@/i18n/config";
import { aiOn, memo } from "@/lib/translate";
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
    items: [],
    main_lang: isLocale(b.main_lang) ? b.main_lang : lang,
    i18n: tr(b.i18n),
    rights_confirmed: true,
    auto_translate: b.auto_translate !== 0,
  };
  const ai = aiOn();
  const autoTr = ai ? Object.fromEntries(LOCALES.filter((l) => l !== b.main_lang).map((l) => [l, {
    tagline: memo(b.main_lang, b.tagline, l), description: memo(b.main_lang, b.description, l),
  }])) : undefined;
  return (
    <>
      <BrandTabs lang={lang} t={t} id={b.id} active="edit" />
      <EditBrand id={b.id} slug={b.slug} initial={initial} logo={logoUrl(b)} ai={ai} autoTr={autoTr} />
    </>
  );
}
