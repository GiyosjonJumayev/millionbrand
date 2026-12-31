import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { releaseExpired } from "@/lib/inventory";
import { FEATURED_WEEK_CENTS, LAUNCH_BOOST_CENTS, money } from "@/lib/config";
import { LaunchBoost } from "@/components/Upgrades";
import { localAmount, marketOf, providersFor } from "@/lib/markets";
import { PayMethods } from "@/components/PayMethods";
import { PromoForm } from "@/components/PromoForm";
import { BankOption, InvoiceActions } from "@/components/BankTransfer";
import { docDate } from "@/components/InvoiceDocs";
import { bankSettings, buyerDefaults, invoiceNo, invoiceOf, transferFor } from "@/lib/bank";
import { orderItem } from "@/components/orderItem";
import type { OrderRow } from "@/lib/growth";
import { getHelp } from "@/i18n/help";
import { langOf } from "@/i18n/server";
import { fill, href, INTL, num, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dict/en";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/checkout/[id]">) {
  const { t } = await langOf(props.params);
  return { title: t.checkout.title, robots: { index: false } };
}

export default async function Checkout(props: PageProps<"/[lang]/checkout/[id]">) {
  const { lang, t } = await langOf(props.params);
  const c = t.checkout;
  const m = (cents: number) => money(cents, INTL[lang]);
  const user = await currentUser();
  const id = Number((await props.params).id);
  if (!user) redirect(href(lang, `/login?next=${href(lang, `/checkout/${id}`)}`));
  releaseExpired();
  const o = db().prepare(
    `SELECT o.*, p.x, p.y, p.w, p.h, COALESCE(o.expires_at, p.expires_at) hold_until, b.name brand, b.id brand_id, b.country FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id
     WHERE o.id = ? AND o.user_id = ?`
  ).get(id, user.id) as (OrderRow & { x: number; y: number; w: number; h: number; hold_until: string; brand: string; brand_id: number; country: string }) | undefined;
  if (!o) notFound();
  const market = marketOf(o.country);
  const methods = providersFor(market);
  const local = methods.includes("payme") || methods.includes("click");
  const bank = o.status === "pending" ? transferFor(o) : "off", rules = bankSettings();
  const found = invoiceOf(o.id), invoice = found?.withdrawn_at ? undefined : found;
  const setupBrand = o.kind === "setup" ? (JSON.parse(o.meta) as { brandId: number }).brandId : 0;
  const addressBrand = o.kind === "address" ? (JSON.parse(o.meta) as { brandId: number }).brandId : 0;
  const again = setupBrand ? `/dashboard/brand/${setupBrand}/setup` : addressBrand ? `/dashboard/brand/${addressBrand}/address` : "/advertise";
  const boost = o.kind === "placement" && !!(JSON.parse(o.meta || "{}") as { launchBoost?: boolean }).launchBoost;

  return (
    <div className="mx-auto max-w-lg px-4 py-12">
      <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{c.title}</h1>
      <div className="card mt-6 p-5">
        <dl className="space-y-2 text-[15px]">
          <div className="flex justify-between"><dt className="text-muted">{c.brand}</dt><dd className="font-semibold">{o.brand}</dd></div>
          {o.kind === "placement" ? (
            <>
              <div className="flex justify-between"><dt className="text-muted">{c.placement}</dt><dd>{fill(c.placementVal, { w: o.w, h: o.h, x: o.x, y: o.y })}</dd></div>
              <div className="flex justify-between"><dt className="text-muted">{c.units}</dt><dd>{num(o.units, lang)}</dd></div>
              {boost && <div className="flex justify-between"><dt className="text-muted">{t.revenue.boostItem}</dt><dd>{m(LAUNCH_BOOST_CENTS)}</dd></div>}
            </>
          ) : (
            <div className="flex justify-between gap-4"><dt className="text-muted">{t.growth.item}</dt><dd className="text-right">{orderItem(o, t)}</dd></div>
          )}
          {(o.discount_cents > 0 || o.credit_cents > 0) && <div className="flex justify-between"><dt className="text-muted">{t.growth.listPrice}</dt><dd>{m(o.list_cents ?? o.amount_cents)}</dd></div>}
          {o.discount_cents > 0 && <div className="flex justify-between text-emerald-700"><dt>{fill(t.growth.promoLine, { code: o.promo_code ?? "" })}</dt><dd>−{m(o.discount_cents)}</dd></div>}
          {o.credit_cents > 0 && <div className="flex justify-between text-emerald-700"><dt>{t.growth.creditLine}</dt><dd>−{m(o.credit_cents)}</dd></div>}
          <div className="flex justify-between border-t border-line pt-3 text-lg font-bold"><dt>{c.total}</dt><dd>{m(o.amount_cents)} USD</dd></div>
          {local && <div className="flex justify-between text-muted"><dt /><dd>{fill(t.pay.approx, { amount: num(o.amount_uzs, lang) })}</dd></div>}
        </dl>
        {market.id !== "UZ" && o.amount_cents > 0 && (
          <p className="mt-3 text-sm text-muted">
            {fill(t.pay.approxLocal, { amount: new Intl.NumberFormat(INTL[lang], { style: "currency", currency: market.currency, maximumFractionDigits: 0 }).format(localAmount(o.amount_cents, market)) })}
          </p>
        )}
      </div>
      {o.status === "pending" && invoice && (
        <section className="mt-6" data-testid="invoice-waiting">
          <h2 className="font-display text-2xl font-bold">{fill(t.bank.waitTitle, { amount: num(invoice.amount_uzs, lang), date: docDate(invoice.due_on) })}</h2>
          <p className="mt-2 text-[15px] text-muted">{t.bank.waitText}</p>
          <dl className="mt-4 space-y-2 rounded-2xl bg-paper p-5 text-[15px]">
            {[[t.bank.seller, invoice.seller.name], [t.bank.inn, invoice.seller.inn], [t.bank.account.split(",")[0], invoice.seller.account], [t.bank.bankName, invoice.seller.bank], [t.bank.mfo.split(",")[0], invoice.seller.mfo], [t.bank.purpose, fill(t.bank.purposeVal, { n: invoiceNo(o.id), date: docDate(invoice.issued_on) })]].map(([l, v]) => (
              <div key={l} className="flex flex-wrap justify-between gap-x-4"><dt className="text-muted">{l}</dt><dd className="min-w-0 break-words font-semibold">{v}</dd></div>
            ))}
          </dl>
          <Link href={href(lang, `/invoice/${o.id}`)} className="btn btn-primary mt-4 w-full">{t.bank.openDocs}</Link>
          <InvoiceActions orderId={o.id} start={invoice.buyer} />
        </section>
      )}
      {o.status === "pending" && !invoice && (
        <>
          {local && <p className="mt-4 text-sm text-muted">{fill(t.pay.rateNote, { amount: num(o.amount_uzs, lang), rate: num(Math.round((o.amount_uzs * 100) / o.amount_cents), lang) })}</p>}
          {o.kind === "placement" && <LaunchBoost orderId={o.id} on={boost} price={m(LAUNCH_BOOST_CENTS)} full={m(FEATURED_WEEK_CENTS)} brand={o.brand} />}
          {!o.promo_code && <PromoForm orderId={o.id} />}
          {!methods.length && bank !== "yes" && <p className="mt-6 rounded-2xl bg-paper p-5">{fill(t.pay.noMethods, { country: o.country })}</p>}
          <PayMethods orderId={o.id} amount={m(o.amount_cents)} amountUzs={num(o.amount_uzs, lang)} methods={methods} expiresAt={o.hold_until}>
            {bank === "yes" && <BankOption orderId={o.id} start={buyerDefaults(user.id, o.id, o.brand_id)} amount={num(o.amount_uzs, lang)} sub={fill(t.bank.optSub, { n: rules.days })} />}
          </PayMethods>
          {(bank === "small" || bank === "dated") && <p className="mt-2 text-sm text-muted" data-testid="bank-note">{bank === "small" ? fill(t.bank.optSmall, { min: m(rules.min * 100) }) : t.bank.optDated}</p>}
          <p className="mt-4 text-center text-[15px]"><Link href={href(lang, "/help#topic-pay")} target="_blank" className="font-semibold text-brand-600 hover:underline">{getHelp(lang).needHelp}</Link></p>
        </>
      )}
      {o.status === "paid" && <Done lang={lang} t={t} text={setupBrand ? t.setup.paidText : addressBrand ? t.address.paidText : c.paid} to={setupBrand || addressBrand ? again : undefined} label={addressBrand ? t.address.nameBtn : undefined} />}
      {o.status === "expired" && <Done lang={lang} t={t} text={invoice ? t.bank.late : c.expired} cta={again} />}
      {o.status === "cancelled" && <Done lang={lang} t={t} text={c.cancelled} cta={again} />}
      {o.status === "refunded" && <Done lang={lang} t={t} text={c.refunded} />}
    </div>
  );
}

function Done({ text, cta, to, label, lang, t }: { text: string; cta?: string; to?: string; label?: string; lang: Locale; t: Dict }) {
  return (
    <div className="mt-6 rounded-2xl bg-paper p-5">
      <p className="text-[17px]">{text}</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href={href(lang, to ?? "/dashboard")} className="btn btn-primary">{to ? label ?? t.setup.open : t.checkout.toDashboard}</Link>
        {cta && <Link href={href(lang, cta)} className="btn btn-ghost">{t.checkout.again}</Link>}
      </div>
    </div>
  );
}
