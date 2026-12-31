import { audit, db } from "./db";
import { HttpError, type User } from "./auth";
import type { OrderRow } from "./growth";
import { cancelUnpaid, ensureHeld, markOrderPaid } from "./inventory";
import { marketOf } from "./markets";

/*
 * Bank transfer for companies: at checkout the buyer enters company details and gets an invoice with a contract. The spot
 * stays held until the invoice is due, an admin sees the money in the bank account and marks it paid. Nothing here moves
 * money, and only an admin can make such an order paid.
 *
 * The state of an invoice is the state of its order: pending = waiting for money, expired = not paid in time (money that
 * still comes can be marked). `withdrawn_at` means the buyer went back to paying another way.
 */

export type Party = { name: string; inn: string; address: string; director: string; bank: string; account: string; mfo: string; phone: string };
export type Seller = Party & { email: string; city: string; vat: number };
export type BankSettings = Seller & { on: boolean; days: number; min: number };
export type Invoice = {
  order_id: number; seller: Seller; buyer: Party; brand: string; amount_uzs: number; issued_on: string; due_on: string;
  doc_no: string; paid_on: string | null; reminded: number; returned_at: string | null; withdrawn_at: string | null;
};

/** Upgrades tied to dates are left out: the dates would start, or block other buyers, before the money arrives. */
const KINDS = ["placement", "featured", "plus", "pro", "setup", "address"];
/** Money sent on the last day can take a day or two to show in the account. */
const GRACE_DAYS = 2;
/** An invoice holds space for days without payment, so one person, and everyone together, can hold only so much. */
export const MAX_OPEN_INVOICES = 2;
export const MAX_INVOICED_UNITS = 100_000;

export const invoiceNo = (orderId: number) => `MB-${orderId}`;

// ---------- Dates, as people in Tashkent see them ----------

export const tashkentDay = (addDays = 0) => new Date(Date.now() + 5 * 36e5 + addDays * 864e5).toISOString().slice(0, 10);
const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/** The last moment the spot is kept: the end of the due day and the extra days for the bank. */
const holdMinutes = (due: string) => Math.max(1, Math.ceil((Date.parse(`${due}T00:00:00+05:00`) + (1 + GRACE_DAYS) * 864e5 - Date.now()) / 60_000));

// ---------- Our own details, filled in by an admin ----------

export function bankSettings(): BankSettings {
  const row = db().prepare("SELECT value FROM ops_state WHERE key = 'bank'").get() as { value: string } | undefined;
  const env = process.env;
  return {
    on: false, days: 7, min: 50, vat: 0, name: env.COMPANY_NAME ?? "", inn: (env.COMPANY_TAX_ID ?? "").replace(/\s/g, ""), address: env.COMPANY_ADDRESS ?? "",
    director: "", bank: "", account: "", mfo: "", phone: "", email: "", city: "", ...(row ? (JSON.parse(row.value) as Partial<BankSettings>) : {}),
  };
}

const line = (v: unknown, max = 200) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const digits = (v: unknown) => String(v ?? "").replace(/[\s.-]/g, "");

function party(b: Record<string, unknown>, bankNeeded: boolean): Party {
  const p: Party = {
    name: line(b.name), inn: digits(b.inn), address: line(b.address, 300), director: line(b.director),
    bank: line(b.bank), account: digits(b.account), mfo: digits(b.mfo), phone: line(b.phone, 40),
  };
  if (p.name.length < 3 || p.address.length < 5 || p.director.length < 3) throw new HttpError(400, "Fill in the company name, address and director.");
  if (!/^(\d{9}|\d{14})$/.test(p.inn)) throw new HttpError(400, "The tax number (STIR / INN) has 9 digits, or 14 for an entrepreneur's PINFL.");
  if (bankNeeded || p.bank || p.account || p.mfo) {
    if (p.bank.length < 3) throw new HttpError(400, "Fill in the bank's name.");
    if (!/^\d{20}$/.test(p.account)) throw new HttpError(400, "The bank account has 20 digits.");
    if (!/^\d{5}$/.test(p.mfo)) throw new HttpError(400, "The bank code (MFO) has 5 digits.");
  }
  return p;
}

