import type { Dict } from "@/i18n/dict/en";
import { fill } from "@/i18n/config";

/** One-line description of an upgrade order, in the page language. */
export function orderItem(o: { kind: string; meta: string }, t: Dict) {
  const meta = JSON.parse(o.meta || "{}") as { weeks?: number; category?: string; day?: string; adKind?: string; target?: string; period?: string };
  if (o.kind === "plus" || o.kind === "pro") return t.builder.planItem[o.kind][meta.period === "month" ? 0 : 1];
  if (o.kind === "setup") return t.setup.item;
  if (o.kind === "address") return t.address.item;
  if (o.kind === "spotlight") return fill(t.revenue.spotlightItem, { date: meta.day ?? "" });
  const weeks = meta.weeks ?? 1;
  if (o.kind === "ad") return meta.adKind === "category"
    ? fill(t.ads.categoryItem, { n: weeks, category: (t.categories as Record<string, string>)[meta.target ?? ""] ?? meta.target ?? "" })
    : fill(t.ads.searchItem, { n: weeks, word: meta.target ?? "" });
  if (o.kind === "featured") return fill(t.growth.featuredItem, { n: weeks });
  if (o.kind === "sponsor") return fill(t.growth.sponsorItem, { n: weeks, category: (t.categories as Record<string, string>)[meta.category ?? ""] ?? meta.category ?? "" });
  return "";
}
