import Link from "next/link";
import { db } from "@/lib/db";
import { CouponNumbers } from "@/components/CouponNumbers";
import { couponTotals, currencyOf } from "@/lib/coupons";
import { FollowerNumbers } from "@/components/FollowerNumbers";
import { followerCount, newFollowers } from "@/lib/followers";
import { BrandTabs } from "@/components/BrandTabs";
import { BarChart } from "@/components/BarChart";
import { PeriodTiles, ViewTabs } from "@/components/Visits";
import { siteDay } from "@/lib/day";
import { buckets, eventDays, fillBuckets, totals as periodTotals, viewOf } from "@/lib/reports";
import { getConsole } from "@/i18n/console";
import { langOf } from "@/i18n/server";
import { fill, href, num } from "@/i18n/config";
import { brandPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/brand/[id]/stats">) {
  const { t } = await langOf(props.params);
  return { title: t.owner.stats, robots: { index: false } };
}

const TYPES = ["impression", "wall_click", "profile_view", "website_click", "contact_click"] as const;
const iso = (msAgo: number) => siteDay(Math.round(msAgo / 864e5));

function totals(brandId: number, from: string, to: string) {
  const rows = db().prepare("SELECT type, SUM(count) n FROM analytics_events WHERE brand_id = ? AND day >= ? AND day <= ? GROUP BY type").all(brandId, from, to) as { type: string; n: number }[];
  return Object.fromEntries(TYPES.map((k) => [k, rows.find((r) => r.type === k)?.n ?? 0])) as Record<(typeof TYPES)[number], number>;
}

