import crypto from "node:crypto";
import { audit, db } from "./db";
import { HttpError } from "./auth";
import { LISTINGS_EMAIL } from "./listings";

/*
 * Sales agents: people who sign up shops in person with their own code. For a set time after a shop
 * joins, the agent earns a share of the real money it pays. Commission is money the admin hands over by
 * hand (card or cash) and records here; it is separate from the invite credit, and one shop never earns both.
 */

export const AGENT_PERCENT = 20;
export const AGENT_MONTHS = 12;
const CODE = /^[A-Z0-9]{4,12}$/;

export type AgentRules = { percent: number; months: number };

/** The rules an admin set, or the defaults. */
export function agentRules(): AgentRules {
  const row = db().prepare("SELECT value FROM ops_state WHERE key = 'agent_rules'").get() as { value: string } | undefined;
  return { percent: AGENT_PERCENT, months: AGENT_MONTHS, ...(row ? (JSON.parse(row.value) as Partial<AgentRules>) : {}) };
}

function percentOf(raw: unknown) {
  const n = Number(raw);
  if (raw === "" || raw == null || !Number.isInteger(n) || n < 1 || n > 50) throw new HttpError(400, "The commission must be 1 to 50 percent.");
  return n;
}

/** Changes the rules for payments from now on; commission already earned keeps its rate. */
export function setAgentRules(adminId: number, b: { percent?: unknown; months?: unknown }) {
  const months = Number(b.months);
  if (!Number.isInteger(months) || months < 1 || months > 60) throw new HttpError(400, "Choose 1 to 60 months.");
  const rules = { percent: percentOf(b.percent), months };
  db().prepare("INSERT INTO ops_state (key, value) VALUES ('agent_rules', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')").run(JSON.stringify(rules));
  audit(adminId, "agent_rules", "agent", null, rules);
}

export type Agent = { user_id: number; code: string; percent: number | null; active: number; created_at: string; name: string; email: string; telegram: string | null; status: string };
const AGENT = "SELECT a.*, u.name, u.email, u.telegram_username telegram, u.status FROM agents a JOIN users u ON u.id = a.user_id";
export const agentOf = (userId: number) => db().prepare(`${AGENT} WHERE a.user_id = ?`).get(userId) as Agent | undefined;

const codeTaken = (code: string) =>
  !!db().prepare("SELECT 1 FROM agents WHERE code = ? UNION SELECT 1 FROM users WHERE ref_code = ?").get(code, code);

/** Finds an account by email or @telegram name. */
function accountBy(raw: unknown) {
  const s = String(raw ?? "").trim().toLowerCase();
  const u = db().prepare(
    `SELECT id, agent_id, referred_by FROM users WHERE status = 'active' AND email != ? AND (email = ? OR (? LIKE '@%' AND lower(telegram_username) = substr(?, 2)))`
  ).get(LISTINGS_EMAIL, s, s, s) as { id: number; agent_id: number | null; referred_by: number | null } | undefined;
  if (!u) throw new HttpError(404, "No account uses that email or Telegram name. Ask them to sign up first.");
  return u;
}

/** Makes an existing account a sales agent. Without a code, one is made up. */
export function addAgent(adminId: number, b: { account?: unknown; code?: unknown; percent?: unknown }) {
  const u = accountBy(b.account);
  let code = String(b.code ?? "").trim().toUpperCase();
  if (code && !CODE.test(code)) throw new HttpError(400, "An agent code uses 4 to 12 letters and digits.");
  const percent = b.percent === "" || b.percent == null ? null : percentOf(b.percent);
  return db().transaction(() => {
    if (agentOf(u.id)) throw new HttpError(409, "This person is already an agent.");
    if (code && codeTaken(code)) throw new HttpError(409, "That code already exists.");
    // No 0/O or 1/I/L: people read these codes out loud.
    while (!code || codeTaken(code)) code = Array.from({ length: 6 }, () => "ABCDEFGHJKMNPQRSTUVWXYZ23456789"[crypto.randomInt(31)]).join("");
    db().prepare("INSERT INTO agents (user_id, code, percent, created_by) VALUES (?,?,?,?)").run(u.id, code, percent, adminId);
    audit(adminId, "agent_add", "user", u.id, { code, percent });
    return { id: u.id, code };
  })();
}

function mustAgent(id: number) {
  const a = agentOf(id);
  if (!a) throw new HttpError(404, "Not available.");
  return a;
}

