import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { brandBySlug, isRobot, isUnclaimed, localize, logoUrl, promotedBeside, track } from "@/lib/brands";
import { currentUser } from "@/lib/auth";
import { langOf, alternates, ownAlternates } from "@/i18n/server";
import { fill, href } from "@/i18n/config";
import { PrizeFound, ReplyForm, ReviewForm } from "@/components/Community";
import { ReviewList } from "@/components/page/ReviewList";
import { activeOffers, approvedReviews, myReview, prizeOn } from "@/lib/community";
import { userFollows } from "@/lib/followers";
import { couponStates, deviceId } from "@/lib/coupons";
import { canManage } from "@/lib/team";
import { photoUrl, publicPage } from "@/lib/pages";
import { brandLd, pageData } from "@/lib/pageData";
import { ownUrl } from "@/lib/hosts";
import { campaignVisit } from "@/lib/campaigns";
import { BrandPageView } from "@/components/page/BrandPageView";
import { OffersList } from "@/components/page/OffersList";
import { AssistantSlot } from "@/components/page/AssistantSlot";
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
    alternates: ownUrl(b.id) ? ownAlternates(ownUrl(b.id)!, lang) : alternates(lang, `/b/${b.slug}`),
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
  // Only customers count as visits: not the people who run the page, and not search robots.
  if (b.status === "live" && !canManage(user, b) && !isRobot((await headers()).get("user-agent"))) {
    track([b.id], "profile_view");
    campaignVisit(b.id, (await props.searchParams).c);
  }

  // A starter page nobody has claimed: it says so, and takes no messages or reviews.
  const open = isUnclaimed(b);
  const { plan, design, blocks, auto } = publicPage(b, lang);
  const page = pageData(b, lang, t, auto);
  if (user && page.follow) page.following = userFollows(user.id, b.id);
  const { photos, rating } = page;
  const owned = user && user.id === b.user_id;
  const manager = canManage(user, b);
  const offers = b.status === "live" ? activeOffers(b.id) : [];
  const reviews = approvedReviews(b.id);
  const mine = user ? myReview(b.id, user.id) : undefined;
  const prize = b.status === "live" ? prizeOn(b.id) : undefined;
  const promoted = plan === "free" && b.status === "live" ? promotedBeside(b) : [];
  const g = t.growth;
  const pg = t.page;

  const reviewsPart = b.status === "live" && !open && (
            <section id="reviews" className="scroll-mt-24" aria-labelledby="reviews-title">
              <ReviewList name={b.name} rating={rating} reviews={reviews} t={t} after={manager ? (r) => <ReplyForm reviewId={r.id} existing={r.reply} /> : undefined} />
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
      {b.status === "live" && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: brandLd(b, page, t) }} />}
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
        assistant: <AssistantSlot brand={b} page={page} design={design} blocks={blocks} />,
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
