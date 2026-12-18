import type { NextRequest } from "next/server";
import { handle, HttpError } from "@/lib/auth";
import { isFree, suggestSpot, validateRect } from "@/lib/inventory";

export const dynamic = "force-dynamic";

// ?w=&h= finds the nearest free spot; add &x=&y= to check one exact spot instead.
export const GET = handle(async (req: NextRequest) => {
  const p = req.nextUrl.searchParams;
  const w = Number(p.get("w")), h = Number(p.get("h"));
  if (p.has("x")) {
    const r = { x: Number(p.get("x")), y: Number(p.get("y")), w, h };
    validateRect(r);
    return Response.json({ free: isFree(r) });
  }
  validateRect({ x: 0, y: 0, w, h });
  const spot = suggestSpot(w, h, Number(p.get("cx") ?? 500), Number(p.get("cy") ?? 500), p.get("zone") === "centre" ? "centre" : "standard");
  if (!spot) throw new HttpError(404, "No free space of that size is left.");
  return Response.json(spot);
});
