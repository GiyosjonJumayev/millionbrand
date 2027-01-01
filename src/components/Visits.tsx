import Link from "next/link";
import { getConsole } from "@/i18n/console";
import { fill, num, type Locale } from "@/i18n/config";
import { VIEWS, type Period, type View } from "@/lib/reports";

/** Today, 7 days and 30 days side by side, each with the same length of time before it. */
export function PeriodTiles({ lang, n, testid, value = (x) => num(x, lang) }: { lang: Locale; n: Record<View, Period>; testid?: string; value?: (n: number) => string }) {
  const c = getConsole(lang);
  return (
    <dl className="grid grid-cols-3 gap-2 sm:gap-4" data-testid={testid}>
      {VIEWS.map((v) => (
        <div key={v} className="min-w-0 rounded-2xl bg-paper p-3 sm:p-4">
          <dt className="text-sm text-muted">{{ day: c.today, week: c.week, month: c.month }[v]}</dt>
          <dd className="mt-1 font-display text-2xl font-extrabold sm:text-4xl" data-period={v}>{value(n[v].now)}</dd>
          <dd className="mt-1 text-xs text-muted sm:text-sm">{fill(c.vs[v], { n: value(n[v].before) })}</dd>
        </div>
      ))}
    </dl>
  );
}

/** Daily, weekly or monthly. `to` makes the address of each. */
export function ViewTabs({ lang, view, to }: { lang: Locale; view: View; to: (v: View) => string }) {
  const c = getConsole(lang);
  return (
    <div className="inline-flex rounded-full bg-paper p-1" role="group" aria-label={c.period}>
      {VIEWS.map((v) => (
        <Link key={v} href={to(v)} scroll={false} aria-current={v === view ? "true" : undefined}
          className={`inline-flex min-h-9 items-center rounded-full px-4 text-sm font-semibold ${v === view ? "bg-white text-ink shadow-sm" : "text-muted hover:text-ink"}`}>{c.by[v]}</Link>
      ))}
    </div>
  );
}
