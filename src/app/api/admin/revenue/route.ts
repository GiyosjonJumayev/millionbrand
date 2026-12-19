import { db } from "@/lib/db";
import { handle, requireAdmin } from "@/lib/auth";

const cell = (v: unknown) => {
  const s = String(v ?? "");
  // Quote, and stop spreadsheet apps from running text that starts like a formula.
  return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replace(/"/g, '""')}"`;
};

/** Paid and refunded orders for the chosen period as CSV, for accounting. */
export const GET = handle(async (req: Request) => {
  await requireAdmin();
  const n = Number(new URL(req.url).searchParams.get("days"));
  const days = [7, 30, 90, 365].includes(n) ? n : 30;
  const rows = db().prepare(
    `SELECT o.id, o.paid_at, o.status, o.kind, o.meta, o.list_cents, o.discount_cents, o.credit_cents, o.amount_cents, o.amount_uzs, o.promo_code,
            u.email, b.name brand, (SELECT provider FROM payments y WHERE y.order_id = o.id LIMIT 1) provider
     FROM orders o JOIN users u ON u.id = o.user_id JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id
     WHERE o.status IN ('paid','refunded') AND o.paid_at >= datetime('now', ?) ORDER BY o.id`
  ).all(`-${days} days`) as Record<string, unknown>[];
  const head = ["order", "paid_at", "status", "product", "list_usd", "discount_usd", "credit_usd", "charged_usd", "charged_uzs", "promo_code", "provider", "customer", "brand"];
  const usd = (c: unknown) => (Number(c ?? 0) / 100).toFixed(2);
  const lines = rows.map((r) => [
    r.id, r.paid_at, r.status, r.kind === "placement" && String(r.meta).includes('"launchBoost":true') ? "placement+launch_week" : r.kind,
    usd(r.list_cents ?? r.amount_cents), usd(r.discount_cents), usd(r.credit_cents), usd(r.amount_cents), r.amount_uzs, r.promo_code, r.provider, r.email, r.brand,
  ].map(cell).join(","));
  return new Response([head.join(","), ...lines].join("\n") + "\n", {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="revenue-${days}d.csv"` },
  });
});
