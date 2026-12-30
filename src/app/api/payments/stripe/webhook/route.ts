import { revalidatePath } from "next/cache";
import { markOrderPaid } from "@/lib/inventory";
import { verifyStripeSignature } from "@/lib/payments";
import { paymentRefused, watchPayments } from "@/lib/problems";

// Stripe calls this after checkout. Only a correctly signed event can mark an order paid.
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  const payload = await req.text();
  if (!secret || !verifyStripeSignature(payload, req.headers.get("stripe-signature"), secret)) {
    if (secret) paymentRefused("Stripe");
    return new Response("Bad signature", { status: 400 });
  }
  const event = JSON.parse(payload);
  if (event.type === "checkout.session.completed" && event.data.object.payment_status === "paid") {
    const orderId = Number(event.data.object.metadata?.order_id);
    if (orderId) await watchPayments("Stripe", () => markOrderPaid(orderId, "stripe", event.data.object.id));
    revalidatePath("/[lang]", "page");
  }
  return Response.json({ received: true });
}
