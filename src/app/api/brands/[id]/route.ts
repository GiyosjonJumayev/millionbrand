import { db } from "@/lib/db";
import { handle, requireUser, HttpError } from "@/lib/auth";
import { brandById, saveItems, sanitizeBrand } from "@/lib/brands";
import { processLogoUpload } from "@/lib/logo";
import { canManage } from "@/lib/team";
import { after } from "next/server";
import { translateLater } from "@/lib/translate";
import { beingSetUp, touchSetup } from "@/lib/setups";
import { saveProfile } from "@/lib/changes";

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
  const waiting = d.transaction(() => {
    const waiting = saveProfile(user, id, b, uploaded);
    // Items are kept in the catalog now; only an old client that still sends the list replaces them.
    if (Array.isArray(raw.items)) saveItems(id, b.items);
    if (typeof raw.auto_translate === "boolean") d.prepare("UPDATE brands SET auto_translate = ? WHERE id = ?").run(raw.auto_translate ? 1 : 0, id);
    return waiting;
  })();
  touchSetup(user, id);
  after(() => translateLater(id));
  return Response.json({ ok: true, waiting, rev: brandById(id)!.profile_rev });
});
