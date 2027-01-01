import { db } from "@/lib/db";
import { handle, HttpError, requireAdmin } from "@/lib/auth";
import { decideChange } from "@/lib/changes";
import { notifyBrandTeam } from "@/lib/telegram";
import { sendMail, siteUrl } from "@/lib/mail";
import { getDict } from "@/i18n/dict";
import { fill, isLocale } from "@/i18n/config";

// Approves or declines a new name, logo or link on a public page, and tells the owner.
export const POST = handle(async (req: Request, ctx: RouteContext<"/api/admin/changes/[id]">) => {
  const admin = await requireAdmin();
  const { decision, notes, version } = await req.json();
  if (decision !== "approved" && decision !== "rejected") throw new HttpError(400, "Choose approve or reject.");
  const note = String(notes ?? "").trim().slice(0, 1000);
  if (decision === "rejected" && !note) throw new HttpError(400, "Please give the brand owner a reason.");
  const c = decideChange(admin.id, Number((await ctx.params).id), Number(version), decision, note);
  const b = db().prepare("SELECT b.id, b.name, b.slug, u.email, u.lang FROM brands b JOIN users u ON u.id = b.user_id WHERE b.id = ?").get(c.brand_id) as
    { id: number; name: string; slug: string; email: string; lang: string };
  const lang = (l: string) => (isLocale(l) ? l : "uz");
  const text = (l: string) => {
    const m = getDict(lang(l)).safety.mail;
    return decision === "approved"
      ? fill(m.approvedBody, { brand: b.name, url: `${siteUrl(req)}/${lang(l)}/b/${b.slug}` })
      : fill(m.rejectedBody, { brand: b.name, notes: note, url: `${siteUrl(req)}/${lang(l)}/dashboard/brand/${b.id}` });
  };
  await notifyBrandTeam(b.id, text);
  const m = getDict(lang(b.lang)).safety.mail;
  await sendMail(b.email, fill(decision === "approved" ? m.approvedSubject : m.rejectedSubject, { brand: b.name }), text(b.lang));
  return Response.json({ ok: true });
});
