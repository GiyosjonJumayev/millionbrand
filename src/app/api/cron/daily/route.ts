import { db } from "@/lib/db";
import { handle, HttpError } from "@/lib/auth";
import { releaseExpired } from "@/lib/inventory";
import { safeEqual } from "@/lib/payments";
import { notifyBrandTeam } from "@/lib/telegram";
import { sendMail, siteUrl } from "@/lib/mail";
import { sendRecoveryEmails } from "@/lib/revenue";
import { sendDigests } from "@/lib/digest";
import { backupNow, setState } from "@/lib/ops";
import { getDict } from "@/i18n/dict";
import { fill, isLocale } from "@/i18n/config";

/**
 * Daily housekeeping, called by your host's scheduler with
 *   Authorization: Bearer $CRON_SECRET
 * Frees lapsed holds and reminds owners two days before a featured week or a category
 * sponsorship ends, with a link to renew. Sends one "your spot is waiting" email with a
 * discount code to people whose checkout lapsed unpaid, sends owners their weekly summary, and backs up the database.
 */
export const POST = handle(async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new HttpError(404, "Not available.");
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) throw new HttpError(401, "Not available.");
  releaseExpired();
  const d = db();
  const site = siteUrl(req);
  const remind = async (brandId: number, key: "featuredEnding" | "sponsorEnding", ends: string) => {
    const b = d.prepare("SELECT b.name, u.email, u.lang FROM brands b JOIN users u ON u.id = b.user_id WHERE b.id = ?").get(brandId) as { name: string; email: string; lang: string };
    const text = (l: string) => {
      const lang = isLocale(l) ? l : "uz";
      return fill(getDict(lang).mail[key], { brand: b.name, date: ends.slice(0, 10), url: `${site}/${lang}/dashboard/brand/${brandId}/promote` });
    };
    await notifyBrandTeam(brandId, text);
    const lang = isLocale(b.lang) ? b.lang : "uz";
    await sendMail(b.email, fill(getDict(lang).mail.renewSubject, { brand: b.name }), text(lang));
  };
  const featured = d.prepare(
    `SELECT id, featured_until FROM brands WHERE featured_until > datetime('now') AND featured_until <= datetime('now', '+2 days')
     AND (featured_reminded IS NULL OR featured_reminded != featured_until)`
  ).all() as { id: number; featured_until: string }[];
  for (const f of featured) {
    await remind(f.id, "featuredEnding", f.featured_until);
    d.prepare("UPDATE brands SET featured_reminded = featured_until WHERE id = ?").run(f.id);
  }
  const sponsors = d.prepare(
    `SELECT id, brand_id, ends_at FROM sponsorships s WHERE status = 'active' AND reminded = 0 AND ends_at > datetime('now') AND ends_at <= datetime('now', '+2 days')
     AND NOT EXISTS (SELECT 1 FROM sponsorships n WHERE n.brand_id = s.brand_id AND n.category = s.category AND n.status = 'active' AND n.starts_at >= s.ends_at)`
  ).all() as { id: number; brand_id: number; ends_at: string }[];
  for (const s of sponsors) {
    await remind(s.brand_id, "sponsorEnding", s.ends_at);
    d.prepare("UPDATE sponsorships SET reminded = 1 WHERE id = ?").run(s.id);
  }
  const recoveryEmails = await sendRecoveryEmails(site);
  const digests = await sendDigests(site);
  const backup = await backupNow().catch((e) => { console.error(JSON.stringify({ level: "error", at: "backup", message: String(e) })); return null; });
  setState("last_cron", new Date().toISOString());
  return Response.json({ ok: true, featuredReminders: featured.length, sponsorReminders: sponsors.length, recoveryEmails, digests, backup: backup?.name ?? null });
});
