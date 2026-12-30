import Link from "next/link";
import { AdminForm } from "@/components/AdminGrowth";
import { AdminNav } from "@/components/AdminNav";
import { TransferActions } from "@/components/BankTransfer";
import { docDate } from "@/components/InvoiceDocs";
import { orderItem } from "@/components/orderItem";
import { RefundsDue } from "@/components/RefundsDue";
import { adminInvoices, bankSettings, invoiceNo, tashkentDay, type AdminInvoice, type BankSettings } from "@/lib/bank";
import { money } from "@/lib/config";
import { releaseExpired } from "@/lib/inventory";
import { langOf } from "@/i18n/server";
import { fill, href, INTL, num } from "@/i18n/config";
import { adminPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/transfers">) {
  const { t } = await langOf(props.params);
  return { title: t.bank.tab, robots: { index: false } };
}

export default async function Transfers(props: PageProps<"/[lang]/admin/transfers">) {
  const { lang, t } = await adminPage(props.params);
  const b = t.bank;
  releaseExpired();
  const s = bankSettings(), waiting = adminInvoices(true, 500), closed = adminInvoices(false), today = tashkentDay();
  const field = (k: keyof BankSettings, label: string, extra: React.InputHTMLAttributes<HTMLInputElement> = {}) => (
    <div><label className="label" htmlFor={`bs-${k}`}>{label}</label><input id={`bs-${k}`} name={k} defaultValue={String(s[k])} className="input" {...extra} /></div>
  );
  const card = (i: AdminInvoice, open: boolean) => {
    const state = i.withdrawn_at && i.status !== "refunded" ? "withdrawn" : i.status;
    return (
      <li key={i.order_id} className="py-5" data-invoice={i.order_id}>
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div className="min-w-0 break-words">
            <p className="text-lg font-bold">{i.buyer.name}</p>
            <p className="text-[15px] text-muted">{b.inn}: <span className="font-mono text-ink">{i.buyer.inn}</span>{i.buyer.phone && ` · ${i.buyer.phone}`} · {i.email}</p>
            <p className="text-[15px]"><Link href={href(lang, `/invoice/${i.order_id}`)} className="font-semibold text-brand-600 hover:underline">{invoiceNo(i.order_id)}</Link> · {i.brand} · {i.kind === "placement" ? `${i.w} × ${i.h}` : orderItem(i, t)}</p>
          </div>
          <div className="sm:text-right">
            <p className="font-display text-xl font-bold tabular-nums">{num(i.amount_uzs, lang)} {t.pay.som}</p>
            <p className="text-sm text-muted">{money(i.amount_cents, INTL[lang])}</p>
            <p className={`text-[15px] font-semibold ${open && i.due_on < today ? "text-red-700" : ""}`}>
              {open ? fill(i.due_on < today ? b.overdue : b.due, { date: docDate(i.due_on) }) : i.status === "paid" && i.paid_on ? fill(b.paidOn, { date: docDate(i.paid_on) }) : b.states[state]}
            </p>
          </div>
        </div>
        {i.status !== "paid" && i.status !== "refunded" && <TransferActions orderId={i.order_id} amount={num(i.amount_uzs, lang)} today={today} from={i.issued_on} open={open} />}
      </li>
    );
  };

  return (
    <div className="wrap py-10">
      <AdminNav lang={lang} t={t} active="transfers" />
      <h1 className="mt-6 font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{b.tab}</h1>
      <p className="mt-2 max-w-3xl text-muted">{b.adminLead}</p>
      {!s.on && <p className="mt-5 max-w-3xl rounded-2xl bg-amber-50 p-5 text-amber-950" data-testid="bank-off">{b.offNote}</p>}
      <RefundsDue lang={lang} t={t} />

      <section className="mt-8">
        <h2 className="font-display text-2xl font-bold">{b.waitingTitle}</h2>
        {waiting.length === 0 ? <p className="mt-3 rounded-2xl bg-paper p-6 text-muted">{b.none}</p>
          : <ul className="mt-2 divide-y divide-line border-y border-line" data-testid="transfers-waiting">{waiting.map((i) => card(i, true))}</ul>}
        <p className="mt-3 max-w-3xl text-[15px] text-muted">{b.ehf}</p>
      </section>

      {closed.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">{b.closedTitle}</h2>
          <ul className="mt-2 divide-y divide-line border-y border-line" data-testid="transfers-closed">{closed.map((i) => card(i, false))}</ul>
        </section>
      )}

      <section className="mt-10 max-w-3xl">
        <h2 className="font-display text-2xl font-bold">{b.settingsTitle}</h2>
        <p className="text-[15px] text-muted">{b.settingsLead}</p>
        <AdminForm key={JSON.stringify(s)} url="/api/admin/transfers" submit={t.agents.save} className="card mt-4 space-y-4 p-5">
          <div className="grid gap-4 sm:grid-cols-2">
            {field("name", b.name, { placeholder: "\"Million Brands\" MChJ" })}
            {field("inn", b.inn, { inputMode: "numeric" })}
            {field("address", b.address)}
            {field("director", b.director)}
            {field("bank", b.bankName)}
            {field("account", b.account, { inputMode: "numeric" })}
            {field("mfo", b.mfo, { inputMode: "numeric" })}
            {field("city", b.city)}
            {field("phone", b.phone, { type: "tel" })}
            {field("email", b.email, { type: "email" })}
            {field("vat", b.vat, { type: "number", min: 0, max: 50, step: "any" })}
            {field("days", b.days, { type: "number", min: 1, max: 30 })}
            {field("min", b.min, { type: "number", min: 1, max: 100000 })}
          </div>
          <label className="flex min-h-11 items-center gap-3 font-semibold"><input type="checkbox" name="on" defaultChecked={s.on} className="h-5 w-5" />{b.on}</label>
        </AdminForm>
        <p className="mt-3 text-[15px] text-muted">{b.lawyer} <Link href={href(lang, "/invoice/sample")} className="font-semibold text-brand-600 hover:underline">{b.seeContract}</Link></p>
      </section>
    </div>
  );
}
