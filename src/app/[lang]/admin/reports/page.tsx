import Link from "next/link";
import { BarChart } from "@/components/BarChart";
import { PeriodTiles, ViewTabs } from "@/components/Visits";
import { money } from "@/lib/config";
import { buckets, fillBuckets, siteDays, SITE_KEYS, topBrands, totals, viewOf } from "@/lib/reports";
import { getConsole } from "@/i18n/console";
import { langOf } from "@/i18n/server";
import { href, INTL, num } from "@/i18n/config";
import { adminPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/reports">) {
  const { lang } = await langOf(props.params);
  return { title: getConsole(lang).reports, robots: { index: false } };
}

export default async function Reports(props: PageProps<"/[lang]/admin/reports">) {
  const { lang } = await adminPage(props.params);
  const c = getConsole(lang), view = viewOf((await props.searchParams).view);
  const m = (cents: number) => money(cents, INTL[lang]), n = (x: number) => num(x, lang);
  const days = siteDays(), list = buckets(view, lang);
  const cols = SITE_KEYS.map((k) => fillBuckets(days[k], list));
  const top = topBrands(30);
  const chart = (k: (typeof SITE_KEYS)[number], title: string) => (
    <section className="min-w-0">
      <h2 className="mb-4 font-display text-xl font-bold">{title}</h2>
      <BarChart title={title} lang={lang} value={k === "income" ? m : undefined} table={{ show: c.table, period: c.period, amount: c.rows[k] }}
        bars={list.map((b, i) => ({ ...b, n: cols[SITE_KEYS.indexOf(k)][i] }))} />
    </section>
  );
  return (
    <div className="wrap py-10">
      <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{c.reports}</h1>
      <p className="mt-1 max-w-3xl text-muted">{c.reportsLead}</p>
      <section className="mt-6 space-y-3"><h2 className="font-display text-xl font-bold">{c.rows.visits}</h2><PeriodTiles lang={lang} n={totals(days.visits)} testid="site-visits" /></section>
      <div className="mt-10 flex flex-wrap items-center justify-between gap-3">
        <ViewTabs lang={lang} view={view} to={(v) => href(lang, `/admin/reports?view=${v}`)} />
        <a href={`/api/admin/reports?view=${view}`} download className="btn btn-ghost">{c.download}</a>
      </div>
      <div className="mt-6 grid gap-10 lg:grid-cols-2">{chart("visits", c.visitsChart)}{chart("income", c.incomeChart)}{chart("owners", c.ownersChart)}
        <section className="min-w-0">
          <h2 className="font-display text-xl font-bold">{c.topTitle}</h2>
          {top.length === 0 && <p className="mt-3 text-muted">{c.noTop}</p>}
          <ol className="mt-2 divide-y divide-line">
            {top.map((b, i) => (
              <li key={b.id} className="flex items-center gap-3 py-2"><span className="w-6 text-sm text-muted tabular-nums">{i + 1}</span>
                <Link href={href(lang, `/dashboard/brand/${b.id}/stats`)} className="min-w-0 flex-1 truncate font-medium hover:underline">{b.name}</Link><span className="tabular-nums">{n(b.n)}</span></li>
            ))}
          </ol>
        </section>
      </div>
      <div className="mt-10 overflow-x-auto">
        <table className="w-full min-w-[760px] text-left text-[15px]" data-testid="report-table">
          <thead className="text-sm text-muted"><tr><th className="py-2 font-medium">{c.period}</th>{SITE_KEYS.map((k) => <th key={k} className="px-3 py-2 text-right font-medium">{c.rows[k]}</th>)}</tr></thead>
          <tbody>
            {list.map((b, i) => <tr key={b.from} className="border-t border-line"><td className="py-2">{b.label}</td>{SITE_KEYS.map((k, j) => <td key={k} className="px-3 py-2 text-right tabular-nums">{k === "income" ? m(cols[j][i]) : n(cols[j][i])}</td>)}</tr>).reverse()}
          </tbody>
        </table>
      </div>
    </div>
  );
}
