import { db } from "@/lib/db";
import { handle, requireUser, HttpError } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { reserve } from "@/lib/inventory";
import { createCheckout } from "@/lib/payments";
import { canManage } from "@/lib/team";
import { isLocale, DEFAULT_LOCALE } from "@/i18n/config";

// Holds the chosen area for 15 minutes and opens a checkout.
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const { brandId, x, y, w, h, lang } = await req.json();
  const brand = brandById(Number(brandId));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  const r = reserve(user.id, brand.id, { x: Number(x), y: Number(y), w: Number(w), h: Number(h) });
  const order = db().prepare("SELECT * FROM orders WHERE id = ?").get(r.orderId) as { amount_cents: number; units: number };
  // Payment pages come back to the buyer's language.
  const base = `${new URL(req.url).origin}/${isLocale(lang) ? lang : DEFAULT_LOCALE}`;
  const checkout = await createCheckout({ orderId: r.orderId, amountCents: order.amount_cents, units: order.units, brandName: brand.name, baseUrl: base });
  db().prepare("INSERT INTO payments (order_id, provider, provider_ref, amount_cents, status) VALUES (?,?,?,?, 'created')").run(
    r.orderId, process.env.PAYMENT_PROVIDER ?? "demo", checkout.ref, order.amount_cents
  );
  return Response.json({ ...r, checkoutUrl: checkout.url });
});
