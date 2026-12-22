import { db } from "@/lib/db";
import { handle, HttpError } from "@/lib/auth";
import { track } from "@/lib/brands";

export const POST = handle(async (req: Request) => {
  const { brandId, name, email, message } = await req.json();
  const n = String(name ?? "").trim(), e = String(email ?? "").trim(), m = String(message ?? "").trim();
  if (!n || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || m.length < 5) throw new HttpError(400, "Please fill in your name, a valid email and a message.");
  db().prepare("INSERT INTO enquiries (brand_id, name, email, message) VALUES (?,?,?,?)").run(Number(brandId), n.slice(0, 80), e.slice(0, 120), m.slice(0, 2000));
  track([Number(brandId)], "contact_click");
  return Response.json({ ok: true });
});
