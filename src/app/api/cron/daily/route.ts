import { db } from "@/lib/db";
import { handle, HttpError } from "@/lib/auth";
import { releaseExpired } from "@/lib/inventory";
import { safeEqual } from "@/lib/payments";
import { notifyBrandTeam } from "@/lib/telegram";
import { sendMail, siteUrl } from "@/lib/mail";
import { sendRecoveryEmails } from "@/lib/revenue";
import { dropOldChats } from "@/lib/assistant";
import { dropOldBookings, sendReminders } from "@/lib/booking";
import { couponTotals } from "@/lib/coupons";
import { sendDigests } from "@/lib/digest";
import { sendAdminSummary, tellInvoiceBuyer } from "@/lib/notices";
import { invoicesToRemind, markReminded } from "@/lib/bank";
import { lookAtAddresses, remindAddresses } from "@/lib/addressJobs";
import { dropUnpaid } from "@/lib/domains";
import { closeQuietSetups } from "@/lib/setups";
import { backupNow, setState } from "@/lib/ops";
import { reportError } from "@/lib/problems";
import { getDict } from "@/i18n/dict";
import { fill, isLocale } from "@/i18n/config";

/**
 * Daily housekeeping, called by your host's scheduler with
 *   Authorization: Bearer $CRON_SECRET
 * Frees lapsed holds, closes page set-ups the owner said nothing about for a week, and reminds owners two days before a featured week or a category
 * sponsorship ends, three days before a page plan ends and two weeks before the paid year of an own web address ends, with a link to renew. Reminds companies of an unpaid invoice two days before it is due. Sends one "your spot is waiting" email with a
 * discount code to people whose checkout lapsed unpaid, sends owners their weekly summary, tells admins what waits for them, and backs up the database.
 * A part that fails is listed in `failed`; the rest still runs.
 */
export const POST = handle(async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new HttpError(404, "Not available.");
  if (!safeEqual(req.headers.get("authorization") ?? "", `Bearer ${secret}`)) throw new HttpError(401, "Not available.");
  // One part that breaks must not stop the ones after it, least of all the backup. Admins hear about each.
  const failed: string[] = [];
  const step = async <T>(name: string, work: () => T | Promise<T>): Promise<T | null> => {
    try { return await work(); } catch (e) {
      failed.push(name);
      console.error(JSON.stringify({ level: "error", at: `daily: ${name}`, message: e instanceof Error ? e.message : String(e) }));
      reportError(e, undefined, `/api/cron/daily (${name})`);
      return null;
    }
  };
  await step("holds", releaseExpired);
  const d = db();
  const site = siteUrl(req);
  const remind = async (brandId: number, key: "featuredEnding" | "sponsorEnding" | "planEnding", ends: string, path = "promote") => {
    const b = d.prepare("SELECT b.name, u.email, u.lang FROM brands b JOIN users u ON u.id = b.user_id WHERE b.id = ?").get(brandId) as { name: string; email: string; lang: string };
    const came = couponTotals(brandId, 90).used;
    const text = (l: string) => {
      const lang = isLocale(l) ? l : "uz";
      const ending = fill(getDict(lang).mail[key], { brand: b.name, date: ends.slice(0, 10), url: `${site}/${lang}/dashboard/brand/${brandId}/${path}` });
      return came ? `${ending}\n\n${fill(getDict(lang).coupons.renewLine, { n: came })}` : ending;
    };
    await notifyBrandTeam(brandId, text);
    const lang = isLocale(b.lang) ? b.lang : "uz";
    await sendMail(b.email, fill(getDict(lang).mail.renewSubject, { brand: b.name }), text(lang));
  };
  // Pages an admin hid, and those of deleted accounts, get no reminders: there is nothing to renew.
  const featuredReminders = await step("featured", async () => {
    const featured = d.prepare(
      `SELECT id, featured_until FROM brands WHERE status != 'hidden' AND featured_until > datetime('now') AND featured_until <= datetime('now', '+2 days')
       AND (featured_reminded IS NULL OR featured_reminded != featured_until)`
    ).all() as { id: number; featured_until: string }[];
    for (const f of featured) {
      await remind(f.id, "featuredEnding", f.featured_until);
      d.prepare("UPDATE brands SET featured_reminded = featured_until WHERE id = ?").run(f.id);
    }
    return featured.length;
  });
  const sponsorReminders = await step("sponsors", async () => {
    const sponsors = d.prepare(
      `SELECT id, brand_id, ends_at FROM sponsorships s WHERE status = 'active' AND reminded = 0 AND ends_at > datetime('now') AND ends_at <= datetime('now', '+2 days')
       AND EXISTS (SELECT 1 FROM brands b WHERE b.id = s.brand_id AND b.status != 'hidden')
       AND NOT EXISTS (SELECT 1 FROM sponsorships n WHERE n.brand_id = s.brand_id AND n.category = s.category AND n.status = 'active' AND n.starts_at >= s.ends_at)`
    ).all() as { id: number; brand_id: number; ends_at: string }[];
    for (const s of sponsors) {
      await remind(s.brand_id, "sponsorEnding", s.ends_at);
      d.prepare("UPDATE sponsorships SET reminded = 1 WHERE id = ?").run(s.id);
    }
    return sponsors.length;
  });
  // A page plan is paid once and simply ends, so owners hear about it three days before.
  const planReminders = await step("plans", async () => {
    const plans = d.prepare(
      `SELECT id, ends FROM (SELECT id, plan_reminded, CASE WHEN pro_until > datetime('now') THEN MAX(pro_until, COALESCE(plus_until, '')) ELSE plus_until END ends FROM brands WHERE status != 'hidden')
       WHERE ends > datetime('now') AND ends <= datetime('now', '+3 days') AND (plan_reminded IS NULL OR plan_reminded != ends)`
    ).all() as { id: number; ends: string }[];
    for (const p of plans) {
      await remind(p.id, "planEnding", p.ends, "site?tab=plan");
      d.prepare("UPDATE brands SET plan_reminded = ? WHERE id = ?").run(p.ends, p.id);
    }
    return plans.length;
  });
  // One reminder before an invoice for a bank transfer is due.
  const invoiceReminders = await step("invoices", async () => {
    const invoices = invoicesToRemind();
    for (const id of invoices) {
      await tellInvoiceBuyer(id, "due");
      markReminded(id);
    }
    return invoices.length;
  });
  const recoveryEmails = await step("recovery", () => sendRecoveryEmails(site));
  const digests = await step("digests", () => sendDigests(site));
  // The server also looks for due booking reminders every five minutes by itself.
  const bookingReminders = await step("bookings", () => sendReminders(site));
  await step("old bookings", dropOldBookings);
  await step("old chats", dropOldChats);
  const setupsClosed = await step("setups", closeQuietSetups);
  const addressReminders = await step("address reminders", remindAddresses);
  const addressesEnded = await step("unpaid addresses", dropUnpaid);
  await step("addresses", lookAtAddresses);
  const waiting = await step("summary", () => sendAdminSummary(site));
  const backup = await step("backup", backupNow);
  setState("last_cron", new Date().toISOString());
  return Response.json({ ok: true, failed, featuredReminders, sponsorReminders, planReminders, invoiceReminders, recoveryEmails, digests, bookingReminders, setupsClosed, addressReminders, addressesEnded, waiting, backup: backup?.name ?? null });
});
