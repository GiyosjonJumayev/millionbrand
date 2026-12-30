import { db, audit } from "./db";
import { ensureHeld, markOrderPaid, cancelUnpaid, refundOrder } from "./inventory";
import { safeEqual } from "./payments";
import { paymentCrashed, paymentRefused } from "./problems";

// Payme (Paycom) Merchant API: Payme calls us with JSON-RPC to check, create, perform and
// cancel transactions. Follows Payme's official integration template
// (github.com/PaycomUZ/paycom-integration-php-template). Amounts are in tiyin.

const TIMEOUT = 43_200_000; // Payme cancels transactions not performed within 12 hours
const ST = { CREATED: 1, DONE: 2, CANCELLED: -1, CANCELLED_AFTER_DONE: -2 } as const;
const REASON_TIMEOUT = 4;

type Tx = { id: number; paycom_id: string; paycom_time: number; order_id: number; amount: number; state: number; reason: number | null; create_time: number; perform_time: number; cancel_time: number };
type Order = { id: number; status: string; amount_uzs: number };

class PaymeError extends Error {
  constructor(public code: number, public msg: { ru: string; uz: string; en: string }, public data?: string) {
    super(msg.en);
  }
}
const E = {
  auth: () => new PaymeError(-32504, { ru: "Недостаточно привилегий", uz: "Ruxsat yo‘q", en: "Insufficient privilege" }),
  method: () => new PaymeError(-32601, { ru: "Метод не найден", uz: "Metod topilmadi", en: "Method not found" }),
  amount: () => new PaymeError(-31001, { ru: "Неверная сумма", uz: "Noto‘g‘ri summa", en: "Invalid amount" }),
  notFound: () => new PaymeError(-31003, { ru: "Транзакция не найдена", uz: "Tranzaksiya topilmadi", en: "Transaction not found" }),
  cantPerform: () => new PaymeError(-31008, { ru: "Невозможно выполнить операцию", uz: "Amalni bajarib bo‘lmaydi", en: "Could not perform this operation" }),
  cantCancel: () => new PaymeError(-31007, { ru: "Невозможно отменить", uz: "Bekor qilib bo‘lmaydi", en: "Could not cancel transaction" }),
  order: () => new PaymeError(-31050, { ru: "Заказ не найден или уже оплачен", uz: "Buyurtma topilmadi yoki to‘langan", en: "Order not found or not payable" }, "order_id"),
};

const now = () => Date.now();
const txById = (paycomId: string) => db().prepare("SELECT * FROM payme_transactions WHERE paycom_id = ?").get(String(paycomId)) as Tx | undefined;

function orderFor(account: { order_id?: unknown } | undefined) {
  const id = Number(account?.order_id);
  const o = id ? (db().prepare("SELECT id, status, amount_uzs FROM orders WHERE id = ?").get(id) as Order | undefined) : undefined;
  if (!o) throw E.order();
  return o;
}
function validate(o: Order, amount: unknown) {
  if (!Number.isInteger(amount) || (amount as number) !== o.amount_uzs * 100) throw E.amount();
  if (o.status !== "pending" && o.status !== "expired") throw E.order();
}
function cancelTx(t: Tx, reason: number) {
  const state = t.state === ST.DONE ? ST.CANCELLED_AFTER_DONE : ST.CANCELLED;
  db().prepare("UPDATE payme_transactions SET state = ?, reason = ?, cancel_time = ? WHERE id = ?").run(state, reason, now(), t.id);
  if (state === ST.CANCELLED) cancelUnpaid(t.order_id);
  else refundOrder(t.order_id, null, `Payme cancel, reason ${reason}`);
  return txById(t.paycom_id)!;
}
const expired = (t: Tx) => t.state === ST.CREATED && now() - t.create_time > TIMEOUT;

