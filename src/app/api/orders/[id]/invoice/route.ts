import { handle, requireUser } from "@/lib/auth";
import { requestInvoice, withdrawInvoice } from "@/lib/bank";
import { RESERVATION_MINUTES } from "@/lib/config";
import { releaseExpired } from "@/lib/inventory";
import { tellInvoiceAdmins, tellInvoiceBuyer } from "@/lib/notices";
import { limit } from "@/lib/ratelimit";

// A company pays by bank transfer: its details make the invoice and contract. Sent again, it corrects them.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/orders/[id]/invoice">) => {
  const user = await requireUser();
  limit(req, "invoice", 20, 60 * 60, String(user.id));
  const id = Number((await ctx.params).id);
  const body = await req.json();
  releaseExpired();
  const { fresh } = requestInvoice(user, id, body);
  if (fresh) await Promise.all([tellInvoiceBuyer(id, "issued"), tellInvoiceAdmins(id)]);
  return Response.json({ ok: true });
});

// The buyer goes back to paying another way.
export const DELETE = handle(async (_req: Request, ctx: RouteContext<"/api/orders/[id]/invoice">) => {
  const user = await requireUser();
  withdrawInvoice(user.id, Number((await ctx.params).id), RESERVATION_MINUTES);
  return Response.json({ ok: true });
});
