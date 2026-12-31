import { db } from "./db";
import { brandById, isUnclaimed, type Brand } from "./brands";
import { settingsOf } from "./booking";
import { localAt } from "./bookingRules";
import { siteUrl } from "./mail";
import { report, resolve } from "./problems";
import { callTelegram, sendTelegram, telegramEnabled } from "./telegram";
import { activeOffers, type Offer } from "./community";
import { getDict } from "@/i18n/dict";
import { fill, href, isLocale, type Locale } from "@/i18n/config";

/**
 * Following a brand. A visitor presses "Follow on Telegram" on the brand's page, then Start in our bot, and from then on
 * the bot brings them the brand's new offers. No account on the site is needed, and every message has a button that stops
 * them. Owners see how many followers they have, never who they are.
 *
 * An offer waits ten minutes, so the owner can still end it and offers added together go in one message. Messages go out in
 * the daytime of the business, and a brand sends one a day at most.
 */

const WAIT_MINUTES = 10;
const GAP_HOURS = 20;
const FROM_HOUR = 9, TO_HOUR = 21;
/** An offer that couldn't go out for this long, for example because the page was hidden, is no longer news. */
const STALE_DAYS = 3;
/** Telegram takes about 30 messages a second from a bot; the rest is left for alerts and sign-ins. */
const PAUSE_MS = 50;
const BATCH = 100;

type Row = { id: number; brand_id: number; chat_id: string; lang: string };
type News = { id: number; brand_id: number; last_id: number; max_id: number; sent: number; tries: number; created_at: string; done_at: string | null };

const langOf = (l: unknown): Locale => (isLocale(l) ? l : "uz");
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---------- Following and stopping ----------

/** Whether visitors can follow this brand now: the bot is set up, and somebody owns the page and can post offers. */
export const canFollow = (b: Brand) => telegramEnabled() && b.status === "live" && !isUnclaimed(b);
/** Opens the bot. It remembers the language of the page the visitor came from. */
export const followUrl = (brandId: number, lang: Locale) => `https://t.me/${process.env.TELEGRAM_BOT_NAME}?start=f_${brandId}_${lang}`;
export const followingUrl = () => `https://t.me/${process.env.TELEGRAM_BOT_NAME}?start=following`;

const follows = (chat: string) =>
  db().prepare("SELECT f.brand_id id, b.name FROM brand_followers f JOIN brands b ON b.id = f.brand_id WHERE f.chat_id = ? ORDER BY f.id DESC").all(chat) as { id: number; name: string }[];

/** Whether the signed-in visitor's own Telegram follows this brand. Without an account the site can't know. */
export const userFollows = (userId: number, brandId: number) =>
  !!db().prepare("SELECT 1 FROM brand_followers f JOIN users u ON f.chat_id IN (u.telegram_id, u.telegram_chat_id) WHERE u.id = ? AND f.brand_id = ?").get(userId, brandId);

/** The language of the page this person last followed a brand from, else the one Telegram reports. */
const chatLang = (chat: string, telegram: Locale) =>
  langOf((db().prepare("SELECT lang FROM brand_followers WHERE chat_id = ? ORDER BY id DESC LIMIT 1").get(chat) as { lang: string } | undefined)?.lang ?? telegram);

type Key = { text: string; url?: string; callback_data?: string };
const keys = (rows: Key[][]) => ({ reply_markup: { inline_keyboard: rows } });
// Telegram shows about this much of a long button before it cuts it itself.
const short = (name: string) => (name.length > 40 ? `${name.slice(0, 39)}…` : name);
/** A link to the page: as a button, or as text on a local http site, whose address Telegram refuses in buttons. */
function pageLink(b: Brand, lang: Locale, site: string, hash = "") {
  const url = `${site}${href(lang, `/b/${b.slug}`)}${hash}`;
  return url.startsWith("https://") ? { row: [[{ text: getDict(lang).follow.open, url }]], text: "" } : { row: [], text: `\n\n${url}` };
}
const stopKey = (b: Pick<Brand, "id" | "name">, lang: Locale) => ({ text: fill(getDict(lang).follow.stop, { brand: short(b.name) }), callback_data: `stop_${b.id}` });