export default async function Stats(props: PageProps<"/[lang]/dashboard/brand/[id]/stats">) {
  const { lang, t, brand } = await brandPage(props.params, "/stats");
  const o = t.owner;
  const sp = await props.searchParams;
  const days = [7, 30, 90].includes(Number(sp.days)) ? Number(sp.days) : 30;
  const c = getConsole(lang), view = viewOf(sp.view);
  const visits = eventDays(brand.id, ["profile_view"]), list = buckets(view, lang), bars = fillBuckets(visits, list);
  const now = totals(brand.id, iso((days - 1) * 864e5), iso(0));
  const prev = totals(brand.id, iso((2 * days - 1) * 864e5), iso(days * 864e5));
  const daily = db().prepare("SELECT day, type, count FROM analytics_events WHERE brand_id = ? AND day >= ? AND type = 'impression'").all(brand.id, iso((days - 1) * 864e5)) as { day: string; type: string; count: number }[];
  const series = Array.from({ length: days }, (_, i) => {
    const day = iso((days - 1 - i) * 864e5);
    return { day, imp: daily.find((r) => r.day === day && r.type === "impression")?.count ?? 0 };
  });
  const coupons = couponTotals(brand.id, days);
  const followers = followerCount(brand.id);
  const max = Math.max(1, ...series.map((s) => s.imp));
  const enquiries = (db().prepare("SELECT COUNT(*) n FROM enquiries WHERE brand_id = ? AND created_at >= ?").get(brand.id, iso((days - 1) * 864e5)) as { n: number }).n;
  const steps = TYPES.map((k, i) => ({ k, label: o.funnelSteps[i], n: now[k] }));
  const change = (k: (typeof TYPES)[number]) => (prev[k] ? Math.round(((now[k] - prev[k]) / prev[k]) * 100) : null);

  return (
    <>
      <BrandTabs lang={lang} t={t} id={brand.id} active="stats" />
      <div className="mx-auto max-w-5xl px-4 py-8">
        <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{fill(o.statsTitle, { name: brand.name })}</h1>
        <section className="mt-6" aria-labelledby="visits-title">
          <h2 id="visits-title" className="font-display text-2xl font-bold">{c.visitsTitle}</h2>
          <p className="mt-1 max-w-3xl text-[15px] text-muted">{c.visitsLead}</p>
          <div className="mt-4"><PeriodTiles lang={lang} n={periodTotals(visits)} testid="visits" /></div>
          <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
            <h3 className="font-semibold">{c.chart[view]}</h3>
            <ViewTabs lang={lang} view={view} to={(v) => href(lang, `/dashboard/brand/${brand.id}/stats?view=${v}&days=${days}`)} />
          </div>
          <div className="mt-4">{bars.some(Boolean) ? <BarChart title={c.chart[view]} bars={list.map((b, i) => ({ ...b, n: bars[i] }))} lang={lang} table={{ show: c.table, period: c.period, amount: c.pageVisits }} /> : <p className="rounded-xl bg-paper p-5 text-muted">{c.noVisits}</p>}</div>
          {view !== "day" && <p className="mt-2 text-sm text-muted">{c.running}</p>}
        </section>

        <div id="funnel" className="mt-12 flex flex-wrap items-end justify-between gap-4">
          <h2 className="font-display text-2xl font-bold">{o.funnel}</h2>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={o.range}>
            {[7, 30, 90].map((d) => (
              <Link key={d} href={href(lang, `/dashboard/brand/${brand.id}/stats?days=${d}&view=${view}#funnel`)} aria-current={d === days ? "true" : undefined}
                className={`whitespace-nowrap rounded-full border px-3 py-1.5 text-sm font-medium ${d === days ? "border-brand-600 bg-brand-600 text-white" : "border-line hover:bg-paper"}`}>{fill(o.days, { n: d })}</Link>
            ))}
            <a href={`/api/brands/${brand.id}/stats?days=${days}`} className="btn btn-ghost !min-h-9 text-sm">{o.download}</a>
          </div>
        </div>

        <dl className="mt-4 grid grid-cols-2 gap-4 md:grid-cols-5">
          {steps.map((s) => {
            const c = change(s.k);
            return (
              <div key={s.k} className="card p-4">
                <dt className="text-sm text-muted">{s.label}</dt>
                <dd className="font-display text-3xl font-bold">{num(s.n, lang)}</dd>
                <dd className={`text-xs ${c === null ? "text-muted" : c >= 0 ? "text-emerald-700" : "text-red-700"}`}>
                  {c === null ? "—" : fill(o.change, { p: (c > 0 ? "+" : "") + c, n: days })}
                </dd>
              </div>
            );
          })}
        </dl>

        {(coupons.taken > 0 || coupons.used > 0) && (
          <section className="mt-6" aria-labelledby="stats-coupons" data-testid="stats-coupons">
            <h2 id="stats-coupons" className="mb-3 font-display text-xl font-bold">{t.coupons.results}</h2>
            <CouponNumbers n={coupons} currency={currencyOf(brand)} lang={lang} t={t} />
          </section>
        )}

        {followers > 0 && (
          <section className="mt-6" aria-labelledby="stats-followers" data-testid="stats-followers">
            <h2 id="stats-followers" className="mb-3 font-display text-xl font-bold">{t.follow.title}</h2>
            <FollowerNumbers total={followers} fresh={newFollowers(brand.id, days)} days={days} lang={lang} t={t} />
          </section>
        )}

        <section className="card mt-6 p-5">
          <ol className="space-y-2" aria-label={o.funnel}>
            {steps.map((s, i) => {
              // Against the largest step, not the first: a page opened from a QR code has more views than its logo has on the wall.
              const pct = (s.n / Math.max(1, ...steps.map((x) => x.n))) * 100;
              // Share of the step before. Visitors can also arrive from search or the directory,
              // so a later step can exceed an earlier one; a rate above 100% would mislead.
              const conv = i > 0 && steps[i - 1].n && s.n <= steps[i - 1].n ? ((s.n / steps[i - 1].n) * 100).toFixed(1) + "%" : "";
              return (
                <li key={s.k} className="grid grid-cols-[150px_minmax(0,1fr)_70px] items-center gap-3 text-[15px] sm:grid-cols-[200px_minmax(0,1fr)_90px]">
                  <span>{s.label}</span>
                  <span className="h-7 rounded-md bg-paper"><span className="block h-full rounded-md bg-brand-600" style={{ width: `${Math.max(pct, s.n ? 1 : 0)}%` }} /></span>
                  <span className="text-right tabular-nums">{num(s.n, lang)}<span className="block text-xs text-muted">{conv}</span></span>
                </li>
              );
            })}
          </ol>
        </section>

        <section className="card mt-6 p-5">
          <h2 className="font-display text-xl font-bold">{t.dashboard.chart.replace(/30/, String(days))}</h2>
          <div className="mt-4 flex h-40 items-end gap-[2px]" role="img" aria-label={t.dashboard.chart}>
            {series.map((s) => (
              <div key={s.day} title={fill(t.dashboard.dayTip, { d: s.day, n: num(s.imp, lang) })} className="flex-1 rounded-t bg-brand-500/80 hover:bg-brand-700" style={{ height: `${Math.max(2, (s.imp / max) * 100)}%` }} />
            ))}
          </div>
          <p className="mt-2 text-sm text-muted">{o.messages}: {num(enquiries, lang)}{brand.is_sample ? t.dashboard.sampleNums : ""}</p>
        </section>
      </div>
    </>
  );
}
