import { AdminNav } from "@/components/AdminNav";
import { revenueStats } from "@/lib/revenue";
import { money, RECOVERY_PERCENT } from "@/lib/config";
import { adminPage } from "../guard";
import { langOf } from "@/i18n/server";
import { fill, INTL, num } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/revenue">) {
  const { t } = await langOf(props.params);
  return { title: t.revenue.adminTitle, robots: { index: false } };
}

export default async function Revenue(props: PageProps<"/[lang]/admin/revenue">) {
  const { lang, t } = await adminPage(props.params);
  const r = t.revenue;
  const sp = await props.searchParams;
  const days = [7, 30, 90].includes(Number(sp.days)) ? Number(sp.days) : 30;
  const s = revenueStats(days);
  const m = (c: number) => money(c, INTL[lang]);
  const pct = (x: number) => `${Math.round(x * 1000) / 10}%`;
  const kinds = r.kinds as Record<string, string>;
  const max = Math.max(1, ...s.series.map((d) => d.cents));
  const tiles: [string, string, string?][] = [
    [r.today, m(s.totals.today.cents), fill(r.ordersN, { n: s.totals.today.n })],
    [r.week, m(s.totals.week.cents), fill(r.ordersN, { n: s.totals.week.n })],
    [fill(r.lastDays, { n: days }), m(s.totals.period.cents), fill(r.ordersN, { n: s.totals.period.n })],
    [r.allTime, m(s.totals.all.cents), fill(r.customersN, { n: s.customers })],
  ];
  const kpis: [string, string, string][] = [
    [r.avgOrder, m(s.avgOrder), r.avgOrderHint],
    [r.conversion, pct(s.conversion), fill(r.conversionHint, { n: num(s.started, lang) })],
    [r.boostRate, pct(s.boostRate), r.boostRateHint],
    [r.recovered, m(s.recovered.cents), fill(r.recoveredHint, { n: s.recovered.n, sent: s.recoverySent, percent: RECOVERY_PERCENT })],
    [r.repeat, num(s.repeat, lang), r.repeatHint],
    [r.refunded, m(s.totals.refunded.cents), fill(r.ordersN, { n: s.totals.refunded.n })],
  ];

  return (
    <div className="wrap py-10">
      <AdminNav lang={lang} t={t} active="revenue" />
      <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{r.adminTitle}</h1>
          <p className="mt-1 text-muted">{r.adminLead}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[7, 30, 90].map((n) => (
            <a key={n} href={`?days=${n}`} aria-current={n === days ? "page" : undefined}
              className={`rounded-full px-3 py-1.5 text-sm font-semibold ${n === days ? "bg-ink text-white" : "bg-paper"}`}>{fill(r.lastDays, { n })}</a>
          ))}
          <a href={`/api/admin/revenue?days=${days}`} className="btn btn-ghost" download>{r.download}</a>
        </div>
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="revenue-tiles">
        {tiles.map(([label, value, sub]) => (
          <div key={label} className="card p-5">
            <p className="text-sm text-muted">{label}</p>
            <p className="mt-1 font-display text-3xl font-extrabold tabular-nums">{value}</p>
            {sub && <p className="mt-1 text-sm text-muted">{sub}</p>}
          </div>
        ))}
      </div>

      <section className="card mt-6 p-5">
        <h2 className="font-display text-xl font-bold">{r.daily}</h2>
        <div className="mt-4 flex h-40 items-end gap-[2px]" role="img" aria-label={r.daily}>
          {s.series.map((d) => (
            <div key={d.day} className="group relative flex-1">
              <div className="w-full rounded-t bg-brand-500 group-hover:bg-brand-700" style={{ height: `${Math.max(d.cents ? 3 : 1, (d.cents / max) * 160)}px`, opacity: d.cents ? 1 : 0.25 }} />
              <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded bg-ink px-2 py-1 text-xs text-white group-hover:block">{d.day}: {m(d.cents)}</span>
            </div>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-xs text-muted"><span>{s.series[0]?.day}</span><span>{s.series.at(-1)?.day}</span></div>
      </section>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {kpis.map(([label, value, hint]) => (
          <div key={label} className="card p-5">
            <p className="text-sm text-muted">{label}</p>
            <p className="mt-1 font-display text-2xl font-bold tabular-nums">{value}</p>
            <p className="mt-1 text-sm text-muted">{hint}</p>
          </div>
        ))}
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <Table title={r.byKind} head={[r.product, r.orders, r.amount]} rows={s.byKind.map((k) => [kinds[k.kind] ?? k.kind, num(k.n, lang), m(k.cents)])} empty={r.noData} />
        <Table title={r.byProvider} head={[r.provider, r.orders, r.amount]} rows={s.byProvider.map((p) => [p.provider, num(p.n, lang), m(p.cents)])} empty={r.noData} />
        <Table title={r.top} head={[r.customer, r.orders, r.amount]} rows={s.top.map((c) => [c.name || c.email, num(c.n, lang), m(c.cents)])} empty={r.noData} />
      </div>
    </div>
  );
}

function Table({ title, head, rows, empty }: { title: string; head: string[]; rows: string[][]; empty: string }) {
  return (
    <section className="card overflow-x-auto p-5">
      <h2 className="font-display text-xl font-bold">{title}</h2>
      {rows.length === 0 ? <p className="mt-3 text-sm text-muted">{empty}</p> : (
        <table className="mt-3 w-full text-[15px]">
          <thead><tr className="text-left text-sm text-muted">{head.map((h, i) => <th key={h} className={`pb-2 font-medium ${i ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
          <tbody>{rows.map((row, i) => <tr key={i} className="border-t border-line">{row.map((c, j) => <td key={j} className={`py-2 ${j ? "text-right tabular-nums" : "max-w-[180px] truncate"}`}>{c}</td>)}</tr>)}</tbody>
        </table>
      )}
    </section>
  );
}
