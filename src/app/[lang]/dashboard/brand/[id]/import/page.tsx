import { notFound } from "next/navigation";
import { BrandTabs } from "@/components/BrandTabs";
import { ImportPage } from "@/components/ImportPage";
import { CURRENCIES, IMPORT_MAX_FILES, IMPORT_MAX_TEXT } from "@/lib/config";
import { planOf } from "@/lib/pages";
import { filesOf, openSetup } from "@/lib/setups";
import { aiOn } from "@/lib/translate";
import { langOf } from "@/i18n/server";
import { brandPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]/import">) {
  const { t } = await langOf(props.params);
  return { title: t.imports.tab, robots: { index: false } };
}

export default async function Import(props: PageProps<"/[lang]/dashboard/brand/[id]/import">) {
  const { lang, t, brand: b, helper } = await brandPage(props.params, "/import");
  if (!aiOn()) notFound();
  const setup = helper ? openSetup(b.id) : undefined;
  return (
    <>
      <BrandTabs lang={lang} t={t} id={b.id} active="import" />
      <ImportPage
        brandId={b.id} slug={b.slug} currencies={CURRENCIES} plan={planOf(b)} helper={helper} maxFiles={IMPORT_MAX_FILES} maxText={IMPORT_MAX_TEXT}
        sent={setup ? filesOf(setup.id).map((f) => ({ url: `/api/setups/${setup.id}/files/${f.id}`, name: f.name, type: f.type })) : []}
      />
    </>
  );
}
