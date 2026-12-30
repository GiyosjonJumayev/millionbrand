import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { InvoiceDocs, type InvoiceOrder } from "@/components/InvoiceDocs";
import { PrintButton } from "@/components/PrintButton";
import { currentUser, needsTwoFactorSetup } from "@/lib/auth";
import { bankSettings, invoiceNo, invoiceOf, tashkentDay, type Invoice } from "@/lib/bank";
import { centsToUzs } from "@/lib/config";
import { db } from "@/lib/db";
import { releaseExpired } from "@/lib/inventory";
import { siteUrl } from "@/lib/mail";
import { canManage } from "@/lib/team";
import { langOf } from "@/i18n/server";
import { fill, href } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/invoice/[id]">) {
  const { t } = await langOf(props.params);
  // The browser offers the title as the PDF's file name.
  const id = Number((await props.params).id);
  return { title: id ? `${t.bank.invoice} ${invoiceNo(id)}` : t.bank.invoice, robots: { index: false } };
}

/** The invoice and contract of an order, for the buyer, the brand's team and admins. /invoice/sample shows admins their own details in place. */
export default async function InvoicePage(props: PageProps<"/[lang]/invoice/[id]">) {
  const { lang, t } = await langOf(props.params);
  const raw = (await props.params).id;
  const user = await currentUser();
  if (!user) redirect(href(lang, `/login?next=${href(lang, `/invoice/${raw}`)}`));
  const b = t.bank, site = siteUrl().replace(/^https?:\/\//, "").replace(/\/$/, "");
  const admin = user.role === "admin" && !needsTwoFactorSetup(user);
  releaseExpired();

  let i: Invoice | undefined, o: (InvoiceOrder & { status: string; user_id: number }) | undefined;
  if (raw === "sample" && admin) {
    const s = bankSettings(), line = "____________";
    const seller = { ...s, name: s.name || line, director: s.director || line, city: s.city || line };
    i = { order_id: 0, seller, buyer: { name: b.namePh, inn: "123456789", address: line, director: line, bank: "", account: "", mfo: "", phone: "" }, brand: "Silk Road Coffee", amount_uzs: centsToUzs(40_000), issued_on: tashkentDay(), due_on: tashkentDay(s.days), doc_no: "", paid_on: null, reminded: 0, returned_at: null, withdrawn_at: null };
    o = { id: 0, kind: "placement", meta: "{}", units: 400, w: 20, h: 20, status: "pending", user_id: user.id };
  } else {
    const id = Number(raw);
    i = Number.isInteger(id) ? invoiceOf(id) : undefined;
    const row = db().prepare(
      "SELECT o.id, o.kind, o.meta, o.units, o.status, o.user_id, p.w, p.h, b.id brand_id, b.user_id brand_owner FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id WHERE o.id = ?"
    ).get(i ? id : 0) as (InvoiceOrder & { status: string; user_id: number; brand_id: number; brand_owner: number }) | undefined;
    if (row && (row.user_id === user.id || admin || canManage(user, { id: row.brand_id, user_id: row.brand_owner }))) o = row;
  }
  if (!i || !o) notFound();
  // Paid by card after all, or the buyer chose another way: the transfer must not be sent.
  const state = i.withdrawn_at || (o.status === "paid" && !i.paid_on) ? "withdrawn" : o.status;
  const mine = o.user_id === user.id && o.id > 0;

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 print:max-w-none print:p-0">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4 print:hidden">
        <div>
          <h1 className="font-display text-3xl font-extrabold">{fill(b.invoiceTitle, { n: invoiceNo(o.id) })}</h1>
          <p className={`mt-1 font-semibold ${state === "paid" ? "text-emerald-700" : state === "pending" ? "text-ink" : "text-red-700"}`} data-testid="invoice-state">{b.states[state]}</p>
          <nav className="mt-2 flex gap-4 text-[15px] font-semibold text-brand-600"><a href="#invoice" className="hover:underline">{b.invoice}</a><a href="#contract" className="hover:underline">{b.contract}</a></nav>
        </div>
        <div className="flex flex-wrap gap-2">
          {mine && state === "pending" && <Link href={href(lang, `/checkout/${o.id}`)} className="btn btn-ghost">{b.change}</Link>}
          <PrintButton label={t.pay.print} />
        </div>
      </div>
      {state !== "pending" && state !== "paid" && <p className="mb-4 hidden text-center text-lg font-bold uppercase print:block">{b.states[state]}</p>}
      <InvoiceDocs i={i} o={o} lang={lang} t={t} site={site} />
    </div>
  );
}
