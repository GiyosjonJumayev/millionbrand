import { db, audit } from "@/lib/db";
import { handle, HttpError, requireAdmin } from "@/lib/auth";

/**
 * Treasure hunt: partner brands hide prizes on their pages for a few days. Visitors get
 * hints on the home page and find the prizes by exploring the wall.
 * { action: "create", name, starts, ends } | { action: "spot", huntId, slug, hint, prize, code } | { action: "end", huntId }
 */
export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const b = await req.json();
  const d = db();
  const date = (s: unknown) => (/^\d{4}-\d{2}-\d{2}$/.test(String(s ?? "")) ? String(s) : null);
  if (b.action === "create") {
    const name = String(b.name ?? "").trim().slice(0, 80);
    const starts = date(b.starts), ends = date(b.ends);
    if (name.length < 3 || !starts || !ends || ends < starts) throw new HttpError(400, "Give the hunt a name and valid dates.");
    const id = Number(d.prepare("INSERT INTO hunts (name, starts_at, ends_at) VALUES (?, ?, ?)").run(name, `${starts} 00:00:00`, `${ends} 23:59:59`).lastInsertRowid);
    audit(admin.id, "hunt_create", "hunt", id, { name, starts, ends });
    return Response.json({ ok: true, id });
  }
  if (b.action === "spot") {
    const brand = d.prepare("SELECT id FROM brands WHERE slug = ? AND status = 'live'").get(String(b.slug ?? "").trim()) as { id: number } | undefined;
    if (!brand) throw new HttpError(404, "Brand not found.");
    const hint = String(b.hint ?? "").trim().slice(0, 160), prize = String(b.prize ?? "").trim().slice(0, 160);
    if (hint.length < 3 || prize.length < 3) throw new HttpError(400, "Give the spot a hint and a prize.");
    d.prepare("INSERT OR REPLACE INTO hunt_spots (hunt_id, brand_id, hint, prize, code) VALUES (?,?,?,?,?)")
      .run(Number(b.huntId), brand.id, hint, prize, String(b.code ?? "").trim().slice(0, 30));
    audit(admin.id, "hunt_spot", "hunt", Number(b.huntId), { brand: brand.id });
    return Response.json({ ok: true });
  }
  if (b.action === "end") {
    d.prepare("UPDATE hunts SET active = 0 WHERE id = ?").run(Number(b.huntId));
    audit(admin.id, "hunt_end", "hunt", Number(b.huntId));
    return Response.json({ ok: true });
  }
  throw new HttpError(400, "Unknown action.");
});
