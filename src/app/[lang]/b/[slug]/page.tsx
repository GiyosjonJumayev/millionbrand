import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { brandBySlug, isUnclaimed, localize, logoUrl, promotedBeside, track } from "@/lib/brands";
import { currentUser } from "@/lib/auth";
import { langOf, alternates } from "@/i18n/server";
import { fill, href } from "@/i18n/config";
import { PrizeFound, ReplyForm, ReviewForm, Stars } from "@/components/Community";
import { activeOffers, approvedReviews, myReview, prizeOn } from "@/lib/community";
import { couponStates, deviceId } from "@/lib/coupons";
import { canManage } from "@/lib/team";
import { photoUrl, publicPage } from "@/lib/pages";
import { pageData } from "@/lib/pageData";
import { campaignVisit } from "@/lib/campaigns";
import { BrandPageView } from "@/components/page/BrandPageView";
import { OffersList } from "@/components/page/OffersList";
import { AssistantChat } from "@/components/page/AssistantChat";
import { targetOf } from "@/components/page/buttons";
import { assistantReady } from "@/lib/assistant";
import { button } from "@/lib/design";
import { BrandCard } from "@/components/BrandCard";
import { worthIndexing } from "@/lib/listings";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/[lang]/b/[slug]">): Promise<Metadata> {
  const { lang, t } = await langOf(props.params);
  const b = brandBySlug((await props.params).slug);
  if (!b || b.status !== "live") return { title: t.notFound.title, robots: { index: false } };
  const l = localize(b, lang);
  const auto = isUnclaimed(b) ? fill(t.listings.auto, { name: b.name, category: (t.categories as Record<string, string>)[b.category], city: b.city }) : "";
  return {
    title: b.name,
    description: l.tagline || l.description.slice(0, 150) || auto,
    robots: isUnclaimed(b) && !worthIndexing(b) ? { index: false } : undefined,
    alternates: alternates(lang, `/b/${b.slug}`),
    openGraph: { title: b.name, description: l.tagline || auto, images: [b.cover_file ? photoUrl(b.cover_file) : logoUrl(b)] },
  };
}

