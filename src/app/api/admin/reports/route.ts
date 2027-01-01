import { handle, requireAdmin } from "@/lib/auth";
import { buckets, fillBuckets, siteDays, SITE_KEYS, viewOf } from "@/lib/reports";

/** The report table as a CSV file. Income is in dollars. */
export const GET = handle(async (req: Request) => {
  await requireAdmin();
  const view = viewOf(new URL(req.url).searchParams.get("view")), list = buckets(view, "en"), days = siteDays();
  const cols = SITE_KEYS.map((k) => fillBuckets(days[k], list).map((n) => (k === "income" ? (n / 100).toFixed(2) : n)));
  const csv = [["from", "to", "visits", "income_usd", "paid_orders", "new_owners", "new_brands"].join(","), ...list.map((b, i) => [b.from, b.to, ...cols.map((c) => c[i])].join(","))].join("\n");
  return new Response(csv + "\n", { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="report-by-${view}.csv"` } });
});
