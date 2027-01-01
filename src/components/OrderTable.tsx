import Link from "next/link";
import { orderItem } from "./orderItem";
import { money } from "@/lib/config";
import type { OrderLine } from "@/lib/orders";
import { href, INTL, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dict";

/** Orders with their receipts and invoices. `admin`: someone else's, so there is nothing to finish paying. */
export function OrderTable({ lang, t, orders, admin }: { lang: Locale; t: Dict; orders: OrderLine[]; admin?: boolean }) {
  const d = t.dashboard, look = "font-semibold text-brand-600 hover:underline";
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[620px] text-left text-[15px]">
        <thead className="text-sm text-muted"><tr>{d.cols.map((c) => <th key={c} className="py-2 pr-3 font-medium">{c}</th>)}<th /></tr></thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id} className="border-t border-line">
              <td className="py-3 pr-3">#{o.id}</td>
              <td className="pr-3">{new Date(o.created_at.replace(" ", "T") + "Z").toLocaleDateString(INTL[lang])}</td>
              <td className="pr-3">{o.brand}</td>
              <td className="pr-3">{o.kind === "placement" ? `${o.w} × ${o.h}` : orderItem(o, t)}</td>
              <td className="pr-3 tabular-nums">{money(o.amount_cents, INTL[lang])}</td>
              <td className="pr-3">{o.status === "pending" && !admin ? <Link href={href(lang, `/checkout/${o.id}`)} className={look}>{o.invoiced ? t.bank.waitingShort : d.finish}</Link> : d.orderStatus[o.status] ?? o.status}</td>
              <td>{o.status !== "pending" && <Link href={href(lang, `/receipt/${o.id}`)} className={look}>{t.pay.receipt}</Link>}{o.status === "pending" && !!o.invoiced && <Link href={href(lang, `/invoice/${o.id}`)} className={look}>{t.bank.invoice}</Link>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
