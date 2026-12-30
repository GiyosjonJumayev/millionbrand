import { db } from "@/lib/db";
import { databaseDown } from "@/lib/problems";

export const dynamic = "force-dynamic";
const started = Date.now();

/** For load balancers and uptime monitors: 200 when the database answers, 503 when it doesn't. */
export async function GET() {
  try {
    db().prepare("SELECT 1").get();
    return Response.json({ ok: true, uptime: Math.round((Date.now() - started) / 1000) }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    databaseDown(e);
    return Response.json({ ok: false }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
