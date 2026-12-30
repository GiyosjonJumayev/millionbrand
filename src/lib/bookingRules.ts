/**
 * Booking rules shared by the server and the browser: opening hours, time zones and which times are free.
 * No database here. Times of day are minutes after midnight on the business's own clock; moments are milliseconds.
 */

import { fill } from "@/i18n/config";
import type { Dict } from "@/i18n/dict/en";

/** One day of the week, or `null` when closed. A break splits it in two. */
export type OpenDay = { from: number; to: number; breakFrom?: number; breakTo?: number };
export type BookingSettings = {
  on: boolean;
  /** The owner answers each booking before it counts; otherwise it is confirmed at once. */
  confirm: boolean;
  tz: string;
  /** Monday first. */
  week: (OpenDay | null)[];
  /** Minutes between two starting times. */
  step: number;
  /** Hours a customer must book ahead. */
  notice: number;
  /** How many days ahead customers can book. */
  days: number;
  /** Customers served at the same time: masters, chairs or tables. */
  places: number;
  /** Ask how many people come. */
  guests: boolean;
  /** Closed dates, YYYY-MM-DD. */
  off: string[];
  note: string;
};
export type BookingService = { id: number; name: string; minutes: number; places: number; price: string };
/** What the brand page needs to draw the booking section. */
export type PublicBooking = { services: BookingService[]; confirm: boolean; guests: boolean; note: string; tz: string };

export const STEPS = [15, 30, 60] as const;
export const NOTICES = [0, 1, 2, 4, 12, 24, 48] as const;
export const AHEAD = [7, 14, 30, 60, 90] as const;
export const DURATIONS = [15, 20, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 480] as const;
export const ZONES = ["Asia/Tashkent", "Asia/Almaty", "Asia/Bishkek", "Europe/Istanbul", "Europe/Moscow", "Asia/Dubai", "Europe/Berlin", "Europe/London", "America/New_York"] as const;
export const MAX_SERVICES = 40;
/** Days sent to the page at a time. */
export const WINDOW = 14;

export const defaultSettings = (tz: string): BookingSettings => ({
  on: false, confirm: false, tz, week: [0, 1, 2, 3, 4, 5, 6].map((d) => (d === 6 ? null : { from: 540, to: 1080 })),
  step: 30, notice: 2, days: 30, places: 1, guests: false, off: [], note: "",
});

const pad = (n: number) => String(n).padStart(2, "0");
/** 570 -> "09:30". Midnight at the end of a day is "24:00". */
export const clock = (min: number) => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;
export const minutesOf = (s: string) => { const m = /^(\d{1,2}):(\d{2})$/.exec(s); return m ? Number(m[1]) * 60 + Number(m[2]) : NaN; };

const formats = new Map<string, Intl.DateTimeFormat>();
/** The date and time of day a clock in `tz` shows at a moment. */
export function localAt(ms: number, tz: string): { date: string; min: number } {
  let f = formats.get(tz);
  if (!f) formats.set(tz, (f = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })));
  const p = Object.fromEntries(f.formatToParts(ms).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute) };
}
const wall = (date: string, min: number) => Date.parse(`${date}T00:00:00Z`) + min * 60_000;
/** The moment a clock in `tz` shows this date and time. */
export function momentOf(date: string, min: number, tz: string): number {
  const want = wall(date, min);
  const off = (ms: number) => { const l = localAt(ms, tz); return wall(l.date, l.min) - ms; };
  // The offset is looked up twice, so it is right on both sides of a clock change.
  return want - off(want - off(want));
}
export const addDays = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** 0 for Monday to 6 for Sunday. */
export const weekday = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
export const isDate = (s: unknown): s is string => typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && addDays(s, 0) === s;

/** A booking that takes up a place. */
export type Taken = { start: number; end: number; service: number | null };

/** Whether one more customer fits: at every moment both the business and the service must have a place left. */
export function fits(taken: Taken[], start: number, end: number, service: Pick<BookingService, "id" | "places">, places: number) {
  const over = taken.filter((x) => x.start < end && x.end > start);
  return [start, ...over.map((x) => x.start).filter((x) => x > start)].every((at) => {
    const now = over.filter((x) => x.start <= at && x.end > at);
    return now.length < places && now.filter((x) => x.service === service.id).length < service.places;
  });
}

/** The starting times, in minutes, still free on a date. */
export function freeTimes(s: BookingSettings, service: BookingService, date: string, taken: Taken[], now: number): number[] {
  const open = s.week[weekday(date)];
  const today = localAt(now, s.tz).date;
  if (!open || s.off.includes(date) || date < today || date > addDays(today, s.days)) return [];
  const spans = open.breakFrom !== undefined && open.breakTo !== undefined ? [[open.from, open.breakFrom], [open.breakTo, open.to]] : [[open.from, open.to]];
  const out: number[] = [];
  for (const [from, to] of spans)
    for (let t = from; t + service.minutes <= to; t += s.step) {
      const start = momentOf(date, t, s.tz);
      if (start < now + s.notice * 3600_000 || start <= now) continue;
      // A time the clocks skip in spring doesn't exist.
      if (localAt(start, s.tz).min !== t) continue;
      if (fits(taken, start, start + service.minutes * 60_000, service, s.places)) out.push(t);
    }
  return out;
}

/** "1 h 30 min", in the page's language. */
export function length(min: number, t: Dict) {
  const b = t.booking, h = Math.floor(min / 60), m = min % 60;
  return !h ? fill(b.minutes, { n: m }) : !m ? fill(b.hours, { h }) : fill(b.hoursMinutes, { h, m });
}
export const dayMonth = (date: string) => `${date.slice(8)}.${date.slice(5, 7)}`;
