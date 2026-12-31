import { db } from "./db";
import { sendMail, siteUrl } from "./mail";
import { sendTelegram } from "./telegram";
import { hit } from "./ratelimit";
import { getAlerts, type AlertKind } from "@/i18n/alerts";
import { duration, fill, isLocale, type Locale } from "@/i18n/config";

/*
 * Problems with the site itself: a page that crashed, a payment that couldn't be confirmed, a missed backup.
 * Each one is kept in the `problems` table and sent to every admin on Telegram, or by email to an admin
 * without Telegram. The same problem is counted, not sent again: one message when it starts, a reminder
 * a day while it lasts, and one when it is over. lib/watch.ts looks for problems on a timer; the code that
 * takes payments and answers requests reports its own.
 */

export type Vars = Record<string, string | number>;
export type Problem = {
  id: number; key: string; kind: AlertKind; vars: string; detail: string; count: number;
  first_at: string; last_at: string; next_at: string | null; told: number; fixed_at: string | null;
};

/** Found by a check that also sees when it is over. Everything else is a single event and closes after a quiet day. */
export const STATE_KINDS: AlertKind[] = ["disk", "mismatch", "stalled", "mail", "daily", "backup", "followers"];

const REMIND_HOURS = 24;
const RETRY_HOURS = 1;
/** However much breaks at once, admins get at most this many messages an hour. The page lists the rest. */
const MAX_PER_HOUR = Number(process.env.PROBLEM_ALERTS_PER_HOUR) || 10;

type Admin = { email: string; lang: string; chat: string | null };
type G = typeof globalThis & { __mbadmins?: Admin[]; __mbdbdown?: number; __mbseen?: WeakSet<object> };
const g = globalThis as G;

const iso = (ms = Date.now()) => new Date(ms).toISOString();

/** The admins to tell. Remembered, because the list is needed most when the database can't be read. */
export function alertAdmins(): Admin[] {
  g.__mbadmins = db().prepare("SELECT email, lang, telegram_chat_id chat FROM users WHERE role = 'admin' AND status = 'active'").all() as Admin[];
  return g.__mbadmins;
}

