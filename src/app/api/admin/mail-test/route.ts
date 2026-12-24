import { handle, HttpError, requireAdmin } from "@/lib/auth";
import { sendMail, siteUrl } from "@/lib/mail";
import { limit } from "@/lib/ratelimit";
import { db } from "@/lib/db";
import { getDict } from "@/i18n/dict";
import { langFrom } from "@/lib/auth";
import { fill } from "@/i18n/config";

/** Sends the admin a test email, so a wrong mail setting shows before a customer needs a password reset. */
export const POST = handle(async (req: Request) => {
  const admin = await requireAdmin();
  limit(req, "mail-test", 10, 60 * 60);
  const m = getDict(langFrom(req)).mail;
  if (!(await sendMail(admin.email, m.testSubject, fill(m.testBody, { url: siteUrl(req) })))) {
    const e = db().prepare("SELECT error FROM mail_outbox WHERE status = 'failed' ORDER BY id DESC LIMIT 1").get() as { error: string } | undefined;
    throw new HttpError(502, e?.error ?? "Something went wrong. Please try again.");
  }
  return Response.json({ ok: true, to: admin.email });
});
