import crypto from "node:crypto";
import { db, audit } from "./db";
import { HttpError } from "./auth";
import { track, type Brand } from "./brands";
import { notifyBrandTeam } from "./telegram";
import { getDict } from "@/i18n/dict";
import { fill, isLocale } from "@/i18n/config";

/**
 * Leads: everything a visitor does to reach a business, so owners see what their place on the wall brings in.
 * A message is a lead; so is a tap on WhatsApp, the phone number, the website or the map. The same visitor tapping
 * the same button again within a day counts once.
 */
export const LEAD_KINDS = ["message", "order", "whatsapp", "call", "website", "map", "telegram", "link", "booking"] as const;
export type LeadKind = (typeof LEAD_KINDS)[number];
export const LEAD_STATUSES = ["new", "contacted", "won", "lost"] as const;
export type LeadStatus = (typeof LEAD_STATUSES)[number];
export type Lead = {
  id: number; brand_id: number; brand: string; kind: LeadKind; status: LeadStatus; note: string; created_at: string;
  name: string | null; email: string | null; phone: string | null; message: string | null;
};
/** Kinds that are a tap on a button; the others come with a name and a phone number. */
export type TapKind = Exclude<LeadKind, "message" | "order" | "booking">;
const EVENT: Record<TapKind, string> = { whatsapp: "whatsapp_click", call: "call_click", website: "website_click", map: "map_click", telegram: "telegram_click", link: "link_click" };

/** A visitor fingerprint that changes every day and can't be turned back into an address. */
export const visitorKey = (ip: string, ua: string) =>
  crypto.createHash("sha256").update(`${ip}|${ua}|${new Date().toISOString().slice(0, 10)}|${process.env.LEAD_SALT ?? "mb"}`).digest("hex").slice(0, 32);

/** Sends the Telegram alert, to the people who want this kind of lead. */
async function alert(b: Pick<Brand, "id" | "name">, kind: LeadKind, extra: { name?: string; contact?: string; message?: string } = {}) {
  const site = process.env.SITE_URL ?? "http://localhost:3000";
  await notifyBrandTeam(b.id, (lang) => {
    const t = getDict(isLocale(lang) ? lang : "uz");
    const text = kind === "message"
      ? fill(t.tg.enquiry, { brand: b.name, name: extra.name ?? "", contact: extra.contact ?? "", message: extra.message ?? "" })
      : fill(t.leads.alert, { brand: b.name, what: t.leads.kinds[kind] });
    return `${text}\n\n${fill(t.leads.alertLink, { url: `${site}/${isLocale(lang) ? lang : "uz"}/dashboard/inbox` })}`;
  }, (u) => (kind === "message" ? u.lead_alerts !== "off" : u.lead_alerts === "all"));
}

/** A tap on a contact button. Returns whether it counted as a new lead. */
export async function recordTap(b: Brand, kind: TapKind, visitor: string) {
  if (!EVENT[kind]) throw new HttpError(400, "Unknown event.");
  const d = db();
  const seen = d.prepare("SELECT 1 FROM leads WHERE brand_id = ? AND kind = ? AND visitor = ? AND created_at > datetime('now', '-1 day')").get(b.id, kind, visitor);
  track([b.id], EVENT[kind]);
  if (seen) return false;
  d.prepare("INSERT INTO leads (brand_id, kind, visitor) VALUES (?,?,?)").run(b.id, kind, visitor);
  await alert(b, kind);
  return true;
}

/** A message from the contact form becomes a lead with its details. */
export async function recordMessage(b: Brand, enquiryId: number, extra: { name: string; contact: string; message: string }) {
  db().prepare("INSERT INTO leads (brand_id, kind, enquiry_id) VALUES (?, 'message', ?)").run(b.id, enquiryId);
  await alert(b, "message", extra);
}

const MINE = `(b.user_id = @user OR b.id IN (SELECT brand_id FROM brand_members WHERE user_id = @user))`;

export function leadsFor(userId: number, f: { kind?: string; status?: string; brand?: number; limit?: number } = {}) {
  const where = [MINE];
  const args: Record<string, string | number> = { user: userId };
  if (f.kind && (LEAD_KINDS as readonly string[]).includes(f.kind)) { where.push("l.kind = @kind"); args.kind = f.kind; }
  if (f.status && (LEAD_STATUSES as readonly string[]).includes(f.status)) { where.push("l.status = @status"); args.status = f.status; }
  if (f.brand) { where.push("l.brand_id = @brand"); args.brand = f.brand; }
  return db().prepare(
    `SELECT l.id, l.brand_id, b.name brand, l.kind, l.status, l.note, l.created_at, e.name, e.email, e.phone, e.message
     FROM leads l JOIN brands b ON b.id = l.brand_id LEFT JOIN enquiries e ON e.id = l.enquiry_id
     WHERE ${where.join(" AND ")} ORDER BY l.id DESC LIMIT ${Math.min(f.limit ?? 300, 5000)}`
  ).all(args) as Lead[];
}

/** Lead counts for the last `days` days, by kind, and how many are still new. */
export function leadSummary(userId: number, days = 30) {
  const rows = db().prepare(
    `SELECT l.kind, COUNT(*) n, SUM(l.status = 'new') fresh, SUM(l.status = 'won') won FROM leads l JOIN brands b ON b.id = l.brand_id
     WHERE ${MINE} AND l.created_at > datetime('now', @since) GROUP BY l.kind`
  ).all({ user: userId, since: `-${days} days` }) as { kind: LeadKind; n: number; fresh: number; won: number }[];
  const by = Object.fromEntries(LEAD_KINDS.map((k) => [k, 0])) as Record<LeadKind, number>;
  for (const r of rows) by[r.kind] = r.n;
  return { total: rows.reduce((a, r) => a + r.n, 0), fresh: rows.reduce((a, r) => a + r.fresh, 0), won: rows.reduce((a, r) => a + r.won, 0), by };
}

export const newLeadCount = (userId: number) =>
  (db().prepare(`SELECT COUNT(*) n FROM leads l JOIN brands b ON b.id = l.brand_id WHERE ${MINE} AND l.status = 'new'`).get({ user: userId }) as { n: number }).n;

/** The owner moves a lead along (new, contacted, won, lost) and keeps a short note. */
export function updateLead(userId: number, id: number, input: { status?: unknown; note?: unknown }) {
  const l = db().prepare(`SELECT l.id FROM leads l JOIN brands b ON b.id = l.brand_id WHERE l.id = @id AND ${MINE}`).get({ id, user: userId });
  if (!l) throw new HttpError(404, "Not available.");
  const status = input.status === undefined ? undefined : String(input.status);
  if (status !== undefined && !(LEAD_STATUSES as readonly string[]).includes(status)) throw new HttpError(400, "Unknown action.");
  const note = input.note === undefined ? undefined : String(input.note).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, 500);
  db().prepare("UPDATE leads SET status = COALESCE(?, status), note = COALESCE(?, note), updated_at = datetime('now') WHERE id = ?").run(status ?? null, note ?? null, id);
  // Opening a message marks it read in the old inbox too.
  if (status && status !== "new") db().prepare("UPDATE enquiries SET read_at = COALESCE(read_at, datetime('now')) WHERE id = (SELECT enquiry_id FROM leads WHERE id = ?)").run(id);
  audit(userId, "lead_update", "lead", id, { status });
}

export function setLeadAlerts(userId: number, v: unknown) {
  if (v !== "all" && v !== "messages" && v !== "off") throw new HttpError(400, "Unknown action.");
  db().prepare("UPDATE users SET lead_alerts = ? WHERE id = ?").run(v, userId);
}
