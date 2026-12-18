import { db } from "@/lib/db";
import { handle, HttpError } from "@/lib/auth";

const REASONS = ["fake", "misleading", "prohibited", "trademark", "other"];

export const POST = handle(async (req: Request) => {
  const { brandId, reason, details } = await req.json();
  if (!REASONS.includes(reason)) throw new HttpError(400, "Choose a reason.");
  db().prepare("INSERT INTO reports (brand_id, reason, details) VALUES (?,?,?)").run(Number(brandId), reason, String(details ?? "").slice(0, 2000));
  return Response.json({ ok: true });
});
