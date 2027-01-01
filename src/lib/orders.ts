import { db } from "./db";

export type OrderLine = { id: number; status: string; amount_cents: number; units: number; created_at: string; brand: string; brand_id: number; w: number; h: number; kind: string; meta: string; invoiced: number };

/** What one person ordered, newest first. */
export const ordersOf = (userId: number, limit = 50) =>
  db().prepare(
    `SELECT o.*, b.name brand, b.id brand_id, p.w, p.h, EXISTS (SELECT 1 FROM bank_invoices i WHERE i.order_id = o.id AND i.withdrawn_at IS NULL) invoiced FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id
     WHERE o.user_id = ? ORDER BY o.id DESC LIMIT ?`
  ).all(userId, limit) as OrderLine[];
