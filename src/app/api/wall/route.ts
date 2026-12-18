import { wallData } from "@/lib/brands";
import { releaseExpired } from "@/lib/inventory";

export const dynamic = "force-dynamic";

export async function GET() {
  releaseExpired();
  return Response.json(wallData(), { headers: { "Cache-Control": "public, max-age=10" } });
}
