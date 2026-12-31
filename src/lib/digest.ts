import crypto from "node:crypto";
import { db } from "./db";
import { couponTotals, currencyOf } from "./coupons";
import { followerCount, newFollowers } from "./followers";
import { formatPrice } from "./price";
import { managedBrands } from "./team";
import { sendMail } from "./mail";
import { sendTelegram } from "./telegram";
import { getDict } from "@/i18n/dict";
import { fill, isLocale, num, type Locale } from "@/i18n/config";

/**
 * The weekly summary for business owners: how each of their brands did in the last seven days
 * against the seven before, new customers waiting, new reviews, their ads, and one next step.
 * Sent by the daily job to everyone whose last summary is a week old, on Telegram when it's
 * connected and by email otherwise. Owners can switch it off from the dashboard or the link
 * at the bottom of every summary.
 */

const CONTACTS = ["website_click", "contact_click", "whatsapp_click", "call_click", "map_click", "telegram_click", "link_click"];

export type BrandWeek = {
  id: number; name: string; slug: string;
  views: [number, number]; clicks: [number, number]; visits: [number, number]; contacts: [number, number];
  leads: number; waiting: number; reviews: number; coupons: number; couponSum: number; followersNew: number; followers: number; currency: string; adViews: number; adClicks: number;
  tip: "photos" | "about" | "catalog" | "verify" | "featured" | "spot" | null;
};

const sum = (brandId: number, types: string[], from: number, to: number) => {
  const day = (n: number) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const r = db().prepare(`SELECT COALESCE(SUM(count), 0) n FROM analytics_events WHERE brand_id = ? AND day > ? AND day <= ? AND type IN (${types.map(() => "?").join(",")})`)
    .get(brandId, day(from), day(to), ...types) as { n: number };
  return r.n;
};
const count = (sql: string, ...args: unknown[]) => (db().prepare(sql).get(...args) as { n: number }).n;

/** This week (the last seven days) against last week, for every live brand the person manages. */
export function weekFor(userId: number): BrandWeek[] {
  return managedBrands(userId).filter((b) => b.status === "live").map((b) => {
    const pair = (types: string[]): [number, number] => [sum(b.id, types, 7, 0), sum(b.id, types, 14, 7)];
    const photos = count("SELECT COUNT(*) n FROM brand_photos WHERE brand_id = ?", b.id);
    const items = count("SELECT COUNT(*) n FROM products_services WHERE brand_id = ?", b.id);
    const ads = db().prepare("SELECT COALESCE(SUM(views),0) v, COALESCE(SUM(clicks),0) c FROM ad_slots WHERE brand_id = ? AND status = 'active' AND ends_at > datetime('now', '-7 days')").get(b.id) as { v: number; c: number };
    const coupons = couponTotals(b.id, 7);
    const featured = !!b.featured_until && b.featured_until > new Date().toISOString().replace("T", " ").slice(0, 19);
    // A claimed starter page isn't on the wall yet.
    const onWall = count("SELECT COUNT(*) n FROM placements WHERE brand_id = ? AND status IN ('reserved','in_review','live')", b.id) > 0;
    const tip: BrandWeek["tip"] = !onWall && photos ? "spot" : !photos ? "photos" : (b.description ?? "").length < 80 ? "about" : !items ? "catalog" : !b.verified ? "verify" : !featured ? "featured" : null;
    return {
      id: b.id, name: b.name, slug: b.slug,
      views: pair(["impression"]), clicks: pair(["wall_click"]), visits: pair(["profile_view"]), contacts: pair(CONTACTS),
      leads: count("SELECT COUNT(*) n FROM leads WHERE brand_id = ? AND created_at > datetime('now', '-7 days')", b.id),
      waiting: count("SELECT COUNT(*) n FROM leads WHERE brand_id = ? AND status = 'new'", b.id),
      reviews: count("SELECT COUNT(*) n FROM reviews WHERE brand_id = ? AND status = 'approved' AND created_at > datetime('now', '-7 days')", b.id),
      coupons: coupons.used, couponSum: coupons.sum, currency: currencyOf(b), followersNew: newFollowers(b.id, 7), followers: followerCount(b.id),
      adViews: ads.v, adClicks: ads.c, tip,
    };
  });
}

const TIP_PATH: Record<NonNullable<BrandWeek["tip"]>, string> = { photos: "/site", about: "", catalog: "/catalog", verify: "/verify", featured: "/promote", spot: "/promote" };

