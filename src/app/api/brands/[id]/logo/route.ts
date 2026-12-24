import { db, audit } from "@/lib/db";
import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { limit } from "@/lib/ratelimit";
import { processLogoUpload } from "@/lib/logo";

// Sets only the logo: the checkout asks for it when a claimed starter page doesn't have one yet.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/logo">) => {
  const user = await requireUser();
  limit(req, "logo", 20, 60 * 60, String(user.id));
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  const form = await req.formData();
  const logo = form.get("logo");
  if (!(logo instanceof File) || !logo.size) throw new HttpError(400, "Please upload your logo.");
  if (form.get("rights") !== "1") throw new HttpError(400, "Please confirm you have the right to use this logo and content.");
  const { file, color } = await processLogoUpload(brand.id, logo);
  db().prepare("UPDATE brands SET logo_file = ?, color = ?, logo_version = logo_version + 1, updated_at = datetime('now') WHERE id = ?").run(file, color, brand.id);
  audit(user.id, "update", "brand", brand.id, { logoChanged: true });
  return Response.json({ ok: true });
});
