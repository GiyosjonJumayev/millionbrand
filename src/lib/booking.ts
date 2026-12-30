import crypto from "node:crypto";
import { db, audit } from "./db";
import { HttpError } from "./auth";
import { brandById, isUnclaimed, track, type Brand } from "./brands";
import { marketOf } from "./markets";
import { blocksOf, designOf, isPlus } from "./pages";
import { button, MAX_BUTTONS } from "./design";
import { beingSetUp } from "./setups";
import { notifyBrandTeam, sendTelegram, telegramEnabled } from "./telegram";
import { sendMail, siteUrl } from "./mail";
import { tr } from "./translate";
import {
  addDays, AHEAD, clock, defaultSettings, fits, freeTimes, isDate, localAt, MAX_SERVICES, momentOf, NOTICES, STEPS, weekday, WINDOW, ZONES,
  type BookingService, type BookingSettings, type OpenDay, type PublicBooking, type Taken,
} from "./bookingRules";
import { getDict } from "@/i18n/dict";
import { fill, isLocale, type Locale } from "@/i18n/config";

/**
 * Real booking: a customer picks a service and a free time on the brand's page, gets a confirmation and is reminded
 * a day before and two hours before, on Telegram or by email. The owner sees every booking in one list, answers them
 * if they want to, and adds the ones made by phone. Part of Page Plus.
 */

const TZ: Record<string, string> = { UZ: "Asia/Tashkent", KZ: "Asia/Almaty", KG: "Asia/Bishkek", TR: "Europe/Istanbul" };

export type BookingStatus = "pending" | "confirmed" | "declined" | "cancelled" | "done" | "missed";
export type Booking = {
  id: number; brand_id: number; service_id: number | null; service: string; minutes: number; starts_at: string; ends_at: string; tz: string;
  name: string; phone: string; email: string; guests: number | null; note: string; lang: string; status: BookingStatus; by_owner: number;
  cancelled_by: "customer" | "owner" | null; token: string; telegram_chat_id: string | null; lead_id: number | null;
  reminded_day: string | null; reminded_soon: string | null; remind_tries: number; created_at: string;
};

const sql = (ms: number) => new Date(ms).toISOString().slice(0, 19).replace("T", " ");
const ms = (s: string) => Date.parse(`${s.replace(" ", "T")}Z`);
const clean = (v: unknown, max: number) => String(v ?? "").replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max);
const langOf = (l: unknown): Locale => (isLocale(l) ? l : "uz");
const TAKES = "('pending','confirmed','done')";

// ---------- Settings ----------

export function settingsOf(b: Pick<Brand, "country" | "booking">): BookingSettings {
  const base = defaultSettings(TZ[marketOf(b.country).id]);
  try { return { ...base, ...(JSON.parse(b.booking || "{}") as Partial<BookingSettings>) }; } catch { return base; }
}
export const servicesOf = (brandId: number) =>
  db().prepare("SELECT id, name, minutes, places, price FROM booking_services WHERE brand_id = ? ORDER BY position, id").all(brandId) as BookingService[];

/** Whether customers can book now: switched on, on a paid page plan, and the page is live. */
export const canBook = (b: Brand) => b.status === "live" && !isUnclaimed(b) && isPlus(b) && settingsOf(b).on;

/** The booking section of a page. Shown in the owner's preview on any plan; visitors get it with Page Plus. */
export function publicBooking(b: Brand, lang: Locale): PublicBooking | null {
  const s = settingsOf(b);
  if (!s.on || isUnclaimed(b)) return null;
  const say = (x: string) => tr(b.auto_translate, b.main_lang, x, lang).text;
  return { services: servicesOf(b.id).map((x) => ({ ...x, name: say(x.name) })), confirm: s.confirm, guests: s.guests, note: say(s.note), tz: s.tz };
}

const pick = <T extends number | string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
const whole = (v: unknown, min: number, max: number, fallback: number) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback; };