async function follow(chat: string, brandId: number, lang: Locale, site: string) {
  const t = getDict(lang).follow, b = brandById(brandId);
  if (!b || !canFollow(b)) return void (await sendTelegram(chat, t.gone));
  const added = db().prepare("INSERT OR IGNORE INTO brand_followers (brand_id, chat_id, lang) VALUES (?,?,?)").run(b.id, chat, lang).changes > 0;
  if (!added) db().prepare("UPDATE brand_followers SET lang = ? WHERE brand_id = ? AND chat_id = ?").run(lang, b.id, chat);
  const link = pageLink(b, lang, site);
  await sendTelegram(chat, `${fill(added ? t.started : t.already, { brand: b.name })}${link.text}`, keys([...link.row, [stopKey(b, lang)]]));
}

async function list(chat: string, lang: Locale) {
  const t = getDict(lang).follow, all = follows(chat);
  if (!all.length) return void (await sendTelegram(chat, t.none));
  // A message holds up to 100 buttons.
  await sendTelegram(chat, fill(t.list, { n: all.length }), keys([...all.slice(0, 80).map((b) => [{ text: `✕ ${short(b.name)}`, callback_data: `stop_${b.id}` }]), ...(all.length > 1 ? [[{ text: t.stopAll, callback_data: "stop_all" }]] : [])]));
}

async function stopAll(chat: string, lang: Locale) {
  const n = db().prepare("DELETE FROM brand_followers WHERE chat_id = ?").run(chat).changes;
  await sendTelegram(chat, getDict(lang).follow[n ? "stoppedAll" : "none"]);
}

/** Answers a message to the bot if it is about following. `chat` is the person's own private chat. */
export async function followMessage(text: string, chat: string, telegramLang: Locale, site: string): Promise<boolean> {
  const f = /^\/start\s+f_(\d{1,9})(?:_([a-z]{2}))?$/.exec(text);
  if (f) { await follow(chat, Number(f[1]), isLocale(f[2]) ? f[2] : telegramLang, site); return true; }
  if (/^\/(start\s+following|following)$/.test(text)) { await list(chat, chatLang(chat, telegramLang)); return true; }
  if (text === "/stop") { await stopAll(chat, chatLang(chat, telegramLang)); return true; }
  return false;
}

/** A press on one of the buttons above. */
export async function followButton(data: string, pressId: string, chat: string, telegramLang: Locale, site: string) {
  // Tells Telegram the press arrived, or the button keeps spinning.
  await callTelegram("answerCallbackQuery", { callback_query_id: pressId });
  const lang = chatLang(chat, telegramLang), t = getDict(lang).follow;
  if (data === "stop_all") return stopAll(chat, lang);
  const m = /^(stop|follow)_(\d{1,9})$/.exec(data), b = m && brandById(Number(m[2]));
  if (!m || !b) return;
  if (m[1] === "follow") return follow(chat, b.id, lang, site);
  db().prepare("DELETE FROM brand_followers WHERE brand_id = ? AND chat_id = ?").run(b.id, chat);
  await sendTelegram(chat, fill(t.stopped, { brand: b.name }), keys([[{ text: t.again, callback_data: `follow_${b.id}` }]]));
}

// ---------- What the owner sees ----------

export const followerCount = (brandId: number) => (db().prepare("SELECT COUNT(*) n FROM brand_followers WHERE brand_id = ?").get(brandId) as { n: number }).n;
export const newFollowers = (brandId: number, days: number) =>
  (db().prepare("SELECT COUNT(*) n FROM brand_followers WHERE brand_id = ? AND created_at > datetime('now', ?)").get(brandId, `-${days} days`) as { n: number }).n;

