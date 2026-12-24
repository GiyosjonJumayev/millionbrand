import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { audit, DATA_DIR, db } from "./db";
import { HttpError, type User } from "./auth";
import { brandById, isUnclaimed, type Brand } from "./brands";
import { SETUP_CENTS, SETUP_DAYS } from "./config";
import type { OrderRow } from "./growth";
import { cancelUnpaid, refundOrder, reserveUpgrade } from "./inventory";
import { addPhoto, setCover } from "./pages";

/*
 * Page set-up: an owner who can't or doesn't want to build a page asks our team to do it. They pay the set-up price,
 * or ask for it free and an admin decides. The admin builds the page in the owner's own editor, the owner checks it and
 * says it is good or what to change. One request is open per brand.
 *
 *   asked (free, an admin decides) ─┐
 *   unpaid (waits for payment) ─────┴─> todo ─> working <─> ready (owner checks) ─> done        any open one ─> cancelled
 */

export type SetupStatus = "asked" | "unpaid" | "todo" | "working" | "ready" | "done" | "cancelled";
export type Setup = {
  id: number; brand_id: number; user_id: number; status: SetupStatus; price_cents: number; order_id: number | null; note: string; contact: string;
  admin_id: number | null; busy_at: string | null; ready_at: string | null; closed_at: string | null; created_at: string;
};
export type SetupMessage = { id: number; from_admin: number; body: string; created_at: string };
export type SetupFile = { id: number; setup_id: number; file: string; type: string; name: string; used: number };

const PRIVATE_DIR = path.join(DATA_DIR, "private", "setup");
const MAX_FILES = 20, MAX_BYTES = 8 * 1024 * 1024;
/** A page the owner says nothing about counts as good after this many days. */
export const SETUP_CLOSE_DAYS = 7;
const OPEN = "status NOT IN ('done','cancelled')";

// ---------- Rules an admin sets ----------

export type SetupRules = { cents: number; days: number; free: boolean };

/** The price, the working days we promise, and whether owners may ask for it free. */
export function setupRules(): SetupRules {
  const row = db().prepare("SELECT value FROM ops_state WHERE key = 'setup_rules'").get() as { value: string } | undefined;
  return { cents: SETUP_CENTS, days: SETUP_DAYS, free: true, ...(row ? (JSON.parse(row.value) as Partial<SetupRules>) : {}) };
}

export function setSetupRules(adminId: number, b: { price?: unknown; days?: unknown; free?: unknown }) {
  const cents = Math.round(Number(b.price) * 100), days = Number(b.days);
  if (b.price === "" || b.price == null || !Number.isFinite(cents) || cents < 0 || cents > 100_000) throw new HttpError(400, "The price must be $0 to $1,000.");
  if (!Number.isInteger(days) || days < 1 || days > 30) throw new HttpError(400, "Choose 1 to 30 working days.");
  const rules: SetupRules = { cents, days, free: !!b.free };
  db().prepare("INSERT INTO ops_state (key, value) VALUES ('setup_rules', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')").run(JSON.stringify(rules));
  audit(adminId, "setup_rules", "setup", null, rules);
}

// ---------- Reading ----------

export const setupById = (id: number) => db().prepare("SELECT * FROM page_setups WHERE id = ?").get(id) as Setup | undefined;
export const openSetup = (brandId: number) => db().prepare(`SELECT * FROM page_setups WHERE brand_id = ? AND ${OPEN}`).get(brandId) as Setup | undefined;
export const lastSetup = (brandId: number) => db().prepare("SELECT * FROM page_setups WHERE brand_id = ? ORDER BY id DESC LIMIT 1").get(brandId) as Setup | undefined;
export const messagesOf = (id: number) => db().prepare("SELECT id, from_admin, body, created_at FROM page_setup_messages WHERE setup_id = ? ORDER BY id").all(id) as SetupMessage[];
export const filesOf = (id: number) => db().prepare("SELECT * FROM page_setup_files WHERE setup_id = ? ORDER BY id").all(id) as SetupFile[];
export const setupFilePath = (f: Pick<SetupFile, "file">) => path.join(PRIVATE_DIR, path.basename(f.file));
export const setupsWaiting = () => (db().prepare("SELECT COUNT(*) n FROM page_setups WHERE status IN ('asked','todo','working')").get() as { n: number }).n;

