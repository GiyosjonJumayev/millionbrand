import { db } from "@/lib/db";
import { handle, requireUser, HttpError } from "@/lib/auth";
import { markOrderPaid, releaseExpired } from "@/lib/inventory";
import { provider } from "@/lib/payments";

// Test checkout only. In production this route is disabled and a provider webhook confirms payment.
export const POST = handle(async (req: Request) => {
  if (provider !== "demo") throw new HttpError(404, "Not available.");
  const user = await requireUser();
  const { orderId } = await req.json();
  releaseExpired();
  const o = db().prepare("SELECT id, status FROM orders WHERE id = ? AND user_id = ?").get(Number(orderId), user.id) as { id: number; status: string } | undefined;
  if (!o) throw new HttpError(404, "Order not found.");
  if (o.status === "expired") throw new HttpError(410, "Your 15-minute hold ran out. Please choose your spot again.");
  if (o.status !== "pending" && o.status !== "paid") throw new HttpError(409, "This order can no longer be paid.");
  const ref = (db().prepare("SELECT provider_ref FROM payments WHERE order_id = ? ORDER BY id DESC").get(o.id) as { provider_ref: string } | undefined)?.provider_ref ?? `demo_${o.id}`;
  return Response.json(markOrderPaid(o.id, "demo", ref));
});