function cleanDay(v: unknown): OpenDay | null {
  if (!v || typeof v !== "object") return null;
  const d = v as Record<keyof OpenDay, unknown>;
  const at = (x: unknown) => whole(x, 0, 1440, -1);
  const from = at(d.from), to = at(d.to);
  if (from < 0 || to <= from) throw new HttpError(400, "Closing time must be later than opening time.");
  if (d.breakFrom === undefined || d.breakTo === undefined) return { from, to };
  const breakFrom = at(d.breakFrom), breakTo = at(d.breakTo);
  if (!(breakFrom > from && breakTo > breakFrom && breakTo < to)) throw new HttpError(400, "The break must be inside your opening hours.");
  return { from, to, breakFrom, breakTo };
}

// Service names go out in emails from our address, so they can't carry someone's link.
const LINKY = /https?:|www\.|t\.me|\w\.(?:com|uz|ru|net|org|info|xyz|me|io|kz|kg|tr)\b/i;

/** Saves the settings and the whole list of services, in order. Services keep their id, so bookings stay tied to them. */
export function saveBooking(b: Brand, user: { id: number; role: string }, input: Record<string, unknown>) {
  const old = settingsOf(b);
  const first = !old.on;
  const week = Array.isArray(input.week) ? [0, 1, 2, 3, 4, 5, 6].map((i) => cleanDay((input.week as unknown[])[i])) : old.week;
  const today = localAt(Date.now(), old.tz).date;
  const s: BookingSettings = {
    on: input.on === true, confirm: input.confirm === true, tz: pick(input.tz, ZONES, old.tz as (typeof ZONES)[number]), week,
    step: pick(input.step, STEPS, 30), notice: pick(input.notice, NOTICES, 2), days: pick(input.days, AHEAD, 30),
    places: whole(input.places, 1, 200, 1), guests: input.guests === true,
    off: [...new Set((Array.isArray(input.off) ? input.off : []).filter(isDate))].filter((d) => d >= today).sort().slice(0, 200),
    note: clean(input.note, 300),
  };
  const list = (Array.isArray(input.services) ? input.services : []).slice(0, MAX_SERVICES).map((x) => (x && typeof x === "object" ? x : {}) as Partial<BookingService>);
  const services = list.map((x) => {
    const name = clean(x.name, 80);
    if (name.length < 2) throw new HttpError(400, "Please give every service a name.");
    if (LINKY.test(name)) throw new HttpError(400, "Service names can't contain links.");
    return { id: Number(x.id) || 0, name, minutes: whole(x.minutes, 5, 720, 30), places: whole(x.places, 1, 200, s.places), price: clean(x.price, 40) };
  });
  if (s.on && !services.length) throw new HttpError(400, "Add at least one service customers can book.");
  if (s.on && !week.some(Boolean)) throw new HttpError(400, "Open at least one day of the week.");
  const d = db();
  d.transaction(() => {
    d.prepare("UPDATE brands SET booking = ? WHERE id = ?").run(JSON.stringify(s), b.id);
    const have = new Set(servicesOf(b.id).map((x) => x.id));
    const kept = new Set<number>();
    services.forEach((x, i) => {
      if (have.has(x.id) && !kept.has(x.id)) {
        kept.add(x.id);
        d.prepare("UPDATE booking_services SET name = ?, minutes = ?, places = ?, price = ?, position = ? WHERE id = ?").run(x.name, x.minutes, x.places, x.price, i, x.id);
      } else d.prepare("INSERT INTO booking_services (brand_id, name, minutes, places, price, position) VALUES (?,?,?,?,?,?)").run(b.id, x.name, x.minutes, x.places, x.price, i);
    });
    for (const id of have) if (!kept.has(id)) d.prepare("DELETE FROM booking_services WHERE id = ?").run(id);
    if (s.on && first) showOnPage(b, user);
  })();
  audit(user.id, "booking_settings", "brand", b.id, { on: s.on, services: services.length });
}