export type OfferNews = { state: "waiting" | "sending" | "sent"; sent: number };
/** For each offer that followers hear about: whether the message has gone out, and to how many. */
export function newsByOffer(brandId: number): Record<number, OfferNews> {
  const rows = db().prepare("SELECT o.id, o.tell, n.sent, n.done_at FROM brand_offers o LEFT JOIN follower_news n ON n.id = o.news_id WHERE o.brand_id = ? AND (o.tell = 1 OR o.news_id IS NOT NULL)")
    .all(brandId) as { id: number; tell: number; sent: number | null; done_at: string | null }[];
  return Object.fromEntries(rows.map((r) => [r.id, { state: r.tell ? "waiting" : r.done_at ? "sent" : "sending", sent: r.sent ?? 0 }]));
}

/** Everything about a brand's followers goes: its account was closed, or the page went back to nobody. */
export function dropFollowers(brandId: number) {
  db().prepare("DELETE FROM brand_followers WHERE brand_id = ?").run(brandId);
  db().prepare("UPDATE brand_offers SET tell = 0, news_id = NULL WHERE brand_id = ?").run(brandId);
  db().prepare("DELETE FROM follower_news WHERE brand_id = ?").run(brandId);
}

// ---------- Sending ----------

const hourAt = (b: Brand, now: number) => localAt(now, settingsOf(b).tz).min / 60;

/** Turns waiting offers into one message per brand, when the brand may send one now. */
function collect(now: number) {
  const d = db();
  d.prepare("UPDATE brand_offers SET tell = 0 WHERE tell = 1 AND (active = 0 OR created_at < datetime('now', ?))").run(`-${STALE_DAYS} days`);
  const brands = d.prepare(
    `SELECT DISTINCT o.brand_id id FROM brand_offers o JOIN brands b ON b.id = o.brand_id JOIN users u ON u.id = b.user_id
     WHERE o.tell = 1 AND o.created_at <= datetime('now', ?) AND b.status = 'live' AND u.status = 'active'
       AND NOT EXISTS (SELECT 1 FROM follower_news n WHERE n.brand_id = o.brand_id AND (n.done_at IS NULL OR n.created_at > datetime('now', ?)))`
  ).all(`-${WAIT_MINUTES} minutes`, `-${GAP_HOURS} hours`) as { id: number }[];
  for (const { id } of brands) {
    const hour = hourAt(brandById(id)!, now);
    if (hour < FROM_HOUR || hour >= TO_HOUR) continue;
    d.transaction(() => {
      const max = (d.prepare("SELECT MAX(id) m FROM brand_followers WHERE brand_id = ?").get(id) as { m: number | null }).m;
      const news = max ? Number(d.prepare("INSERT INTO follower_news (brand_id, max_id) VALUES (?,?)").run(id, max).lastInsertRowid) : null;
      // Offers added a moment ago come along, so that they don't have to wait for tomorrow's message.
      d.prepare("UPDATE brand_offers SET tell = 0, news_id = ? WHERE brand_id = ? AND tell = 1").run(news, id);
    })();
  }
}

function newsText(b: Brand, offers: Offer[], lang: Locale) {
  const t = getDict(lang);
  const one = (o: Offer) => [
    `■ ${o.title}`, o.details, o.coupon ? t.follow.coupon : o.code && `${t.growth.code}: ${o.code}`,
    o.ends_at && fill(t.growth.until, { date: o.ends_at.split("-").reverse().join(".") }),
  ].filter(Boolean).join("\n");
  return [fill(offers.length > 1 ? t.follow.newMany : t.follow.newOne, { brand: b.name }), ...offers.map(one)].join("\n\n");
}