/** The summary as plain text: the same words go to Telegram and email. */
export function digestText(weeks: BrandWeek[], lang: Locale, site: string, offUrl: string) {
  const t = getDict(lang).digest;
  const n = (v: number) => num(v, lang);
  const trend = ([now, before]: [number, number]) => {
    if (!before) return now ? ` (${t.new})` : "";
    const pct = Math.round(((now - before) / before) * 100);
    return pct === 0 ? "" : ` (${pct > 0 ? "+" : "−"}${Math.abs(pct)}%)`;
  };
  const parts = [t.hello, ""];
  for (const w of weeks) {
    parts.push(`■ ${w.name}`);
    parts.push(`${t.views}: ${n(w.views[0])}${trend(w.views)}`);
    parts.push(`${t.clicks}: ${n(w.clicks[0])}${trend(w.clicks)}`);
    parts.push(`${t.visits}: ${n(w.visits[0])}${trend(w.visits)}`);
    parts.push(`${t.contacts}: ${n(w.contacts[0])}${trend(w.contacts)}`);
    if (w.leads || w.waiting) parts.push(fill(t.leads, { n: n(w.leads), waiting: n(w.waiting) }));
    if (w.coupons) parts.push(fill(w.couponSum ? getDict(lang).coupons.digestSum : getDict(lang).coupons.digest, { n: n(w.coupons), sum: formatPrice(w.couponSum, w.currency, lang) }));
    if (w.followersNew) parts.push(fill(getDict(lang).follow.digest, { n: n(w.followersNew), total: n(w.followers) }));
    if (w.reviews) parts.push(fill(t.reviews, { n: n(w.reviews) }));
    if (w.adViews || w.adClicks) parts.push(fill(t.ads, { views: n(w.adViews), clicks: n(w.adClicks) }));
    if (w.waiting) parts.push(`${t.answer}: ${site}/${lang}/dashboard/inbox`);
    if (w.tip) parts.push(`${t.tips[w.tip]} ${site}/${lang}/dashboard/brand/${w.id}${TIP_PATH[w.tip]}`);
    parts.push(`${t.page}: ${site}/${lang}/b/${w.slug}`, "");
  }
  parts.push(`${t.off} ${offUrl}`);
  return parts.join("\n");
}

/** The person's own link that switches the summary off without signing in. */
export function offToken(userId: number) {
  const r = db().prepare("SELECT digest_token FROM users WHERE id = ?").get(userId) as { digest_token: string | null };
  if (r.digest_token) return r.digest_token;
  const tok = crypto.randomBytes(18).toString("base64url");
  db().prepare("UPDATE users SET digest_token = ? WHERE id = ?").run(tok, userId);
  return tok;
}

export function turnOffByToken(token: string) {
  if (!/^[A-Za-z0-9_-]{20,40}$/.test(token)) return false;
  return db().prepare("UPDATE users SET digest = 'off' WHERE digest_token = ?").run(token).changes > 0;
}

export const setDigest = (userId: number, on: boolean) => db().prepare("UPDATE users SET digest = ? WHERE id = ?").run(on ? "weekly" : "off", userId);
export const digestOn = (userId: number) => (db().prepare("SELECT digest FROM users WHERE id = ?").get(userId) as { digest: string } | undefined)?.digest !== "off";

/**
 * Sends the summaries that are due: one a week per person with a live brand, at most `max` a run
 * so a big list spreads over a few days. Returns how many went out.
 */
export async function sendDigests(site: string, max = 500) {
  const due = db().prepare(
    `SELECT u.id, u.email, u.lang, u.telegram_chat_id chat FROM users u
     WHERE u.status = 'active' AND u.digest = 'weekly'
       AND (u.digest_sent_at IS NULL OR u.digest_sent_at <= datetime('now', '-7 days', '+2 hours'))
       AND EXISTS (SELECT 1 FROM brands b WHERE b.status = 'live' AND (b.user_id = u.id OR b.id IN (SELECT brand_id FROM brand_members WHERE user_id = u.id)))
     ORDER BY u.digest_sent_at IS NOT NULL, u.digest_sent_at, u.id LIMIT ?`
  ).all(max) as { id: number; email: string; lang: string; chat: string | null }[];
  let sent = 0;
  for (const u of due) {
    const lang: Locale = isLocale(u.lang) ? u.lang : "uz";
    const weeks = weekFor(u.id);
    if (!weeks.length) continue;
    const text = digestText(weeks, lang, site, `${site}/api/digest/off?t=${offToken(u.id)}`);
    // Telegram takes up to 4,096 characters a message; very large accounts get the first part and the links.
    if (u.chat) await sendTelegram(u.chat, text.length > 4000 ? `${text.slice(0, 3800)}…\n\n${getDict(lang).digest.off} ${site}/api/digest/off?t=${offToken(u.id)}` : text);
    else await sendMail(u.email, fill(getDict(lang).digest.subject, { brand: weeks[0].name }), text);
    db().prepare("UPDATE users SET digest_sent_at = datetime('now') WHERE id = ?").run(u.id);
    sent++;
  }
  return sent;
}