const methods: Record<string, (p: Record<string, unknown>) => object> = {
  CheckPerformTransaction(p) {
    const o = orderFor(p.account as { order_id?: unknown });
    validate(o, p.amount);
    const active = db().prepare("SELECT 1 FROM payme_transactions WHERE order_id = ? AND state IN (1,2)").get(o.id);
    if (active) throw E.cantPerform();
    if (!ensureHeld(o.id)) throw E.order();
    return { allow: true };
  },

  CreateTransaction(p) {
    const found = txById(String(p.id));
    if (found) {
      if (found.state !== ST.CREATED) throw E.cantPerform();
      if (expired(found)) { cancelTx(found, REASON_TIMEOUT); throw E.cantPerform(); }
      return { create_time: found.create_time, transaction: String(found.id), state: found.state };
    }
    const o = orderFor(p.account as { order_id?: unknown });
    validate(o, p.amount);
    const other = db().prepare("SELECT 1 FROM payme_transactions WHERE order_id = ? AND state IN (1,2)").get(o.id);
    if (other) throw E.order();
    if (now() - Number(p.time) >= TIMEOUT) throw E.order();
    if (!ensureHeld(o.id)) throw E.order();
    const t = now();
    const r = db().prepare("INSERT INTO payme_transactions (paycom_id, paycom_time, order_id, amount, state, create_time) VALUES (?,?,?,?,?,?)")
      .run(String(p.id), Number(p.time), o.id, Number(p.amount), ST.CREATED, t);
    return { create_time: t, transaction: String(r.lastInsertRowid), state: ST.CREATED };
  },

  PerformTransaction(p) {
    const t = txById(String(p.id));
    if (!t) throw E.notFound();
    if (t.state === ST.DONE) return { transaction: String(t.id), perform_time: t.perform_time, state: t.state };
    if (t.state !== ST.CREATED) throw E.cantPerform();
    if (expired(t)) { cancelTx(t, REASON_TIMEOUT); throw E.cantPerform(); }
    // Make sure the spot is still ours before Payme takes the money.
    if (!ensureHeld(t.order_id, 5)) throw E.cantPerform();
    const time = now();
    db().transaction(() => {
      markOrderPaid(t.order_id, "payme", t.paycom_id);
      db().prepare("UPDATE payme_transactions SET state = ?, perform_time = ? WHERE id = ?").run(ST.DONE, time, t.id);
    })();
    return { transaction: String(t.id), perform_time: time, state: ST.DONE };
  },

  CancelTransaction(p) {
    let t = txById(String(p.id));
    if (!t) throw E.notFound();
    if (t.state === ST.CREATED || t.state === ST.DONE) t = cancelTx(t, Number(p.reason) || 10);
    return { transaction: String(t.id), cancel_time: t.cancel_time, state: t.state };
  },

  CheckTransaction(p) {
    const t = txById(String(p.id));
    if (!t) throw E.notFound();
    return { create_time: t.create_time, perform_time: t.perform_time, cancel_time: t.cancel_time, transaction: String(t.id), state: t.state, reason: t.reason ?? null };
  },

  GetStatement(p) {
    const rows = db().prepare("SELECT * FROM payme_transactions WHERE paycom_time BETWEEN ? AND ? ORDER BY paycom_time").all(Number(p.from), Number(p.to)) as Tx[];
    return {
      transactions: rows.map((t) => ({
        id: t.paycom_id, time: t.paycom_time, amount: t.amount, account: { order_id: String(t.order_id) },
        create_time: t.create_time, perform_time: t.perform_time, cancel_time: t.cancel_time, transaction: String(t.id), state: t.state, reason: t.reason ?? null,
      })),
    };
  },
};

/** Handles one JSON-RPC request from Payme. Always answers HTTP 200, as Payme expects. */
export function handlePayme(authHeader: string | null, body: unknown) {
  const req = (body ?? {}) as { id?: unknown; method?: string; params?: Record<string, unknown> };
  const id = req.id ?? null;
  try {
    const key = process.env.PAYME_KEY ?? "";
    const m = (authHeader ?? "").match(/^\s*Basic\s+(\S+)\s*$/i);
    if (!key || !m || !safeEqual(Buffer.from(m[1], "base64").toString(), `Paycom:${key}`)) {
      paymentRefused("Payme");
      throw E.auth();
    }
    const fn = req.method ? methods[req.method] : undefined;
    if (!fn) throw E.method();
    const result = fn(req.params ?? {});
    if (req.method === "PerformTransaction" || req.method === "CancelTransaction") audit(null, `payme_${req.method}`, "payme", null, { paycom_id: req.params?.id });
    return { jsonrpc: "2.0", id, result };
  } catch (e) {
    if (e instanceof PaymeError) return { jsonrpc: "2.0", id, error: { code: e.code, message: e.msg, ...(e.data ? { data: e.data } : {}) } };
    console.error("payme", e);
    paymentCrashed("Payme", e);
    return { jsonrpc: "2.0", id, error: { code: -32400, message: { ru: "Системная ошибка", uz: "Tizim xatosi", en: "System error" } } };
  }
}