/** Sends one message to its next followers. "more": some are left. "stop": Telegram doesn't take messages now, try again later. */
async function sendSome(id: number, site: string, now: number): Promise<"more" | "done" | "stop"> {
  const d = db();
  const finish = () => { d.prepare("UPDATE follower_news SET done_at = datetime('now') WHERE id = ? AND done_at IS NULL").run(id); return "done" as const; };
  for (let i = 0; i < BATCH; i++) {
    // Read again before every message: the owner may end the offer, or an admin hide the page, while messages go out.
    const n = d.prepare("SELECT * FROM follower_news WHERE id = ?").get(id) as News | undefined;
    if (!n || n.done_at) return "done";
    const b = brandById(n.brand_id);
    const offers = activeOffers(n.brand_id).filter((o) => d.prepare("SELECT 1 FROM brand_offers WHERE id = ? AND news_id = ?").get(o.id, id)).reverse();
    if (!b || b.status !== "live" || !offers.length || Date.parse(`${n.created_at.replace(" ", "T")}Z`) < now - 864e5) return finish();
    const hour = hourAt(b, now);
    if (hour < FROM_HOUR || hour >= TO_HOUR + 1) return "done";
    const f = d.prepare("SELECT * FROM brand_followers WHERE brand_id = ? AND id > ? AND id <= ? ORDER BY id LIMIT 1").get(b.id, n.last_id, n.max_id) as Row | undefined;
    if (!f) return finish();
    // Claimed first, so two servers never write to the same person twice.
    if (!d.prepare("UPDATE follower_news SET last_id = ? WHERE id = ? AND last_id = ?").run(f.id, id, n.last_id).changes) return "done";
    const back = (tries: number) => { d.prepare("UPDATE follower_news SET last_id = ?, tries = ? WHERE id = ?").run(n.last_id, tries, id); return "stop" as const; };
    const lang = langOf(f.lang), link = pageLink(b, lang, site, "#offers-title");
    const r = await callTelegram("sendMessage", {
      chat_id: f.chat_id, text: newsText(b, offers, lang) + link.text, disable_web_page_preview: true, ...keys([...link.row, [stopKey(b, lang)]]),
    });
    if (r.ok) {
      d.prepare("UPDATE follower_news SET sent = sent + 1, tries = 0 WHERE id = ?").run(id);
      resolve("followers");
    } else if (r.status === 403 || /chat not found|user is deactivated/i.test(r.error)) {
      // They blocked the bot or closed their Telegram.
      d.prepare("DELETE FROM brand_followers WHERE chat_id = ?").run(f.chat_id);
    } else if (r.status === 429) {
      return back(n.tries);
    } else if (r.status === 401 || r.status === 404) {
      report("followers", { detail: r.error });
      return back(n.tries);
    } else if (r.status === 0 || r.status >= 500) {
      // Telegram is out of reach. After three tries this person is passed over.
      if (n.tries < 2) return back(n.tries + 1);
      d.prepare("UPDATE follower_news SET tries = 0 WHERE id = ?").run(id);
      return "stop";
    }
    await wait(PAUSE_MS);
  }
  return "more";
}

async function run(site: string, now: number) {
  collect(now);
  // Brands take turns, so a brand with many followers doesn't hold up the others.
  let open = (db().prepare("SELECT id FROM follower_news WHERE done_at IS NULL ORDER BY id").all() as { id: number }[]).map((n) => n.id);
  while (open.length) {
    const left: number[] = [];
    for (const id of open) {
      const r = await sendSome(id, site, now);
      if (r === "stop") return;
      if (r === "more") left.push(id);
    }
    open = left;
  }
}

type G = typeof globalThis & { __mbnews?: Promise<void>; __mbnewstimer?: ReturnType<typeof setInterval> };
const g = globalThis as G;

/** Sends what is due. If it is already being sent, waits for that. */
export function sendNews(site: string, now = Date.now()): Promise<void> {
  if (!telegramEnabled()) return Promise.resolve();
  return (g.__mbnews ??= run(site, now).finally(() => { g.__mbnews = undefined; }));
}

/** Looks for new offers every minute for as long as the server runs (src/instrumentation.ts). */
export function startNews() {
  if (g.__mbnewstimer) return;
  g.__mbnewstimer = setInterval(() => {
    if (g.__mbnews) return;
    sendNews(siteUrl()).catch((e) => console.error(JSON.stringify({ level: "error", at: "followers", message: String(e) })));
  }, 60_000);
  g.__mbnewstimer.unref();
}
