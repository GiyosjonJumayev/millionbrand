import { handle, requireAdmin } from "@/lib/auth";
import { refundOrder } from "@/lib/inventory";
import { stripeRefund } from "@/lib/payments";

// Admin refund: frees the space and records the refund. Stripe money goes back automatically;
// Payme and Click refunds are made in their merchant cabinets (Payme then calls us back,
// which is handled as already refunded).
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/admin/orders/[id]/refund">) => {
  const admin = await requireAdmin();
  const id = Number((await ctx.params).id);
  const { note } = await req.json().catch(() => ({ note: "" }));
  const r = refundOrder(id, admin.id, String(note ?? "").slice(0, 500));
  const manual: string[] = [];
  for (const p of r.payments) {
    if (p.provider === "stripe") await stripeRefund(p.provider_ref);
    else if (p.provider !== "demo") manual.push(p.provider);
  }
  return Response.json({ ok: true, manual });
});
