import { db } from "@/lib/db";
import { handle, HttpError, requireAdmin } from "@/lib/auth";
import { decideVerification } from "@/lib/verification";
import { notifyBrandTeam } from "@/lib/telegram";
import { sendMail, siteUrl } from "@/lib/mail";
import { getDict } from "@/i18n/dict";
import { fill, isLocale } from "@/i18n/config";

export const POST = handle(async (req: Request, ctx: RouteContext<"/api/admin/verifications/[id]">) => {
  const admin = await requireAdmin();
  const { decision, notes } = await req.json();
  if (decision !== "approved" && decision !== "rejected") throw new HttpError(400, "Choose approve or reject.");
  const note = String(notes ?? "").trim().slice(0, 1000);
  if (decision === "rejected" && !note) throw new HttpError(400, "Please give the brand owner a reason.");
  const v = decideVerification(admin.id, Number((await ctx.params).id), decision, note);
  const b = db().prepare("SELECT b.id, b.name, u.email, u.lang FROM brands b JOIN users u ON u.id = b.user_id WHERE b.id = ?").get(v.brand_id) as
    { id: number; name: string; email: string; lang: string };
  const text = (l: string) => {
    const m = getDict(isLocale(l) ? l : "uz").mail;
    return decision === "approved" ? fill(m.verifiedBody, { brand: b.name }) : fill(m.notVerifiedBody, { brand: b.name, notes: note, url: `${siteUrl(req)}/${isLocale(l) ? l : "uz"}/dashboard/brand/${b.id}/verify` });
  };
  await notifyBrandTeam(b.id, text);
  const m = getDict(isLocale(b.lang) ? b.lang : "uz").mail;
  await sendMail(b.email, fill(decision === "approved" ? m.verifiedSubject : m.notVerifiedSubject, { brand: b.name }), text(b.lang));
  return Response.json({ ok: true });
});
