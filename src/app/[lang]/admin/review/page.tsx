import Link from "next/link";
import { db } from "@/lib/db";
import { logoUrl, type Brand } from "@/lib/brands";
import { money } from "@/lib/config";
import { getConsole } from "@/i18n/console";
import { langOf } from "@/i18n/server";
import { ago, duration, fill, href, INTL, num, parseTime } from "@/i18n/config";
import { ReviewActions, ReportActions } from "@/components/AdminActions";
import { VerificationActions } from "@/components/AdminTrust";
import { ReviewDecision } from "@/components/AdminGrowth";
import { Stars } from "@/components/Community";
import { ChangeQueue } from "@/components/ChangeQueue";
import { screenBrand } from "@/lib/screening";
import type { Verification } from "@/lib/verification";
import { adminPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/review">) {
  const { lang } = await langOf(props.params);
  return { title: getConsole(lang).review, robots: { index: false } };
}

export default async function Review(props: PageProps<"/[lang]/admin/review">) {
  const { lang, t } = await adminPage(props.params);
  const ta = t.admin;
  const tr = t.trust;
  const cat = t.categories as Record<string, string>;
  const fmt = (n: number) => num(n, lang);
  const m = (c: number) => money(c, INTL[lang]);
  const d = db();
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

  return (
    <div className="wrap py-10">
      <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{getConsole(lang).review}</h1>
      <p className="mt-1 text-muted">{getConsole(lang).reviewLead}</p>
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

    </div>
  );
}
