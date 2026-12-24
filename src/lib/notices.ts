import { db } from "./db";
import { sendMail, siteUrl } from "./mail";
import { notifyBrandTeam, sendTelegram } from "./telegram";
import { money } from "./config";
import { refundsDue } from "./reconcile";
import { getDict } from "@/i18n/dict";
import { fill, INTL, isLocale, type Locale } from "@/i18n/config";

/*
 * Messages about orders: the buyer hears when money arrives, when the logo goes live and when it is
 * declined; admins hear when something waits for them.
 */

type Say = (lang: Locale) => { subject: string; body: string };
const langOf = (l: string): Locale => (isLocale(l) ? l : "uz");

async function mailUser(userId: number, say: Say) {
  const u = db().prepare("SELECT email, lang FROM users WHERE id = ?").get(userId) as { email: string; lang: string } | undefined;
  if (!u) return;
  const { subject, body } = say(langOf(u.lang));
  await sendMail(u.email, subject, body);
}

/** Every active admin, by email and on Telegram when connected, in their language. */
export async function tellAdmins(say: Say) {
  const admins = db().prepare("SELECT email, lang, telegram_chat_id chat FROM users WHERE role = 'admin' AND status = 'active'").all() as { email: string; lang: string; chat: string | null }[];
  await Promise.all(admins.flatMap((a) => {
    const { subject, body } = say(langOf(a.lang));
    return [sendMail(a.email, subject, body), ...(a.chat ? [sendTelegram(a.chat, body)] : [])];
  }));
}

/** To a sales agent, by email and on Telegram when connected. */
async function tellAgent(agentId: number, say: Say) {
  const u = db().prepare("SELECT lang, telegram_chat_id chat FROM users WHERE id = ? AND status = 'active'").get(agentId) as { lang: string; chat: string | null } | undefined;
  if (!u) return;
  await Promise.all([mailUser(agentId, say), ...(u.chat ? [sendTelegram(u.chat, say(langOf(u.lang)).body)] : [])]);
}

/** The admin recorded a payment to the agent. */
export const tellAgentPaid = (agentId: number, cents: number) => tellAgent(agentId, (l) => {
  const m = getDict(l).agents, vals = { amount: money(cents, INTL[l]), url: `${siteUrl()}/${l}/dashboard/agent` };
  return { subject: fill(m.mailPaidSubject, vals), body: fill(m.mailPaidBody, vals) };
});

/**
 * After a payment is recorded: a confirmation for the buyer, and a note to admins when the logo needs
 * a review or the money must go back. Runs after the payment provider got its answer, so a slow mail
 * server never holds up a payment.
 */
export function announcePaid(orderId: number) {
  setImmediate(() => { sendPaid(orderId).catch((e) => console.error(JSON.stringify({ level: "error", at: "announcePaid", orderId, message: String(e) }))); });
}

