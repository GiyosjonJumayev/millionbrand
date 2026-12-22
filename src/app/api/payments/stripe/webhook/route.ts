import { revalidatePath } from "next/cache";
import { markOrderPaid } from "@/lib/inventory";
import { verifyStripeSignature } from "@/lib/payments";

// Stripe calls this after checkout. Only a correctly signed event can mark an order paid.
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const payload = await req.text();
  if (!secret || !verifyStripeSignature(payload, req.headers.get("stripe-signature"), secret))
    return new Response("Bad signature", { status: 400 });
  const event = JSON.parse(payload);
  if (event.type === "checkout.session.completed" && event.data.object.payment_status === "paid") {
    const orderId = Number(event.data.object.metadata?.order_id);
    if (orderId) markOrderPaid(orderId, "stripe", event.data.object.id);
    revalidatePath("/[lang]", "page");
  }
  return Response.json({ received: true });
}