export function saveBankSettings(adminId: number, b: Record<string, unknown>) {
  const now = bankSettings();
  // Switching off must work even while the details are incomplete.
  if (!b.on) store({ ...now, ...Object.fromEntries(["name", "address", "director", "bank", "phone", "email", "city"].map((k) => [k, line(b[k] ?? now[k as "name"], 300)])),
    inn: digits(b.inn ?? now.inn), account: digits(b.account ?? now.account), mfo: digits(b.mfo ?? now.mfo), on: false });
  else {
    const days = Number(b.days), min = Number(b.min), vat = Number(b.vat || 0);
    if (!Number.isInteger(days) || days < 1 || days > 30) throw new HttpError(400, "Choose 1 to 30 days to pay.");
    if (!Number.isFinite(min) || min < 1 || min > 100_000) throw new HttpError(400, "The smallest order must be $1 to $100,000.");
    if (!Number.isFinite(vat) || vat < 0 || vat > 50) throw new HttpError(400, "VAT must be 0 to 50 percent.");
    const city = line(b.city, 80);
    if (!city) throw new HttpError(400, "Fill in the city where contracts are signed.");
    store({ ...party(b, true), email: line(b.email, 120), city, vat, on: true, days, min });
  }
  audit(adminId, "bank_settings", "bank", null, { ...bankSettings() });
}
const store = (s: BankSettings) =>
  void db().prepare("INSERT INTO ops_state (key, value) VALUES ('bank', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')").run(JSON.stringify(s));

// ---------- Reading ----------

type Row = Omit<Invoice, "seller" | "buyer"> & { seller: string; buyer: string };
const read = <T extends Row>(r: T) => ({ ...r, seller: JSON.parse(r.seller) as Seller, buyer: JSON.parse(r.buyer) as Party });

export function invoiceOf(orderId: number): Invoice | undefined {
  const r = db().prepare("SELECT * FROM bank_invoices WHERE order_id = ?").get(orderId) as Row | undefined;
  return r && read(r);
}
/** An invoice the buyer means to pay: its amount is fixed and no other way of paying is open. */
export const invoiced = (orderId: number) => !!db().prepare("SELECT 1 FROM bank_invoices WHERE order_id = ? AND withdrawn_at IS NULL").get(orderId);

/** Why this order can or can't be paid by transfer. "off" shows nothing at checkout. */
export function transferFor(o: { kind: string; amount_cents: number; country: string }): "yes" | "off" | "small" | "dated" {
  const s = bankSettings();
  if (!s.on || o.amount_cents <= 0 || marketOf(o.country).id !== "UZ") return "off";
  if (!KINDS.includes(o.kind)) return "dated";
  return o.amount_cents < s.min * 100 ? "small" : "yes";
}

/** What the company form starts with: this order's details, the buyer's last invoice, or the documents they verified with. */
export function buyerDefaults(userId: number, orderId: number, brandId: number): Partial<Party> {
  const d = db();
  const last = d.prepare("SELECT i.buyer FROM bank_invoices i JOIN orders o ON o.id = i.order_id WHERE o.user_id = ? ORDER BY i.order_id = ? DESC, i.order_id DESC LIMIT 1").get(userId, orderId) as { buyer: string } | undefined;
  if (last) return JSON.parse(last.buyer) as Party;
  const v = d.prepare("SELECT legal_name, tax_id FROM brand_verifications WHERE brand_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1").get(brandId, userId) as { legal_name: string; tax_id: string } | undefined;
  return v ? { name: v.legal_name, inn: digits(v.tax_id) } : {};
}

