import { db } from "@/lib/db";
import { handle, HttpError } from "@/lib/auth";
import { limit, botCheck } from "@/lib/ratelimit";

const REASONS = ["fake", "misleading", "prohibited", "trademark", "other"];

export const POST = handle(async (req: Request) => {
  limit(req, "report", 5, 10 * 60);
  const body = await req.json();
  botCheck(body);
  const { brandId, reason, details } = body;
  if (!REASONS.includes(reason)) throw new HttpError(400, "Choose a reason.");
  db().prepare("INSERT INTO reports (brand_id, reason, details) VALUES (?,?,?)").run(Number(brandId), reason, String(details ?? "").slice(0, 2000));
  return Response.json({ ok: true });
});