/** Turning booking on puts the section on the page and a "Book" button first, unless the owner has one already. */
function showOnPage(b: Brand, user: { role: string }) {
  if (user.role !== "admin" && beingSetUp(b.id)) return;
  const d = db();
  const hidden = blocksOf(b.id).some((x) => x.kind === "booking" && !x.on);
  if (hidden) d.prepare("UPDATE brand_sections SET hidden = 0 WHERE brand_id = ? AND kind = 'booking'").run(b.id);
  const design = designOf(b);
  const add = !design.buttons.some((x) => x.kind === "book") && design.buttons.length < MAX_BUTTONS;
  if (add) d.prepare("UPDATE brands SET page_design = ? WHERE id = ?").run(JSON.stringify({ ...design, buttons: [button("book"), ...design.buttons] }), b.id);
  // An editor left open must not save the old page over this.
  if (add || hidden) d.prepare("UPDATE brands SET page_rev = page_rev + 1 WHERE id = ?").run(b.id);
}

// ---------- Free times ----------

const takenBetween = (brandId: number, from: number, to: number): Taken[] =>
  (db().prepare(`SELECT service_id, starts_at, ends_at FROM bookings WHERE brand_id = ? AND status IN ${TAKES} AND starts_at < ? AND ends_at > ?`).all(brandId, sql(to), sql(from)) as { service_id: number | null; starts_at: string; ends_at: string }[])
    .map((x) => ({ start: ms(x.starts_at), end: ms(x.ends_at), service: x.service_id }));

const serviceOf = (brandId: number, id: unknown) => {
  const s = servicesOf(brandId).find((x) => x.id === Number(id));
  if (!s) throw new HttpError(400, "Please choose a service and a time.");
  return s;
};

/** Two weeks of free times from a date, for one service. `last` is the last date that can be booked. */
export function timesFor(b: Brand, serviceId: unknown, from: unknown) {
  const s = settingsOf(b);
  const service = serviceOf(b.id, serviceId);
  const now = Date.now();
  const today = localAt(now, s.tz).date;
  const start = isDate(from) && from > today ? from : today;
  const taken = takenBetween(b.id, momentOf(start, 0, s.tz), momentOf(addDays(start, WINDOW), 0, s.tz) + 864e5);
  const days = Array.from({ length: WINDOW }, (_, i) => addDays(start, i)).map((date) => ({ date, times: freeTimes(s, service, date, taken, now).map(clock) }));
  return { today, last: addDays(today, s.days), days };
}

// ---------- Booking ----------

type Input = { service?: unknown; date?: unknown; time?: unknown; name?: unknown; phone?: unknown; email?: unknown; guests?: unknown; note?: unknown; lang?: unknown };
const MAX_OPEN = 3;

/**
 * Makes a booking. The free place is checked again inside the transaction that takes it, so two people can't get the
 * same one. An owner adding a phone booking may choose any time, inside opening hours or not, that still has a place.
 */
