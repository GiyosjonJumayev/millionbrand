import type { NextRequest } from "next/server";
import { handle } from "@/lib/auth";
import { mapPoints, validLatLng } from "@/lib/geo";
import { CATEGORIES } from "@/lib/config";

// Brands for the map. ?lat=&lng= sorts by distance from the visitor (the position is used for this answer only).
export const GET = handle(async (req: NextRequest) => {
  const p = req.nextUrl.searchParams;
  const category = CATEGORIES.some((c) => c.slug === p.get("category")) ? p.get("category")! : "";
  const near = validLatLng(p.get("lat"), p.get("lng"));
  const r = mapPoints({ category, q: (p.get("q") ?? "").slice(0, 80), near, limit: Math.min(Number(p.get("limit")) || 2000, 2000) });
  return Response.json(r, { headers: { "Cache-Control": near ? "private, no-store" : "public, max-age=30" } });
});
