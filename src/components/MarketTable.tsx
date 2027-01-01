import { MARKETS, openMarkets, providersFor, rateOf, type Market } from "@/lib/markets";
import { num, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dict";

/** Payment methods and the exchange rate of each country, for admins. */
export function MarketTable({ lang, t }: { lang: Locale; t: Dict }) {
  const ta = t.admin;
  return (
    <section className="mt-12">
      <h2 className="font-display text-2xl font-bold">{ta.markets}</h2>
      <p className="mt-1 text-muted">{ta.marketsLead}</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-[15px]">
          <thead className="text-sm text-muted"><tr>{ta.marketCols.map((c, i) => <th key={c} className={i === 0 ? "py-2" : undefined}>{c}</th>)}</tr></thead>
          <tbody>
            {(Object.values(MARKETS) as Market[]).map((mk) => {
              const open = openMarkets().includes(mk.id);
              const ways = providersFor(mk);
              return (
                <tr key={mk.id} className="border-t border-line">
                  <td className="py-2 font-semibold">{(ta.marketNames as Record<string, string>)[mk.id]}{!open && <span className="ml-2 text-xs font-normal text-muted">{ta.marketClosed}</span>}</td>
                  <td>{mk.currency} · {num(rateOf(mk), lang)} = $1</td>
                  <td>{ways.length ? ways.join(", ") : ta.marketNone}</td>
                  <td className="text-muted">{mk.next.join(", ")}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
