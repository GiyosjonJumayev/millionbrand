import Link from "next/link";
import { BarChart } from "@/components/BarChart";
import { RefundsDue } from "@/components/RefundsDue";
import { db } from "@/lib/db";
import { inventoryStats } from "@/lib/inventory";
import { LISTINGS_EMAIL } from "@/lib/listings";
import { money } from "@/lib/config";
import { waitingForAdmin } from "@/lib/notices";
import { buckets, fillBuckets, siteDays, SITE_KEYS, totals, VIEWS } from "@/lib/reports";
import { getConsole } from "@/i18n/console";
import { langOf } from "@/i18n/server";
import { ago, fill, href, INTL, num } from "@/i18n/config";
import { adminPage } from "./guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin">) {
  const { lang } = await langOf(props.params);
  return { title: getConsole(lang).overview, robots: { index: false } };
}

const WHERE: Record<string, string> = { setups: "/setups", transfers: "/transfers", addresses: "/addresses", claims: "/listings", refunds: "/payments" };

// The admin's start page: what waits for a decision, and how the site is doing.
export default async function Overview(props: PageProps<"/[lang]/admin">) {
  const { lang, t } = await adminPage(props.params);
  const c = getConsole(lang), d = db();
  const m = (cents: number) => money(cents, INTL[lang]), n = (x: number) => num(x, lang);
  const waiting = Object.entries(waitingForAdmin()).filter(([, x]) => x > 0);
  const kinds = t.mail.waitingKinds as Record<string, string>;
  const s = inventoryStats(), days = siteDays(), list = buckets("day", lang);
  const one = (sql: string) => (d.prepare(sql).get() as { n: number }).n;
  const overall: [string, string][] = [
    [c.totalIncome, m(one("SELECT COALESCE(SUM(amount_cents),0) n FROM orders WHERE status = 'paid'"))],
    [c.totalOwners, n(one(`SELECT COUNT(*) n FROM users WHERE role = 'advertiser' AND email != '${LISTINGS_EMAIL}'`))],
    [c.totalBrands, n(s.brands)],
    [c.totalUnits, n(s.sold)],
  ];
  const payments = d.prepare(
    `SELECT o.id, o.amount_cents, o.paid_at, b.name brand FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id
     WHERE o.status = 'paid' ORDER BY o.paid_at DESC, o.id DESC LIMIT 6`
  ).all() as { id: number; amount_cents: number; paid_at: string; brand: string }[];
  const owners = d.prepare(
    `SELECT u.id, u.name, u.email, u.created_at FROM users u WHERE u.role = 'advertiser' AND u.email != '${LISTINGS_EMAIL}' ORDER BY u.id DESC LIMIT 6`
  ).all() as { id: number; name: string; email: string; created_at: string }[];
  const bars = (k: "visits" | "income") => { const v = fillBuckets(days[k], list); return list.map((b, i) => ({ ...b, n: v[i] })); };
  const head = "font-display text-xl font-bold", more = "text-[15px] font-semibold text-brand-600 hover:underline";

  return (
    <div className="wrap py-10">
      <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{c.overview}</h1>
      <p className="mt-1 text-muted">{c.overviewLead}</p>

      <section className="mt-6" aria-labelledby="waiting">
        <h2 id="waiting" className={head}>{c.waitingTitle}</h2>
        {waiting.length === 0 ? <p className="mt-3 rounded-2xl bg-emerald-50 p-4 text-emerald-900" data-testid="nothing-waiting">{c.waitingNone}</p> : (
          <ul className="mt-3 flex flex-wrap gap-2" data-testid="waiting">
            {waiting.map(([k, x]) => (
              <li key={k}><Link href={href(lang, `/admin${WHERE[k] ?? "/review"}`)} className="flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 py-2 font-medium hover:border-brand-200 hover:bg-brand-50">
                {kinds[k] ?? k}<span className="rounded-full bg-sun px-2 py-0.5 text-sm font-bold text-ink">{n(x)}</span>
              </Link></li>
            ))}
          </ul>
        )}
      </section>
      <RefundsDue lang={lang} t={t} />

      <section className="mt-10" aria-labelledby="numbers">
        <div className="flex items-end justify-between gap-4"><h2 id="numbers" className={head}>{c.numbers}</h2><Link href={href(lang, "/admin/reports")} className={more}>{c.reports}</Link></div>
        {/* On a phone each row's name sits above its three numbers. */}
        <table className="mt-3 w-full table-fixed text-left" data-testid="numbers">
          <thead className="text-sm text-muted"><tr><td className="hidden sm:table-cell sm:w-[28%]" />{[c.today, c.week, c.month].map((x) => <th key={x} className="px-1 pb-2 align-bottom text-right font-medium sm:px-3">{x}</th>)}</tr></thead>
          {SITE_KEYS.map((k) => {
            const x = totals(days[k]), show = k === "income" ? m : n;
            return (
              <tbody key={k} className="border-t border-line align-top">
                <tr className="sm:hidden"><th colSpan={3} scope="rowgroup" className="pt-3 font-medium">{c.rows[k]}</th></tr>
                <tr>
                  <th className="hidden py-3 pr-3 font-medium sm:table-cell">{c.rows[k]}</th>
                  {VIEWS.map((v) => <td key={v} className="px-1 py-3 text-right tabular-nums sm:px-3"><span className="font-display text-xl font-bold sm:text-2xl">{show(x[v].now)}</span><span className="block text-xs text-muted sm:text-sm">{fill(c.vs[v], { n: show(x[v].before) })}</span></td>)}
                </tr>
              </tbody>
            );
          })}
        </table>
        <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-4 rounded-2xl bg-paper p-5 lg:grid-cols-4" aria-label={c.overall}>
          {overall.map(([l, v]) => <div key={l}><dt className="text-sm text-muted">{l}</dt><dd className="font-display text-2xl font-bold tabular-nums">{v}</dd></div>)}
        </dl>
      </section>

      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        {(["visits", "income"] as const).map((k) => (
          <section key={k} className="min-w-0"><h2 className={`${head} mb-4`}>{k === "visits" ? c.visitsChart : c.incomeChart}</h2>
            <BarChart title={k === "visits" ? c.visitsChart : c.incomeChart} bars={bars(k)} lang={lang} value={k === "income" ? m : undefined} table={{ show: c.table, period: c.period, amount: c.rows[k] }} /></section>
        ))}
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-2">
        <section className="min-w-0">
          <div className="flex items-end justify-between gap-4"><h2 className={head}>{c.latestPayments}</h2><Link href={href(lang, "/admin/payments")} className={more}>{c.all}</Link></div>
          {payments.length === 0 && <p className="mt-3 text-muted">{c.noPayments}</p>}
          <ul className="mt-2 divide-y divide-line">
            {payments.map((o) => (
              <li key={o.id}><Link href={href(lang, `/receipt/${o.id}`)} className="flex items-center gap-4 py-3 hover:text-brand-700">
                <span className="min-w-0 flex-1 truncate font-medium">{o.brand}</span><span className="text-sm text-muted">{ago(o.paid_at, lang)}</span><span className="font-semibold tabular-nums">{m(o.amount_cents)}</span>
              </Link></li>
            ))}
          </ul>
        </section>
        <section className="min-w-0">
          <div className="flex items-end justify-between gap-4"><h2 className={head}>{c.latestOwners}</h2><Link href={href(lang, "/admin/users")} className={more}>{c.all}</Link></div>
          <ul className="mt-2 divide-y divide-line">
            {owners.map((u) => (
              <li key={u.id}><Link href={href(lang, `/admin/users/${u.id}`)} className="flex items-center gap-4 py-3 hover:text-brand-700">
                <span className="min-w-0 flex-1 truncate"><span className="font-medium">{u.name}</span> <span className="text-sm text-muted">{u.email}</span></span><span className="shrink-0 text-sm text-muted">{ago(u.created_at, lang)}</span>
              </Link></li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
