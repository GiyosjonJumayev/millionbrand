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
  for (const t of d.prepare("SELECT * FROM click_transactions ORDER BY id DESC LIMIT ?").all(limit) as { click_trans_id: string; order_id: number; amount: number; status: string; created_at: string; returned_at: string | null }[]) {
    const o = order(t.order_id);
    const issue: Issue = t.status === "completed" && o.status !== "paid" && o.status !== "refunded" ? "paidNotMarked" : t.status === "completed" && o.status === "refunded" && !t.returned_at ? "refundAtProvider" : null;
    rows.push({ provider: "click", ref: t.click_trans_id, order_id: t.order_id, brand: o.brand, created: t.created_at, amount: `${t.amount.toLocaleString("en-US")} UZS`, provider_status: t.returned_at ? "returned" : t.status, order_status: o.status, issue });
  }
  for (const p of d.prepare("SELECT * FROM payments WHERE provider IN ('stripe','demo') AND status != 'created' ORDER BY id DESC LIMIT ?").all(limit) as { provider: string; provider_ref: string; order_id: number; amount_cents: number; status: string; created_at: string }[]) {
    const o = order(p.order_id);
    rows.push({ provider: p.provider, ref: p.provider_ref, order_id: p.order_id, brand: o.brand, created: p.created_at, amount: `${(p.amount_cents / 100).toFixed(2)} USD`, provider_status: p.status, order_status: o.status, issue: p.status === "succeeded" && o.status !== "paid" ? "paidNotMarked" : null });
  }
  for (const p of d.prepare("SELECT p.*, i.amount_uzs, i.doc_no, i.paid_on, i.returned_at FROM payments p JOIN bank_invoices i ON i.order_id = p.order_id WHERE p.provider = 'bank' ORDER BY p.id DESC LIMIT ?").all(limit) as { order_id: number; status: string; amount_uzs: number; doc_no: string; paid_on: string; returned_at: string | null }[]) {
    const o = order(p.order_id);
    const issue: Issue = o.status === "refunded" ? (p.returned_at ? null : "refundAtProvider") : o.status !== "paid" ? "paidNotMarked" : null;
    rows.push({ provider: "bank", ref: `MB-${p.order_id}${p.doc_no ? ` / ${p.doc_no}` : ""}`, order_id: p.order_id, brand: o.brand, created: p.paid_on, amount: `${p.amount_uzs.toLocaleString("en-US")} UZS`, provider_status: p.returned_at ? "returned" : "received", order_status: o.status, issue });
  }
  // Paid orders that no provider confirmed.
  for (const o of d.prepare(
    `SELECT o.id, o.paid_at, o.amount_cents, b.name brand FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id
     WHERE o.status = 'paid' AND NOT EXISTS (SELECT 1 FROM payments y WHERE y.order_id = o.id AND y.status = 'succeeded')`
  ).all() as { id: number; paid_at: string; amount_cents: number; brand: string }[])
    rows.push({ provider: "—", ref: "—", order_id: o.id, brand: o.brand, created: o.paid_at ?? "", amount: `${(o.amount_cents / 100).toFixed(2)} USD`, provider_status: "—", order_status: "paid", issue: "noPayment" });

  return rows.sort((a, b) => (b.issue ? 1 : 0) - (a.issue ? 1 : 0) || b.created.localeCompare(a.created));
}

export type RefundDue = { order_id: number; brand: string; provider: string; amount: string; step: "refund" | "return" };

/**
 * Money that must go back to a buyer and hasn't yet:
 * "return" is refunded here, but Payme, Click or our bank account still holds the payment (send it back there);
 * "refund" was paid after the spot or date was gone, so the order itself must be refunded first.
 */
export function refundsDue(): RefundDue[] {
  const d = db();
  const uzs = (n: number) => `${n.toLocaleString("en-US")} UZS`;
  const brand = "JOIN orders o ON o.id = t.order_id JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id";
  const payme = d.prepare(`SELECT t.order_id, t.amount, b.name brand FROM payme_transactions t ${brand} WHERE t.state = 2 AND o.status = 'refunded'`).all() as { order_id: number; amount: number; brand: string }[];
  const click = d.prepare(`SELECT t.order_id, t.amount, b.name brand FROM click_transactions t ${brand} WHERE t.status = 'completed' AND t.returned_at IS NULL AND o.status = 'refunded'`).all() as { order_id: number; amount: number; brand: string }[];
  const bank = d.prepare(`SELECT t.order_id, t.amount_uzs amount, b.name brand FROM bank_invoices t ${brand} WHERE t.returned_at IS NULL AND o.status = 'refunded'
    AND EXISTS (SELECT 1 FROM payments y WHERE y.order_id = o.id AND y.provider = 'bank')`).all() as { order_id: number; amount: number; brand: string }[];
  const late = d.prepare(
    `SELECT DISTINCT o.id order_id, o.amount_cents, b.name brand, COALESCE((SELECT provider FROM payments y WHERE y.order_id = o.id AND y.status = 'succeeded' LIMIT 1), '') provider
     FROM audit_log a JOIN orders o ON o.id = a.entity_id JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id
     WHERE a.entity = 'order' AND a.action IN ('paid_after_expiry_needs_refund','spotlight_taken_needs_refund','ad_taken_needs_refund','setup_gone_needs_refund') AND o.status = 'paid'`
  ).all() as { order_id: number; amount_cents: number; brand: string; provider: string }[];
  return [
    ...late.map((r) => ({ order_id: r.order_id, brand: r.brand, provider: r.provider, amount: `$${(r.amount_cents / 100).toFixed(2)}`, step: "refund" as const })),
    ...payme.map((r) => ({ order_id: r.order_id, brand: r.brand, provider: "payme", amount: uzs(r.amount / 100), step: "return" as const })),
    ...click.map((r) => ({ order_id: r.order_id, brand: r.brand, provider: "click", amount: uzs(r.amount), step: "return" as const })),
    ...bank.map((r) => ({ order_id: r.order_id, brand: r.brand, provider: "bank", amount: uzs(r.amount), step: "return" as const })),
  ];
}
