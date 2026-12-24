import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { limit } from "@/lib/ratelimit";
import { askSetup, paySetup, readFiles } from "@/lib/setups";
import { tellSetupAdmins } from "@/lib/notices";
import { after } from "next/server";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";

// The owner asks our team to set up the page. Multipart: note, contact, free ("1" asks to have it done free), lang, files.
// Opens a checkout unless it is free.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/brands/[id]/setup">) => {
  const user = await requireUser();
  limit(req, "setup", 20, 60 * 60, String(user.id));
  const brand = brandById(Number((await ctx.params).id));
  if (!brand || !canManage(user, brand)) throw new HttpError(404, "Brand not found.");
  const form = await req.formData();
  const s = askSetup(user, brand, { note: form.get("note"), contact: form.get("contact"), free: form.get("free") === "1" }, await readFiles(form));
  if (s.status !== "unpaid") { after(() => tellSetupAdmins(s, s.status === "asked" ? "adminFree" : "adminNew", s.note)); return Response.json({ id: s.id }); }
  const lang = form.get("lang"), orderId = paySetup(user, s);
  return Response.json({ id: s.id, ...(orderId ? { checkoutUrl: `/${isLocale(lang) ? lang : DEFAULT_LOCALE}/checkout/${orderId}` } : {}) });
});
