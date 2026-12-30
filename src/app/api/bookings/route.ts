import { after } from "next/server";
import { currentUser, handle, HttpError, langFrom } from "@/lib/auth";
import { announceBooking, book, canBook, timesFor } from "@/lib/booking";
import { brandById } from "@/lib/brands";
import { campaignLead } from "@/lib/campaigns";
import { siteUrl } from "@/lib/mail";
import { botCheck, limit } from "@/lib/ratelimit";
import { canManage } from "@/lib/team";

// Free times of a service: ?brand=1&service=2&from=2027-01-05. The brand's own team can look before the page is live or paid.
export const GET = handle(async (req: Request) => {
  limit(req, "booking-times", 240, 10 * 60);
  const q = new URL(req.url).searchParams;
  const brand = brandById(Number(q.get("brand")));
  if (!brand || (!canBook(brand) && !canManage(await currentUser(), brand))) throw new HttpError(404, "Brand not found.");
  return Response.json(timesFor(brand, q.get("service"), q.get("from")), { headers: { "Cache-Control": "no-store" } });
});

// A customer books a time. The answer holds the private link where they can see or cancel it.
export const POST = handle(async (req: Request) => {
  // Phone networks put many people behind one address, so this only stops floods; one number holds three bookings at most.
  limit(req, "booking", 20, 60 * 60);
  const body = await req.json();
  botCheck(body);
  const brand = brandById(Number(body.brandId));
  if (!brand || brand.status !== "live") throw new HttpError(404, "Brand not found.");
  const made = book(brand, { ...body, lang: langFrom(req) });
  campaignLead(brand.id, body.campaign);
  const site = siteUrl(req);
  after(() => announceBooking(made, site));
  return Response.json({ token: made.token, status: made.status });
});
