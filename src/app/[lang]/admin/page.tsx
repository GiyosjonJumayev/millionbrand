import Link from "next/link";
import { MARKETS, openMarkets, providersFor, rateOf, type Market } from "@/lib/markets";
import { db } from "@/lib/db";
import { inventoryStats } from "@/lib/inventory";
import { logoUrl, type Brand } from "@/lib/brands";
import { money } from "@/lib/config";
import { langOf } from "@/i18n/server";
import { ago, duration, fill, href, INTL, num, parseTime } from "@/i18n/config";
import { ReviewActions, BrandToggles, ReportActions } from "@/components/AdminActions";
import { VerificationActions } from "@/components/AdminTrust";
import { ReviewDecision } from "@/components/AdminGrowth";
import { Stars } from "@/components/Community";
import { ChangeQueue } from "@/components/ChangeQueue";
import { RefundsDue } from "@/components/RefundsDue";
import { AdminNav } from "@/components/AdminNav";
import { screenBrand } from "@/lib/screening";
import type { Verification } from "@/lib/verification";
import { adminPage } from "./guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin">) {
  const { t } = await langOf(props.params);
  return { title: t.admin.title, robots: { index: false } };
}

export default async function Admin(props: PageProps<"/[lang]/admin">) {
  const { lang, t } = await adminPage(props.params);
  const ta = t.admin;
  const tr = t.trust;
  const cat = t.categories as Record<string, string>;
  const fmt = (n: number) => num(n, lang);
  const m = (c: number) => money(c, INTL[lang]);
  const d = db();
  const s = inventoryStats();
  const revenue = (d.prepare("SELECT COALESCE(SUM(amount_cents),0) n FROM orders WHERE status = 'paid'").get() as { n: number }).n;
  const queue = d.prepare(
    `SELECT p.id pid, p.x, p.y, p.w, p.h, b.*, u.email owner,
       COALESCE((SELECT MAX(o.paid_at) FROM orders o WHERE o.placement_id = p.id), p.created_at) waiting_since FROM placements p JOIN brands b ON b.id = p.brand_id JOIN users u ON u.id = b.user_id
     WHERE p.status = 'in_review' ORDER BY p.id`
  ).all() as (Brand & { pid: number; x: number; y: number; w: number; h: number; owner: string; waiting_since: string })[];
  const flags = await Promise.all(queue.map((q) => screenBrand(q)));
  const verifs = d.prepare(
    `SELECT v.*, b.name, b.slug, b.website, u.email owner FROM brand_verifications v JOIN brands b ON b.id = v.brand_id JOIN users u ON u.id = v.user_id
     WHERE v.status = 'pending' ORDER BY v.id`
  ).all() as (Verification & { name: string; slug: string; website: string; owner: string })[];
  const response = d.prepare(
    `SELECT AVG((julianday(closed_at) - julianday(created_at)) * 86400000) ms, COUNT(*) n FROM reports WHERE closed_at IS NOT NULL AND closed_at > datetime('now', '-30 days')`
  ).get() as { ms: number | null; n: number };
  const flagText = tr.flags as Record<string, string>;
  const pendingReviews = d.prepare(
    `SELECT r.id, r.rating, r.body, r.created_at, b.name, b.slug, u.email FROM reviews r JOIN brands b ON b.id = r.brand_id JOIN users u ON u.id = r.user_id
     WHERE r.status = 'pending' ORDER BY r.id LIMIT 50`
  ).all() as { id: number; rating: number; body: string; created_at: string; name: string; slug: string; email: string }[];
  const reports = d.prepare(
    "SELECT r.*, b.name, b.slug, b.status bstatus, b.id bid FROM reports r JOIN brands b ON b.id = r.brand_id WHERE r.status = 'open' ORDER BY r.id DESC"
  ).all() as { id: number; reason: string; details: string; created_at: string; name: string; slug: string; bstatus: string; bid: number }[];
  const recent = d.prepare("SELECT * FROM brands WHERE (is_sample = 0 OR featured = 1) AND listing != 1 ORDER BY id DESC LIMIT 30").all() as Brand[];

  return (
    <div className="wrap py-10">
      <AdminNav lang={lang} t={t} active="home" />
      <h1 className="mt-6 font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{ta.title}</h1>
      <RefundsDue lang={lang} t={t} />
      <dl className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-6">
        {[[ta.revenue, m(revenue)], [ta.sold, fmt(s.sold)], [ta.held, fmt(s.held)], [ta.brands, fmt(s.brands)], [ta.waiting, fmt(queue.length)], [tr.verifyWaiting, fmt(verifs.length)]].map(([l, v]) => (
          <div key={l} className="card p-4"><dt className="text-sm text-muted">{l}</dt><dd className="font-display text-2xl font-bold">{v}</dd></div>
        ))}
      </dl>

      <section className="mt-10">
        <h2 className="font-display text-2xl font-bold">{ta.queue}</h2>
        <p className="text-[15px] text-muted">{ta.queueLead}</p>
        {queue.length === 0 && <p className="mt-4 rounded-xl bg-paper p-5">{ta.queueEmpty}</p>}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {queue.map((q, i) => (
            <article key={q.pid} className="card min-w-0 p-5">
              <div className="mb-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
                <span className="rounded-full bg-paper px-2 py-0.5 text-muted">{fill(tr.waitingFor, { time: ago(q.waiting_since, lang) })}</span>
                {flags[i].length === 0 ? (
                  <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-800">{tr.checksPassed}</span>
                ) : flags[i].map((f) => (
                  <span key={f.kind} data-flag={f.kind} className="rounded-full bg-amber-100 px-2 py-0.5 text-amber-900">{flagText[f.kind]}{f.detail ? `: ${f.detail}` : ""}</span>
                ))}
              </div>
              <div className="flex gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl(q)} alt="" className="h-20 w-20 shrink-0 rounded-xl border border-line object-contain" />
                <div className="min-w-0">
                  <h3 className="font-display text-xl font-bold"><Link href={href(lang, `/b/${q.slug}`)} className="hover:underline">{q.name}</Link></h3>
                  <p className="text-sm text-muted">{cat[q.category]} · {fill(t.checkout.placementVal, { w: q.w, h: q.h, x: q.x, y: q.y })} · {m(q.w * q.h * 100)}</p>
                  <p className="text-sm text-muted">{fill(ta.owner, { email: q.owner })}{q.website ? ` · ${q.website}` : ""}</p>
                </div>
              </div>
              <p className="mt-3 line-clamp-3 text-[15px]">{q.tagline} {q.description}</p>
              <ReviewActions placementId={q.pid} />
            </article>
          ))}
        </div>
      </section>

      <ChangeQueue lang={lang} t={t} />

      <section className="mt-12">
        <h2 className="font-display text-2xl font-bold">{tr.verifyQueue}</h2>
        <p className="text-[15px] text-muted">{tr.verifyQueueLead}</p>
        {verifs.length === 0 && <p className="mt-4 rounded-xl bg-paper p-5">{tr.verifyQueueEmpty}</p>}
        <div className="mt-4 grid grid-cols-1 gap-4 lg:grid-cols-2">
          {verifs.map((v) => (
            <article key={v.id} className="card p-5">
              <p className="text-xs font-semibold text-muted">{fill(tr.waitingFor, { time: ago(v.created_at, lang) })}</p>
              <h3 className="mt-1 font-display text-xl font-bold"><Link href={href(lang, `/b/${v.slug}`)} className="hover:underline">{v.name}</Link></h3>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[15px]">
                <dt className="text-muted">{tr.legalName}</dt><dd>{v.legal_name}</dd>
                <dt className="text-muted">{tr.taxId}</dt><dd className="font-mono">{v.tax_id}</dd>
                <dt className="text-muted">{tr.account}</dt><dd>{v.owner}{v.website ? ` · ${v.website}` : ""}</dd>
              </dl>
              <a href={`/api/admin/verifications/${v.id}/file`} target="_blank" rel="noopener" className="btn btn-ghost mt-3">{tr.openDocument}</a>
              <VerificationActions id={v.id} />
            </article>
          ))}
        </div>
      </section>

      <section className="mt-12">
        <h2 className="font-display text-2xl font-bold">{t.growth.reviewQueue}</h2>
        {pendingReviews.length === 0 && <p className="mt-4 rounded-xl bg-paper p-5">{t.growth.reviewQueueEmpty}</p>}
        <ul className="mt-4 space-y-3">
          {pendingReviews.map((r) => (
            <li key={r.id} className="card flex flex-wrap items-start gap-4 p-4">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2"><Stars value={r.rating} /><Link href={href(lang, `/b/${r.slug}`)} className="font-semibold hover:underline">{r.name}</Link><span className="text-sm text-muted">{r.email} · {ago(r.created_at, lang)}</span></div>
                <p className="mt-1 whitespace-pre-line text-[15px]">{r.body}</p>
              </div>
              <ReviewDecision id={r.id} />
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-12">
        <h2 className="font-display text-2xl font-bold">{ta.reports}</h2>
        {response.n > 0 && response.ms != null && <p className="text-[15px] text-muted">{fill(tr.avgResponse, { time: duration(response.ms, lang), n: fmt(response.n) })}</p>}
        {reports.length === 0 && <p className="mt-4 rounded-xl bg-paper p-5">{ta.noReports}</p>}
        <ul className="mt-4 space-y-3">
          {reports.map((r) => (
            <li key={r.id} className="card flex flex-wrap items-center gap-4 p-4">
              <div className="min-w-0 flex-1">
                <Link href={href(lang, `/b/${r.slug}`)} className="font-semibold hover:underline">{r.name}</Link>
                <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">{(t.brand.reasons as Record<string, string>)[r.reason] ?? r.reason}</span>
                <span className={`ml-2 text-xs ${Date.now() - parseTime(r.created_at) > 864e5 ? "font-semibold text-red-700" : "text-muted"}`}>{fill(tr.openFor, { time: ago(r.created_at, lang) })}</span>
                {r.details && <p className="mt-1 text-[15px] text-muted">{r.details}</p>}
              </div>
              <ReportActions reportId={r.id} brandId={r.bid} hidden={r.bstatus === "hidden"} />
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-12">
        <h2 className="font-display text-2xl font-bold">{ta.brandsTitle}</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[15px]">
            <thead className="text-sm text-muted"><tr>{ta.cols.map((c, i) => <th key={c} className={i === 0 ? "py-2" : undefined}>{c}</th>)}</tr></thead>
            <tbody>
              {recent.map((b) => (
                <tr key={b.id} className="border-t border-line">
                  <td className="py-2"><Link href={href(lang, `/b/${b.slug}`)} className="font-semibold hover:underline">{b.name}</Link>{b.is_sample ? <span className="ml-2 text-xs text-muted">{ta.sample}</span> : null}</td>
                  <td>{cat[b.category]}</td>
                  <td>{b.status}</td>
                  <td><BrandToggles brandId={b.id} verified={!!b.verified} featured={!!b.featured} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-12">
        <h2 className="font-display text-2xl font-bold">{ta.markets}</h2>
        <p className="mt-1 text-muted">{ta.marketsLead}</p>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[15px]">
            <thead className="text-sm text-muted"><tr>{ta.marketCols.map((c, i) => <th key={c} className={i === 0 ? "py-2" : undefined}>{c}</th>)}</tr></thead>
            <tbody>
              {(Object.values(MARKETS) as Market[]).map((mk) => {
                const open = openMarkets().includes(mk.id);
                const ways = providersFor(mk);
                return (
                  <tr key={mk.id} className="border-t border-line">
                    <td className="py-2 font-semibold">{(ta.marketNames as Record<string, string>)[mk.id]}{!open && <span className="ml-2 text-xs font-normal text-muted">{ta.marketClosed}</span>}</td>
                    <td>{mk.currency} · {num(rateOf(mk), lang)} = $1</td>
                    <td>{ways.length ? ways.join(", ") : ta.marketNone}</td>
                    <td className="text-muted">{mk.next.join(", ")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
