import { after } from "next/server";
import { handle, HttpError, requireUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { limit } from "@/lib/ratelimit";
import { addMessage, approveSetup, changeSetup, paySetup, readFiles, setupById, withdrawSetup } from "@/lib/setups";
import { tellSetupAdmins } from "@/lib/notices";
import { DEFAULT_LOCALE, isLocale } from "@/i18n/config";

// The owner's side of a page set-up. Multipart: action (pay, message, changes, approve, withdraw), text, lang, files.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/setups/[id]">) => {
  const user = await requireUser();
  limit(req, "setup-act", 40, 60 * 60, String(user.id));
  const s = setupById(Number((await ctx.params).id));
  const brand = s && brandById(s.brand_id);
  if (!s || !brand || !canManage(user, brand)) throw new HttpError(404, "Not available.");
  const form = await req.formData();
  const text = form.get("text"), lang = form.get("lang");
  switch (form.get("action")) {
    case "pay": {
      const orderId = paySetup(user, s);
      if (!orderId) after(() => tellSetupAdmins(s, "adminNew", s.note));
      return Response.json(orderId ? { checkoutUrl: `/${isLocale(lang) ? lang : DEFAULT_LOCALE}/checkout/${orderId}` } : { ok: true });
    }
    case "message": { const body = addMessage(user, s, false, text, await readFiles(form)); after(() => tellSetupAdmins(s, "adminMessage", body)); break; }
    case "changes": { const body = changeSetup(user, s, text, await readFiles(form)); after(() => tellSetupAdmins(s, "adminChanges", body)); break; }
    case "approve": approveSetup(user, s); after(() => tellSetupAdmins(s, "adminDone")); break;
    case "withdraw": withdrawSetup(user, s); break;
    default: throw new HttpError(400, "Unknown action.");
  }
  return Response.json({ ok: true });
});
