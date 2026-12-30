import { orderItem } from "@/components/orderItem";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { money } from "@/lib/config";
import { bankSettings, invoiceNo, invoiceOf } from "@/lib/bank";
import { canManage } from "@/lib/team";
import { PrintButton } from "@/components/PrintButton";
import { langOf } from "@/i18n/server";
import { fill, href, INTL, num } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/receipt/[id]">) {
  const { t } = await langOf(props.params);
  return { title: t.pay.receipt, robots: { index: false } };
}

const PROVIDER: Record<string, string> = { payme: "Payme", click: "Click", stripe: "Stripe", demo: "Test", bank: "" };

export default async function Receipt(props: PageProps<"/[lang]/receipt/[id]">) {
  const { lang, t } = await langOf(props.params);
  const id = Number((await props.params).id);
  const user = await currentUser();
  if (!user) redirect(href(lang, `/login?next=${href(lang, `/receipt/${id}`)}`));
  const o = db().prepare(
    `SELECT o.*, p.x, p.y, p.w, p.h, b.id brand_id, b.user_id brand_owner, b.name brand, u.name buyer, u.email buyer_email
     FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id JOIN users u ON u.id = o.user_id WHERE o.id = ?`
  ).get(id) as { id: number; user_id: number; status: string; units: number; amount_cents: number; amount_uzs: number; created_at: string; paid_at: string | null;
    w: number; h: number; brand_id: number; brand_owner: number; brand: string; buyer: string; buyer_email: string;
    kind: string; meta: string; list_cents: number | null; discount_cents: number; credit_cents: number; promo_code: string | null } | undefined;
  if (!o || (o.user_id !== user.id && !canManage(user, { id: o.brand_id, user_id: o.brand_owner }))) notFound();
  const pay = db().prepare("SELECT provider, provider_ref FROM payments WHERE order_id = ? AND status IN ('succeeded','refunded') ORDER BY id DESC").get(id) as { provider: string; provider_ref: string } | undefined;
  const p = t.pay;
  const date = (s: string | null) => (s ? new Date(s.replace(" ", "T") + "Z").toLocaleDateString(INTL[lang], { dateStyle: "long" }) : "—");
  const invoice = invoiceOf(id);
  const byBank = pay?.provider === "bank" && invoice;
  const own = byBank ? invoice.seller : bankSettings();
  const seller = [own.name || p.sellerFallback, own.address, own.inn ? `INN / STIR: ${own.inn}` : ""].filter(Boolean);
  const buyer = byBank ? [invoice.buyer.name, invoice.buyer.address, `INN / STIR: ${invoice.buyer.inn}`] : [o.buyer, o.buyer_email];
  const local = pay?.provider === "payme" || pay?.provider === "click" || pay?.provider === "bank";

  return (
    <div className="mx-auto max-w-2xl px-4 py-10 print:py-0">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-extrabold">{fill(p.invoiceTitle, { n: o.id })}</h1>
          <p className="mt-1 text-muted">{p.date}: {date(o.created_at)}</p>
        </div>
        <PrintButton label={p.print} />
      </div>
      <div className="mt-8 grid gap-6 sm:grid-cols-2">
        <div><h2 className="text-sm font-semibold uppercase text-muted">{p.seller}</h2>{seller.map((l) => <p key={l}>{l}</p>)}</div>
        <div><h2 className="text-sm font-semibold uppercase text-muted">{p.buyer}</h2>{buyer.map((l) => <p key={l}>{l}</p>)}</div>
      </div>
      <table className="mt-8 w-full text-left text-[15px]">
        <thead className="border-b border-line text-sm text-muted"><tr><th className="py-2">{p.item}</th><th className="text-right">{p.amountUsd}</th></tr></thead>
        <tbody>
          <tr className="border-b border-line">
            <td className="py-3 pr-4">{o.kind === "placement" ? fill(p.itemVal, { units: num(o.units, lang), w: o.w, h: o.h, brand: o.brand }) : `${orderItem(o, t)} · ${o.brand}`}</td>
            <td className="text-right">{money(o.list_cents ?? o.amount_cents, INTL[lang])}</td>
          </tr>
          {o.discount_cents > 0 && <tr className="border-b border-line"><td className="py-2 pr-4">{fill(t.growth.promoLine, { code: o.promo_code ?? "" })}</td><td className="text-right">−{money(o.discount_cents, INTL[lang])}</td></tr>}
          {o.credit_cents > 0 && <tr className="border-b border-line"><td className="py-2 pr-4">{t.growth.creditLine}</td><td className="text-right">−{money(o.credit_cents, INTL[lang])}</td></tr>}
          {(o.discount_cents > 0 || o.credit_cents > 0) && <tr className="font-semibold"><td className="py-2 pr-4">{t.checkout.total}</td><td className="text-right">{money(o.amount_cents, INTL[lang])}</td></tr>}
        </tbody>
      </table>
      <dl className="mt-6 space-y-2 text-[15px]">
        {local && <div className="flex justify-between"><dt className="text-muted">{p.amountUzs}</dt><dd className="font-semibold">{num(o.amount_uzs, lang)} {p.som}</dd></div>}
        <div className="flex justify-between"><dt className="text-muted">{p.status}</dt><dd className="font-semibold">{t.dashboard.orderStatus[o.status] ?? o.status}</dd></div>
        <div className="flex justify-between"><dt className="text-muted">{p.paidOn}</dt><dd>{date(o.paid_at)}</dd></div>
        {pay && <div className="flex justify-between"><dt className="text-muted">{p.paidWith}</dt><dd>{PROVIDER[pay.provider] || (pay.provider === "bank" ? t.bank.method : pay.provider)}</dd></div>}
        {pay && <div className="flex justify-between gap-4"><dt className="text-muted">{p.ref}</dt><dd className="break-all text-right font-mono text-sm">{byBank ? `${invoiceNo(id)}${invoice.doc_no ? ` / ${invoice.doc_no}` : ""}` : pay.provider_ref}</dd></div>}
        {byBank && <div className="pt-2 print:hidden"><Link href={href(lang, `/invoice/${id}`)} className="font-semibold text-brand-600 hover:underline">{t.bank.openDocs}</Link></div>}
      </dl>
    </div>
  );
}
