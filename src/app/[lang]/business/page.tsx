import Link from "next/link";
import { db } from "@/lib/db";
import { setupRules } from "@/lib/setups";
import { inventoryStats } from "@/lib/inventory";
import { perWallVersion } from "@/lib/memo";
import { FEATURED_WEEK_CENTS, LAUNCH_BOOST_CENTS, PAGE_PLANS, SPONSOR_WEEK_CENTS, SPOTLIGHT_DAY_CENTS, money, priceStep } from "@/lib/config";
import { PAGE_TYPES } from "@/lib/design";
import { Sketch } from "@/components/page/Sketch";
import { aiOn } from "@/lib/translate";
import { getHelp } from "@/i18n/help";
import { langOf, alternates } from "@/i18n/server";
import { fill, href, INTL, num } from "@/i18n/config";

// Same for every visitor; the live numbers are refreshed at most once a minute.
export const revalidate = 60;

export async function generateMetadata(props: PageProps<"/[lang]/business">) {
  const { lang, t } = await langOf(props.params);
  return { title: t.biz.metaTitle, description: t.biz.metaDesc, alternates: alternates(lang, "/business") };
}

const ICONS = [
  "M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z",
  "M4 5h16v14H4zM8 9h8M8 13h5",
  "M4 6h16v10H8l-4 4z",
  "M5 19V10M12 19V5M19 19v-6",
  "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2z",
  "M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6zM9 12l2 2 4-4",
];

function reach() {
  const d = db();
  const views = (d.prepare("SELECT COALESCE(SUM(count),0) n FROM analytics_events WHERE type = 'impression' AND day >= date('now','-30 days')").get() as { n: number }).n;
  const messages = (d.prepare("SELECT COUNT(*) n FROM enquiries").get() as { n: number }).n;
  const brands = (d.prepare("SELECT COUNT(*) n FROM brands WHERE status = 'live' AND listing != 1").get() as { n: number }).n;
  const starters = (d.prepare("SELECT COUNT(*) n FROM brands WHERE status = 'live' AND listing = 1").get() as { n: number }).n;
  return { views, messages, brands, starters };
}

