import type { Dict } from "@/i18n/dict/en";
import { fill } from "@/i18n/config";

/** One-line description of an upgrade order, in the page language. */
export function orderItem(o: { kind: string; meta: string }, t: Dict) {
  const meta = JSON.parse(o.meta || "{}") as { weeks?: number; category?: string; day?: string };
  if (o.kind === "plus") return t.page.plusItem;
  if (o.kind === "spotlight") return fill(t.revenue.spotlightItem, { date: meta.day ?? "" });
  const weeks = meta.weeks ?? 1;
  if (o.kind === "featured") return fill(t.growth.featuredItem, { n: weeks });
  if (o.kind === "sponsor") return fill(t.growth.sponsorItem, { n: weeks, category: (t.categories as Record<string, string>)[meta.category ?? ""] ?? meta.category ?? "" });
  return "";
}