/** Error texts can quote what a visitor typed: take out emails, long numbers and long codes before storing or sending. */
export const scrub = (s: string) =>
  s.replace(/[^\s@"'<>]+@[^\s@"'<>]+/g, "…@…").replace(/\+?\d[\d\s()-]{6,}\d/g, "…").replace(/[A-Za-z0-9_-]{24,}/g, (x) => (/\d/.test(x) ? "…" : x)).slice(0, 300);

const when = (ms: number) => new Intl.DateTimeFormat("ru-RU", { timeZone: "Asia/Tashkent", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }).format(ms).replace(",", "");

/** A problem in words: what happened and what to do. */
export function problemText(p: Pick<Problem, "kind" | "vars">, lang: Locale) {
  const [title, action] = getAlerts(lang).kinds[p.kind];
  const v = JSON.parse(p.vars) as Vars;
  if (p.kind === "down") { v.length = duration(Number(v.to) - Number(v.from), lang); v.from = when(Number(v.from)); v.to = when(Number(v.to)); }
  return { title: fill(title, v), action: fill(action, v) };
}

type Mode = "new" | "still" | "fixed";
function message(p: Pick<Problem, "kind" | "vars" | "detail" | "count">, mode: Mode, lang: Locale) {
  const t = getAlerts(lang), { title, action } = problemText(p, lang);
  const head = fill({ new: t.msgNew, still: t.msgStill, fixed: t.msgFixed }[mode], { title });
  const lines = mode === "fixed" ? [head] : [
    head, "", action,
    ...(p.count > 1 ? ["", fill(t.msgCount, { n: p.count })] : []),
    ...(p.detail ? ["", fill(t.msgDetail, { detail: p.detail })] : []),
    "", `${siteUrl()}/${lang}/admin/alerts`,
  ];
  return { subject: fill(t.mailSubject, { title: head }), body: lines.join("\n") };
}

/** Telegram first; email when an admin has none connected or Telegram didn't take it. True when anyone was reached. */
async function tell(admins: Admin[], say: (lang: Locale) => { subject: string; body: string }, email = true): Promise<boolean> {
  const got = await Promise.all(admins.map(async (a) => {
    const { subject, body } = say(isLocale(a.lang) ? a.lang : "uz");
    if (a.chat && (await sendTelegram(a.chat, body))) return true;
    return email && sendMail(a.email, subject, body);
  }));
  return got.some(Boolean);
}

/** Every admin gets a test message, so a wrong setting shows before a real problem does. */
export async function sendTest(adminId: number) {
  const a = db().prepare("SELECT email, lang, telegram_chat_id chat FROM users WHERE id = ?").get(adminId) as Admin;
  const t = getAlerts(isLocale(a.lang) ? a.lang : "uz");
  if (a.chat && (await sendTelegram(a.chat, t.msgTest))) return "telegram" as const;
  return (await sendMail(a.email, t.msgTestSubject, t.msgTest)) ? ("email" as const) : null;
}

const byId = (id: number) => db().prepare("SELECT * FROM problems WHERE id = ?").get(id) as Problem | undefined;
const background = (work: () => Promise<unknown>) => setImmediate(() => { work().catch((e) => console.error(JSON.stringify({ level: "error", at: "problems", message: String(e) }))); });

async function announce(id: number, still: boolean) {
  const p = byId(id);
  if (!p) return;
  const ok = await tell(alertAdmins(), (l) => message(p, still ? "still" : "new", l), p.kind !== "mail");
  if (ok) db().prepare("UPDATE problems SET told = 1 WHERE id = ?").run(id);
  else db().prepare("UPDATE problems SET next_at = ? WHERE id = ?").run(iso(Date.now() + RETRY_HOURS * 36e5), id);
}

type Options = {
  vars?: Vars;
  detail?: string;
  /** Tells two problems of the same kind apart, such as two pages. */
  key?: string;
  /** Tell admins only from this many times on: a single odd request is not worth a message. */
  from?: number;
  /** Already over when reported, such as an outage noticed after the restart. */
  over?: boolean;
};

/** Records a problem and tells admins when it is new. Never throws: the caller is already dealing with an error. */
export function report(kind: AlertKind, o: Options = {}) {
  const key = o.key ? `${kind}:${o.key}` : kind;
  try {
    const d = db(), now = iso(), detail = scrub(o.detail ?? ""), vars = JSON.stringify(o.vars ?? {});
    const open = d.prepare("SELECT * FROM problems WHERE key = ? AND fixed_at IS NULL").get(key) as Problem | undefined;
    const p = open
      // A check that finds the same thing every few minutes is one problem, not hundreds.
      ? { ...open, count: open.count + (STATE_KINDS.includes(kind) ? 0 : 1) }
      : { id: Number(d.prepare("INSERT INTO problems (key, kind, first_at, last_at, fixed_at) VALUES (?,?,?,?,?)").run(key, kind, now, now, o.over ? now : null).lastInsertRowid), count: 1, next_at: null, told: 0 };
    d.prepare("UPDATE problems SET count = ?, last_at = ?, vars = ?, detail = ? WHERE id = ?").run(p.count, now, vars, detail, p.id);
    if (p.count < (o.from ?? 1) || (p.next_at && p.next_at > now)) return;
    if (!hit("problem-alerts", MAX_PER_HOUR, 3600)) return;
    d.prepare("UPDATE problems SET next_at = ? WHERE id = ?").run(iso(Date.now() + REMIND_HOURS * 36e5), p.id);
    background(() => announce(p.id, !!p.told));
  } catch (e) {
    databaseDown(e);
  }
}

/** A check looked again and all is well. Tells admins, if they had heard about it. */
export function resolve(kind: AlertKind, key?: string) {
  const p = db().prepare("SELECT * FROM problems WHERE key = ? AND fixed_at IS NULL").get(key ? `${kind}:${key}` : kind) as Problem | undefined;
  if (!p) return;
  db().prepare("UPDATE problems SET fixed_at = ? WHERE id = ?").run(iso(), p.id);
  if (p.told) background(() => tell(alertAdmins(), (l) => message(p, "fixed", l)));
}

/** The database can't be read or written, so nothing can be stored: tell the admins we remember, once an hour. */
export function databaseDown(e: unknown) {
  const text = e instanceof Error ? e.message : String(e);
  console.error(JSON.stringify({ level: "error", at: "database", message: text }));
  if (g.__mbdbdown && Date.now() - g.__mbdbdown < 36e5) return;
  g.__mbdbdown = Date.now();
  const p = { kind: "database" as const, vars: "{}", detail: scrub(text), count: 1 };
  background(() => Promise.all((g.__mbadmins ?? []).filter((a) => a.chat).map((a) => sendTelegram(a.chat!, message(p, "new", isLocale(a.lang) ? a.lang : "uz").body))));
}
/** The database answered again. */
export function databaseUp() {
  if (!g.__mbdbdown) return;
  g.__mbdbdown = undefined;
  background(() => tell(alertAdmins(), (l) => message({ kind: "database", vars: "{}", detail: "", count: 1 }, "fixed", l)));
}

// The same error can pass through two places that report (a payment address, then the server's own hook).
const seen = () => (g.__mbseen ??= new WeakSet());

/** A visitor closing the page halfway is not a problem with the site. */
const wentAway = (e: unknown) => e instanceof Error && (e.name === "AbortError" || /\baborted\b|ECONNRESET|EPIPE/i.test(e.message));

/** Codes and names in an address say nothing about the fault, and some are secret. */
const tidy = (path: string) => path.split("?")[0].split("/").map((s) => (/^\d+$/.test(s) ? "[id]" : /^(?=.*\d)[A-Za-z0-9_-]{20,}$/.test(s) ? "[…]" : s)).join("/");

/** An unexpected error while answering a visitor. `route` groups all pages of one kind into one problem. */
export function reportError(e: unknown, method: string | undefined, path: string, route = path) {
  if (wentAway(e)) return;
  if (e && typeof e === "object") { if (seen().has(e)) return; seen().add(e); }
  const verb = method && method !== "GET" ? `${method} ` : "", where = verb + tidy(path);
  report("error", { key: verb + tidy(route), vars: { where }, detail: e instanceof Error ? e.message : String(e) });
}

/** Runs the code that answers a payment provider, so that a crash in it is reported as a payment problem. */
export async function watchPayments<T>(provider: string, fn: () => T | Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch (e) {
    paymentCrashed(provider, e);
    throw e;
  }
}
export function paymentCrashed(provider: string, e: unknown) {
  if (wentAway(e)) return;
  if (e && typeof e === "object") seen().add(e);
  report("callback", { key: provider, vars: { provider }, detail: e instanceof Error ? e.message : String(e) });
}
/** A call in the provider's name with a wrong key: our key is wrong, or someone is pretending. */
export const paymentRefused = (provider: string) => report("refused", { key: provider, vars: { provider }, from: 3 });

// One or two refused calls are normal (Payme sends some itself when it tests an address), so they don't show yet.
const SHOWN = "fixed_at IS NULL AND NOT (kind = 'refused' AND next_at IS NULL)";
export const openProblems = () => db().prepare(`SELECT * FROM problems WHERE ${SHOWN} ORDER BY last_at DESC`).all() as Problem[];
export const pastProblems = (n = 20) => db().prepare("SELECT * FROM problems WHERE fixed_at IS NOT NULL AND NOT (kind = 'refused' AND next_at IS NULL) ORDER BY fixed_at DESC LIMIT ?").all(n) as Problem[];
export const openCount = () => (db().prepare(`SELECT COUNT(*) n FROM problems WHERE ${SHOWN}`).get() as { n: number }).n;
export const closeProblem = (id: number) => db().prepare("UPDATE problems SET fixed_at = ? WHERE id = ? AND fixed_at IS NULL").run(iso(), id).changes > 0;
