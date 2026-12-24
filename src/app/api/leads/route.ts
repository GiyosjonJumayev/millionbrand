import { handle, HttpError } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { limit, clientIp } from "@/lib/ratelimit";
import { campaignLead } from "@/lib/campaigns";
import { recordTap, visitorKey } from "@/lib/leads";

const TAPS = new Set(["whatsapp", "call", "website", "map", "telegram", "link"]);

// A visitor tapped WhatsApp, the phone number, the website or the map on a brand page. Anonymous; sent with keepalive.
export const POST = handle(async (req: Request) => {
  limit(req, "lead-tap", 60, 10 * 60);
  const { brandId, kind, campaign } = await req.json();
  if (!TAPS.has(String(kind))) throw new HttpError(400, "Unknown event.");
  const brand = brandById(Number(brandId));
  if (!brand || brand.status !== "live") throw new HttpError(404, "Brand not found.");
  const counted = await recordTap(brand, kind, visitorKey(clientIp(req), req.headers.get("user-agent") ?? ""));
  if (counted) campaignLead(brand.id, campaign);
  return Response.json({ ok: true, counted });
});
