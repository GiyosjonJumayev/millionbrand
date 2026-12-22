import { db } from "./db";

export type Issue = "paidNotMarked" | "noPayment" | "refundAtProvider" | null;
export type PayRow = {
  provider: string; ref: string; order_id: number; brand: string; created: string;
  amount: string; provider_status: string; order_status: string; issue: Issue;
};

/**
 * Every payment record from every provider next to its order, with mismatches flagged:
 * money taken but order not paid, order paid with no confirmed payment, or refunded here
 * while the provider still shows it paid.
 */
export function reconcile(limit = 300): PayRow[] {
  const d = db();
  const rows: PayRow[] = [];
  const order = (id: number) => d.prepare("SELECT o.status, b.name brand FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id WHERE o.id = ?").get(id) as { status: string; brand: string };

  for (const t of d.prepare("SELECT * FROM payme_transactions ORDER BY id DESC LIMIT ?").all(limit) as { paycom_id: string; order_id: number; amount: number; state: number; create_time: number }[]) {
    const o = order(t.order_id);
    const issue: Issue = t.state === 2 && o.status !== "paid" && o.status !== "refunded" ? "paidNotMarked" : t.state === 2 && o.status === "refunded" ? "refundAtProvider" : null;
    rows.push({ provider: "payme", ref: t.paycom_id, order_id: t.order_id, brand: o.brand, created: new Date(t.create_time).toISOString(), amount: `${(t.amount / 100).toLocaleString("en-US")} UZS`, provider_status: String(t.state), order_status: o.status, issue });
  }
  for (const t of d.prepare("SELECT * FROM click_transactions ORDER BY id DESC LIMIT ?").all(limit) as { click_trans_id: string; order_id: number; amount: number; status: string; created_at: string }[]) {
    const o = order(t.order_id);
    const issue: Issue = t.status === "completed" && o.status !== "paid" && o.status !== "refunded" ? "paidNotMarked" : t.status === "completed" && o.status === "refunded" ? "refundAtProvider" : null;
    rows.push({ provider: "click", ref: t.click_trans_id, order_id: t.order_id, brand: o.brand, created: t.created_at, amount: `${t.amount.toLocaleString("en-US")} UZS`, provider_status: t.status, order_status: o.status, issue });
  }
  for (const p of d.prepare("SELECT * FROM payments WHERE provider IN ('stripe','demo') AND status != 'created' ORDER BY id DESC LIMIT ?").all(limit) as { provider: string; provider_ref: string; order_id: number; amount_cents: number; status: string; created_at: string }[]) {
    const o = order(p.order_id);
    rows.push({ provider: p.provider, ref: p.provider_ref, order_id: p.order_id, brand: o.brand, created: p.created_at, amount: `${(p.amount_cents / 100).toFixed(2)} USD`, provider_status: p.status, order_status: o.status, issue: p.status === "succeeded" && o.status !== "paid" ? "paidNotMarked" : null });
  }
  // Paid orders that no provider confirmed.
  for (const o of d.prepare(
    `SELECT o.id, o.paid_at, o.amount_cents, b.name brand FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id
     WHERE o.status = 'paid' AND NOT EXISTS (SELECT 1 FROM payments y WHERE y.order_id = o.id AND y.status = 'succeeded')`
  ).all() as { id: number; paid_at: string; amount_cents: number; brand: string }[])
    rows.push({ provider: "—", ref: "—", order_id: o.id, brand: o.brand, created: o.paid_at ?? "", amount: `${(o.amount_cents / 100).toFixed(2)} USD`, provider_status: "—", order_status: "paid", issue: "noPayment" });

  return rows.sort((a, b) => (b.issue ? 1 : 0) - (a.issue ? 1 : 0) || b.created.localeCompare(a.created));
}
