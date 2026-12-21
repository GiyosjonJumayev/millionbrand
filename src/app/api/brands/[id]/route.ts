import { db, audit } from "@/lib/db";
import { handle, requireUser, HttpError } from "@/lib/auth";
import { brandById, saveItems, sanitizeBrand } from "@/lib/brands";
import { processLogoUpload } from "@/lib/logo";
import { canManage } from "@/lib/team";
import { after } from "next/server";
import { translateLater } from "@/lib/translate";

export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]">) => {
  const user = await requireUser();
  const id = Number((await ctx.params).id);
  const brand = brandById(id);
  if (!canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  const form = await req.formData();
  const raw = JSON.parse(String(form.get("data") ?? "{}"));
  const b = sanitizeBrand(raw);
  const d = db();
  d.prepare(
    `UPDATE brands SET name=?, tagline=?, description=?, category=?, country=?, city=?, website=?, email=?, phone=?, address=?, socials=?, main_lang=?, i18n=?, updated_at=datetime('now') WHERE id=?`
  ).run(b.name, b.tagline, b.description, b.category, b.country, b.city, b.website, b.email, b.phone, b.address, b.socials, b.main_lang, b.i18n, id);
  // Items are kept in the catalog now; only an old client that still sends the list replaces them.
  if (Array.isArray(raw.items)) saveItems(id, b.items);
  if (typeof raw.auto_translate === "boolean") d.prepare("UPDATE brands SET auto_translate = ? WHERE id = ?").run(raw.auto_translate ? 1 : 0, id);
  const logo = form.get("logo");
  if (logo instanceof File && logo.size) {
    const { file, color } = await processLogoUpload(id, logo);
    // A new logo on a live brand goes back to review would be stricter; for the MVP admins see it in the audit log.
    d.prepare("UPDATE brands SET logo_file = ?, color = ?, logo_version = logo_version + 1 WHERE id = ?").run(file, color, id);
  }
  audit(user.id, "update", "brand", id, { logoChanged: logo instanceof File && logo.size > 0 });
  after(() => translateLater(id));
  return Response.json({ ok: true });
});
