import { db } from "@/lib/db";
import { handle, requireUser, HttpError } from "@/lib/auth";
import { releaseExpired } from "@/lib/inventory";
import { isEnabled, PROVIDER_NAMES, startCheckout, type ProviderId } from "@/lib/payments";
import { marketOf, providersFor } from "@/lib/markets";
import { report } from "@/lib/problems";
import { invoiced } from "@/lib/bank";
import { isLocale } from "@/i18n/config";

// The buyer picked a payment method on the checkout page: returns where to send them.
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const { orderId, provider, lang } = await req.json();
  if (!isEnabled(String(provider)) || provider === "demo") throw new HttpError(404, "Not available.");
  releaseExpired();
  const o = db().prepare(
    "SELECT o.id, o.amount_cents, o.amount_uzs, o.units, o.status, b.name brand, b.country FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id WHERE o.id = ? AND o.user_id = ?"
  ).get(Number(orderId), user.id) as { id: number; amount_cents: number; amount_uzs: number; units: number; status: string; brand: string; country: string } | undefined;
  if (!o) throw new HttpError(404, "Order not found.");
  // Payme and Click take Uzbek cards only: other countries' brands pay by card.
  if (!(providersFor(marketOf(o.country)) as string[]).includes(provider)) throw new HttpError(404, "Not available.");
  if (o.status !== "pending") throw new HttpError(409, "This order can no longer be paid.");
  if (invoiced(o.id)) throw new HttpError(409, "This order has an invoice for a bank transfer.");
  const l = isLocale(lang) ? lang : "uz";
  const site = process.env.SITE_URL ?? new URL(req.url).origin;
  const c = await startCheckout(provider, o, `${site}/${l}`, l).catch((e) => {
    console.error("checkout failed", provider, e);
    report("checkout", { key: provider, vars: { provider: PROVIDER_NAMES[provider as ProviderId] }, detail: e instanceof Error ? e.message : String(e) });
    throw new HttpError(502, "Something went wrong. Please try again.");
  });
  db().prepare("INSERT OR IGNORE INTO payments (order_id, provider, provider_ref, amount_cents, status) VALUES (?,?,?,?, 'created')").run(o.id, provider, c.ref, o.amount_cents);
  return Response.json({ url: c.url });
});
