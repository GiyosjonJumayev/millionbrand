import Link from "next/link";
import { refundsDue } from "@/lib/reconcile";
import { fill, href, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dict/en";
import { MarkReturned, RefundButton } from "./RefundButton";

/** Buyers still waiting for their money. Shows on the admin start page and Payments until every one is done. */
export function RefundsDue({ lang, t }: { lang: Locale; t: Dict }) {
  const rows = refundsDue();
  if (!rows.length) return null;
  const p = t.pay;
  return (
    <section className="mt-6 rounded-2xl bg-red-50 p-5 text-red-950" data-testid="refunds-due">
      <h2 className="font-display text-xl font-bold">{fill(p.dueTitle, { n: rows.length })}</h2>
      <p className="mt-1 text-[15px]">{p.dueLead}</p>
      <ul className="mt-3 divide-y divide-red-200">
        {rows.map((r) => (
          <li key={`${r.order_id}-${r.provider}`} className="flex flex-wrap items-center gap-3 py-3 text-[15px]">
            <Link className="font-semibold underline" href={href(lang, `/receipt/${r.order_id}`)}>#{r.order_id}</Link>
            <span className="min-w-[12rem] flex-1">{r.brand} · {r.amount} · {r.step === "refund" ? p.dueLate : r.provider === "bank" ? t.bank.dueReturn : fill(p.dueReturn, { provider: r.provider === "payme" ? "Payme" : "Click" })}</span>
            {r.step === "refund" ? <RefundButton orderId={r.order_id} /> : r.provider !== "payme" && <MarkReturned orderId={r.order_id} />}
          </li>
        ))}
      </ul>
    </section>
  );
}