export function book(b: Brand, input: Input, owner?: { id: number }): Booking {
  if (!owner && !canBook(b)) throw new HttpError(409, "This page doesn't take bookings right now.");
  const s = settingsOf(b);
  const service = serviceOf(b.id, input.service);
  const name = clean(input.name, 80), phone = clean(input.phone, 40), email = clean(input.email, 120), note = clean(input.note, 500);
  const digits = phone.replace(/\D/g, "");
  const phoneOk = digits.length >= 7 && digits.length <= 15;
  if (name.length < 2 || (owner ? !!phone && !phoneOk : !phoneOk)) throw new HttpError(400, "Please enter your name and a phone number.");
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "That email address doesn't look right.");
  const time = /^\d{2}:\d{2}$/.test(String(input.time)) ? Number(String(input.time).slice(0, 2)) * 60 + Number(String(input.time).slice(3)) : -1;
  if (!isDate(input.date) || time < 0 || time >= 1440) throw new HttpError(400, "Please choose a service and a time.");
  const date = input.date;
  const guests = s.guests && input.guests ? whole(input.guests, 1, 200, 1) : null;
  const start = momentOf(date, time, s.tz), end = start + service.minutes * 60_000;
  if (owner && (start < Date.now() - 864e5 || start > Date.now() + 366 * 864e5)) throw new HttpError(400, "Please choose a service and a time.");
  const status: BookingStatus = !owner && s.confirm ? "pending" : "confirmed";
  const token = crypto.randomBytes(16).toString("hex");
  const d = db();
  const id = d.transaction(() => {
    const taken = takenBetween(b.id, start, end);
    if (owner ? !fits(taken, start, end, service, s.places) : !freeTimes(s, service, date, taken, Date.now()).includes(time))
      throw new HttpError(409, "That time was just taken. Please choose another.");
    let leadId: number | null = null;
    if (!owner) {
      const open = (d.prepare("SELECT starts_at, phone FROM bookings WHERE brand_id = ? AND status IN ('pending','confirmed') AND ends_at > ?").all(b.id, sql(Date.now())) as { starts_at: string; phone: string }[])
        .filter((x) => x.phone.replace(/\D/g, "").slice(-9) === digits.slice(-9));
      if (open.some((x) => x.starts_at === sql(start))) throw new HttpError(409, "You already have a booking at this time.");
      if (open.length >= MAX_OPEN) throw new HttpError(409, "You already have 3 upcoming bookings here. Cancel one first.");
      const said = [`${service.name}, ${date.split("-").reverse().join(".")} ${clock(time)}${guests ? ` (${guests})` : ""}`, note].filter(Boolean).join("\n");
      const enquiry = d.prepare("INSERT INTO enquiries (brand_id, name, email, phone, message) VALUES (?,?,?,?,?)").run(b.id, name, email, phone, said).lastInsertRowid;
      leadId = Number(d.prepare("INSERT INTO leads (brand_id, kind, enquiry_id) VALUES (?, 'booking', ?)").run(b.id, enquiry).lastInsertRowid);
    }
    return Number(d.prepare(
      `INSERT INTO bookings (brand_id, service_id, service, minutes, starts_at, ends_at, tz, name, phone, email, guests, note, lang, status, by_owner, token, lead_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
    ).run(b.id, service.id, service.name, service.minutes, sql(start), sql(end), s.tz, name, phone, email, guests, note, owner ? langOf(b.main_lang) : langOf(input.lang), status, owner ? 1 : 0, token, leadId).lastInsertRowid);
  }).immediate();
  if (!owner) track([b.id], "contact_click");
  else audit(owner.id, "booking_add", "brand", b.id, { id });
  return bookingById(id)!;
}

export const bookingById = (id: number) => db().prepare("SELECT * FROM bookings WHERE id = ?").get(id) as Booking | undefined;
export const bookingByToken = (token: string) =>
  /^[0-9a-f]{32}$/.test(token) ? (db().prepare("SELECT * FROM bookings WHERE token = ?").get(token) as Booking | undefined) : undefined;

/** Keeps the lead in step with the booking. A status the owner already closed by hand stays, except when they mark who came. */
const setLead = (x: Booking, status: "contacted" | "won" | "lost", force = false) => {
  if (x.lead_id) db().prepare(`UPDATE leads SET status = ?, updated_at = datetime('now') WHERE id = ?${force ? "" : " AND status IN ('new','contacted')"}`).run(status, x.lead_id);
};
const CHANGED = "This booking was already changed. Reload the page.";

/** The customer cancels from their private link, any time before the booking starts. */
export function cancelByCustomer(token: string): Booking {
  const x = bookingByToken(token);
  if (!x) throw new HttpError(404, "Booking not found.");
  const r = db().prepare("UPDATE bookings SET status = 'cancelled', cancelled_by = 'customer' WHERE id = ? AND status IN ('pending','confirmed') AND starts_at > ?").run(x.id, sql(Date.now()));
  if (!r.changes) throw new HttpError(409, CHANGED);
  setLead(x, "lost");
  return bookingById(x.id)!;
}

export type OwnerAction = "confirm" | "decline" | "cancel" | "done" | "missed";
/** What the owner can do, and from which state. Came or didn't come can be corrected afterwards. */
const MOVES: Record<OwnerAction, { from: BookingStatus[]; to: BookingStatus; past: boolean }> = {
  confirm: { from: ["pending"], to: "confirmed", past: false },
  decline: { from: ["pending"], to: "declined", past: false },
  cancel: { from: ["confirmed"], to: "cancelled", past: false },
  done: { from: ["confirmed", "missed"], to: "done", past: true },
  missed: { from: ["confirmed", "done"], to: "missed", past: true },
};
export function moveBooking(brandId: number, userId: number, id: number, action: unknown): Booking {
  const m = MOVES[action as OwnerAction];
  if (!m || !Object.hasOwn(MOVES, String(action))) throw new HttpError(400, "Unknown action.");
  const x = bookingById(id);
  if (!x || x.brand_id !== brandId) throw new HttpError(404, "Booking not found.");
  const r = db().prepare(`UPDATE bookings SET status = ?, cancelled_by = ? WHERE id = ? AND status IN (${m.from.map(() => "?").join(",")}) AND starts_at ${m.past ? "<=" : ">"} ?`)
    .run(m.to, m.to === "cancelled" ? "owner" : null, id, ...m.from, sql(Date.now()));
  if (!r.changes) throw new HttpError(409, CHANGED);
  setLead(x, action === "done" ? "won" : action === "confirm" ? "contacted" : "lost", m.past);
  audit(userId, `booking_${action}`, "brand", brandId, { id });
  return bookingById(id)!;
}

/** Bookings still ahead (today's included) and, separately, the latest past or cancelled ones. */
export function bookingsOf(brandId: number, tz: string) {
  const today = sql(momentOf(localAt(Date.now(), tz).date, 0, tz));
  const d = db();
  return {
    next: d.prepare("SELECT * FROM bookings WHERE brand_id = ? AND starts_at >= ? AND status NOT IN ('declined','cancelled') ORDER BY starts_at, id LIMIT 500").all(brandId, today) as Booking[],
    past: d.prepare("SELECT * FROM bookings WHERE brand_id = ? AND (starts_at < ? OR status IN ('declined','cancelled')) ORDER BY starts_at DESC, id DESC LIMIT 100").all(brandId, today) as Booking[],
  };
}
export const upcomingFor = (brandId: number) =>
  (db().prepare("SELECT COUNT(*) n FROM bookings WHERE brand_id = ? AND status IN ('pending','confirmed') AND starts_at > ?").get(brandId, sql(Date.now())) as { n: number }).n;

/** "Tuesday, 05.01.2027, 18:00" on the business's clock. */
export function whenText(x: Pick<Booking, "starts_at" | "tz">, lang: Locale) {
  const { date, min } = localAt(ms(x.starts_at), x.tz);
  return `${getDict(lang).booking.days[weekday(date)]}, ${date.split("-").reverse().join(".")}, ${clock(min)}`;
}

// ---------- Messages ----------

type CustomerKey = "booked" | "pending" | "confirmed" | "declined" | "cancelled" | "remindDay" | "remindSoon";

/**
 * To the customer, on Telegram if they connected it and by email if they gave one. Returns whether anything went out.
 * The customer's own words are left out: anyone can type a stranger's address into the form.
 */
export async function tellCustomer(x: Booking, key: CustomerKey, site: string): Promise<boolean> {
  const b = brandById(x.brand_id);
  if (!b || (!x.email && !x.telegram_chat_id)) return false;
  const lang = langOf(x.lang);
  const m = getDict(lang).booking.mail;
  const vals = {
    brand: b.name, service: tr(b.auto_translate, b.main_lang, x.service, lang).text, when: whenText(x, lang), phone: b.phone || "—",
    address: [b.address, b.city].filter(Boolean).join(", ") || "—", url: `${site}/${lang}/booking/${x.token}`, page: `${site}/${lang}/b/${b.slug}#book`,
  };
  const [subject, body] = m[key].map((s) => fill(s, vals));
  const text = `${body}\n\n${fill(key === "declined" || key === "cancelled" ? m.again : m.foot, vals)}`;
  const sent = await Promise.all([x.telegram_chat_id ? sendTelegram(x.telegram_chat_id, text) : false, x.email ? sendMail(x.email, subject, text) : false]);
  return sent.some(Boolean);
}

/** To the brand's team on Telegram and the owner by email. */
export async function tellOwner(x: Booking, key: "ownerNew" | "ownerAsk" | "ownerCancelled", site: string) {
  const b = brandById(x.brand_id);
  if (!b) return;
  const say = (l: string) => {
    const lang = langOf(l);
    const t = getDict(lang).booking;
    const vals = {
      brand: b.name, service: x.service, when: whenText(x, lang), name: x.name, phone: x.phone || "—",
      extra: [x.guests ? `${t.guests}: ${x.guests}` : "", x.note].filter(Boolean).map((s) => `\n${s}`).join(""), url: `${site}/${lang}/dashboard/brand/${b.id}/booking`,
    };
    return t.mail[key].map((s) => fill(s, vals));
  };
  const owner = db().prepare("SELECT email, lang FROM users WHERE id = ?").get(b.user_id) as { email: string; lang: string } | undefined;
  await Promise.all([
    notifyBrandTeam(b.id, (l) => say(l)[1], (u) => u.lead_alerts !== "off"),
    owner && sendMail(owner.email, say(owner.lang)[0], say(owner.lang)[1]),
  ]);
}

/** After a customer books: both sides hear about it. */
export async function announceBooking(x: Booking, site: string) {
  await Promise.all([tellCustomer(x, x.status === "pending" ? "pending" : "booked", site), x.by_owner ? null : tellOwner(x, x.status === "pending" ? "ownerAsk" : "ownerNew", site)]);
}

/** Opens our bot; pressing Start connects the chat to this booking. */
export const telegramLink = (x: Booking) => (telegramEnabled() ? `https://t.me/${process.env.TELEGRAM_BOT_NAME}?start=bk_${x.token}` : null);

/** The bot got /start bk_<token>. Returns what to answer. */
export function connectBooking(token: string, chatId: string): string | null {
  const x = bookingByToken(token);
  if (!x || !["pending", "confirmed"].includes(x.status) || ms(x.starts_at) < Date.now()) return null;
  db().prepare("UPDATE bookings SET telegram_chat_id = ? WHERE id = ?").run(chatId, x.id);
  const lang = langOf(x.lang);
  const b = brandById(x.brand_id)!;
  return fill(getDict(lang).booking.mail.connected, { brand: b.name, service: tr(b.auto_translate, b.main_lang, x.service, lang).text, when: whenText(x, lang), url: `${siteUrl()}/${lang}/booking/${x.token}` });
}

// ---------- Reminders ----------

const HOUR = 3600_000;
/** Which reminder is due now. People who booked shortly before have just seen the details, and nobody is woken at night. */
function due(x: Booking, now: number): "day" | "soon" | null {
  const start = ms(x.starts_at), left = start - now, early = start - ms(x.created_at);
  const hour = localAt(now, x.tz).min / 60;
  if (left <= 2 * HOUR) return !x.reminded_soon && early > 3 * HOUR && hour >= 7 ? "soon" : null;
  return left <= 24 * HOUR && left > 4 * HOUR && !x.reminded_day && early > 26 * HOUR && hour >= 8 && hour < 22 ? "day" : null;
}

/** Sends every reminder that is due. Each is claimed first, so running this twice never sends one twice; a failed one is tried again, three times at most. */
export async function sendReminders(site: string, now = Date.now()) {
  const d = db();
  const rows = d.prepare(
    `SELECT k.* FROM bookings k JOIN brands b ON b.id = k.brand_id WHERE k.status = 'confirmed' AND b.status = 'live' AND k.starts_at > ? AND k.starts_at <= ?
     AND (k.email != '' OR k.telegram_chat_id IS NOT NULL) ORDER BY k.starts_at`
  ).all(sql(now), sql(now + 24 * HOUR)) as Booking[];
  let sent = 0;
  for (const x of rows) {
    const which = due(x, now);
    if (!which) continue;
    const col = which === "day" ? "reminded_day" : "reminded_soon";
    // Checked again here: the customer may have cancelled while earlier reminders were going out.
    if (!d.prepare(`UPDATE bookings SET ${col} = datetime('now') WHERE id = ? AND ${col} IS NULL AND status = 'confirmed'`).run(x.id).changes) continue;
    if (await tellCustomer(x, which === "day" ? "remindDay" : "remindSoon", site)) sent++;
    else if (x.remind_tries < 2) d.prepare(`UPDATE bookings SET ${col} = NULL, remind_tries = remind_tries + 1 WHERE id = ?`).run(x.id);
    else d.prepare("UPDATE bookings SET remind_tries = 0 WHERE id = ?").run(x.id);
  }
  return sent;
}

/** Customers' details aren't kept forever: bookings go a year after they ended. */
export const dropOldBookings = () => db().prepare("DELETE FROM bookings WHERE ends_at < datetime('now', '-365 days')").run().changes;

type G = typeof globalThis & { __mbremind?: ReturnType<typeof setInterval> };
/** Looks for due reminders every five minutes for as long as the server runs (src/instrumentation.ts). */
export function startReminders() {
  const g = globalThis as G;
  if (g.__mbremind) return;
  let busy = false;
  g.__mbremind = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await sendReminders(siteUrl()); } catch (e) { console.error(JSON.stringify({ level: "error", at: "reminders", message: String(e) })); } finally { busy = false; }
  }, 5 * 60_000);
  g.__mbremind.unref();
}

