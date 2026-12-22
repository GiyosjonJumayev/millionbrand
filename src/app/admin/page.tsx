import Link from "next/link";
import { notFound } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { inventoryStats } from "@/lib/inventory";
import { logoUrl, type Brand } from "@/lib/brands";
import { categoryName, money } from "@/lib/config";
import { ReviewActions, BrandToggles, ReportActions } from "@/components/AdminActions";

export const dynamic = "force-dynamic";
export const metadata = { title: "Admin" };

const fmt = (n: number) => n.toLocaleString("en-US");

export default async function Admin() {
  const user = await currentUser();
  if (!user || user.role !== "admin") notFound();
  const d = db();
  const s = inventoryStats();
  const revenue = (d.prepare("SELECT COALESCE(SUM(amount_cents),0) n FROM orders WHERE status = 'paid'").get() as { n: number }).n;
  const queue = d.prepare(
    `SELECT p.id pid, p.x, p.y, p.w, p.h, p.created_at, b.*, u.email owner FROM placements p JOIN brands b ON b.id = p.brand_id JOIN users u ON u.id = b.user_id
     WHERE p.status = 'in_review' ORDER BY p.id`
  ).all() as (Brand & { pid: number; x: number; y: number; w: number; h: number; owner: string })[];
  const reports = d.prepare(
    "SELECT r.*, b.name, b.slug, b.status bstatus, b.id bid FROM reports r JOIN brands b ON b.id = r.brand_id WHERE r.status = 'open' ORDER BY r.id DESC"
  ).all() as { id: number; reason: string; details: string; created_at: string; name: string; slug: string; bstatus: string; bid: number }[];
  const recent = d.prepare("SELECT * FROM brands WHERE is_sample = 0 OR featured = 1 ORDER BY id DESC LIMIT 30").all() as Brand[];
  const log = d.prepare("SELECT a.*, u.email FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ORDER BY a.id DESC LIMIT 15").all() as { id: number; action: string; entity: string; entity_id: number; created_at: string; email: string | null }[];

  return (
    <div className="wrap py-10">
      <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">Admin</h1>
      <dl className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-5">
        {[["Paid revenue", money(revenue)], ["Units sold", fmt(s.sold)], ["Units on hold", fmt(s.held)], ["Live brands", fmt(s.brands)], ["Waiting for review", fmt(queue.length)]].map(([l, v]) => (
          <div key={l} className="card p-4"><dt className="text-sm text-muted">{l}</dt><dd className="font-display text-2xl font-bold">{v}</dd></div>
        ))}
      </dl>

      <section className="mt-10">
        <h2 className="font-display text-2xl font-bold">Review queue</h2>
        <p className="text-[15px] text-muted">Check the logo is theirs, the claims are honest and nothing is prohibited. Rejecting refunds the order and frees the space.</p>
        {queue.length === 0 && <p className="mt-4 rounded-xl bg-paper p-5">Nothing waiting. Nice work.</p>}
        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          {queue.map((q) => (
            <article key={q.pid} className="card p-5">
              <div className="flex gap-4">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl(q)} alt={`${q.name} logo`} className="h-20 w-20 shrink-0 rounded-xl border border-line object-contain" />
                <div className="min-w-0">
                  <h3 className="font-display text-xl font-bold"><Link href={`/b/${q.slug}`} className="hover:underline">{q.name}</Link></h3>
                  <p className="text-sm text-muted">{categoryName(q.category)} · {q.w} × {q.h} at ({q.x}, {q.y}) · {money(q.w * q.h * 100)}</p>
                  <p className="text-sm text-muted">Owner {q.owner}{q.website ? ` · ${q.website}` : ""}</p>
                </div>
              </div>
              <p className="mt-3 line-clamp-3 text-[15px]">{q.tagline} {q.description}</p>
              <ReviewActions placementId={q.pid} />
            </article>
          ))}
        </div>
      </section>

      <section className="mt-12">
        <h2 className="font-display text-2xl font-bold">Open reports</h2>
        {reports.length === 0 && <p className="mt-4 rounded-xl bg-paper p-5">No open reports.</p>}
        <ul className="mt-4 space-y-3">
          {reports.map((r) => (
            <li key={r.id} className="card flex flex-wrap items-center gap-4 p-4">
              <div className="min-w-0 flex-1">
                <Link href={`/b/${r.slug}`} className="font-semibold hover:underline">{r.name}</Link>
                <span className="ml-2 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800">{r.reason}</span>
                {r.details && <p className="mt-1 text-[15px] text-muted">{r.details}</p>}
              </div>
              <ReportActions reportId={r.id} brandId={r.bid} hidden={r.bstatus === "hidden"} />
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-12">
        <h2 className="font-display text-2xl font-bold">Brands</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-[15px]">
            <thead className="text-sm text-muted"><tr><th className="py-2">Brand</th><th>Category</th><th>Status</th><th>Badges</th></tr></thead>
            <tbody>
              {recent.map((b) => (
                <tr key={b.id} className="border-t border-line">
                  <td className="py-2"><Link href={`/b/${b.slug}`} className="font-semibold hover:underline">{b.name}</Link>{b.is_sample ? <span className="ml-2 text-xs text-muted">sample</span> : null}</td>
                  <td>{categoryName(b.category)}</td>
                  <td>{b.status}</td>
                  <td><BrandToggles brandId={b.id} verified={!!b.verified} featured={!!b.featured} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="mt-12">
        <h2 className="font-display text-2xl font-bold">Audit log</h2>
        <ul className="mt-4 divide-y divide-line text-[15px]">
          {log.map((l) => (
            <li key={l.id} className="flex flex-wrap gap-x-4 py-2"><span className="text-muted">{l.created_at}</span><span>{l.email ?? "system"}</span><span className="font-semibold">{l.action}</span><span className="text-muted">{l.entity} #{l.entity_id}</span></li>
          ))}
        </ul>
      </section>
    </div>
  );
}
