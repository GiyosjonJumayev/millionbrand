import Link from "next/link";
import type { Dict } from "@/i18n/dict/en";
import { fill, type Locale } from "@/i18n/config";
import { background, isCustom, isEmpty, plainForm, themeVars, youtubeId, type Block, type BlockItem } from "@/lib/design";
import { Catalog } from "@/components/Catalog";
import { Gallery } from "@/components/Gallery";
import { SaveShare } from "@/components/SaveShare";
import { Verified } from "@/components/Verified";
import { Stars } from "@/components/Community";
import { readyButtons } from "./buttons";
import { BookingForm } from "./BookingForm";
import { ContactDialog, Countdown, PageButtons, ReportBrand, RequestForm, Video } from "./PageButtons";
import type { PageData, ViewProps } from "./types";

const SOCIAL: Record<string, string> = { instagram: "Instagram", facebook: "Facebook", telegram: "Telegram", linkedin: "LinkedIn", youtube: "YouTube", x: "X" };

/** "05.01.2027, 18:00" from the event's own local time, the same on the server and in every browser. */
const eventTime = (at: string) => `${at.slice(8, 10)}.${at.slice(5, 7)}.${at.slice(0, 4)}, ${at.slice(11, 16)}`;

/**
 * A brand's page, drawn from its design. The public page draws it on the server; the editor draws the very same
 * component in the browser as its live preview, so what an owner sees is what visitors get. Sizes follow the page's
 * own width (container queries), which is how the preview can show the phone version inside a desktop window.
 */
