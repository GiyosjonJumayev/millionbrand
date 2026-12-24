import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { brandBySlug, isUnclaimed, localize, logoUrl, placementsFor, track } from "@/lib/brands";
import { publicCatalog } from "@/lib/catalog";
import { Catalog } from "@/components/Catalog";
import { currentUser } from "@/lib/auth";
import { langOf, alternates } from "@/i18n/server";
import { countryName, fill, href, isLocale, LOCALE_NAMES } from "@/i18n/config";
import { Verified } from "@/components/Verified";
import { BrandActions } from "@/components/BrandActions";
import { SaveShare } from "@/components/SaveShare";
import { CopyCode, PrizeFound, ReplyForm, ReviewForm, Stars } from "@/components/Community";
import { activeOffers, approvedReviews, myReview, prizeOn, reviewSummary } from "@/lib/community";
import { canManage } from "@/lib/team";
import { limitsFor, photosOf, photoUrl, sectionsOf } from "@/lib/pages";
import { Gallery } from "@/components/Gallery";
import { LeadLink } from "@/components/LeadLink";
import { tr as machine } from "@/lib/translate";
import { citySlug } from "@/lib/places";
import { worthIndexing } from "@/lib/listings";

export const dynamic = "force-dynamic";

export async function generateMetadata(props: PageProps<"/[lang]/b/[slug]">): Promise<Metadata> {
  const { lang, t } = await langOf(props.params);
  const b = brandBySlug((await props.params).slug);
  if (!b || b.status !== "live") return {};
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

const SOCIAL_LABEL: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", telegram: "Telegram", linkedin: "LinkedIn", youtube: "YouTube", x: "X" };

export default async function BrandPage(props: PageProps<"/[lang]/b/[slug]">) {
  const { lang, t } = await langOf(props.params);
  const tb = t.brand;
  const b = brandBySlug((await props.params).slug);
  const user = await currentUser();
  const canSeeDraft = b && user && (user.id === b.user_id || user.role === "admin");
  if (!b || (b.status !== "live" && !canSeeDraft)) notFound();
  if (b.status === "live") track([b.id], "profile_view");

  const l = localize(b, lang);
  // A starter page nobody has claimed: it says so, and takes no messages or reviews.
  const open = isUnclaimed(b);
  const items = publicCatalog(b, lang);
  const spots = placementsFor(b.id).filter((p) => p.status === "live");
  const socials = Object.entries(JSON.parse(b.socials || "{}") as Record<string, string>);
  const owned = user && user.id === b.user_id;
  const manager = canManage(user, b);
  const offers = b.status === "live" ? activeOffers(b.id) : [];
  const rating = reviewSummary(b.id);
  const reviews = approvedReviews(b.id);
  const mine = user ? myReview(b.id, user.id) : undefined;
  const prize = b.status === "live" ? prizeOn(b.id) : undefined;
  const g = t.growth;
  const pg = t.page;
  // After Page Plus ends, the page shows what a free page holds; the rest comes back on renewal.
  const lim = limitsFor(b);
  const photos = photosOf(b.id).slice(0, lim.photos);
  const sections = sectionsOf(b.id).slice(0, lim.sections).map((s) => {
    const title = machine(b.auto_translate, b.main_lang, s.title, lang);
    const body = machine(b.auto_translate, b.main_lang, s.body, lang);
    return { ...s, title: title.text, body: body.text, auto: title.auto || body.auto };
  });
  const autoShown = l.auto || sections.some((s) => s.auto);
  const place = [b.address, b.city, countryName(b.country, lang)].filter(Boolean).join(", ");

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
    sameAs: socials.map(([, url]) => url),
    photo: photos.length ? photos.slice(0, 6).map((p) => photoUrl(p.file)) : undefined,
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
      <section style={{ background: b.color }} className="relative overflow-hidden">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {b.cover_file && <img src={photoUrl(b.cover_file)} alt="" className="absolute inset-0 h-full w-full object-cover" />}
        <div className={`absolute inset-0 bg-gradient-to-b ${b.cover_file ? "from-black/20 via-black/30 to-black/70" : "from-black/10 to-black/45"}`} />
        <div className={`wrap relative flex flex-wrap items-end gap-6 pb-8 text-white ${b.cover_file ? "pt-40 sm:pt-56" : "pt-14"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoUrl(b)} alt="" width={144} height={144} className="h-28 w-28 rounded-2xl bg-white object-contain shadow-xl ring-4 ring-white sm:h-36 sm:w-36" />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h1 className="font-display text-[clamp(32px,5vw,52px)] font-extrabold leading-[1.05]">{b.name}</h1>
              {b.verified ? <span className="rounded-full bg-white p-1"><Verified size={22} label={tb.verified} /></span> : null}
            </div>
            <p className="mt-2 text-lg text-white/90">{l.tagline}</p>
            {rating.count > 0 && (
              <a href="#reviews" className="mt-2 inline-flex items-center gap-2 rounded-full bg-white/95 px-3 py-1 text-sm font-semibold text-ink">
                <Stars value={rating.avg} label={fill(g.ratingLabel, { avg: rating.avg, n: rating.count })} /> {rating.avg} · {fill(g.reviewsN, { n: rating.count })}
              </a>
            )}
            <p className="mt-1 text-[15px] text-white/75">
              <Link href={href(lang, b.city ? `/in/${citySlug(b.city)}/${b.category}` : `/type/${b.category}`)} className="underline-offset-2 hover:underline" data-testid="type-link">{(t.categories as Record<string, string>)[b.category]}</Link>
              {b.city ? <> · <Link href={href(lang, `/in/${citySlug(b.city)}`)} className="underline-offset-2 hover:underline" data-testid="city-link">{b.city}</Link></> : null}
              {b.country ? `${b.city ? ", " : " · "}${countryName(b.country, lang)}` : ""}
              {b.verified ? ` · ${tb.verified}` : ""}
            </p>
            {b.status === "live" && <div className="mt-4"><SaveShare slug={b.slug} name={b.name} onWall={spots.length > 0} /></div>}
          </div>
          {owned && <Link href={href(lang, `/dashboard/brand/${b.id}`)} className="btn bg-white text-ink">{tb.edit}</Link>}
        </div>
      </section>

      {manager && (photos.length === 0 || sections.length === 0 || !b.cover_file) && (
        <div className="border-b border-line bg-brand-50">
          <div className="wrap flex flex-wrap items-center gap-3 py-3 text-[15px]">
            <span className="mr-auto">{pg.ownerNudge}</span>
            <Link href={href(lang, `/dashboard/brand/${b.id}/site`)} className="btn btn-primary !min-h-10">{pg.ownerNudgeBtn}</Link>
          </div>
        </div>
      )}
      <div className="wrap grid gap-10 py-10 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="min-w-0">
          {prize && <div className="mb-8"><PrizeFound huntId={prize.hunt_id} spotId={prize.id} hunt={prize.hunt} prize={prize.prize} code={prize.code} /></div>}
          {offers.length > 0 && (
            <section className="mb-10" aria-labelledby="offers-title">
              <h2 id="offers-title" className="font-display text-2xl font-bold">{g.offersTitle}</h2>
              <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                {offers.map((o) => (
                  <li key={o.id} className="rounded-2xl border-2 border-dashed border-brand-200 bg-brand-50 p-4">
                    <h3 className="font-display text-lg font-bold">{o.title}</h3>
                    {o.details && <p className="mt-1 text-[15px] text-ink/80">{o.details}</p>}
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      {o.code && <CopyCode code={o.code} />}
                      {o.ends_at && <span className="text-sm text-muted">{fill(g.until, { date: o.ends_at })}</span>}
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}
          <h2 className="font-display text-2xl font-bold">{fill(tb.about, { name: b.name })}</h2>
          {l.fallback && <p className="mt-2 text-sm text-muted">{fill(tb.otherLang, { lang: LOCALE_NAMES[l.fallback] })}</p>}
          {autoShown && isLocale(b.main_lang) && (
            <p className="mt-2 text-sm text-muted" data-testid="auto-note">{fill(t.ai.autoNote, { lang: LOCALE_NAMES[b.main_lang] })}</p>
          )}
          <p className="mt-3 whitespace-pre-line text-[17px] leading-relaxed text-ink/85" lang={l.fallback ?? lang}>{l.description || l.tagline || (open ? fill(t.listings.auto, { name: b.name, category: (t.categories as Record<string, string>)[b.category], city: b.city }) : "")}</p>

          {photos.length > 0 && (
            <section className="mt-10" aria-labelledby="photos-title">
              <h2 id="photos-title" className="font-display text-2xl font-bold">{pg.photos}</h2>
              <Gallery name={b.name} photos={photos.map((p) => ({ url: photoUrl(p.file), caption: p.caption, w: p.w, h: p.h }))} />
            </section>
          )}

          {sections.map((s) => (
            <section key={s.id} className="mt-10">
              <h2 className="font-display text-2xl font-bold">{s.title}</h2>
              <p className="mt-3 whitespace-pre-line text-[17px] leading-relaxed text-ink/85">{s.body}</p>
            </section>
          ))}

          {items.length > 0 && (
            <Catalog brandId={b.id} brand={b.name} orders={b.status === "live" && b.orders_on !== 0}
              items={items.map((i) => ({ id: i.id, kind: i.kind, name: i.name, description: i.description, price: i.price, currency: i.currency || "UZS", price_text: i.price_text, grp: i.grp, available: !!i.available, photo: i.photo ? photoUrl(i.photo) : null }))} />
          )}

          {b.status === "live" && !open && (
            <section id="reviews" className="mt-12 scroll-mt-24" aria-labelledby="reviews-title">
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
          )}

          {spots.length > 0 && (
            <p className="mt-10 text-[15px] text-muted">
              {tb.onWall} {spots.map((p) => fill(tb.spot, { w: p.w, h: p.h, x: p.x, y: p.y })).join("; ")}.{" "}
              <Link href={href(lang, "/")} className="font-semibold text-brand-600 hover:underline">{tb.seeWall}</Link>
            </p>
          )}
        </div>

        <aside className="space-y-4">
          <div className="card p-5">
            <BrandActions brandId={b.id} name={b.name} website={b.website} email={open ? "" : b.email} phone={b.phone} unclaimed={open} />
            <dl className="mt-5 space-y-3 text-[15px]">
              {b.website && <div><dt className="text-muted">{tb.website}</dt><dd className="truncate">{b.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</dd></div>}
              {b.email && !open && <div><dt className="text-muted">{tb.email}</dt><dd className="break-all">{b.email}</dd></div>}
              {b.phone && <div><dt className="text-muted">{tb.phone}</dt><dd>{b.phone}</dd></div>}
              {b.address && <div><dt className="text-muted">{tb.address}</dt><dd>{b.address}</dd></div>}
            </dl>
            {(b.whatsapp || place) && (
              <div className="mt-4 flex flex-wrap gap-2">
                {b.whatsapp && (
                  <LeadLink brandId={b.id} kind="whatsapp" href={`https://wa.me/${b.whatsapp}`} target="_blank" rel="noopener noreferrer nofollow" data-testid="whatsapp"
                    className="btn !min-h-10 bg-[#1f9d55] text-white hover:bg-[#188046]">{pg.whatsappBtn}</LeadLink>
                )}
                <Link href={href(lang, `/map?brand=${b.slug}`)} className="btn btn-ghost !min-h-10" data-testid="on-map">{t.map.onMap}</Link>
                {(b.address || b.city) && (
                  <LeadLink brandId={b.id} kind="map" href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`} target="_blank" rel="noopener noreferrer nofollow"
                    data-testid="map" className="btn btn-ghost !min-h-10">{pg.map}</LeadLink>
                )}
              </div>
            )}
            {socials.length > 0 && (
              <div className="mt-5 flex flex-wrap gap-2">
                {socials.map(([k, url]) => (
                  <a key={k} href={url} target="_blank" rel="noopener noreferrer nofollow" className="rounded-full border border-line px-3 py-1.5 text-sm font-medium hover:border-brand-200 hover:bg-brand-50">{SOCIAL_LABEL[k] ?? k}</a>
                ))}
              </div>
            )}
          </div>
          {b.hours && (
            <div className="card p-5">
              <h2 className="font-display text-lg font-bold">{pg.hours}</h2>
              <p className="mt-2 whitespace-pre-line text-[15px]" data-testid="hours">{b.hours}</p>
            </div>
          )}
          {b.is_sample ? <p className="text-sm text-muted">{tb.sample}</p> : null}
        </aside>
      </div>
    </>
  );
}
