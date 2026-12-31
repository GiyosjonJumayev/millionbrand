import type { Dict } from "@/i18n/dict/en";
import { num, type Locale } from "@/i18n/config";
import { formatPrice } from "@/lib/price";
import type { CouponTotals } from "@/lib/coupons";

/** Three numbers: coupons taken, customers who came with one, and their bills. */
export function CouponNumbers({ n, currency, lang, t }: { n: CouponTotals; currency: string; lang: Locale; t: Dict }) {
  const g = t.coupons;
  return (
    <dl className="grid gap-4 sm:grid-cols-3">
      <div className="card p-4"><dt className="text-sm text-muted">{g.taken}</dt><dd className="font-display text-3xl font-bold">{num(n.taken, lang)}</dd></div>
      <div className="card p-4"><dt className="text-sm text-muted">{g.usedN}</dt><dd className="font-display text-3xl font-bold" data-testid="coupons-used">{num(n.used, lang)}</dd></div>
      <div className="card p-4"><dt className="text-sm text-muted">{g.sum}</dt><dd className="font-display text-3xl font-bold" data-testid="coupons-sum">{formatPrice(n.sum, currency, lang)}</dd><dd className="text-xs text-muted">{g.sumHint}</dd></div>
    </dl>
  );
}
