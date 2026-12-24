import { db, audit } from "@/lib/db";
import { handle, requireUser, HttpError } from "@/lib/auth";
import { brandById, saveItems, sanitizeBrand } from "@/lib/brands";
import { processLogoUpload } from "@/lib/logo";
import { canManage } from "@/lib/team";
import { after } from "next/server";
import { translateLater } from "@/lib/translate";
import { beingSetUp, touchSetup } from "@/lib/setups";
import { holdProfile } from "@/lib/changes";

export const PATCH = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]">) => {
  const user = await requireUser();
  const id = Number((await ctx.params).id);
  const brand = brandById(id);
  if (!canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  const form = await req.formData();
  const raw = JSON.parse(String(form.get("data") ?? "{}"));
  const b = sanitizeBrand(raw);
  // Two people can have this form open (the owner and an admin setting the page up): the later save must not undo the earlier.
  if (user.role !== "admin" && beingSetUp(id)) throw new HttpError(409, "Our team is working on this page right now. You can change it as soon as they finish.");
  if (raw.rev !== undefined && Number(raw.rev) !== brandById(id)!.profile_rev) throw new HttpError(409, "Someone else changed this page while you had it open. Reload the page to see the new version.");
  const file = form.get("logo");
  const uploaded = file instanceof File && file.size ? await processLogoUpload(id, file) : null;
  const d = db();
  // On a public page a new name, logo, link or phone number waits for an admin; `now` is what is saved at once.
  const waiting = d.transaction(() => {
    const { now, logo, waiting } = holdProfile(user, brandById(id)!, { name: b.name, website: b.website, phone: b.phone, socials: b.socials }, uploaded);
    d.prepare(
      `UPDATE brands SET name=?, tagline=?, description=?, category=?, country=?, city=?, website=?, email=?, phone=?, address=?, socials=?, main_lang=?, i18n=?, profile_rev=profile_rev+1, updated_at=datetime('now') WHERE id=?`
    ).run(now.name, b.tagline, b.description, b.category, b.country, b.city, now.website, b.email, now.phone, b.address, now.socials, b.main_lang, b.i18n, id);
    // Items are kept in the catalog now; only an old client that still sends the list replaces them.
    if (Array.isArray(raw.items)) saveItems(id, b.items);
    if (typeof raw.auto_translate === "boolean") d.prepare("UPDATE brands SET auto_translate = ? WHERE id = ?").run(raw.auto_translate ? 1 : 0, id);
    if (logo) d.prepare("UPDATE brands SET logo_file = ?, color = ?, logo_version = logo_version + 1 WHERE id = ?").run(logo.file, logo.color, id);
    audit(user.id, "update", "brand", id, { logoChanged: !!uploaded, waiting });
    return waiting;
  })();
  touchSetup(user, id);
  after(() => translateLater(id));
  return Response.json({ ok: true, waiting, rev: brandById(id)!.profile_rev });
});