export type SetupRow = Setup & { name: string; slug: string; brand_phone: string; owner_name: string; owner_email: string; owner_telegram: string | null; helper: string | null };
/** Requests for the admin page: the open ones, paid first and then the oldest, or the last closed ones. */
export function setupList(which: "open" | "closed") {
  return db().prepare(
    `SELECT s.*, b.name, b.slug, b.phone brand_phone, u.name owner_name, u.email owner_email, u.telegram_username owner_telegram, a.name helper
     FROM page_setups s JOIN brands b ON b.id = s.brand_id JOIN users u ON u.id = b.user_id LEFT JOIN users a ON a.id = s.admin_id
     WHERE s.${which === "open" ? `${OPEN} ORDER BY s.price_cents > 0 DESC, s.id` : "status IN ('done','cancelled') ORDER BY s.closed_at DESC, s.id DESC LIMIT 20"}`
  ).all() as SetupRow[];
}

/** Our team is busy with this page right now, so the owner's own save would undo their work. Lapses a day after the admin's last save. */
export const beingSetUp = (brandId: number) =>
  !!db().prepare("SELECT 1 FROM page_setups WHERE brand_id = ? AND status = 'working' AND busy_at > datetime('now', '-1 day')").get(brandId);

/** An admin saved something on a page they are setting up. */
export const touchSetup = (user: User, brandId: number) => {
  if (user.role === "admin") db().prepare("UPDATE page_setups SET busy_at = datetime('now') WHERE brand_id = ? AND status = 'working'").run(brandId);
};

// ---------- Files the owner sends ----------

/** Checks what the owner attached: photos are re-encoded (which drops location data), PDFs are kept as they are. */
export async function readFiles(form: FormData) {
  const files = form.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length > MAX_FILES) throw new HttpError(400, "Send up to 20 files.");
  const out: { buf: Buffer; ext: string; type: string; name: string }[] = [];
  for (const f of files) {
    if (f.size > MAX_BYTES) throw new HttpError(400, "Each file must be 8 MB or smaller.");
    const buf = Buffer.from(await f.arrayBuffer());
    const name = f.name.replace(/[\u0000-\u001f\u007f]/g, "").slice(0, 120);
    if (buf.subarray(0, 5).toString("latin1") === "%PDF-") { out.push({ buf, ext: "pdf", type: "application/pdf", name }); continue; }
    const sharp = (await import("sharp")).default;
    try {
      const meta = await sharp(buf).metadata();
      if (!["jpeg", "png", "webp", "gif"].includes(meta.format ?? "")) throw new Error("format");
      out.push({ buf: await sharp(buf).rotate().resize(2400, 2400, { fit: "inside", withoutEnlargement: true }).webp({ quality: 85 }).toBuffer(), ext: "webp", type: "image/webp", name });
    } catch { throw new HttpError(400, "Send photos (JPG, PNG, WebP) or PDF files."); }
  }
  return out;
}
type Files = Awaited<ReturnType<typeof readFiles>>;

function keepFiles(setupId: number, files: Files) {
  if (!files.length) return;
  if (filesOf(setupId).length + files.length > MAX_FILES) throw new HttpError(400, "Send up to 20 files.");
  fs.mkdirSync(PRIVATE_DIR, { recursive: true });
  const ins = db().prepare("INSERT INTO page_setup_files (setup_id, file, type, name) VALUES (?,?,?,?)");
  for (const f of files) {
    const file = `${setupId}-${crypto.randomBytes(12).toString("hex")}.${f.ext}`;
    fs.writeFileSync(path.join(PRIVATE_DIR, file), f.buf, { mode: 0o600 });
    ins.run(setupId, file, f.type, f.name);
  }
}

/** The files were only for the set-up: once it is over they go. */
function dropFiles(setupId: number) {
  for (const f of filesOf(setupId)) fs.rmSync(setupFilePath(f), { force: true });
  db().prepare("DELETE FROM page_setup_files WHERE setup_id = ?").run(setupId);
}

