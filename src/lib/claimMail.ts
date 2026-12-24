import { db } from "./db";
import { sendMail } from "./mail";
import { hasRealEmail, sendTelegram } from "./telegram";
import type { Brand } from "./brands";
import type { Claim } from "./listings";
import { getDict } from "@/i18n/dict";
import { fill, isLocale } from "@/i18n/config";

type Said = { subject: string; body: string };

/** Tells the person who claimed a page, by email and on Telegram when connected, in their language. */
async function tell(userId: number, say: (m: ReturnType<typeof getDict>["listings"]["mail"], lang: string) => Said) {
  const u = db().prepare("SELECT email, lang, telegram_chat_id chat FROM users WHERE id = ?").get(userId) as { email: string; lang: string; chat: string | null } | undefined;
  if (!u) return;
  const lang = isLocale(u.lang) ? u.lang : "uz";
  const { subject, body } = say(getDict(lang).listings.mail, lang);
  if (u.chat) await sendTelegram(u.chat, body);
  if (hasRealEmail(u.email)) await sendMail(u.email, subject, body);
}

export const sendApproved = (userId: number, b: Brand, site: string) =>
  tell(userId, (m, l) => ({ subject: fill(m.approvedSubject, { brand: b.name }), body: fill(m.approvedBody, { brand: b.name, url: `${site}/${l}/dashboard/brand/${b.id}/site` }) }));

export const sendRejected = (userId: number, b: Brand, reason: string, site: string) =>
  tell(userId, (m, l) => ({ subject: fill(m.rejectedSubject, { brand: b.name }), body: fill(m.rejectedBody, { brand: b.name, reason, url: `${site}/${l}/claim/${b.slug}` }) }));

/** Other people were waiting for a page that has just gone to someone else. */
export async function sendClosed(others: Claim[], b: Brand, site: string) {
  for (const c of others)
    await tell(c.user_id, (m, l) => ({ subject: fill(m.rejectedSubject, { brand: b.name }), body: fill(m.closedBody, { brand: b.name, url: `${site}/${l}/b/${b.slug}` }) }));
}

/** After an admin's check, the address that was on the page hears about it, so a wrong claim gets noticed. */
export async function warnListed(b: Brand, claimantId: number, site: string) {
  const u = db().prepare("SELECT email, lang FROM users WHERE id = ?").get(claimantId) as { email: string; lang: string } | undefined;
  if (!b.email || b.email === u?.email.toLowerCase()) return;
  const lang = isLocale(b.main_lang) ? b.main_lang : "uz";
  const m = getDict(lang).listings.mail;
  await sendMail(b.email, fill(m.noticeSubject, { brand: b.name }), fill(m.noticeBody, { brand: b.name, url: `${site}/${lang}/b/${b.slug}` }));
}
