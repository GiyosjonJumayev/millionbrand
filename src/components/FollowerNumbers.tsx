import type { Dict } from "@/i18n/dict/en";
import { fill, num, type Locale } from "@/i18n/config";

/** Two numbers: everyone who follows the brand on Telegram, and who started in the last days. */
export function FollowerNumbers({ total, fresh, days, lang, t }: { total: number; fresh: number; days: number; lang: Locale; t: Dict }) {
  const g = t.follow;
  return (
    <dl className="grid gap-4 sm:grid-cols-2">
      <div className="card p-4"><dt className="text-sm text-muted">{g.total}</dt><dd className="font-display text-3xl font-bold" data-testid="followers-total">{num(total, lang)}</dd></div>
      <div className="card p-4"><dt className="text-sm text-muted">{fill(g.fresh, { n: days })}</dt><dd className="font-display text-3xl font-bold" data-testid="followers-new">{num(fresh, lang)}</dd></div>
    </dl>
  );
}
