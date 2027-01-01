import { num, type Locale } from "@/i18n/config";

/**
 * Bars for one series over time, drawn on the server. Each bar shows its number on hover and keyboard focus; the same
 * numbers are in a table below it. `value` writes a number the way this chart needs (money, for example).
 */
export function BarChart({ title, bars, lang, value = (n) => num(n, lang), table, height = 168 }: {
  title: string; bars: { label: string; short: string; n: number }[]; lang: Locale; value?: (n: number) => string; table: { show: string; period: string; amount: string }; height?: number;
}) {
  const max = Math.max(1, ...bars.map((b) => b.n));
  // At most six dates under the bars, always with the newest one.
  const every = Math.max(1, Math.ceil(bars.length / 6));
  const ticks = (i: number) => (bars.length - 1 - i) % every === 0;
  return (
    <figure>
      <div className="flex justify-between border-b border-line pb-1 text-xs text-muted tabular-nums"><span>{value(Math.max(0, ...bars.map((b) => b.n)))}</span></div>
      <div className="flex items-end gap-[2px] border-b border-line" style={{ height }} role="group" aria-label={title}>
        {bars.map((b, i) => (
          <div key={i} tabIndex={0} aria-label={`${b.label}: ${value(b.n)}`} className="group relative flex h-full min-w-0 flex-1 items-end rounded-t outline-offset-0 hover:bg-brand-50">
            <div className="mx-auto w-full max-w-12 rounded-t bg-brand-500 group-hover:bg-brand-700" style={{ height: b.n ? `${Math.max(1.5, (b.n / max) * 100)}%` : 0 }} />
            <span className={`pointer-events-none absolute bottom-full z-10 mb-1 hidden whitespace-nowrap rounded-lg bg-ink px-2.5 py-1.5 text-xs text-white group-hover:block group-focus:block ${i < bars.length / 3 ? "left-0" : i > (bars.length * 2) / 3 ? "right-0" : "left-1/2 -translate-x-1/2"}`}>
              <b className="text-sm tabular-nums">{value(b.n)}</b><br />{b.label}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px] text-xs text-muted" aria-hidden="true">
        {bars.map((b, i) => <span key={i} className="relative h-4 min-w-0 flex-1">{ticks(i) && <span className={`absolute whitespace-nowrap ${i === bars.length - 1 && bars.length > 12 ? "right-0" : "left-1/2 -translate-x-1/2"}`}>{b.short}</span>}</span>)}
      </div>
      <details className="mt-3 text-[15px]">
        <summary className="cursor-pointer text-sm font-semibold text-brand-600">{table.show}</summary>
        <table className="mt-2 w-full max-w-md text-left">
          <thead className="text-sm text-muted"><tr><th className="py-1 font-medium">{table.period}</th><th className="py-1 text-right font-medium">{table.amount}</th></tr></thead>
          <tbody>{[...bars].reverse().map((b, i) => <tr key={i} className="border-t border-line"><td className="py-1">{b.label}</td><td className="py-1 text-right tabular-nums">{value(b.n)}</td></tr>)}</tbody>
        </table>
      </details>
    </figure>
  );
}
