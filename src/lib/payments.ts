import crypto from "node:crypto";

/**
 * Payment providers. The rule from the concept doc: never publish until the provider
 * confirms payment on the server. Both providers below only mark an order paid from
 * server-side confirmation (the demo confirm endpoint, or a signed Stripe webhook).
 *
 * PAYMENT_PROVIDER=demo   (default) a built-in test checkout, no real money.
 * PAYMENT_PROVIDER=stripe Stripe Checkout; needs STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET.
 * Local providers for Uzbekistan (Payme, Click, Uzum) plug in the same way: create a
 * checkout URL, then confirm from their server callback.
 */

export const provider = (process.env.PAYMENT_PROVIDER ?? "demo") as "demo" | "stripe";

export async function createCheckout(o: { orderId: number; amountCents: number; units: number; brandName: string; baseUrl: string }) {
  if (provider === "stripe") {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
    const body = new URLSearchParams({
      mode: "payment",
      success_url: `${o.baseUrl}/dashboard?paid=${o.orderId}`,
      cancel_url: `${o.baseUrl}/checkout/${o.orderId}`,
      client_reference_id: String(o.orderId),
      "metadata[order_id]": String(o.orderId),
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": String(o.amountCents),
      "line_items[0][price_data][product_data][name]": `Million Brands placement: ${o.units.toLocaleString()} units for ${o.brandName}`,
    });
    const res = await fetch("https://api.stripe.com/v1/checkout/sessions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message ?? "Stripe error");
    return { url: json.url as string, ref: json.id as string };
  }
  return { url: `${o.baseUrl}/checkout/${o.orderId}`, ref: `demo_${o.orderId}_${crypto.randomBytes(6).toString("hex")}` };
}

/** Verifies a Stripe-Signature header (v1 HMAC-SHA256 over "timestamp.payload"). */
export function verifyStripeSignature(payload: string, header: string | null, secret: string, toleranceSec = 300): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(header.split(",").map((kv) => kv.split("=") as [string, string]));
  const t = Number(parts.t);
  if (!t || Math.abs(Date.now() / 1000 - t) > toleranceSec) return false;
  const expected = crypto.createHmac("sha256", secret).update(`${t}.${payload}`).digest("hex");
  const sigs = header.split(",").filter((p) => p.startsWith("v1=")).map((p) => p.slice(3));
  return sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
}
