import { orderItem } from "./orderItem";
import type { Commission, Payout } from "@/lib/agents";
import type { Dict } from "@/i18n/dict/en";
import { money } from "@/lib/config";
import { fill, INTL, type Locale } from "@/i18n/config";
import { AdminButton } from "./AdminGrowth";

const day = (s: string, lang: Locale) => new Date(s.replace(" ", "T") + "Z").toLocaleDateString(INTL[lang], { timeZone: "Asia/Tashkent" });
const STATE = { waiting: "bg-sun/30 text-ink", earned: "bg-emerald-100 text-emerald-800", reversed: "bg-red-100 text-red-800" };

export function ShopList({ shops, lang, t }: { shops: { id: number; agent_at: string; name: string; sales: number }[]; lang: Locale; t: Dict }) {
  const g = t.agents;
  return (
    <section className="mt-10">
      <h2 className="font-display text-2xl font-bold">{g.shops}</h2>
      {shops.length === 0 ? <p className="mt-2 text-muted">{g.noShops}</p> : (
        <ul className="mt-3 divide-y divide-line text-[15px]" data-testid="agent-shops">
          {shops.map((s) => (
            <li key={s.id} className="flex items-baseline justify-between gap-4 py-2.5">
              <span className="min-w-0 break-words"><span className="font-semibold">{s.name}</span> <span className="text-sm text-muted">{fill(g.joined, { date: day(s.agent_at, lang) })}</span></span>
              <span className="shrink-0 tabular-nums">{s.sales ? money(s.sales, INTL[lang]) : <span className="text-muted">{g.notPaidYet}</span>}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function CommissionList({ rows, lang, t }: { rows: Commission[]; lang: Locale; t: Dict }) {
  const g = t.agents, m = (c: number) => money(c, INTL[lang]);
  if (!rows.length) return null;
  return (
    <section className="mt-10">
      <h2 className="font-display text-2xl font-bold">{g.sales}</h2>
      <ul className="mt-3 divide-y divide-line text-[15px]" data-testid="agent-sales">
        {rows.map((c) => (
          <li key={c.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5" data-state={c.state}>
            <span className="min-w-0 break-words"><span className="font-semibold">{c.brand}</span> <span className="text-sm text-muted">{c.kind === "placement" ? `${c.w} × ${c.h}` : orderItem(c, t)} · {day(c.created_at, lang)}</span></span>
            <span className="flex items-center gap-3">
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATE[c.state]}`}>{g.states[c.state]}</span>
              <span className={`tabular-nums ${c.state === "reversed" ? "text-muted line-through" : ""}`}>{fill(g.shareOf, { percent: c.percent, sale: m(c.sale_cents) })} = <b>{m(c.amount_cents)}</b></span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Payments to the agent. With `undoFor`, an admin can undo one recorded by mistake. */
export function PayoutList({ rows, lang, t, undoFor }: { rows: Payout[]; lang: Locale; t: Dict; undoFor?: number }) {
  const g = t.agents;
  if (!rows.length) return null;
  return (
    <section className="mt-10">
      <h2 className="font-display text-2xl font-bold">{g.payouts}</h2>
      <ul className="mt-3 divide-y divide-line text-[15px]" data-testid="agent-payouts">
        {rows.map((p) => (
          <li key={p.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2.5">
            <span>{day(p.created_at, lang)}{p.note && <span className="text-muted"> · {p.note}</span>}</span>
            <span className="flex items-center gap-3">
              <b className={`tabular-nums ${p.undone_at ? "font-normal text-muted line-through" : ""}`}>{money(p.amount_cents, INTL[lang])}</b>
              {p.undone_at ? <span className="text-sm text-muted">{g.undone}</span> : undoFor !== undefined && <AdminButton url="/api/admin/agents" body={{ action: "undo", id: undoFor, payoutId: p.id }} label={g.undo} danger />}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
