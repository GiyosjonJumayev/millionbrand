import { cacheHeaders, lensOf, notModified, wallOverview, wallVersion } from "@/lib/wall";

export const dynamic = "force-dynamic";

/** The whole wall as a 1000 × 1000 PNG, one pixel per unit. ?category= and ?city= fade other brands. */
export async function GET(req: Request) {
  const v = wallVersion();
  if (notModified(req, v)) return new Response(null, { status: 304, headers: cacheHeaders(req, v, "image/png") });
  const { version, png } = await wallOverview(lensOf(new URL(req.url).searchParams));
  return new Response(new Uint8Array(png), { headers: cacheHeaders(req, version, "image/png") });
}