/** An agent's own rate, or an empty value to follow the general one. */
export function setAgentPercent(adminId: number, id: number, raw: unknown) {
  mustAgent(id);
  const percent = raw === "" || raw == null ? null : percentOf(raw);
  db().prepare("UPDATE agents SET percent = ? WHERE user_id = ?").run(percent, id);
  audit(adminId, "agent_percent", "user", id, { percent });
}

/** A stopped agent's code signs nobody up and earns nothing new. What they already earned stays owed. */
export function setAgentActive(adminId: number, id: number, active: boolean) {
  mustAgent(id);
  db().prepare("UPDATE agents SET active = ? WHERE user_id = ?").run(active ? 1 : 0, id);
  audit(adminId, active ? "agent_start" : "agent_stop", "user", id);
}

/** The working agent a code belongs to. */
export function agentByCode(raw: unknown) {
  const code = String(raw ?? "").trim().toUpperCase();
  if (!CODE.test(code)) return null;
  return (db().prepare("SELECT a.user_id FROM agents a JOIN users u ON u.id = a.user_id WHERE a.code = ? AND a.active = 1 AND u.status = 'active'").get(code) as { user_id: number } | undefined)?.user_id ?? null;
}

/** Ties a new account to the agent who signed it up. */
export function joinAgent(userId: number, agentId: number) {
  if (userId === agentId) return;
  db().prepare("UPDATE users SET agent_id = ?, agent_at = datetime('now') WHERE id = ? AND agent_id IS NULL AND referred_by IS NULL").run(agentId, userId);
}

/** For a shop that signed up without the code: counts its payments for this agent from now on. */
export function addShop(adminId: number, agentId: number, account: unknown) {
  const a = mustAgent(agentId);
  if (!a.active) throw new HttpError(400, "This agent is stopped. Start them again first.");
  const u = accountBy(account);
  if (u.id === agentId) throw new HttpError(400, "An agent can't be their own customer.");
  if (u.agent_id) throw new HttpError(409, "This business already has an agent.");
  if (u.referred_by) throw new HttpError(409, "This business came through an invite, which already gives a reward.");
  joinAgent(u.id, agentId);
  audit(adminId, "agent_shop", "user", u.id, { agentId });
}

/**
 * After a paid order: the agent of the brand's owner (or of whoever paid) earns a share of the money
 * charged. What credit or a promo code covered doesn't count. Safe to call twice.
 */
export function earnCommission(orderId: number) {
  const d = db();
  const o = d.prepare(
    `SELECT o.amount_cents, COALESCE(w.agent_id, y.agent_id) agent_id, CASE WHEN w.agent_id IS NOT NULL THEN w.id ELSE y.id END shop_id
     FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id
     JOIN users w ON w.id = b.user_id JOIN users y ON y.id = o.user_id WHERE o.id = ?`
  ).get(orderId) as { amount_cents: number; agent_id: number | null; shop_id: number };
  if (!o.agent_id || o.amount_cents <= 0) return;
  const a = agentOf(o.agent_id);
  const rules = agentRules();
  const inTime = d.prepare("SELECT 1 FROM users WHERE id = ? AND datetime(agent_at, ?) > datetime('now')").get(o.shop_id, `+${rules.months} months`);
  if (!a?.active || a.status !== "active" || !inTime) return;
  // Paid after the date or ad place was gone: that money goes back to the buyer.
  if (d.prepare("SELECT 1 FROM audit_log WHERE entity = 'order' AND entity_id = ? AND action IN ('spotlight_taken_needs_refund','ad_taken_needs_refund','setup_gone_needs_refund')").get(orderId)) return;
  const percent = a.percent ?? rules.percent;
  const cents = Math.floor((o.amount_cents * percent) / 100);
  if (cents <= 0) return;
  d.prepare("INSERT OR IGNORE INTO agent_commissions (agent_id, order_id, shop_id, sale_cents, percent, amount_cents) VALUES (?,?,?,?,?,?)")
    .run(o.agent_id, orderId, o.shop_id, o.amount_cents, percent, cents);
}

/** A refunded order earns nothing. If the commission was already paid out, it comes off what the agent earns next. */
export function revokeCommission(orderId: number) {
  const r = db().prepare("UPDATE agent_commissions SET reversed_at = datetime('now') WHERE order_id = ? AND reversed_at IS NULL").run(orderId);
  if (r.changes) audit(null, "commission_reversed", "order", orderId);
}

// ---------- Numbers ----------

// Commission on wall space waits until the logo is approved, because a declined logo is refunded.
const COMMISSIONS = `
  SELECT c.*, CASE WHEN c.reversed_at IS NOT NULL THEN 'reversed' WHEN o.kind = 'placement' AND p.status = 'in_review' THEN 'waiting' ELSE 'earned' END state,
    o.kind, o.meta, p.w, p.h, b.name brand
  FROM agent_commissions c JOIN orders o ON o.id = c.order_id JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id`;

