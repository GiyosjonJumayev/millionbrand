import { db } from "@/lib/db";
import { handle, HttpError } from "@/lib/auth";

/** Where a brand sits on the wall: its largest live block, for "find on the wall" and ?at= links. */
export const GET = handle(async (req: Request) => {
  const slug = new URL(req.url).searchParams.get("slug") ?? "";
  if (!/^[a-z0-9-]{1,100}$/.test(slug)) throw new HttpError(404, "Not found.");
  const p = db().prepare(
    `SELECT p.x, p.y, p.w, p.h FROM placements p JOIN brands b ON b.id = p.brand_id
     WHERE b.slug = ? AND b.status = 'live' AND p.status = 'live' ORDER BY p.w * p.h DESC LIMIT 1`
  ).get(slug) as { x: number; y: number; w: number; h: number } | undefined;
  if (!p) throw new HttpError(404, "Not found.");
  return Response.json(p, { headers: { "Cache-Control": "public, max-age=30" } });
});
