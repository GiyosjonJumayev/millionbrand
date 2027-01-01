import crypto from "node:crypto";
import { demoMode } from "./mode";
import { report } from "./problems";

/**
 * Payment providers. The rule from the concept doc: never publish until the provider
 * confirms payment on the server. No provider marks an order paid from the browser.
 *
 * PAYMENT_PROVIDERS is a comma-separated list of the methods offered at checkout:
 *   demo    built-in test checkout, no real money (the default on a try-out copy, never offered on the real site: lib/mode.ts)
 *   payme   Payme (Paycom) Merchant API; needs PAYME_MERCHANT_ID and PAYME_KEY
 *   click   Click SHOP API; needs CLICK_SERVICE_ID, CLICK_MERCHANT_ID and CLICK_SECRET_KEY
 *   stripe  Stripe Checkout in US dollars; needs STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET
 * Payme and Click charge in so'm (see UZS_PER_USD); Stripe charges in US dollars.
 * The older single PAYMENT_PROVIDER variable still works.
 */
export type ProviderId = "demo" | "payme" | "click" | "stripe";
export const PROVIDER_NAMES: Record<ProviderId, string> = { payme: "Payme", click: "Click", stripe: "Stripe", demo: "Test" };
const ALL: ProviderId[] = ["payme", "click", "stripe", "demo"];

export function enabledProviders(): ProviderId[] {
  const raw = process.env.PAYMENT_PROVIDERS ?? process.env.PAYMENT_PROVIDER ?? (demoMode() ? "demo" : "");
  const set = new Set(raw.split(",").map((s) => s.trim().toLowerCase()));
  const list = ALL.filter((p) => set.has(p) && (p !== "demo" || demoMode()));
  return list.length || !demoMode() ? list : ["demo"];
}
export const isEnabled = (p: string): p is ProviderId => (enabledProviders() as string[]).includes(p);

type Order = { id: number; amount_cents: number; amount_uzs: number; units: number; brand: string };

/** Returns the address to send the buyer to. `base` is the site origin plus language, e.g. https://x.uz/ru */
export async function startCheckout(p: ProviderId, o: Order, base: string, lang: string): Promise<{ url: string; ref: string }> {
  const back = `${base}/dashboard?paid=${o.id}`;
  if (p === "payme") {
    const merchant = process.env.PAYME_MERCHANT_ID;
    if (!merchant) throw new Error("PAYME_MERCHANT_ID is not set");
    // Payme's GET checkout: parameters joined with ";" and base64-encoded. Amount in tiyin.
    const params = [`m=${merchant}`, `ac.order_id=${o.id}`, `a=${o.amount_uzs * 100}`, `l=${["uz", "ru", "en"].includes(lang) ? lang : lang === "kk" ? "ru" : "en"}`, `c=${back}`].join(";");
    const host = process.env.PAYME_CHECKOUT_URL ?? "https://checkout.paycom.uz";
    return { url: `${host}/${Buffer.from(params).toString("base64")}`, ref: `payme_${o.id}` };
  }
  if (p === "click") {
    const q = new URLSearchParams({
      service_id: process.env.CLICK_SERVICE_ID ?? "",
      merchant_id: process.env.CLICK_MERCHANT_ID ?? "",
      amount: o.amount_uzs.toFixed(2),
      transaction_param: String(o.id),
      return_url: back,
    });
    return { url: `https://my.click.uz/services/pay?${q}`, ref: `click_${o.id}` };
  }
  if (p === "stripe") {
    const key = process.env.STRIPE_SECRET_KEY;
    if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
    const body = new URLSearchParams({
      mode: "payment",
      success_url: back,
      cancel_url: `${base}/checkout/${o.id}`,
      client_reference_id: String(o.id),
      "metadata[order_id]": String(o.id),
      "line_items[0][quantity]": "1",
      "line_items[0][price_data][currency]": "usd",
      "line_items[0][price_data][unit_amount]": String(o.amount_cents),
      "line_items[0][price_data][product_data][name]": `Million Brands: ${o.units.toLocaleString("en-US")} units for ${o.brand}`,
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
  return { url: `${base}/checkout/${o.id}`, ref: `demo_${o.id}_${crypto.randomBytes(6).toString("hex")}` };
}

/** Refunds a Stripe Checkout payment in full. */
export async function stripeRefund(sessionId: string) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw new Error("STRIPE_SECRET_KEY is not set");
  const auth = { Authorization: `Bearer ${key}` };
  const s = await (await fetch(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(sessionId)}`, { headers: auth })).json();
  if (!s.payment_intent) throw new Error("Stripe session has no payment");
  const res = await fetch("https://api.stripe.com/v1/refunds", {
    method: "POST",
    headers: { ...auth, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ payment_intent: s.payment_intent }),
  });
  if (!res.ok) throw new Error((await res.json()).error?.message ?? "Stripe refund failed");
}

/**
 * Sends money back for refunded payments. Stripe does it here; Payme and Click refunds are made by hand in
 * their merchant cabinets, and bank transfers from our own bank account, so their names are returned. Admins see those until they are done (refundsDue).
 */
export async function returnMoney(payments: { provider: string; provider_ref: string }[]): Promise<string[]> {
  const manual: string[] = [];
  for (const p of payments) {
    if (p.provider === "stripe") await stripeRefund(p.provider_ref).catch((e) => {
      console.error("stripe refund", e);
      report("refund", { vars: { provider: "Stripe" }, detail: e instanceof Error ? e.message : String(e) });
      manual.push("stripe");
    });
    else if (p.provider === "payme" || p.provider === "click" || p.provider === "bank") manual.push(p.provider);
  }
  return manual;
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

/** Constant-time string comparison for shared secrets. */
export function safeEqual(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}
