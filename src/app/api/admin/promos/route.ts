import { db, audit } from "@/lib/db";
import { handle, HttpError, requireAdmin } from "@/lib/auth";

// Partner codes, e.g. for a business association: a percentage off any order.
export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  const b = await req.json();
  if (b.deactivate) {
    db().prepare("UPDATE promo_codes SET active = 0 WHERE code = ?").run(String(b.deactivate));
    audit(admin.id, "promo_off", "promo", null, { code: b.deactivate });
    return Response.json({ ok: true });
  }
  const code = String(b.code ?? "").trim().toUpperCase();
  const percent = Number(b.percent);
  const max = b.max_uses === "" || b.max_uses == null ? null : Number(b.max_uses);
  const expires = /^\d{4}-\d{2}-\d{2}$/.test(String(b.expires_at ?? "")) ? String(b.expires_at) : null;
  if (!/^[A-Z0-9-]{3,24}$/.test(code)) throw new HttpError(400, "Codes use 3 to 24 letters, digits or dashes.");
  if (!Number.isInteger(percent) || percent < 1 || percent > 100) throw new HttpError(400, "The discount must be 1 to 100 percent.");
  if (max != null && (!Number.isInteger(max) || max < 1)) throw new HttpError(400, "The discount must be 1 to 100 percent.");
  try {
    db().prepare("INSERT INTO promo_codes (code, percent, partner, max_uses, expires_at, created_by) VALUES (?,?,?,?,?,?)")
      .run(code, percent, String(b.partner ?? "").trim().slice(0, 80), max, expires, admin.id);
  } catch {
    throw new HttpError(409, "That code already exists.");
  }
  audit(admin.id, "promo_create", "promo", null, { code, percent, max, expires });
  return Response.json({ ok: true });
});
