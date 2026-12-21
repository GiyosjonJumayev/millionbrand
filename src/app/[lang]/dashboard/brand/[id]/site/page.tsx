import { BrandTabs } from "@/components/BrandTabs";
import { PageBuilder } from "@/components/PageBuilder";
import { LocationPicker } from "@/components/LocationPicker";
import { cityPoint } from "@/lib/geo";
import { PAGE_LIMITS, PAGE_PLUS_YEAR_CENTS, money } from "@/lib/config";
import { isPlus, limitsFor, pageSteps, photosOf, photoUrl, sectionsOf } from "@/lib/pages";
import { langOf } from "@/i18n/server";
import { INTL } from "@/i18n/config";
import { brandPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]/site">) {
  const { t } = await langOf(props.params);
  return { title: t.page.tab, robots: { index: false } };
}

export default async function SitePage(props: PageProps<"/[lang]/dashboard/brand/[id]/site">) {
  const { lang, t, brand: b } = await brandPage(props.params, "/site");
  const photos = photosOf(b.id);
  const sections = sectionsOf(b.id);
  return (
    <>
      <BrandTabs lang={lang} t={t} id={b.id} active="site" />
      <PageBuilder
        brandId={b.id} slug={b.slug} live={b.status === "live"}
        plusUntil={isPlus(b) ? b.plus_until! : null}
        price={money(PAGE_PLUS_YEAR_CENTS, INTL[lang])}
        limits={limitsFor(b)} plusLimits={PAGE_LIMITS.plus}
        cover={b.cover_file ? photoUrl(b.cover_file) : null}
        photos={photos.map((p) => ({ id: p.id, url: photoUrl(p.file), caption: p.caption }))}
        sections={sections.map((s) => ({ title: s.title, body: s.body }))}
        hours={b.hours ?? ""} whatsapp={b.whatsapp ?? ""}
        steps={pageSteps(b, photos.length, sections.length)}
      />
      <div className="px-4 pb-10"><LocationPicker brandId={b.id} lat={b.lat ?? null} lng={b.lng ?? null} center={cityPoint(b.city || "")} /></div>
    </>
  );
}