export type Commission = {
  id: number; agent_id: number; order_id: number; shop_id: number; sale_cents: number; percent: number; amount_cents: number; created_at: string;
  state: "waiting" | "earned" | "reversed"; kind: string; meta: string; w: number; h: number; brand: string;
};
export type AgentTotals = { shops: number; paying: number; sales: number; earned: number; waiting: number; paid: number; owed: number };

export function agentTotals(agentId: number): AgentTotals {
  const d = db();
  const c = d.prepare(
    `SELECT COUNT(DISTINCT CASE WHEN state != 'reversed' THEN shop_id END) paying,
       COALESCE(SUM(CASE WHEN state != 'reversed' THEN sale_cents END), 0) sales,
       COALESCE(SUM(CASE WHEN state = 'earned' THEN amount_cents END), 0) earned,
       COALESCE(SUM(CASE WHEN state = 'waiting' THEN amount_cents END), 0) waiting
     FROM (${COMMISSIONS} WHERE c.agent_id = ?)`
  ).get(agentId) as { paying: number; sales: number; earned: number; waiting: number };
  const paid = (d.prepare("SELECT COALESCE(SUM(amount_cents), 0) n FROM agent_payouts WHERE agent_id = ? AND undone_at IS NULL").get(agentId) as { n: number }).n;
  const shops = (d.prepare("SELECT COUNT(*) n FROM users WHERE agent_id = ?").get(agentId) as { n: number }).n;
  return { ...c, shops, paid, owed: c.earned - paid };
}

export const agentList = () =>
  (db().prepare(`${AGENT} ORDER BY a.active DESC, a.created_at DESC, a.user_id DESC`).all() as Agent[]).map((a) => ({ ...a, totals: agentTotals(a.user_id) }));

export const commissionsOf = (agentId: number, limit = 100) =>
  db().prepare(`${COMMISSIONS} WHERE c.agent_id = ? ORDER BY c.id DESC LIMIT ?`).all(agentId, limit) as Commission[];

/** The shops an agent signed up, by business name once they have one. Contact details stay out. */
export const shopsOf = (agentId: number, limit = 200) =>
  db().prepare(
    `SELECT u.id, u.agent_at, COALESCE((SELECT name FROM brands b WHERE b.user_id = u.id ORDER BY b.id LIMIT 1), u.name) name,
       COALESCE((SELECT SUM(sale_cents) FROM agent_commissions c WHERE c.shop_id = u.id AND c.agent_id = u.agent_id AND c.reversed_at IS NULL), 0) sales
     FROM users u WHERE u.agent_id = ? ORDER BY u.agent_at DESC, u.id DESC LIMIT ?`
  ).all(agentId, limit) as { id: number; agent_at: string; name: string; sales: number }[];

// ---------- Paying agents ----------

export type Payout = { id: number; amount_cents: number; note: string; created_at: string; undone_at: string | null };
export const payoutsOf = (agentId: number) =>
  db().prepare("SELECT id, amount_cents, note, created_at, undone_at FROM agent_payouts WHERE agent_id = ? ORDER BY id DESC LIMIT 100").all(agentId) as Payout[];

/** Records money already handed to the agent. Never more than what is owed. */
export function recordPayout(adminId: number, agentId: number, b: { amount?: unknown; note?: unknown }) {
  mustAgent(agentId);
  const cents = Math.round(Number(b.amount) * 100);
  if (!Number.isFinite(cents) || cents <= 0) throw new HttpError(400, "Enter the amount you paid.");
  return db().transaction(() => {
    if (cents > agentTotals(agentId).owed) throw new HttpError(409, "That is more than this agent is owed now.");
    const id = Number(db().prepare("INSERT INTO agent_payouts (agent_id, amount_cents, note, created_by) VALUES (?,?,?,?)")
      .run(agentId, cents, String(b.note ?? "").trim().slice(0, 200), adminId).lastInsertRowid);
    audit(adminId, "agent_payout", "user", agentId, { payoutId: id, cents });
    return { id, cents };
  })();
}

export function undoPayout(adminId: number, agentId: number, payoutId: unknown) {
  const r = db().prepare("UPDATE agent_payouts SET undone_at = datetime('now') WHERE id = ? AND agent_id = ? AND undone_at IS NULL").run(Number(payoutId), agentId);
  if (!r.changes) throw new HttpError(404, "Not available.");
  audit(adminId, "agent_payout_undone", "user", agentId, { payoutId });
}
