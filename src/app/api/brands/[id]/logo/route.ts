import fs from "node:fs";
import path from "node:path";
import { db, audit, UPLOAD_DIR } from "@/lib/db";
import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { limit } from "@/lib/ratelimit";
import { processLogoUpload } from "@/lib/logo";
import { holdProfile, waitingChange } from "@/lib/changes";

// The logo waiting for a check, for the people who manage the brand (admins too).
export const GET = handle(async (_req: Request, ctx: RouteContext<"/api/brands/[id]/logo">) => {
  const user = await requireUser();
  const brand = brandById(Number((await ctx.params).id));
  const logo = brand && canManage(user, brand) ? waitingChange(brand.id)?.data.logo : undefined;
  const file = logo && path.join(UPLOAD_DIR, path.basename(logo.file));
  if (!file || !fs.existsSync(file)) throw new HttpError(404, "Not available.");
  return new Response(fs.readFileSync(file), { headers: { "Content-Type": "image/webp", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
});

// Sets only the logo: the checkout asks for it when a claimed starter page doesn't have one yet.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/logo">) => {
  const user = await requireUser();
  limit(req, "logo", user.role === "admin" ? 200 : 20, 60 * 60, String(user.id));
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  const form = await req.formData();
  const logo = form.get("logo");
  if (!(logo instanceof File) || !logo.size) throw new HttpError(400, "Please upload your logo.");
  if (form.get("rights") !== "1") throw new HttpError(400, "Please confirm you have the right to use this logo and content.");
  const { name, website, phone, socials } = brand;
  const held = waitingChange(brand.id)?.data;
  const upload = await processLogoUpload(brand.id, logo);
  const r = db().transaction(() => holdProfile(user, brand, { name: held?.name ?? name, website: held?.website ?? website, phone: held?.phone ?? phone, socials: JSON.stringify({ ...JSON.parse(socials || "{}"), ...held?.socials }) }, upload))();
  if (r.logo) db().prepare("UPDATE brands SET logo_file = ?, color = ?, logo_version = logo_version + 1, updated_at = datetime('now') WHERE id = ?").run(r.logo.file, r.logo.color, brand.id);
  audit(user.id, "update", "brand", brand.id, { logoChanged: true });
  return Response.json({ ok: true, waiting: r.waiting });
});
