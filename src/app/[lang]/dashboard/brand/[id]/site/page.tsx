import { PendingChange } from "@/components/PendingChange";
import { BrandTabs } from "@/components/BrandTabs";
import { PageBuilder } from "@/components/PageBuilder";
import { TABS, type Tab } from "@/components/builder/tabs";
import { LocationPicker } from "@/components/LocationPicker";
import { ImportOffer } from "@/components/ImportOffer";
import { SetupOffer } from "@/components/SetupBar";
import { OffersList } from "@/components/page/OffersList";
import { Stars } from "@/components/Community";
import { cityPoint } from "@/lib/geo";
import { PAGE_LIMITS, PAGE_PLANS, money } from "@/lib/config";
import { activeOffers, approvedReviews } from "@/lib/community";
import { campaignsOf } from "@/lib/campaigns";
import { isCustom, isEmpty, TYPE_FOR } from "@/lib/design";
import { waitingChange } from "@/lib/changes";
import { pageData } from "@/lib/pageData";
import { blocksOf, designOf, pageSteps, photosOf, photoUrl, planOf } from "@/lib/pages";
import { langOf } from "@/i18n/server";
import { href, INTL } from "@/i18n/config";
import { aiOn } from "@/lib/translate";
import { brandPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]/site">) {
  const { t } = await langOf(props.params);
  return { title: t.page.tab, robots: { index: false } };
}

export default async function SitePage(props: PageProps<"/[lang]/dashboard/brand/[id]/site">) {
  const { lang, t, brand: b, helper } = await brandPage(props.params, "/site");
  const { tab } = await props.searchParams;
  const photos = photosOf(b.id);
  const blocks = blocksOf(b.id);
  const plan = planOf(b);
  const whatsapp = waitingChange(b.id)?.data.whatsapp ?? b.whatsapp;
  const reviews = approvedReviews(b.id).slice(0, 3);
  const m = (c: number) => money(c, INTL[lang]);
  const at = (path: string) => href(lang, `/dashboard/brand/${b.id}${path}`);
  return (
    <>
      <BrandTabs lang={lang} t={t} id={b.id} active="site" />
      <PendingChange brand={b} lang={lang} t={t} />
      {!helper && <SetupOffer lang={lang} t={t} id={b.id} />}
      <ImportOffer lang={lang} t={t} brand={b} place="site" />
      <PageBuilder
        key={b.id} rev={b.page_rev ?? 0} helper={helper} ai={aiOn()}
        tab={TABS.includes(tab as Tab) ? (tab as Tab) : "type"}
        page={pageData(b, lang, t)} draft={{ design: designOf(b), blocks, hours: b.hours ?? "", whatsapp: whatsapp ? `+${whatsapp}` : "" }}
        suggested={TYPE_FOR[b.category] ?? "company"}
        plan={plan} until={plan === "pro" ? b.pro_until! : plan === "plus" ? b.plus_until! : null}
        prices={{ plus: { month: m(PAGE_PLANS.plus.month), year: m(PAGE_PLANS.plus.year) }, pro: { month: m(PAGE_PLANS.pro.month), year: m(PAGE_PLANS.pro.year) } }}
        limits={PAGE_LIMITS}
        photos={photos.map((p) => ({ id: p.id, url: photoUrl(p.file), caption: p.caption }))}
        campaigns={campaignsOf(b.id)} site={process.env.SITE_URL ?? "http://localhost:3000"}
        links={{ about: at(""), catalog: at("/catalog"), booking: at("/booking"), offers: at("/offers"), contact: at("") }}
        steps={pageSteps(b, photos.length, blocks.filter((x) => isCustom(x.kind) && !isEmpty(x)).length)}
        slots={{
          offers: <OffersList offers={activeOffers(b.id)} t={t} lang={lang} />,
          reviews: (
            <section>
              <h2 className="font-display text-2xl font-bold @3xl:text-3xl">{t.growth.reviewsTitle}</h2>
              {reviews.length === 0 && <p className="mt-3 text-muted">{t.growth.noReviews}</p>}
              <ul className="mt-4 space-y-3">{reviews.map((r) => <li key={r.id} className="card p-4"><Stars value={r.rating} /> <strong>{r.author}</strong><p className="mt-1 text-[15px]">{r.body}</p></li>)}</ul>
            </section>
          ),
        }}
      />
      <div className="px-4 pb-10"><LocationPicker brandId={b.id} lat={b.lat ?? null} lng={b.lng ?? null} center={cityPoint(b.city || "")} /></div>
    </>
  );
}