const FROM = "FROM bank_invoices i JOIN orders o ON o.id = i.order_id JOIN placements p ON p.id = o.placement_id JOIN users u ON u.id = o.user_id";
export type AdminInvoice = Invoice & Pick<OrderRow, "status" | "kind" | "meta" | "amount_cents"> & { w: number; h: number; email: string; held_until: string | null };
/** For the admin page: waiting ones by due date, then the others, newest first. */
export function adminInvoices(waiting: boolean, limit = 100): AdminInvoice[] {
  const rows = db().prepare(
    `SELECT i.*, o.status, o.kind, o.meta, o.amount_cents, p.w, p.h, u.email, COALESCE(o.expires_at, p.expires_at) held_until ${FROM}
     WHERE ${waiting ? "" : "NOT"} (o.status = 'pending' AND i.withdrawn_at IS NULL) ORDER BY ${waiting ? "i.due_on, i.order_id" : "i.order_id DESC"} LIMIT ?`
  ).all(limit) as (Row & Omit<AdminInvoice, keyof Invoice>)[];
  return rows.map(read) as AdminInvoice[];
}
export const transfersWaiting = () =>
  (db().prepare("SELECT COUNT(*) n FROM bank_invoices i JOIN orders o ON o.id = i.order_id WHERE o.status = 'pending' AND i.withdrawn_at IS NULL").get() as { n: number }).n;

// ---------- The buyer ----------

/** Makes the invoice, or corrects the company details of one that is still unpaid. Its number, amount and due date stay. */
export function requestInvoice(user: User, orderId: number, body: Record<string, unknown>) {
  const d = db();
  return d.transaction(() => {
    const o = d.prepare(
      "SELECT o.*, b.name brand, b.country FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id WHERE o.id = ? AND o.user_id = ?"
    ).get(orderId, user.id) as (OrderRow & { brand: string; country: string }) | undefined;
    if (!o) throw new HttpError(404, "Order not found.");
    if (o.status !== "pending") throw new HttpError(409, "This order can no longer be paid.");
    const buyer = party(body, false);
    if (invoiced(orderId)) {
      d.prepare("UPDATE bank_invoices SET buyer = ? WHERE order_id = ?").run(JSON.stringify(buyer), orderId);
      audit(user.id, "invoice_details", "order", orderId, { inn: buyer.inn });
      return { fresh: false };
    }
    if (transferFor(o) !== "yes") throw new HttpError(404, "Not available.");
    if (["payme_transactions", "click_transactions"].some((t) => d.prepare(`SELECT 1 FROM ${t} WHERE order_id = ?`).get(orderId)))
      throw new HttpError(409, "A payment has already started for this order.");
    const open = d.prepare(
      `SELECT COALESCE(SUM(o.units), 0) units, COALESCE(SUM(o.user_id = ?), 0) mine ${FROM} WHERE o.status = 'pending' AND i.withdrawn_at IS NULL`
    ).get(user.id) as { units: number; mine: number };
    if (open.mine >= MAX_OPEN_INVOICES) throw new HttpError(409, "You already have two unpaid invoices. Pay or cancel one of them first.");
    if (open.units + o.units > MAX_INVOICED_UNITS) throw new HttpError(409, "Too much space is waiting for transfers right now. Pay another way, or write to us.");
    const { on: _on, days, min: _min, ...seller } = bankSettings();
    const today = tashkentDay(), due = addDays(today, days);
    d.prepare(
      `INSERT INTO bank_invoices (order_id, seller, buyer, brand, amount_uzs, issued_on, due_on) VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(order_id) DO UPDATE SET seller = excluded.seller, buyer = excluded.buyer, brand = excluded.brand, amount_uzs = excluded.amount_uzs,
         issued_on = excluded.issued_on, due_on = excluded.due_on, reminded = 0, withdrawn_at = NULL`
    ).run(orderId, JSON.stringify(seller), JSON.stringify(buyer), o.brand, o.amount_uzs, today, due);
    ensureHeld(orderId, holdMinutes(due), true);
    audit(user.id, "invoice", "order", orderId, { inn: buyer.inn, due });
    return { fresh: true };
  })();
}

