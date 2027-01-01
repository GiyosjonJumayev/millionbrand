import { db } from "./db";
import { dayOf, siteDay } from "./day";
import { LISTINGS_EMAIL } from "./listings";
import { INTL, type Locale } from "@/i18n/config";

/*
 * Numbers by day, week and month for the owner's and the admin's dashboards.
 */

export const VIEWS = ["day", "week", "month"] as const;
export type View = (typeof VIEWS)[number];
export const viewOf = (v: unknown): View => (VIEWS.includes(v as View) ? (v as View) : "day");

/** Taps that bring the business a customer: website, phone, WhatsApp, map, Telegram, links, messages. */
export const CONTACT_TYPES = ["website_click", "contact_click", "whatsapp_click", "call_click", "map_click", "telegram_click", "link_click"];

type Days = Map<string, number>;
const toMap = (rows: unknown[]): Days => new Map((rows as { day: string; n: number }[]).map((r) => [r.day, r.n]));
/** Thirteen months: twelve to show and one to compare with. */
const SINCE = 400;

/** Counts for one brand, or for every brand when `brandId` is null. */
export function eventDays(brandId: number | null, types: string[]): Days {
  const marks = types.map(() => "?").join(",");
  return toMap(brandId === null
    ? db().prepare(`SELECT day, SUM(count) n FROM analytics_events WHERE type IN (${marks}) AND day >= ? GROUP BY day`).all(...types, siteDay(SINCE))
    : db().prepare(`SELECT day, SUM(count) n FROM analytics_events WHERE brand_id = ? AND type IN (${marks}) AND day >= ? GROUP BY day`).all(brandId, ...types, siteDay(SINCE)));
}

/** What the whole site did, day by day. Money is in cents and leaves out refunded orders. */
export function siteDays() {
  const d = db(), from = siteDay(SINCE);
  const by = (sql: string, col: string, what = "COUNT(*)") => toMap(d.prepare(`SELECT ${dayOf(col)} day, ${what} n ${sql} AND ${dayOf(col)} >= ? GROUP BY 1`).all(from));
  return {
    visits: toMap(d.prepare("SELECT day, SUM(count) n FROM analytics_events WHERE type = 'profile_view' AND day >= ? GROUP BY day").all(from)),
    income: by("FROM orders WHERE status = 'paid'", "paid_at", "SUM(amount_cents)"),
    orders: by("FROM orders WHERE status = 'paid'", "paid_at"),
    owners: by(`FROM users WHERE role = 'advertiser' AND email != '${LISTINGS_EMAIL}'`, "created_at"),
    brands: by("FROM placements WHERE status = 'live'", "published_at"),
  };
}
export type SiteDays = ReturnType<typeof siteDays>;
export const SITE_KEYS = ["visits", "income", "orders", "owners", "brands"] as const;

const between = (m: Days, from: string, to: string) => { let n = 0; for (const [day, v] of m) if (day >= from && day <= to) n += v; return n; };

export type Period = { now: number; before: number };
/** Today, the last 7 and the last 30 days, each with the same length of time before it. */
export const totals = (m: Days): Record<View, Period> => {
  const last = (n: number): Period => ({ now: between(m, siteDay(n - 1), siteDay()), before: between(m, siteDay(2 * n - 1), siteDay(n)) });
  return { day: last(1), week: last(7), month: last(30) };
};

export type Bucket = { from: string; to: string; label: string; short: string };
const shift = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

/** 30 days, 12 weeks from Monday, or 12 calendar months, oldest first. The last one is still running. */
export function buckets(view: View, lang: Locale): Bucket[] {
  const fmt = (day: string, o: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(INTL[lang], { timeZone: "UTC", ...o }).format(new Date(`${day}T00:00:00Z`));
  const dm = (day: string) => fmt(day, { day: "numeric", month: "short" });
  const today = siteDay();
  if (view === "day") return Array.from({ length: 30 }, (_, i) => { const day = siteDay(29 - i); return { from: day, to: day, label: fmt(day, { weekday: "short", day: "numeric", month: "short" }), short: dm(day) }; });
  if (view === "week") {
    const monday = shift(today, -((new Date(`${today}T00:00:00Z`).getUTCDay() + 6) % 7));
    return Array.from({ length: 12 }, (_, i) => { const from = shift(monday, (i - 11) * 7), to = shift(from, 6); return { from, to, label: `${dm(from)} – ${dm(to)}`, short: dm(from) }; });
  }
  const [y, m] = today.split("-").map(Number);
  return Array.from({ length: 12 }, (_, i) => {
    const from = new Date(Date.UTC(y, m - 12 + i, 1)).toISOString().slice(0, 10), to = new Date(Date.UTC(y, m - 11 + i, 0)).toISOString().slice(0, 10);
    return { from, to, label: fmt(from, { month: "long", year: "numeric" }), short: fmt(from, { month: "short" }) };
  });
}
export const fillBuckets = (m: Days, list: Bucket[]) => list.map((b) => between(m, b.from, b.to));

/** The most visited pages of the last `days` days. */
export const topBrands = (days: number, limit = 10) =>
  db().prepare(
    `SELECT b.id, b.name, b.slug, SUM(e.count) n FROM analytics_events e JOIN brands b ON b.id = e.brand_id
     WHERE e.type = 'profile_view' AND e.day >= ? GROUP BY b.id ORDER BY n DESC, b.name LIMIT ?`
  ).all(siteDay(days - 1), limit) as { id: number; name: string; slug: string; n: number }[];
