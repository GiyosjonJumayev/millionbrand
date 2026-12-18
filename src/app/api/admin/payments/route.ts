import { handle, requireAdmin } from "@/lib/auth";
import { reconcile } from "@/lib/reconcile";

// Reconciliation report as CSV, for accounting.
export const GET = handle(async () => {
  await requireAdmin();
  const cols = ["created", "order_id", "brand", "provider", "ref", "amount", "provider_status", "order_status", "issue"] as const;
  // Quote every cell; a leading = + - @ is neutralised so spreadsheets don't run it as a formula.
  const q = (v: unknown) => `"${String(v ?? "").replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`;
  const csv = [cols.join(","), ...reconcile(5000).map((r) => cols.map((c) => q(r[c])).join(","))].join("\n");
  return new Response(csv + "\n", { headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="payments.csv"' } });
});
