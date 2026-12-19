import { cacheHeaders, jsonResponse, notModified, TILES, wallTile, wallVersion } from "@/lib/wall";

export const dynamic = "force-dynamic";

/** Every live block touching one 100 × 100 tile of the wall. */
export async function GET(req: Request, ctx: RouteContext<"/api/wall/tile/[t]">) {
  const t = Number((await ctx.params).t);
  if (!Number.isInteger(t) || t < 0 || t >= TILES * TILES) return Response.json({ error: "Unknown tile." }, { status: 404 });
  const v = wallVersion();
  if (notModified(req, v)) return new Response(null, { status: 304, headers: cacheHeaders(req, v, "application/json") });
  const { version, body } = wallTile(t);
  return jsonResponse(body, cacheHeaders(req, version, "application/json"));
}