// ---------- Calendar file ----------

/** The booking as a calendar file, with its own alarms, so the phone reminds even without Telegram or email. */
export function calendarFile(x: Booking, lang: Locale, site: string) {
  const b = brandById(x.brand_id)!;
  const esc = (s: string) => s.replace(/([\\,;])/g, "\\$1").replace(/\r?\n/g, "\\n");
  const at = (s: string) => `${s.replace(/[-:]/g, "").replace(" ", "T")}Z`;
  const title = calendarTitle(x, b, lang);
  const alarm = (before: string) => ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(title)}`, `TRIGGER:-${before}`, "END:VALARM"];
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Million Brands//Booking//EN", "METHOD:PUBLISH", "BEGIN:VEVENT", `UID:booking-${x.id}@${new URL(site).hostname}`,
    `DTSTAMP:${at(x.created_at)}`, `DTSTART:${at(x.starts_at)}`, `DTEND:${at(x.ends_at)}`, `SUMMARY:${esc(title)}`,
    ...(place(b) ? [`LOCATION:${esc(place(b))}`] : []), `DESCRIPTION:${esc([b.phone, `${site}/${lang}/booking/${x.token}`].filter(Boolean).join("\n"))}`,
    ...alarm("P1D"), ...alarm("PT2H"), "END:VEVENT", "END:VCALENDAR",
  ];
  // Lines longer than 75 bytes are folded, never inside a letter.
  const fold = (l: string) => { let out = "", n = 0; for (const ch of l) { const w = Buffer.byteLength(ch); if (n + w > 74) { out += "\r\n "; n = 1; } out += ch; n += w; } return out; };
  return lines.map(fold).join("\r\n") + "\r\n";
}
const place = (b: Brand) => [b.address, b.city].filter(Boolean).join(", ");
const calendarTitle = (x: Booking, b: Brand, lang: Locale) => `${tr(b.auto_translate, b.main_lang, x.service, lang).text} · ${b.name}`;
export function googleCalendarLink(x: Booking, b: Brand, lang: Locale) {
  const at = (s: string) => `${s.replace(/[-:]/g, "").replace(" ", "T")}Z`;
  return `https://calendar.google.com/calendar/render?${new URLSearchParams({ action: "TEMPLATE", text: calendarTitle(x, b, lang), dates: `${at(x.starts_at)}/${at(x.ends_at)}`, location: place(b) })}`;
}