export function BrandPageView({ page: p, design: d, blocks, slots, t, lang, preview }: ViewProps & { t: Dict; lang: Locale; preview?: boolean }) {
  const buttons = readyButtons(d, p, blocks, t);
  const card = { name: p.name, phone: p.phone, email: p.unclaimed ? "" : p.email, website: p.website, address: p.place };
  const on = blocks.filter((b) => b.on);
  const contact = on.find((b) => b.kind === "contact");
  const side = d.layout === "side" && !!contact;
  const narrow = d.layout === "narrow";
  const main = side ? on.filter((b) => b.kind !== "contact") : on;
  const bar = d.bar && !narrow ? buttons.slice(0, 3) : [];
  const heroWidth = d.layout === "wide" ? "max-w-5xl" : "max-w-[1240px]";
  const photoOf = (file?: string) => (file ? p.photos.find((x) => x.file === file)?.url ?? null : null);
  const width = narrow ? "max-w-xl" : d.layout === "wide" ? "max-w-5xl" : "max-w-[1240px]";

  const block = (b: Block) => {
    const inner = section(b);
    // In the editor a click on a section opens it; an empty one shows where it will go.
    return preview ? <div key={b.id} data-block={b.id} className="cursor-pointer rounded-xl outline-2 outline-offset-8 outline-transparent hover:outline-[var(--color-brand-200)]">{isCustom(b.kind) && isEmpty(b) ? ghost(b) : inner}</div> : <div key={b.id} className="contents">{inner}</div>;
  };

  function ghost(b: Block) {
    return (
      <div className="mt-10 rounded-2xl border-2 border-dashed border-line p-6 text-center text-muted" data-testid="ghost">
        <p className="font-semibold">{(t.builder.blocks as Record<string, string[]>)[b.kind][0]}</p>
        <p className="text-sm">{t.builder.ghost}</p>
      </div>
    );
  }

  function section(b: Block) {
    const items = (b.data.items ?? []).filter((i) => i.title.trim());
    const photo = photoOf(b.data.photo);
    const heading = b.title && <H>{b.title}</H>;
    const body = b.body && <p className="mt-3 whitespace-pre-line text-[17px] leading-relaxed text-ink/85">{b.body}</p>;
    switch (b.kind) {
      case "offers": return slots?.offers ? <div className="mt-10">{slots.offers}</div> : null;
      case "about": return p.about || p.notes.length ? (
        <section className="mt-10">
          <H>{b.title || fill(t.brand.about, { name: p.name })}</H>
          {p.notes.map((n) => <p key={n.text} className="mt-2 text-sm text-muted" data-testid={n.auto ? "auto-note" : "lang-note"}>{n.text}</p>)}
          <p className="mt-3 whitespace-pre-line text-[17px] leading-relaxed text-ink/85" lang={p.aboutLang}>{p.about}</p>
        </section>
      ) : null;
      case "photos": return p.photos.length ? (
        <section className="mt-10" aria-labelledby="photos-title">
          <H id="photos-title">{b.title || t.page.photos}</H>
          <Gallery name={p.name} photos={p.photos} view={d.photos} />
        </section>
      ) : null;
      case "catalog": return p.items.length ? <Catalog brandId={p.id} brand={p.name} orders={p.orders} verified={p.verified} items={p.items} view={d.catalog} title={b.title} /> : null;
      case "booking": return p.booking && p.booking.services.length ? (
        <section id="book" className="card mt-10 scroll-mt-24 p-5 @3xl:p-8" data-testid="booking">
          <H>{b.title || t.booking.heading}</H>
          {p.booking.note && <p className="mt-2 whitespace-pre-line text-ink/85">{p.booking.note}</p>}
          <BookingForm brandId={p.id} booking={p.booking} verified={p.verified} preview={preview} />
        </section>
      ) : null;
      case "reviews": return slots?.reviews ? <div className="mt-10">{slots.reviews}</div> : null;
      case "contact": return contactBox(b.title);
      case "text": return (
        <section className={`mt-10 ${photo ? "grid items-center gap-6 @3xl:grid-cols-2" : ""}`}>
          <div>{heading}{body}</div>
          {photo && <Pic src={photo} className="aspect-[4/3] w-full rounded-2xl" />}
        </section>
      );
      case "cards": case "team": return (
        <section className="mt-10">{heading}{body}
          <ul className="mt-5 grid gap-4 @lg:grid-cols-2 @3xl:grid-cols-3">
            {items.map((i, k) => <li key={k} className="card overflow-hidden"><ItemCard i={{ ...i, url: photoOf(i.photo) }} person={b.kind === "team"} /></li>)}
          </ul>
        </section>
      );
      case "steps": return (
        <section className="mt-10">{heading}{body}
          <ol className="mt-5 space-y-4">
            {items.map((i, k) => (
              <li key={k} className="flex gap-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[var(--accent)] font-bold text-[var(--on-accent)]">{k + 1}</span>
                <div className="min-w-0 pt-1.5"><h3 className="text-lg font-semibold">{i.title}</h3>{i.text && <p className="mt-1 whitespace-pre-line text-ink/80">{i.text}</p>}</div>
              </li>
            ))}
          </ol>
        </section>
      );
      case "faq": return (
        <section className="mt-10">{heading}{body}
          <div className="mt-4 divide-y divide-line border-y border-line">
            {items.map((i, k) => (
              <details key={k} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-semibold [&::-webkit-details-marker]:hidden">{i.title}<span aria-hidden="true" className="text-2xl leading-none text-brand-600 transition group-open:rotate-45">+</span></summary>
                <p className="mt-2 whitespace-pre-line text-ink/80">{i.text}</p>
              </details>
            ))}
          </div>
        </section>
      );
      case "numbers": return (
        <section className="mt-10">{heading}{body}
          <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-6 @3xl:grid-cols-4">
            {items.map((i, k) => <div key={k} className="flex flex-col-reverse justify-end"><dt className="text-muted">{i.text}</dt><dd className="font-display text-4xl font-extrabold text-brand-600">{i.title}</dd></div>)}
          </dl>
        </section>
      );
      case "banner": return (
        <section className="relative mt-10 overflow-hidden rounded-[var(--r-card)] bg-[var(--accent)] text-[var(--on-accent)]">
          {photo && <><Pic src={photo} className="absolute inset-0 h-full w-full" /><div className="absolute inset-0 bg-black/60" /></>}
          <div className={`relative flex flex-wrap items-center justify-between gap-5 p-6 @3xl:p-10 ${photo ? "text-white" : ""}`}>
            <div className="min-w-0 flex-1 basis-72">
              <h2 className="font-display text-3xl font-extrabold leading-tight @3xl:text-4xl">{b.title}</h2>
              {b.body && <p className="mt-2 whitespace-pre-line text-[17px] opacity-90">{b.body}</p>}
            </div>
            {b.data.url && b.data.label && <a href={b.data.url} target="_blank" rel="noopener noreferrer nofollow" className="btn bg-white text-[#0b1220] hover:bg-white/90">{b.data.label}</a>}
          </div>
        </section>
      );
      case "video": { const id = youtubeId(b.data.url); return id ? <section className="mt-10">{heading}{body}<Video id={id} title={b.title || p.name} poster={p.cover} /></section> : null; }
      case "event": return b.data.at ? (
        <section className="card mt-10 grid items-center gap-6 p-6 @3xl:grid-cols-[1fr_auto]">
          <div>
            {heading}
            <p className="mt-2 text-lg font-semibold">{eventTime(b.data.at)}</p>
            {b.data.place && <p className="text-muted">{b.data.place}</p>}
            {body}
          </div>
          <Countdown at={b.data.at} />
        </section>
      ) : null;
      case "form": return p.unclaimed || (plainForm(b) && p.booking && on.some((x) => x.kind === "booking")) ? null : (
        <section id="request" className="card mt-10 scroll-mt-24 p-5 @3xl:p-8">
          <H>{b.title || t.builder.request.title}</H>{body}
          <RequestForm brandId={p.id} name={p.name} verified={p.verified} title={b.title || t.builder.request.title} label={b.data.label ?? ""}
            options={items.length ? items.map((i) => i.title) : p.items.filter((i) => i.kind === "service").map((i) => i.name).slice(0, 30)} />
        </section>
      );
    }
  }

  function contactBox(title?: string) {
    const wide = d.layout === "wide";
    return (
      <section id="contact" className={side ? "" : "mt-10 scroll-mt-24"}>
        {wide && <H>{title || t.builder.contactTitle}</H>}
        <div className={wide ? "mt-5 grid items-start gap-4 @3xl:grid-cols-2" : "space-y-4"}>
          <div className="card p-5">
            {!narrow && <PageButtons brandId={p.id} buttons={buttons} card={card} variant="card" />}
            <dl className="mt-5 space-y-3 text-[15px] first:mt-0">
              {p.website && <div><dt className="text-muted">{t.brand.website}</dt><dd className="truncate">{p.website.replace(/^https?:\/\//, "").replace(/\/$/, "")}</dd></div>}
              {p.email && !p.unclaimed && <div><dt className="text-muted">{t.brand.email}</dt><dd className="break-all">{p.email}</dd></div>}
              {p.phone && <div><dt className="text-muted">{t.brand.phone}</dt><dd>{p.phone}</dd></div>}
              {p.address && <div><dt className="text-muted">{t.brand.address}</dt><dd>{p.address}</dd></div>}
            </dl>
            {p.place && <Link href={p.mapHref} className="btn btn-ghost mt-4 !min-h-10" data-testid="on-map">{t.map.onMap}</Link>}
            <Socials p={p} className="mt-5" />
          </div>
          {p.hours && (
            <div className="card p-5">
              <h3 className="font-display text-lg font-bold">{t.page.hours}</h3>
              <p className="mt-2 whitespace-pre-line text-[15px]" data-testid="hours">{p.hours}</p>
            </div>
          )}
        </div>
      </section>
    );
  }

  return (
    <div style={{ ...themeVars(d, p.color), ...background(d) } as React.CSSProperties} className="font-sans text-ink" data-testid="brand-page" data-type={d.type}>
      <div className="@container">
        {d.notice.on && d.notice.text && (
          <div className="flex flex-wrap items-center justify-center gap-x-4 gap-y-1 bg-[var(--accent)] px-4 py-2.5 text-center text-[15px] font-semibold text-[var(--on-accent)]" data-testid="notice">
            <span>{d.notice.text}</span>
            {d.notice.url && <a href={d.notice.url} target="_blank" rel="noopener noreferrer nofollow" className="underline underline-offset-4">{d.notice.label || t.builder.noticeMore}</a>}
          </div>
        )}
        {heroArea()}
        <div className={`mx-auto w-full ${width} px-4 pb-12 @3xl:px-8`}>
          {side ? (
            <div className="grid gap-x-10 @3xl:grid-cols-[minmax(0,1fr)_320px]">
              <div className="min-w-0">{main.map(block)}</div>
              <aside className="mt-10" data-block="contact">{contactBox()}</aside>
            </div>
          ) : main.map(block)}
          <div className="mt-12 border-t border-line pt-5">
            {p.sample && <p className="mb-3 text-sm text-muted">{t.brand.sample}</p>}
            {p.onWall && <p className="mb-3 text-sm text-muted">{t.builder.onWall} <Link href={p.wallHref} className="font-semibold text-brand-600 hover:underline">{t.brand.seeWall}</Link></p>}
            <ReportBrand brandId={p.id} />
          </div>
        </div>
        {bar.length > 0 && (
          <div className="surface sticky bottom-0 z-10 border-t border-line p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] @3xl:hidden" data-testid="phone-bar">
            <PageButtons brandId={p.id} buttons={bar} card={card} variant="bar" />
          </div>
        )}
      </div>
      {!preview && !p.unclaimed && <ContactDialog brandId={p.id} name={p.name} verified={p.verified} />}
      {!preview && slots?.assistant}
    </div>
  );

  function meta(className: string) {
    return (
      <p className={`mt-1 text-[15px] ${className}`}>
        <Link href={p.categoryHref} className="underline-offset-2 hover:underline" data-testid="type-link">{p.category}</Link>
        {p.city ? <> · <Link href={p.cityHref} className="underline-offset-2 hover:underline" data-testid="city-link">{p.city}</Link></> : null}
        {p.country ? `${p.city ? ", " : " · "}${p.country}` : ""}
        {p.verified ? ` · ${t.brand.verified}` : ""}
      </p>
    );
  }

  function rating() {
    return p.rating.count > 0 ? (
      <a href="#reviews" className="mt-2 inline-flex items-center gap-2 rounded-full bg-white/95 px-3 py-1 text-sm font-semibold text-[#0b1220]">
        <Stars value={p.rating.avg} label={fill(t.growth.ratingLabel, { avg: p.rating.avg, n: p.rating.count })} /> {p.rating.avg} · {fill(t.growth.reviewsN, { n: p.rating.count })}
      </a>
    ) : null;
  }

  function nameLine(size: string) {
    return (
      <span className={`font-display font-extrabold leading-[1.05] ${size}`}>
        <h1 className="inline break-words">{p.name}</h1>
        {p.verified ? <span className="ml-2 inline-block rounded-full bg-white p-1 align-middle leading-none"><Verified size={22} label={t.brand.verified} /></span> : null}
      </span>
    );
  }

  function heroArea() {
    const logo = (cls: string) => <Pic src={p.logo} fit="contain" className={`shrink-0 rounded-2xl bg-white shadow-xl ring-4 ring-white ${cls}`} />;
    const share = (tone: "dark" | "light") => p.live && <div className="mt-4"><SaveShare slug={p.slug} name={p.name} onWall={p.onWall} follow={p.follow} following={p.following} tone={tone} /></div>;
    const lead = narrow ? buttons : buttons.slice(0, 2);
    const actions = (dark: boolean, center = false) => lead.length > 0 && (
      <div className={`mt-5 ${center && !narrow ? "flex justify-center" : ""}`}><PageButtons brandId={p.id} buttons={lead} card={card} variant={narrow ? "stack" : "hero"} onDark={dark && !narrow} /></div>
    );

    if (d.hero === "center") return (
      <header>
        {p.cover && <Pic src={p.cover} className="aspect-[3/1] max-h-80 w-full" />}
        <div className={`mx-auto ${narrow ? "max-w-xl" : "max-w-3xl"} px-4 text-center ${p.cover ? "-mt-14" : "pt-12"}`}>
          {logo("relative mx-auto h-28 w-28")}
          <div className="mt-4">{nameLine("text-[clamp(30px,6cqw,48px)]")}</div>
          {p.tagline && <p className="mx-auto mt-2 max-w-xl text-lg text-ink/85">{p.tagline}</p>}
          {meta("text-muted")}{rating()}
          {actions(false, true)}
          <div className="flex justify-center">{share("light")}</div>
          {slots?.edit && <div className="mt-4">{slots.edit}</div>}
          {!contact && <Socials p={p} className="mt-5 justify-center" />}
        </div>
      </header>
    );

    if (d.hero === "split") return (
      <header className={`mx-auto grid ${heroWidth} items-center gap-8 px-4 pt-8 @3xl:grid-cols-2 @3xl:px-8 @3xl:pt-14`}>
        <div className="min-w-0">
          {logo("h-20 w-20")}
          <div className="mt-5">{nameLine("text-[clamp(34px,5cqw,60px)]")}</div>
          {p.tagline && <p className="mt-3 text-xl text-ink/85">{p.tagline}</p>}
          {meta("text-muted")}{rating()}
          {actions(false)}
          {share("light")}
          {slots?.edit && <div className="mt-4">{slots.edit}</div>}
          {!contact && <Socials p={p} className="mt-5" />}
        </div>
        {p.cover ?? p.photos[0]?.url
          ? <Pic src={p.cover ?? p.photos[0].url} className="aspect-[4/3] w-full rounded-[var(--r-card)]" />
          : <div className="grid aspect-[4/3] w-full place-items-center rounded-[var(--r-card)] bg-[var(--accent)]"><Pic src={p.logo} fit="contain" className="h-1/2 w-1/2 rounded-2xl bg-white p-3" /></div>}
      </header>
    );

    const poster = d.hero === "poster";
    return (
      <header style={{ background: p.color }} className="relative overflow-hidden">
        {p.cover && <Pic src={p.cover} className="absolute inset-0 h-full w-full" />}
        <div className={`absolute inset-0 bg-gradient-to-b ${p.cover ? "from-black/20 via-black/30 to-black/75" : "from-black/15 to-black/50"}`} />
        <div className={`relative mx-auto flex ${heroWidth} flex-wrap items-end gap-6 px-4 pb-8 text-white @3xl:px-8 ${poster ? "min-h-[520px] pt-24 @3xl:min-h-[640px] @3xl:pb-14" : p.cover ? "pt-40 @3xl:pt-56" : "pt-14"}`}>
          {!poster && logo("h-28 w-28 @3xl:h-36 @3xl:w-36")}
          <div className={`min-w-0 flex-1 ${poster ? "basis-full" : "basis-72"}`}>
            {poster && logo("mb-6 h-20 w-20")}
            <div>{nameLine(poster ? "text-[clamp(44px,9cqw,104px)]" : "text-[clamp(32px,5cqw,52px)]")}</div>
            {p.tagline && <p className={`mt-2 text-white/90 ${poster ? "max-w-2xl text-xl @3xl:text-2xl" : "text-lg"}`}>{p.tagline}</p>}
            {rating()}{meta("text-white/80")}
            {actions(true)}
            {share("dark")}
            {!contact && <Socials p={p} className="mt-5" />}
          </div>
          {slots?.edit}
        </div>
      </header>
    );
  }
}

const H = ({ id, children }: { id?: string; children: React.ReactNode }) => <h2 id={id} className="font-display text-2xl font-bold @3xl:text-3xl">{children}</h2>;

function Pic({ src, className, fit = "cover" }: { src: string; className: string; fit?: "cover" | "contain" }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} alt="" className={`${fit === "cover" ? "object-cover" : "object-contain"} ${className}`} />;
}

function Socials({ p, className }: { p: PageData; className: string }) {
  if (!p.socials.length) return null;
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {p.socials.map(([k, url]) => (
        <a key={k} href={url} target="_blank" rel="noopener noreferrer nofollow" className="rounded-full border border-current/30 px-3 py-1.5 text-sm font-medium hover:underline">{SOCIAL[k] ?? k}</a>
      ))}
    </div>
  );
}

function ItemCard({ i, person }: { i: BlockItem & { url?: string | null }; person: boolean }) {
  return (
    <>
      {i.url && <Pic src={i.url} className={person ? "aspect-square w-full" : "aspect-[4/3] w-full"} />}
      <div className="p-5"><h3 className="font-display text-lg font-bold">{i.title}</h3>{i.text && <p className="mt-1 whitespace-pre-line text-ink/80">{i.text}</p>}</div>
    </>
  );
}
