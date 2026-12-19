import { jsonResponse, wallSummary } from "@/lib/wall";

export const dynamic = "force-dynamic";

/** Wall summary: version, held areas and the big blocks. See src/lib/wall.ts. */
export async function GET(req: Request) {
  return jsonResponse(wallSummary().body, { "Cache-Control": "public, max-age=2" });
}