/** Puts one of the owner's photos on their page: in the gallery or as the cover. */
export async function useFile(admin: User, s: Setup, fileId: number, as: "photo" | "cover") {
  const f = db().prepare("SELECT * FROM page_setup_files WHERE id = ? AND setup_id = ?").get(fileId, s.id) as SetupFile | undefined;
  if (!f || f.type !== "image/webp" || !fs.existsSync(setupFilePath(f))) throw new HttpError(404, "Photo not found.");
  const file = new File([new Uint8Array(fs.readFileSync(setupFilePath(f)))], "photo.webp", { type: f.type });
  const brand = brandById(s.brand_id)!;
  if (as === "cover") await setCover(brand, admin.id, file); else await addPhoto(brand, admin.id, file, "");
  db().prepare("UPDATE page_setup_files SET used = 1 WHERE id = ?").run(f.id);
  touchSetup(admin, s.brand_id);
}

// ---------- The owner's side ----------

const text = (v: unknown, max: number) => String(v ?? "").replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max);

function insert(brand: Brand, userId: number, status: SetupStatus, note: string, contact: string, adminId: number | null = null) {
  if (isUnclaimed(brand) || brand.status === "hidden") throw new HttpError(404, "Brand not found.");
  if (openSetup(brand.id)) throw new HttpError(409, "A set-up of this page is already under way.");
  return Number(db().prepare("INSERT INTO page_setups (brand_id, user_id, status, note, contact, admin_id, busy_at) VALUES (?,?,?,?,?,?, CASE WHEN ? = 'working' THEN datetime('now') END)")
    .run(brand.id, userId, status, note, contact, adminId, status).lastInsertRowid);
}

/** A new request. `free` asks an admin to do it without payment; otherwise it waits for the payment. */
export function askSetup(user: User, brand: Brand, b: { note?: unknown; contact?: unknown; free?: unknown }, files: Files) {
  const note = text(b.note, 3000), contact = text(b.contact, 160);
  if (note.length < 10) throw new HttpError(400, "Tell us a little about your business and what you want on the page.");
  if (contact.length < 5) throw new HttpError(400, "Leave a phone number or Telegram name so we can ask you questions.");
  const rules = setupRules();
  if (b.free && rules.cents > 0 && !rules.free) throw new HttpError(400, "Not available.");
  return db().transaction(() => {
    const id = insert(brand, user.id, rules.cents === 0 ? "todo" : b.free ? "asked" : "unpaid", note, contact);
    keepFiles(id, files);
    audit(user.id, "setup_ask", "brand", brand.id, { setup: id, free: !!b.free, files: files.length });
    return setupById(id)!;
  })();
}

/** Stops the unpaid order of a request, when nobody has to pay it any more. */
function stopOrder(s: Setup) {
  const o = s.order_id && (db().prepare("SELECT status FROM orders WHERE id = ?").get(s.order_id) as { status: string }).status;
  if (o === "pending" || o === "expired") cancelUnpaid(s.order_id!);
}

/** The order to pay for this request: the open one, or a new one at today's price. */
export function paySetup(user: User, { id }: Setup) {
  const s = setupById(id)!; // Read again: it may have changed while the request was being received.
  if (s.status !== "unpaid" && s.status !== "asked") throw new HttpError(409, CHANGED);
  const d = db();
  const open = s.order_id ? (d.prepare("SELECT id, user_id, status, expires_at FROM orders WHERE id = ?").get(s.order_id) as { id: number; user_id: number; status: string; expires_at: string }) : undefined;
  if (open?.status === "pending" && open.expires_at > new Date().toISOString()) {
    if (open.user_id !== user.id) throw new HttpError(409, "Someone on your team is paying for this right now.");
    return open.id;
  }
  const cents = setupRules().cents;
  if (cents === 0) { // The price became free since they asked.
    move(s.id, ["unpaid", "asked"], "todo");
    return null;
  }
  const brand = brandById(s.brand_id)!;
  const r = reserveUpgrade(user.id, brand.id, "setup", 1, brand.category, cents, undefined, undefined, undefined, s.id);
  d.prepare("UPDATE page_setups SET order_id = ? WHERE id = ?").run(r.orderId, s.id);
  return r.orderId;
}

const CHANGED = "This request has changed since you opened it. Refresh the page.";

/** Moves a request on, unless someone else already did. */
function move(id: number, from: SetupStatus[], to: SetupStatus) {
  const r = db().prepare(`UPDATE page_setups SET status = ? WHERE id = ? AND status IN (${from.map(() => "?").join(",")})`).run(to, id, ...from);
  if (!r.changes) throw new HttpError(409, CHANGED);
  if (to === "working") db().prepare("UPDATE page_setups SET busy_at = datetime('now') WHERE id = ?").run(id);
  if (to === "ready") db().prepare("UPDATE page_setups SET ready_at = datetime('now') WHERE id = ?").run(id);
  if (to === "done" || to === "cancelled") {
    db().prepare("UPDATE page_setups SET closed_at = datetime('now') WHERE id = ?").run(id);
    dropFiles(id);
  }
}

