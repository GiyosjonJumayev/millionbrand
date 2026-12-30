import type { Invoice, Party, Seller } from "@/lib/bank";
import { invoiceNo, vatInside } from "@/lib/bank";
import { inWords } from "@/lib/words";
import { fill, num, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dict/en";
import { orderItem } from "./orderItem";

/** 2027-01-15 as 15.01.2027, the way documents here write it, whatever the language. */
export const docDate = (day: string) => day.split("-").reverse().join(".");

export type InvoiceOrder = { id: number; kind: string; meta: string; units: number; w: number; h: number };

/** What was bought, on one line. */
export function invoiceItem(o: InvoiceOrder, brand: string, lang: Locale, t: Dict) {
  if (o.kind !== "placement") return `${orderItem(o, t)}, ${brand}`;
  const boost = !!(JSON.parse(o.meta || "{}") as { launchBoost?: boolean }).launchBoost;
  return fill(t.pay.itemVal, { units: num(o.units, lang), w: o.w, h: o.h, brand }) + (boost ? `, ${t.bank.boost}` : "");
}

/** The invoice and the contract, each starting on its own page when printed. */
export function InvoiceDocs({ i, o, lang, t, site }: { i: Invoice; o: InvoiceOrder; lang: Locale; t: Dict; site: string }) {
  const b = t.bank, n = invoiceNo(o.id), date = docDate(i.issued_on), due = docDate(i.due_on);
  const amount = num(i.amount_uzs, lang), words = inWords(i.amount_uzs, lang), item = invoiceItem(o, i.brand, lang, t);
  const vat = i.seller.vat > 0 ? fill(b.withVat, { p: num(i.seller.vat, lang), v: num(vatInside(i.amount_uzs, i.seller.vat), lang) }) : b.noVat;
  const basis = (p: Party) => (p.inn.length === 14 ? b.certificate : b.charter);
  const vals = {
    site, item, amount, words, vat, due, serviceTerm: o.kind === "placement" ? b.termPlacement : b.termUpgrade,
    seller: i.seller.name, sellerDirector: i.seller.director, sellerBasis: basis(i.seller), buyer: i.buyer.name, buyerDirector: i.buyer.director, buyerBasis: basis(i.buyer),
  };
  // Party details may hold braces of their own, so each text is filled once, never twice.
  const text = (s: string) => { const r = fill(s, vals); return r.charAt(0).toUpperCase() + r.slice(1); };
  const sheet = "rounded-2xl border border-line bg-white p-6 text-[15px] leading-relaxed sm:p-10 print:rounded-none print:border-0 print:p-0 print:text-[12px] print:leading-normal";
  return (
    <>
      <article id="invoice" className={sheet} data-testid="doc-invoice">
        <h2 className="font-display text-2xl font-extrabold">{fill(b.invoiceTitle, { n })}</h2>
        <p className="text-muted">{fill(b.of, { date })} · {b.payBy}: <strong className="text-ink">{due}</strong></p>
        <div className="mt-6 grid gap-6 sm:grid-cols-2 print:grid-cols-2">
          <Details title={b.seller} p={i.seller} t={t} />
          <Details title={b.buyer} p={i.buyer} t={t} />
        </div>
        <table className="mt-8 w-full border-collapse text-left">
          <thead><tr className="border-b-2 border-ink text-sm"><th className="py-2 pr-4">{b.service}</th><th className="py-2 text-right">{b.amount}</th></tr></thead>
          <tbody><tr className="border-b border-line align-top"><td className="py-3 pr-4 break-words">{item}</td><td className="whitespace-nowrap py-3 text-right tabular-nums">{amount}</td></tr></tbody>
          <tfoot><tr className="text-lg font-bold print:text-[14px]"><td className="py-3 pr-4">{b.total}</td><td className="whitespace-nowrap py-3 text-right tabular-nums">{amount}</td></tr></tfoot>
        </table>
        <p>{b.words.replace("{w}", words)} {vat.charAt(0).toUpperCase() + vat.slice(1)}.</p>
        <p className="mt-4 rounded-xl bg-paper p-4 print:border print:border-line"><span className="text-muted">{b.purpose}:</span> <strong>{fill(b.purposeVal, { n, date })}</strong></p>
        <Sign who={b.sellerShort} p={i.seller} t={t} />
      </article>
      <article id="contract" className={`${sheet} mt-8 print:mt-0 print:break-before-page`} data-testid="doc-contract">
        <h2 className="text-center font-display text-2xl font-extrabold">{fill(b.contractTitle, { n })}</h2>
        <p className="text-center">{b.contractSub}</p>
        <p className="mt-4 flex justify-between gap-4"><span>{i.seller.city}</span><span>{date}</span></p>
        <p className="mt-4">{text(b.intro)}</p>
        {(b.clauses as [string, string[]][]).map(([title, lines], k) => (
          <section key={title} className="mt-5 print:mt-3">
            <h3 className="font-bold print:break-after-avoid">{k + 1}. {title}</h3>
            {lines.map((l, j) => <p key={l} className="mt-1 break-words">{k + 1}.{j + 1}. {text(l)}</p>)}
          </section>
        ))}
        <div className="mt-4 grid gap-8 sm:grid-cols-2 print:grid-cols-2 print:break-inside-avoid">
          {([[b.seller, i.seller], [b.buyer, i.buyer]] as const).map(([title, p]) => <div key={title}><Details title={title} p={p} t={t} /><Sign p={p} t={t} /></div>)}
        </div>
      </article>
    </>
  );
}

function Details({ title, p, t }: { title: string; p: Party | Seller; t: Dict }) {
  const b = t.bank;
  const rows = [[b.inn, p.inn], [b.address, p.address], [b.bankName, p.bank], [b.account.split(",")[0], p.account], [b.mfo.split(",")[0], p.mfo], [b.phone, p.phone], ["Email", "email" in p ? p.email : ""]].filter(([, v]) => v);
  return (
    <div className="min-w-0 break-words">
      <h3 className="text-sm font-semibold uppercase text-muted">{title}</h3>
      <p className="font-bold">{p.name}</p>
      {rows.map(([l, v]) => <p key={l}><span className="text-muted">{l}:</span> {v}</p>)}
    </div>
  );
}

function Sign({ who, p, t }: { who?: string; p: Party; t: Dict }) {
  const b = t.bank;
  return (
    <div className="mt-8 break-inside-avoid">
      {who && <p className="font-semibold">{who}</p>}
      <p className="mt-6 flex flex-wrap items-end gap-x-3"><span>{b.director1}</span><span className="min-w-28 flex-1 border-b border-ink text-center text-xs text-muted" /><span>{p.director}</span></p>
      <p className="mt-1 text-xs text-muted">{b.signature} · {b.stamp}</p>
    </div>
  );
}
