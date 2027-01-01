import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { BrandPageView } from "@/components/page/BrandPageView";
import { AssistantSlot } from "@/components/page/AssistantSlot";
import { OffersList } from "@/components/page/OffersList";
import { ReviewList } from "@/components/page/ReviewList";
import { brandBySlug, isRobot, localize, logoUrl, track } from "@/lib/brands";
import { campaignVisit } from "@/lib/campaigns";
import { activeOffers, approvedReviews } from "@/lib/community";
import { ownAddress } from "@/lib/hosts";
import { siteUrl } from "@/lib/mail";
import { brandLd, pageData } from "@/lib/pageData";
import { photoUrl, publicPage } from "@/lib/pages";
import { langOf, ownAlternates } from "@/i18n/server";
import { href, LOCALES, LOCALE_NAMES, LOCALE_SHORT } from "@/i18n/config";

export const dynamic = "force-dynamic";

type Props = PageProps<"/site/[lang]/[slug]">;

/** The brand, only when the request really came to its own address. */
async function here(props: Props) {
  const { slug } = await props.params;
  const own = ownAddress((await headers()).get("host")), b = brandBySlug(slug);
  if (!own?.show || !b || own.brandId !== b.id) notFound();
  return { b, url: `https://${own.host}` };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { lang } = await langOf(props.params);
  const { b, url } = await here(props);
  const l = localize(b, lang);
  const description = l.tagline || l.description.slice(0, 150);
  return {
    metadataBase: new URL(url), title: b.name, description, alternates: ownAlternates(url, lang), icons: { icon: logoUrl(b), apple: logoUrl(b) },
    openGraph: { title: b.name, siteName: b.name, description, type: "website", locale: lang, url: `${url}/${lang}`, images: [b.cover_file ? photoUrl(b.cover_file) : logoUrl(b)] },
  };
}

export default async function OwnAddressPage(props: Props) {
  const { lang, t } = await langOf(props.params);
  const { b } = await here(props);
  if (!isRobot((await headers()).get("user-agent"))) {
    track([b.id], "profile_view");
    campaignVisit(b.id, (await props.searchParams).c);
  }
  const site = siteUrl(), g = t.address;
  const { design, blocks, auto } = publicPage(b, lang);
  const page = pageData(b, lang, t, auto, site);
  const offers = activeOffers(b.id), reviews = approvedReviews(b.id);
  const languages = (
    <nav aria-label={g.languages} className="flex gap-1 text-sm font-semibold">
      {LOCALES.map((l) => <a key={l} href={href(l)} hrefLang={l} lang={l} title={LOCALE_NAMES[l]} aria-current={l === lang ? "true" : undefined}
        className={`grid min-h-9 min-w-10 place-items-center rounded-full px-2 ${l === lang ? "bg-ink text-white" : "text-muted hover:bg-paper hover:text-ink"}`}>{LOCALE_SHORT[l]}</a>)}
    </nav>
  );
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: brandLd(b, page, t) }} />
      <div className="flex justify-end border-b border-line px-4 py-1.5 print:hidden">{languages}</div>
      <main id="main" tabIndex={-1} className="flex-1 outline-none">
        <BrandPageView page={page} design={design} blocks={blocks} t={t} lang={lang} slots={{
          offers: offers.length > 0 && <OffersList offers={offers} t={t} lang={lang} takeAt={`${site}${href(lang, `/b/${b.slug}`)}`} />,
          // Writing a review needs an account, and signing in happens on the main site only.
          reviews: (
            <section id="reviews" className="scroll-mt-24" aria-labelledby="reviews-title">
              <ReviewList name={b.name} rating={page.rating} reviews={reviews} t={t} />
              <a href={`${site}${href(lang, `/b/${b.slug}`)}#reviews`} className="btn btn-ghost mt-4 !whitespace-normal text-center">{g.reviewOnSite}</a>
            </section>
          ),
          assistant: <AssistantSlot brand={b} page={page} design={design} blocks={blocks} />,
        }} />
      </main>
      <footer className="border-t border-line px-4 py-5 text-center text-sm text-muted">© {new Date().getFullYear()} {b.name} · <a href={`${site}${href(lang, `/b/${b.slug}`)}`} className="underline underline-offset-4 hover:text-ink">{g.madeWith}</a></footer>
    </>
  );
}
