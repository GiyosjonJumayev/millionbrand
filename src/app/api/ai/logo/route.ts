import fs from "node:fs";
import path from "node:path";
import { handle, HttpError, langFrom, requireUser } from "@/lib/auth";
import { isLocale } from "@/i18n/config";
import { limit } from "@/lib/ratelimit";
import { logoAdvice } from "@/lib/assist";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { UPLOAD_DIR } from "@/lib/db";

export const maxDuration = 120;

// Multipart: "logo" (a new file) or "brandId" (the brand's current logo), optional "w" and "h" (the chosen block).
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  limit(req, "ai", 30, 60 * 60, String(user.id));
  const form = await req.formData();
  const logo = form.get("logo");
  let image: Buffer;
  if (logo instanceof File && logo.size) {
    if (logo.size > 3 * 1024 * 1024) throw new HttpError(400, "Logo must be 3 MB or smaller.");
    image = Buffer.from(await logo.arrayBuffer());
  } else {
    const b = brandById(Number(form.get("brandId")));
    if (!b || !canManage(user, b) || !b.logo_file) throw new HttpError(404, "Brand not found.");
    image = fs.readFileSync(path.join(UPLOAD_DIR, path.basename(b.logo_file)));
  }
  const w = Math.round(Number(form.get("w"))), h = Math.round(Number(form.get("h")));
  const current = w > 0 && h > 0 && w <= 1000 && h <= 1000 ? { w, h } : undefined;
  const asked = String(form.get("lang") ?? "");
  const lang = isLocale(asked) ? asked : langFrom(req);
  return Response.json(await logoAdvice(image, lang, current));
});
