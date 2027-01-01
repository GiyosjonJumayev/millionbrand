import crypto from "node:crypto";
import { db, audit } from "./db";
import { dayOf, siteDay } from "./day";
import { isFree } from "./inventory";
import { RECOVERY_PERCENT, money } from "./config";
import { sendMail } from "./mail";
import { getDict } from "@/i18n/dict";
import { fill, INTL, isLocale } from "@/i18n/config";

/*
 * Revenue: win back unpaid checkouts, and the numbers behind the admin revenue page.
 */

/**
 * Emails people whose wall-space checkout lapsed in the last three days without payment, once
 * per order and at most once a month per person, with a single-use discount code for 3 days.
 * Skips anyone who has paid for wall space since.
 */
export async function sendRecoveryEmails(site: string) {
  const d = db();
  const rows = d.prepare(
    `SELECT o.id, o.user_id, o.list_cents, o.amount_cents, p.x, p.y, p.w, p.h, b.name brand, u.email, u.lang
     FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id JOIN users u ON u.id = o.user_id
     WHERE o.kind = 'placement' AND o.status = 'expired' AND o.recovery_sent_at IS NULL AND u.status = 'active'
       AND o.created_at > datetime('now', '-3 days') AND p.expires_at < ?
       AND NOT EXISTS (SELECT 1 FROM orders n WHERE n.user_id = o.user_id AND n.kind = 'placement' AND n.status IN ('paid','pending') AND n.id > o.id)
       AND NOT EXISTS (SELECT 1 FROM orders r WHERE r.user_id = o.user_id AND r.recovery_sent_at > datetime('now', '-30 days'))
     ORDER BY o.id DESC`
  ).all(new Date(Date.now() - 60 * 60_000).toISOString()) as {
    id: number; user_id: number; list_cents: number | null; amount_cents: number; x: number; y: number; w: number; h: number; brand: string; email: string; lang: string;
  }[];
  const seen = new Set<number>();
  let sent = 0;
  for (const r of rows) {
    if (seen.has(r.user_id)) continue;
    seen.add(r.user_id);
    const code = "BACK" + crypto.randomBytes(4).toString("hex").toUpperCase().slice(0, 6);
    const expires = new Date(Date.now() + 3 * 864e5).toISOString().slice(0, 10);
    d.prepare("INSERT INTO promo_codes (code, percent, partner, max_uses, expires_at) VALUES (?,?, 'recovery', 1, ?)").run(code, RECOVERY_PERCENT, expires);
    const lang = isLocale(r.lang) ? r.lang : "uz";
    const m = getDict(lang).mail;
    const free = isFree({ x: r.x, y: r.y, w: r.w, h: r.h });
    await sendMail(r.email, fill(m.recoverySubject, { brand: r.brand }), fill(m.recoveryBody, {
      brand: r.brand,
      size: `${r.w} × ${r.h}`,
      spot: free ? m.recoveryFree : m.recoveryTaken,
      percent: RECOVERY_PERCENT,
      code,
      date: expires,
      price: money(r.list_cents ?? r.amount_cents, INTL[lang]),
      url: `${site}/${lang}/advertise`,
    }));
    d.prepare("UPDATE orders SET recovery_sent_at = datetime('now') WHERE id = ?").run(r.id);
    audit(null, "recovery_email", "order", r.id, { code });
    sent++;
  }
  return sent;
}

export type RevenueStats = ReturnType<typeof revenueStats>;