export function addMessage(user: User, s: Setup, fromAdmin: boolean, raw: unknown, files: Files = []) {
  const body = text(raw, 2000);
  if (!body && !files.length) throw new HttpError(400, "Write a message first.");
  db().transaction(() => {
    if (!db().prepare(`SELECT 1 FROM page_setups WHERE id = ? AND ${OPEN}`).get(s.id)) throw new HttpError(409, CHANGED);
    if (body) db().prepare("INSERT INTO page_setup_messages (setup_id, user_id, from_admin, body) VALUES (?,?,?,?)").run(s.id, user.id, fromAdmin ? 1 : 0, body);
    keepFiles(s.id, files);
  })();
  return body;
}

/** The owner says the page is good. */
export function approveSetup(user: User, s: Setup) {
  db().transaction(() => { move(s.id, ["ready"], "done"); audit(user.id, "setup_approved", "brand", s.brand_id, { setup: s.id }); })();
}

/** The owner wants something changed: back to work, with their words. */
export function changeSetup(user: User, s: Setup, raw: unknown, files: Files) {
  return db().transaction(() => {
    const body = addMessage(user, s, false, raw, files);
    move(s.id, ["ready"], "working");
    audit(user.id, "setup_changes", "brand", s.brand_id, { setup: s.id });
    return body;
  })();
}

/** The owner takes back a request nobody was paid for and nobody started. */
export function withdrawSetup(user: User, { id }: Setup) {
  const s = setupById(id)!; // Read again: a payment may have just arrived.
  if (s.price_cents > 0) throw new HttpError(409, "This set-up is paid. Write to us here and we'll cancel it.");
  db().transaction(() => {
    move(s.id, ["asked", "unpaid", "todo"], "cancelled");
    stopOrder(s);
    audit(user.id, "setup_withdrawn", "brand", s.brand_id, { setup: s.id });
  })();
}

// ---------- The admin's side ----------

/** Agrees to do it free. */
export function giveSetup(admin: User, { id }: Setup) {
  const s = setupById(id)!;
  db().transaction(() => {
    move(s.id, ["asked", "unpaid"], "todo");
    stopOrder(s);
    db().prepare("UPDATE page_setups SET order_id = NULL WHERE id = ?").run(s.id);
    audit(admin.id, "setup_free", "brand", s.brand_id, { setup: s.id });
  })();
}

/** Not free: the owner can still order it at the normal price. */
export function askForPayment(admin: User, s: Setup) {
  db().transaction(() => { move(s.id, ["asked"], "unpaid"); audit(admin.id, "setup_not_free", "brand", s.brand_id, { setup: s.id }); })();
}

export function startSetup(admin: User, s: Setup) {
  db().transaction(() => {
    move(s.id, ["todo", "ready"], "working");
    db().prepare("UPDATE page_setups SET admin_id = ? WHERE id = ?").run(admin.id, s.id);
    audit(admin.id, "setup_start", "brand", s.brand_id, { setup: s.id });
  })();
}

export function finishSetup(admin: User, s: Setup) {
  db().transaction(() => { move(s.id, ["working"], "ready"); audit(admin.id, "setup_ready", "brand", s.brand_id, { setup: s.id }); })();
}

/** Closes a request without doing it. Money that was paid goes back; returns the payments to send back. */
export function declineSetup(admin: User, s: Setup, reason: string) {
  return db().transaction(() => {
    move(s.id, ["asked", "unpaid", "todo", "working", "ready"], "cancelled");
    const now = setupById(s.id)!;
    stopOrder(now);
    audit(admin.id, "setup_declined", "brand", s.brand_id, { setup: s.id, reason });
    return now.price_cents > 0 && now.order_id ? refundOrder(now.order_id, admin.id, reason).payments : [];
  })();
}