export default async function BrandPage(props: PageProps<"/[lang]/b/[slug]">) {
  const { lang, t } = await langOf(props.params);
  const tb = t.brand;
  const b = brandBySlug((await props.params).slug);
  const user = await currentUser();
  const canSeeDraft = b && user && (user.id === b.user_id || user.role === "admin");
  if (!b || (b.status !== "live" && !canSeeDraft)) notFound();
  if (b.status === "live") {
    track([b.id], "profile_view");
    campaignVisit(b.id, (await props.searchParams).c);
  }

  const l = localize(b, lang);
  // A starter page nobody has claimed: it says so, and takes no messages or reviews.
  const open = isUnclaimed(b);
  const { plan, design, blocks, auto } = publicPage(b, lang);
  const page = pageData(b, lang, t, auto);
  const { photos, items, rating } = page;
  const owned = user && user.id === b.user_id;
  const manager = canManage(user, b);
  const offers = b.status === "live" ? activeOffers(b.id) : [];
  const reviews = approvedReviews(b.id);
  const mine = user ? myReview(b.id, user.id) : undefined;
  const prize = b.status === "live" ? prizeOn(b.id) : undefined;
  const promoted = plan === "free" && b.status === "live" ? promotedBeside(b) : [];
  const g = t.growth;
  const pg = t.page;

  // Structured data so search engines can show the business properly.
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    name: b.name,
    description: l.tagline || l.description.slice(0, 200),
    image: logoUrl(b),
    url: b.website || undefined,
    email: (!open && b.email) || undefined,
    telephone: b.phone || undefined,
    address: b.city || b.country ? { "@type": "PostalAddress", addressLocality: b.city || undefined, addressCountry: b.country || undefined, streetAddress: b.address || undefined } : undefined,
    sameAs: page.socials.map(([, url]) => url),
    photo: photos.length ? photos.slice(0, 6).map((p) => p.url) : undefined,
    hasOfferCatalog: items.length ? {
      "@type": "OfferCatalog",
      name: t.catalog.heading,
      itemListElement: items.slice(0, 50).map((i) => ({
        "@type": "Offer",
        itemOffered: { "@type": i.kind === "service" ? "Service" : "Product", name: i.name, description: i.description || undefined },
        price: i.price ?? undefined, priceCurrency: i.price != null ? i.currency || "UZS" : undefined,
        availability: i.available ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
      })),
    } : undefined,
    aggregateRating: rating.count ? { "@type": "AggregateRating", ratingValue: rating.avg, reviewCount: rating.count, bestRating: 5, worstRating: 1 } : undefined,
  };

  const reviewsPart = b.status === "live" && !open && (
            <section id="reviews" className="scroll-mt-24" aria-labelledby="reviews-title">
              <div className="flex flex-wrap items-baseline gap-3">
                <h2 id="reviews-title" className="font-display text-2xl font-bold">{g.reviewsTitle}</h2>
                {rating.count > 0 && <span className="flex items-center gap-2 text-[15px] text-muted"><Stars value={rating.avg} /> {rating.avg} · {fill(g.reviewsN, { n: rating.count })}</span>}
              </div>
              {reviews.length === 0 && <p className="mt-3 text-muted">{g.noReviews}</p>}
              <ul className="mt-4 space-y-4">
                {reviews.map((r) => (
                  <li key={r.id} className="card p-4">
                    <div className="flex flex-wrap items-center gap-3"><Stars value={r.rating} /><span className="font-semibold">{r.author}</span><span className="text-sm text-muted">{r.created_at.slice(0, 10)}</span></div>
                    <p className="mt-2 whitespace-pre-line text-[15px]">{r.body}</p>
                    {r.reply && <div className="mt-3 rounded-xl bg-paper p-3 text-[15px]"><p className="text-sm font-semibold">{fill(g.replyFrom, { name: b.name })}</p><p className="mt-1 whitespace-pre-line">{r.reply}</p></div>}
                    {manager && <ReplyForm reviewId={r.id} existing={r.reply} />}
                  </li>
                ))}
              </ul>
              {!manager && (
                <div className="mt-6 max-w-xl">
                  <h3 className="font-display text-lg font-bold">{mine ? g.yourReviewTitle : g.writeReview}</h3>
                  <p className="mb-3 text-sm text-muted">{g.reviewRules}</p>
                  <ReviewForm brandId={b.id} existing={mine} signedIn={!!user} loginHref={href(lang, `/login?next=${href(lang, `/b/${b.slug}`)}#reviews`)} />
                </div>
              )}
            </section>
          );

  return (
    <>
      {b.status === "live" && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />}
      {b.status !== "live" && (
        <div className="bg-sun/30 py-3 text-center text-[15px]">{tb.preview}</div>
      )}
      {open && b.status === "live" && (
        <section className="border-b border-line bg-sun/20" aria-labelledby="unclaimed-title" data-testid="unclaimed">
          <div className="wrap flex flex-wrap items-center gap-x-8 gap-y-3 py-4">
            <div className="min-w-0 flex-1 basis-80">
              <h2 id="unclaimed-title" className="font-semibold">{t.listings.noticeTitle}</h2>
              <p className="text-[15px] text-ink/80">{fill(t.listings.notice, { name: b.name })}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Link href={href(lang, `/claim/${b.slug}`)} className="btn btn-primary">{t.listings.claimBtn}</Link>
              <Link href={href(lang, `/remove/${b.slug}`)} rel="nofollow" className="btn !px-2 text-ink underline underline-offset-4">{t.listings.removeBtn}</Link>
            </div>
          </div>
        </section>
      )}
      {manager && (b.page_design === "{}" || photos.length === 0 || !b.cover_file) && (
        <div className="border-b border-line bg-brand-50">
          <div className="wrap flex flex-wrap items-center gap-3 py-3 text-[15px]">
            <span className="mr-auto">{pg.ownerNudge}</span>
            <Link href={href(lang, `/dashboard/brand/${b.id}/site`)} className="btn btn-primary !min-h-10">{pg.ownerNudgeBtn}</Link>
          </div>
        </div>
      )}
      {prize && <div className="wrap py-6"><PrizeFound huntId={prize.hunt_id} spotId={prize.id} hunt={prize.hunt} prize={prize.prize} code={prize.code} /></div>}
      <BrandPageView page={page} design={design} blocks={blocks} t={t} lang={lang} slots={{
        offers: offers.length > 0 && <OffersList offers={offers} t={t} lang={lang} coupons={couponStates(b, offers, await deviceId())} />,
        reviews: reviewsPart,
        assistant: assistantReady(b) && <AssistantChat brandId={b.id} name={b.name} raised={design.bar && design.layout !== "narrow"} has={{ hours: !!page.hours, prices: page.items.length > 0, address: !!page.address, booking: !!page.booking?.services.length }}
          steps={{ call: page.phone, order: page.orders && targetOf(button("order"), page, blocks) || "", book: targetOf(button("book"), page, blocks) ?? "" }} />,
        edit: owned && <Link href={href(lang, `/dashboard/brand/${b.id}/site`)} className="btn bg-white text-[#0b1220] ring-1 ring-black/10">{tb.edit}</Link>,
      }} />
      {/* A free page also shows a few brands that paid to be featured, never from the same line of business. */}
      {promoted.length > 0 && (
        <aside className="border-t border-line bg-paper" aria-labelledby="promoted-title" data-testid="promoted">
          <div className="wrap py-8">
            <h2 id="promoted-title" className="font-display text-xl font-bold">{t.builder.promotedTitle}</h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-3">{promoted.map((x) => <BrandCard key={x.id} b={x} lang={lang} t={t} />)}</div>
            {manager && <p className="mt-4 text-sm text-muted">{t.builder.promotedOwner} <Link href={href(lang, `/dashboard/brand/${b.id}/site?tab=plan`)} className="font-semibold text-brand-600 hover:underline">{t.builder.plansTitle}</Link></p>}
          </div>
        </aside>
      )}
    </>
  );
}
