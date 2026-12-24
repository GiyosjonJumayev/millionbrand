import { handle, requireAdmin, HttpError } from "@/lib/auth";
import { refundOrder } from "@/lib/inventory";
import { returnMoney } from "@/lib/payments";
import { audit, db } from "@/lib/db";

// Admin refund: frees the space and records the refund. Stripe money goes back automatically;
// Payme and Click refunds are made in their merchant cabinets. Payme then calls us back; Click
// doesn't, so the admin ticks it off with { returned: true }.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/admin/orders/[id]/refund">) => {
  const admin = await requireAdmin();
  const id = Number((await ctx.params).id);
  const { note, returned } = await req.json().catch(() => ({ note: "", returned: false }));
  if (returned) {
    const r = db().prepare(
      `UPDATE click_transactions SET returned_at = datetime('now') WHERE order_id = ? AND status = 'completed' AND returned_at IS NULL
       AND EXISTS (SELECT 1 FROM orders o WHERE o.id = order_id AND o.status = 'refunded')`
    ).run(id);
    if (!r.changes) throw new HttpError(404, "Not available.");
    audit(admin.id, "click_money_returned", "order", id);
    return Response.json({ ok: true });
  }
  const r = refundOrder(id, admin.id, String(note ?? "").slice(0, 500));
  return Response.json({ ok: true, manual: await returnMoney(r.payments) });
});