/** An admin starts on a page themselves, for an owner who asked by phone or in person. */
export function beginSetup(admin: User, find: unknown, rawNote: unknown) {
  const q = text(find, 200).toLowerCase().replace(/^https?:\/\/[^/]+\/(?:[a-z]{2}\/)?b\//, "").replace(/[/?#].*$/, "");
  if (q.length < 2) throw new HttpError(404, "No business matches. Try its page address or the owner's email.");
  const rows = db().prepare(
    `SELECT b.* FROM brands b JOIN users u ON u.id = b.user_id WHERE b.is_sample = 0 AND b.listing != 1 AND b.status != 'hidden'
       AND (b.slug = @q OR ulower(b.name) = @q OR u.email = @q OR (@q LIKE '@%' AND lower(u.telegram_username) = substr(@q, 2))) ORDER BY b.slug = @q DESC, b.id LIMIT 5`
  ).all({ q }) as Brand[];
  if (!rows.length) throw new HttpError(404, "No business matches. Try its page address or the owner's email.");
  if (rows.length > 1 && rows[0].slug !== q) throw new HttpError(409, "Several businesses match. Use the page address instead.");
  const brand = rows[0];
  return db().transaction(() => {
    const id = insert(brand, brand.user_id, "working", text(rawNote, 3000), brand.phone, admin.id);
    audit(admin.id, "setup_begin", "brand", brand.id, { setup: id });
    return setupById(id)!;
  })();
}

// ---------- Orders ----------

const setupIdOf = (o: Pick<OrderRow, "meta">) => (JSON.parse(o.meta || "{}") as { setupId?: number }).setupId ?? 0;
/** Whether paying this order still buys something. */
export const setupPayable = (o: Pick<OrderRow, "meta">) => ["asked", "unpaid"].includes(setupById(setupIdOf(o))?.status ?? "");

/** The order is paid: the request joins the admin's list. If it is gone or already paid, the money must go back. */
export function activateSetup(o: OrderRow) {
  if (!setupPayable(o)) { audit(o.user_id, "setup_gone_needs_refund", "order", o.id, {}); return; }
  const price = o.list_cents ?? o.amount_cents;
  db().prepare("UPDATE page_setups SET status = 'todo', order_id = ?, price_cents = ? WHERE id = ?").run(o.id, price, setupIdOf(o));
}

/** The order was refunded: a set-up that isn't finished stops. */
export function undoSetup(o: OrderRow) {
  const s = setupById(setupIdOf(o));
  if (s && s.order_id === o.id && s.status !== "done" && s.status !== "cancelled") move(s.id, [s.status], "cancelled");
}

// ---------- Tidying up ----------

/** Pages that waited for the owner's word long enough count as good. Returns how many. */
export function closeQuietSetups() {
  const rows = db().prepare("SELECT id, brand_id FROM page_setups WHERE status = 'ready' AND ready_at < datetime('now', ?)").all(`-${SETUP_CLOSE_DAYS} days`) as { id: number; brand_id: number }[];
  for (const r of rows) db().transaction(() => { move(r.id, ["ready"], "done"); audit(null, "setup_closed_quietly", "brand", r.brand_id, { setup: r.id }); })();
  return rows.length;
}

/** Paid and not delivered yet. */
export const paidSetupOpen = (brandId: number) => { const s = openSetup(brandId); return !!s && s.price_cents > 0 && s.status !== "ready"; };

/** Forgets what the owner wrote and sent: their account is gone, or the page went back to a starter page. */
export function dropSetups(brandId: number) {
  const d = db();
  for (const s of d.prepare("SELECT * FROM page_setups WHERE brand_id = ?").all(brandId) as Setup[]) {
    if (s.status !== "done" && s.status !== "cancelled") { move(s.id, [s.status], "cancelled"); stopOrder(s); }
    d.prepare("DELETE FROM page_setup_messages WHERE setup_id = ?").run(s.id);
  }
  d.prepare("UPDATE page_setups SET note = '', contact = '' WHERE brand_id = ?").run(brandId);
}

export const exportSetups = (brandId: number) =>
  (db().prepare("SELECT id, brand_id, status, price_cents, order_id, note, contact, created_at, closed_at FROM page_setups WHERE brand_id = ?").all(brandId) as { id: number }[])
    .map((s) => ({ ...s, messages: messagesOf(s.id).map((m) => ({ from: m.from_admin ? "admin" : "owner", body: m.body, created_at: m.created_at })), files: filesOf(s.id).map((f) => f.name) }));