/** Money actually collected (paid orders, minus nothing for credit/promo since amount is what was charged). */
export function revenueStats(days = 30) {
  const d = db();
  const since = `-${days} days`;
  const sum = (where: string, ...args: unknown[]) =>
    d.prepare(`SELECT COALESCE(SUM(amount_cents),0) cents, COUNT(*) n FROM orders WHERE status = 'paid' ${where}`).get(...args) as { cents: number; n: number };
  const totals = {
    today: sum(`AND ${dayOf("paid_at")} = ?`, siteDay()),
    week: sum("AND paid_at >= datetime('now', '-7 days')"),
    period: sum("AND paid_at >= datetime('now', ?)", since),
    all: sum(""),
    refunded: (d.prepare("SELECT COALESCE(SUM(amount_cents),0) cents, COUNT(*) n FROM orders WHERE status = 'refunded'").get() as { cents: number; n: number }),
  };
  const byKind = d.prepare(
    `SELECT CASE WHEN kind = 'placement' AND meta LIKE '%"launchBoost":true%' THEN 'placement_boost' ELSE kind END kind,
            COUNT(*) n, COALESCE(SUM(amount_cents),0) cents
     FROM orders WHERE status = 'paid' AND paid_at >= datetime('now', ?) GROUP BY 1 ORDER BY cents DESC`
  ).all(since) as { kind: string; n: number; cents: number }[];
  const byProvider = d.prepare(
    `SELECT p.provider, COUNT(*) n, COALESCE(SUM(p.amount_cents),0) cents FROM payments p JOIN orders o ON o.id = p.order_id
     WHERE p.status = 'succeeded' AND o.paid_at >= datetime('now', ?) GROUP BY 1 ORDER BY cents DESC`
  ).all(since) as { provider: string; n: number; cents: number }[];
  const daily = d.prepare(
    `SELECT ${dayOf("paid_at")} day, COALESCE(SUM(amount_cents),0) cents, COUNT(*) n FROM orders
     WHERE status = 'paid' AND ${dayOf("paid_at")} >= ? GROUP BY 1 ORDER BY 1`
  ).all(siteDay(days - 1)) as { day: string; cents: number; n: number }[];
  const funnel = d.prepare(
    `SELECT COUNT(*) started, SUM(status = 'paid' OR status = 'refunded') paid FROM orders WHERE kind = 'placement' AND created_at >= datetime('now', ?)`
  ).get(since) as { started: number; paid: number | null };
  const recovered = d.prepare(
    `SELECT COUNT(*) n, COALESCE(SUM(o.amount_cents),0) cents FROM orders o JOIN promo_codes c ON c.code = o.promo_code
     WHERE c.partner = 'recovery' AND o.status = 'paid' AND o.paid_at >= datetime('now', ?)`
  ).get(since) as { n: number; cents: number };
  const recoverySent = (d.prepare("SELECT COUNT(*) n FROM orders WHERE recovery_sent_at >= datetime('now', ?)").get(since) as { n: number }).n;
  const boostTaken = d.prepare(
    `SELECT COUNT(*) n, SUM(meta LIKE '%"launchBoost":true%') boosted FROM orders WHERE kind = 'placement' AND status = 'paid' AND paid_at >= datetime('now', ?)`
  ).get(since) as { n: number; boosted: number | null };
  const top = d.prepare(
    `SELECT u.email, u.name, COUNT(*) n, SUM(o.amount_cents) cents FROM orders o JOIN users u ON u.id = o.user_id
     WHERE o.status = 'paid' GROUP BY o.user_id ORDER BY cents DESC LIMIT 10`
  ).all() as { email: string; name: string; n: number; cents: number }[];
  const customers = (d.prepare("SELECT COUNT(DISTINCT user_id) n FROM orders WHERE status = 'paid'").get() as { n: number }).n;
  const repeat = (d.prepare("SELECT COUNT(*) n FROM (SELECT user_id FROM orders WHERE status = 'paid' GROUP BY user_id HAVING COUNT(*) > 1)").get() as { n: number }).n;
  // Fill missing days with zero so the chart has one bar per day.
  const map = new Map(daily.map((r) => [r.day, r]));
  const series = Array.from({ length: days }, (_, i) => {
    const day = siteDay(days - 1 - i);
    return map.get(day) ?? { day, cents: 0, n: 0 };
  });
  return {
    days, totals, byKind, byProvider, series,
    avgOrder: totals.period.n ? Math.round(totals.period.cents / totals.period.n) : 0,
    conversion: funnel.started ? (funnel.paid ?? 0) / funnel.started : 0,
    started: funnel.started,
    recovered, recoverySent,
    boostRate: boostTaken.n ? (boostTaken.boosted ?? 0) / boostTaken.n : 0,
    top, customers, repeat,
  };
}
