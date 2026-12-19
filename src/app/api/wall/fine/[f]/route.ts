import { cacheHeaders, FINES, jsonResponse, notModified, wallFine, wallVersion } from "@/lib/wall";

export const dynamic = "force-dynamic";

/** The small blocks (under 16 units) touching one 25 × 25 tile of the wall. */
export async function GET(req: Request, ctx: RouteContext<"/api/wall/fine/[f]">) {
  const f = Number((await ctx.params).f);
  if (!Number.isInteger(f) || f < 0 || f >= FINES * FINES) return Response.json({ error: "Unknown tile." }, { status: 404 });
  const v = wallVersion();
  if (notModified(req, v)) return new Response(null, { status: 304, headers: cacheHeaders(req, v, "application/json") });
  const { version, body } = wallFine(f);
  return jsonResponse(body, cacheHeaders(req, version, "application/json"));
}