async function sendPaid(orderId: number) {
  const o = db().prepare(
    `SELECT o.id, o.user_id, o.kind, o.status, o.amount_cents, p.w, p.h, b.name brand FROM orders o
     JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id WHERE o.id = ?`
  ).get(orderId) as { id: number; user_id: number; kind: string; status: string; amount_cents: number; w: number; h: number; brand: string } | undefined;
  if (!o || o.status !== "paid") return; // the surrounding transaction rolled back, or it was refunded at once
  const site = siteUrl();
  const back = refundsDue().some((r) => r.order_id === o.id);
  const vals = (l: Locale) => ({ brand: o.brand, n: o.id, size: `${o.w} × ${o.h}`, amount: money(o.amount_cents, INTL[l]), receipt: `${site}/${l}/receipt/${o.id}`, url: `${site}/${l}/dashboard` });
  await mailUser(o.user_id, (l) => {
    const m = getDict(l).mail;
    return { subject: fill(back ? m.paidLateSubject : m.paidSubject, vals(l)), body: fill(back ? m.paidLateBody : o.kind === "placement" ? m.paidBody : m.paidUpgradeBody, vals(l)) };
  });
  const c = db().prepare("SELECT agent_id, amount_cents FROM agent_commissions WHERE order_id = ? AND reversed_at IS NULL").get(orderId) as { agent_id: number; amount_cents: number } | undefined;
  if (c) await tellAgent(c.agent_id, (l) => {
    const m = getDict(l).agents, v = { brand: o.brand, amount: money(c.amount_cents, INTL[l]), url: `${site}/${l}/dashboard/agent` };
    return { subject: fill(m.mailEarnedSubject, v), body: fill(o.kind === "placement" ? m.mailEarnedWaitBody : m.mailEarnedBody, v) };
  });
  if (back) await tellAdmins((l) => {
    const m = getDict(l).mail;
    return { subject: fill(m.adminRefundSubject, vals(l)), body: fill(m.adminRefundBody, { ...vals(l), url: `${site}/${l}/admin/payments` }) };
  });
  else if (o.kind === "placement") await tellAdmins((l) => {
    const m = getDict(l).mail;
    return { subject: fill(m.adminReviewSubject, vals(l)), body: fill(m.adminReviewBody, { ...vals(l), url: `${site}/${l}/admin` }) };
  });
}

/** The review is done: tells the owner by email and the brand's team on Telegram. */
export async function announceDecision(placementId: number, decision: "approved" | "rejected", notes: string, site: string) {
  const b = db().prepare("SELECT b.id, b.name, b.slug, b.user_id FROM placements p JOIN brands b ON b.id = p.brand_id WHERE p.id = ?").get(placementId) as { id: number; name: string; slug: string; user_id: number };
  const say: Say = (l) => {
    const { mail, tg, posts } = getDict(l);
    return decision === "approved"
      ? { subject: fill(mail.liveSubject, { brand: b.name }), body: `${fill(tg.approved, { brand: b.name, url: `${site}/${l}/b/${b.slug}` })}\n\n${fill(posts.liveNote, { url: `${site}/${l}/dashboard/brand/${b.id}/promote#posts` })}` }
      : { subject: fill(mail.declinedSubject, { brand: b.name }), body: fill(tg.rejected, { brand: b.name, notes }) };
  };
  await Promise.all([mailUser(b.user_id, say), notifyBrandTeam(b.id, (l) => say(langOf(l)).body)]);
}

/** How many things wait for an admin, by kind. */
export function waitingForAdmin() {
  const n = (sql: string) => (db().prepare(sql).get() as { n: number }).n;
  return {
    logos: n("SELECT COUNT(*) n FROM placements WHERE status = 'in_review'"),
    changes: n("SELECT COUNT(*) n FROM brand_changes WHERE status = 'pending'"),
    documents: n("SELECT COUNT(*) n FROM brand_verifications WHERE status = 'pending'"),
    claims: n("SELECT COUNT(*) n FROM brand_claims WHERE status = 'pending'"),
    reviews: n("SELECT COUNT(*) n FROM reviews WHERE status = 'pending'"),
    reports: n("SELECT COUNT(*) n FROM reports WHERE status = 'open'"),
    refunds: refundsDue().length,
  };
}

/** Once a day: one message listing what waits for a decision. Nothing waiting, no message. */
export async function sendAdminSummary(site: string) {
  const w = waitingForAdmin();
  const total = Object.values(w).reduce((a, b) => a + b, 0);
  if (!total) return 0;
  await tellAdmins((l) => {
    const m = getDict(l).mail;
    const kinds = m.waitingKinds as Record<string, string>;
    const list = Object.entries(w).filter(([, n]) => n > 0).map(([k, n]) => `${kinds[k]}: ${n}`).join("\n");
    return { subject: fill(m.adminWaitingSubject, { n: total }), body: fill(m.adminWaitingBody, { list, url: `${site}/${l}/admin` }) };
  });
  return total;
}