/** Back to the other ways of paying, with a normal short hold. */
export function withdrawInvoice(userId: number, orderId: number, minutes: number) {
  const d = db();
  d.transaction(() => {
    const o = d.prepare("SELECT placement_id, kind FROM orders WHERE id = ? AND user_id = ? AND status = 'pending'").get(orderId, userId) as { placement_id: number; kind: string } | undefined;
    if (!o || !invoiced(orderId)) throw new HttpError(404, "Not available.");
    d.prepare("UPDATE bank_invoices SET withdrawn_at = datetime('now') WHERE order_id = ?").run(orderId);
    const until = new Date(Date.now() + minutes * 60_000).toISOString();
    if (o.kind === "placement") d.prepare("UPDATE placements SET expires_at = ? WHERE id = ?").run(until, o.placement_id);
    else d.prepare("UPDATE orders SET expires_at = ? WHERE id = ?").run(until, orderId);
    audit(userId, "invoice_withdrawn", "order", orderId);
  })();
}

// ---------- The admin ----------

/** The money is in our account. Returns whether it must go back because the spot is gone. */
export function transferArrived(adminId: number, orderId: number, b: { paidOn?: unknown; docNo?: unknown }) {
  const d = db();
  const paidOn = String(b.paidOn ?? "");
  return d.transaction(() => {
    const i = invoiceOf(orderId);
    if (!i) throw new HttpError(404, "Order not found.");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(paidOn) || Number.isNaN(Date.parse(paidOn)) || paidOn > tashkentDay() || paidOn < i.issued_on)
      throw new HttpError(400, "Choose the day the money arrived: not before the invoice and not in the future.");
    const { status } = d.prepare("SELECT status FROM orders WHERE id = ?").get(orderId) as { status: string };
    if (status === "paid" || status === "refunded") throw new HttpError(409, "This order is already paid.");
    d.prepare("UPDATE bank_invoices SET paid_on = ?, doc_no = ? WHERE order_id = ?").run(paidOn, line(b.docNo, 40), orderId);
    const r = markOrderPaid(orderId, "bank", `bank_${orderId}`);
    audit(adminId, "transfer_arrived", "order", orderId, { paidOn, docNo: line(b.docNo, 40) });
    return { needsRefund: "needsRefund" in r };
  })();
}

/** Gives the buyer more days from today, taking a lapsed spot back when it is still free. */
export function extendInvoice(adminId: number, orderId: number) {
  const d = db();
  return d.transaction(() => {
    const i = invoiceOf(orderId);
    if (!i || i.withdrawn_at) throw new HttpError(404, "Not available.");
    const due = addDays([tashkentDay(), i.due_on].sort()[1], bankSettings().days);
    if (due > tashkentDay(60)) throw new HttpError(400, "An invoice can wait 60 days at most.");
    if (!ensureHeld(orderId, holdMinutes(due), true)) throw new HttpError(409, "The spot is no longer free, or this order is closed.");
    d.prepare("UPDATE bank_invoices SET due_on = ?, reminded = 0 WHERE order_id = ?").run(due, orderId);
    audit(adminId, "invoice_extended", "order", orderId, { due });
    return due;
  })();
}

export function cancelInvoice(adminId: number, orderId: number) {
  const o = db().prepare("SELECT status FROM orders WHERE id = ?").get(orderId) as { status: string } | undefined;
  if (o?.status !== "pending" || !invoiced(orderId)) throw new HttpError(409, "The spot is no longer free, or this order is closed.");
  cancelUnpaid(orderId);
  audit(adminId, "invoice_cancelled", "order", orderId);
}

/** Unpaid invoices due within two days whose buyer hasn't been reminded. */
export const invoicesToRemind = () =>
  (db().prepare("SELECT i.order_id FROM bank_invoices i JOIN orders o ON o.id = i.order_id WHERE o.status = 'pending' AND i.withdrawn_at IS NULL AND i.reminded = 0 AND i.due_on <= ?")
    .all(tashkentDay(2)) as { order_id: number }[]).map((r) => r.order_id);
export const markReminded = (orderId: number) => void db().prepare("UPDATE bank_invoices SET reminded = 1 WHERE order_id = ?").run(orderId);

/** VAT inside an amount, in so'm with tiyin. */
export const vatInside = (uzs: number, percent: number) => Math.round((uzs * percent * 100) / (100 + percent)) / 100;
