import { logoUrl } from "@/lib/brands";
import { EditBrand } from "@/components/EditBrand";
import { BrandTabs } from "@/components/BrandTabs";
import { langOf } from "@/i18n/server";
import { isLocale, LOCALES } from "@/i18n/config";
import { aiOn, memo } from "@/lib/translate";
import { waitingChange, withChange } from "@/lib/changes";
import { PendingChange } from "@/components/PendingChange";
import { brandPage } from "./guard";

const tr = (s: string) => { try { return JSON.parse(s || "{}"); } catch { return {}; } };

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]">) {
  const { t } = await langOf(props.params);
  return { title: t.dashboard.edit, robots: { index: false } };
}

export default async function EditPage(props: PageProps<"/[lang]/dashboard/brand/[id]">) {
  const { lang, t, brand } = await brandPage(props.params);
  // The form shows what the owner asked for, also while it waits for a check.
  const change = waitingChange(brand.id);
  const b = withChange(brand, change);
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
      <PendingChange brand={brand} lang={lang} t={t} />
      <EditBrand id={b.id} rev={brand.profile_rev ?? 0} slug={b.slug} initial={initial} logo={change?.data.logo ? `/api/brands/${b.id}/logo?v=${change.id}-${change.version}` : logoUrl(b)} ai={ai} autoTr={autoTr} />
    </>
  );
}
