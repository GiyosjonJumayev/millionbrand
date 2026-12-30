import { after } from "next/server";
import { handle, HttpError, requireUser } from "@/lib/auth";
import { announceBooking, book, moveBooking, saveBooking, servicesOf, tellCustomer } from "@/lib/booking";
import { brandById } from "@/lib/brands";
import { siteUrl } from "@/lib/mail";
import { limit } from "@/lib/ratelimit";
import { canManage } from "@/lib/team";
import { translateLater } from "@/lib/translate";

async function owned(ctx: RouteContext<"/api/brands/[id]/bookings">) {
  const user = await requireUser();
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  return { user, brand };
}

// Saves the booking settings and services.
export const PUT = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/bookings">) => {
  const { user, brand } = await owned(ctx);
  limit(req, "booking-settings", 120, 60 * 60, String(user.id));
  saveBooking(brand, user, await req.json());
  after(() => translateLater(brand.id));
  return Response.json({ ok: true, services: servicesOf(brand.id) });
});

// The owner writes down a booking made by phone or in person.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/bookings">) => {
  const { user, brand } = await owned(ctx);
  limit(req, "booking-add", 200, 60 * 60, String(user.id));
  const made = book(brand, await req.json(), user);
  const site = siteUrl(req);
  after(() => announceBooking(made, site));
  return Response.json({ id: made.id });
});

// { id, action }: confirm, decline, cancel, done or missed. The customer hears about the first three.
export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/bookings">) => {
  const { user, brand } = await owned(ctx);
  const { id, action } = await req.json();
  const x = moveBooking(brand.id, user.id, Number(id), action);
  const site = siteUrl(req);
  if (x.status === "confirmed" || x.status === "declined" || x.status === "cancelled") { const key = x.status; after(() => tellCustomer(x, key, site)); }
  return Response.json({ ok: true, status: x.status });
});
