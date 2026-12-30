import { handle, HttpError, requireAdmin } from "@/lib/auth";
import { cancelInvoice, extendInvoice, transferArrived } from "@/lib/bank";
import { releaseExpired } from "@/lib/inventory";
import { tellInvoiceBuyer } from "@/lib/notices";

// { action: "paid", paidOn, docNo } once the money is in our account; "extend" gives more days; "cancel" releases the order.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/admin/transfers/[id]">) => {
  const admin = await requireAdmin();
  const id = Number((await ctx.params).id);
  const b = await req.json();
  releaseExpired();
  if (b.action === "paid") return Response.json({ ok: true, ...transferArrived(admin.id, id, b) });
  if (b.action === "extend") {
    const due = extendInvoice(admin.id, id);
    await tellInvoiceBuyer(id, "extended");
    return Response.json({ ok: true, due });
  }
  if (b.action === "cancel") {
    cancelInvoice(admin.id, id);
    await tellInvoiceBuyer(id, "cancelled");
    return Response.json({ ok: true });
  }
  throw new HttpError(400, "Unknown action.");
});
