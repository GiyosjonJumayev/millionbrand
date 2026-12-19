import Link from "next/link";
import { notFound } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { money } from "@/lib/config";
import { reconcile } from "@/lib/reconcile";
import { RefundButton } from "@/components/RefundButton";
import { langOf } from "@/i18n/server";
import { href, INTL } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/payments">) {
  const { t } = await langOf(props.params);
  return { title: t.pay.payments, robots: { index: false } };
}

export default async function Payments(props: PageProps<"/[lang]/admin/payments">) {
  const { lang, t } = await langOf(props.params);
  const user = await currentUser();
  if (!user || user.role !== "admin") notFound();
  const p = t.pay;
  const rows = reconcile();
  const paid = db().prepare(
    `SELECT o.id, o.amount_cents, o.paid_at, b.name brand, (SELECT provider FROM payments y WHERE y.order_id = o.id AND y.status = 'succeeded' LIMIT 1) provider
     FROM orders o JOIN placements pl ON pl.id = o.placement_id JOIN brands b ON b.id = pl.brand_id WHERE o.status = 'paid' ORDER BY o.id DESC LIMIT 100`
  ).all() as { id: number; amount_cents: number; paid_at: string; brand: string; provider: string | null }[];
  const issues = p.issues as Record<string, string>;

  return (
    <div className="wrap py-10">
      <Link href={href(lang, "/admin")} className="text-sm font-medium text-muted hover:underline">← {t.admin.title}</Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{p.payments}</h1>
          <p className="mt-2 text-muted">{p.paymentsLead}</p>
        </div>
        <a href="/api/admin/payments" className="btn btn-ghost">{p.download}</a>
      </div>
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-[14px]">
          <thead className="text-sm text-muted"><tr>{p.cols.map((c, i) => <th key={i} className="py-2 pr-3">{c}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} className={`border-t border-line ${r.issue ? "bg-red-50" : ""}`}>
                <td className="py-2 pr-3 whitespace-nowrap">{r.created.slice(0, 16).replace("T", " ")}</td>
                <td className="pr-3"><Link className="text-brand-600 hover:underline" href={href(lang, `/receipt/${r.order_id}`)}>#{r.order_id}</Link></td>
                <td className="pr-3">{r.brand}</td>
                <td className="pr-3">{r.provider}</td>
                <td className="max-w-[160px] truncate pr-3 font-mono text-xs" title={r.ref}>{r.ref}</td>
                <td className="pr-3 whitespace-nowrap">{r.amount}</td>
                <td className="pr-3">{r.provider_status}</td>
                <td className="pr-3">{t.dashboard.orderStatus[r.order_status] ?? r.order_status}</td>
                <td className={r.issue ? "font-semibold text-red-700" : "text-emerald-700"}>{r.issue ? issues[r.issue] : p.ok}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <h2 className="mt-12 font-display text-2xl font-bold">{p.orders}</h2>
      <ul className="mt-4 divide-y divide-line">
        {paid.map((o) => (
          <li key={o.id} className="flex flex-wrap items-center gap-4 py-3 text-[15px]">
            <Link className="font-semibold text-brand-600 hover:underline" href={href(lang, `/receipt/${o.id}`)}>#{o.id}</Link>
            <span className="min-w-0 flex-1">{o.brand} · {money(o.amount_cents, INTL[lang])} · {o.provider ?? "—"}</span>
            <RefundButton orderId={o.id} />
          </li>
        ))}
      </ul>
    </div>
  );
}