export default async function Business(props: PageProps<"/[lang]/business">) {
  const { lang, t } = await langOf(props.params);
  const b = t.biz;
  const setup = setupRules();
  const m = (c: number) => money(c, INTL[lang]);
  const s = inventoryStats();
  const step = priceStep(s.sold);
  const r = perWallVersion("bizReach", reach, new Date().toISOString().slice(0, 13));
  const prices: Record<string, string> = {
    launch: m(LAUNCH_BOOST_CENTS), featured: m(FEATURED_WEEK_CENTS), spotlight: m(SPOTLIGHT_DAY_CENTS), sponsor: m(SPONSOR_WEEK_CENTS), centre: "",
  };
  // Only numbers worth showing: a fresh launch with no messages yet hides that figure.
  const stats = ([[r.brands, b.statBrands], [r.views, b.statViews], [r.messages, b.statMessages]] as [number, string][]).filter(([n]) => n > 0);

  return (
    <>
      <section className="relative overflow-hidden bg-brand-900 text-white">
        <div aria-hidden="true" className="pointer-events-none absolute -right-24 -top-24 grid grid-cols-8 gap-2 opacity-20 sm:-right-10">
          {Array.from({ length: 64 }, (_, i) => (
            <span key={i} className="h-10 w-10 rounded-md sm:h-14 sm:w-14" style={{ background: ["#ffc83d", "#2f5bea", "#ffffff", "#7aa2ff"][(i * 7) % 4], opacity: ((i * 13) % 10) / 10 + 0.1 }} />
          ))}
        </div>
        <div className="wrap relative py-16 sm:py-24">
          <p className="text-sm font-semibold uppercase tracking-wider text-sun">{b.eyebrow}</p>
          <h1 className="mt-3 max-w-3xl font-display text-[clamp(36px,6vw,64px)] font-extrabold leading-[1.02]">{b.title}</h1>
          <p className="mt-5 max-w-2xl text-lg text-white/80 sm:text-xl">{fill(b.lead, { price: m(step.unitCents) })}</p>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href={href(lang, "/advertise")} className="btn btn-sun text-lg">{b.ctaPrimary}</Link>
            <Link href={href(lang, "/#pricing")} className="btn bg-white/10 text-lg text-white hover:bg-white/20">{b.ctaSecondary}</Link>
          </div>
          <dl className="mt-12 grid max-w-2xl grid-cols-3 gap-4 border-t border-white/15 pt-6 empty:hidden">
            {stats.map(([n, label]) => (
              <div key={label}>
                <dd className="font-display text-[clamp(24px,4vw,36px)] font-extrabold tabular-nums">{num(n, lang)}</dd>
                <dt className="text-sm text-white/70">{label}</dt>
              </div>
            ))}
          </dl>
        </div>
      </section>

      <section className="wrap py-16">
        <h2 className="font-display text-[clamp(28px,4vw,40px)] font-extrabold leading-tight">{b.getTitle}</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {b.get.map(([title, text], i) => (
            <div key={title} className="card p-6">
              <span className="grid h-11 w-11 place-items-center rounded-xl bg-brand-50 text-brand-700">
                <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true"><path d={ICONS[i]} /></svg>
              </span>
              <h3 className="mt-4 font-display text-xl font-bold">{title}</h3>
              <p className="mt-2 text-[16px] text-muted">{text}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="wrap pb-16" data-testid="page-plans">
        <h2 className="font-display text-[clamp(28px,4vw,40px)] font-extrabold leading-tight">{t.builder.biz.title}</h2>
        <p className="mt-2 max-w-3xl text-lg text-muted">{t.builder.biz.lead}</p>
        <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-9">
          {PAGE_TYPES.map((x) => <li key={x} className="text-center text-[15px] font-semibold leading-tight"><Sketch type={x} /><span className="mt-2 block">{t.builder.types[x][0]}</span></li>)}
        </ul>
        <div className="mt-8 grid gap-4 lg:grid-cols-3">
          {(["free", "plus", "pro"] as const).map((k) => (
            <div key={k} className={`rounded-2xl p-6 ${k === "pro" ? "bg-ink text-white" : k === "plus" ? "ring-2 ring-sun" : "ring-1 ring-line"}`}>
              <h3 className="font-display text-xl font-bold">{k === "free" ? t.builder.freeName : k === "plus" ? "Page Plus" : "Page Pro"}</h3>
              <p className="mt-1 font-display text-2xl font-extrabold">{k === "free" ? m(0) : fill(t.builder.biz.from, { price: m(PAGE_PLANS[k].month), year: m(PAGE_PLANS[k].year) })}</p>
              <p className={k === "pro" ? "text-white/75" : "text-muted"}>{t.builder.planFor[k]}</p>
              <ul className="mt-4 space-y-1.5 text-[16px]">{[...t.builder.planPoints[k], ...(k === "pro" && aiOn() ? [t.assistant.planPoint] : [])].map((x) => <li key={x} className="flex gap-2"><span aria-hidden="true">✓</span>{x}</li>)}</ul>
            </div>
          ))}
        </div>
        <Link href={href(lang, "/dashboard")} className="btn btn-primary mt-6">{t.builder.biz.cta}</Link>
        <div className="card mt-8 flex flex-wrap items-center gap-x-8 gap-y-4 bg-brand-50 p-6" data-testid="setup-biz">
          <div className="min-w-0 flex-1 basis-80">
            <h3 className="font-display text-2xl font-bold">{t.setup.offerTitle}</h3>
            <p className="mt-1 text-muted">{setup.cents ? fill(t.setup.bizText, { price: m(setup.cents) }) : t.setup.bizFree}</p>
          </div>
          <Link href={href(lang, "/dashboard")} className="btn btn-ghost">{t.setup.offerBtn}</Link>
        </div>
      </section>

      <section className="bg-paper py-16">
        <div className="wrap">
          <h2 className="font-display text-[clamp(28px,4vw,40px)] font-extrabold leading-tight">{b.growTitle}</h2>
          <p className="mt-2 text-lg text-muted">{b.growLead}</p>
          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {b.boosts.map(([id, title, price, text]) => (
              <div key={id} className={`flex flex-col rounded-2xl bg-white p-5 ring-1 ${id === "launch" ? "ring-2 ring-sun" : "ring-line"}`} data-testid={`boost-${id}`}>
                <h3 className="font-display text-lg font-bold">{title}</h3>
                <p className="mt-1 font-display text-2xl font-extrabold text-brand-700">{fill(price, { price: prices[id] })}</p>
                <p className="mt-2 flex-1 text-[15px] text-muted">{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {r.starters > 0 && (
        <section className="wrap pt-16" data-testid="find-yours">
          <div className="card flex flex-wrap items-center gap-x-8 gap-y-4 p-6">
            <div className="min-w-0 flex-1 basis-80">
              <h2 className="font-display text-2xl font-bold">{t.listings.bizTitle}</h2>
              <p className="mt-1 text-muted">{t.listings.bizText}</p>
            </div>
            <Link href={href(lang, "/brands")} className="btn btn-ghost">{t.listings.bizBtn}</Link>
          </div>
        </section>
      )}

      <section className="wrap grid gap-12 py-16 lg:grid-cols-2">
        <div>
          <h2 className="font-display text-[clamp(28px,4vw,40px)] font-extrabold leading-tight">{b.stepsTitle}</h2>
          <ol className="mt-6 space-y-4">
            {t.home.businessSteps.map((x, i) => (
              <li key={x} className="flex gap-4">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 font-bold text-white">{i + 1}</span>
                <p className="pt-1 text-[17px]">{x}</p>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <h2 className="font-display text-[clamp(28px,4vw,40px)] font-extrabold leading-tight">{b.faqTitle}</h2>
          <div className="mt-6 divide-y divide-line border-y border-line">
            {b.faq.map(([q, a]) => (
              <details key={q} className="group py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[17px] font-semibold [&::-webkit-details-marker]:hidden">
                  {q}
                  <span aria-hidden="true" className="text-2xl leading-none text-brand-600 transition group-open:rotate-45">+</span>
                </summary>
                <p className="mt-2 text-[16px] text-muted">{a}</p>
              </details>
            ))}
          </div>
          <Link href={href(lang, "/help")} className="mt-5 inline-block font-semibold text-brand-600 hover:underline">{getHelp(lang).allQuestions}</Link>
        </div>
      </section>

      <section className="bg-sun">
        <div className="wrap flex flex-wrap items-center justify-between gap-6 py-12">
          <div>
            <h2 className="font-display text-[clamp(24px,3.5vw,36px)] font-extrabold leading-tight">{fill(b.finalTitle, { n: num(s.available, lang) })}</h2>
            <p className="mt-1 text-ink/80">{fill(b.finalText, { price: m(step.unitCents) })}</p>
          </div>
          <Link href={href(lang, "/advertise")} className="btn bg-ink text-lg text-white hover:bg-ink/90">{b.ctaPrimary}</Link>
        </div>
      </section>
    </>
  );
}
