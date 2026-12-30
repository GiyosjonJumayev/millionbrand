import crypto from "node:crypto";
import { db, audit } from "./db";
import { ensureHeld, markOrderPaid, cancelUnpaid } from "./inventory";
import { safeEqual } from "./payments";
import { paymentRefused } from "./problems";

// Click SHOP API: Click calls us twice per payment, Prepare (action 0) then Complete
// (action 1), as form posts signed with an MD5 of the fields and our secret key.
// Error codes from docs.click.uz: 0 ok, -1 bad sign, -2 bad amount, -3 unknown action,
// -4 already paid, -5 order not found, -6 transaction not found, -8 bad request, -9 cancelled.

type Row = { id: number; click_trans_id: string; order_id: number; amount: number; status: string };
const md5 = (s: string) => crypto.createHash("md5").update(s).digest("hex");

export function handleClick(f: Record<string, string>) {
  const base = { click_trans_id: f.click_trans_id ?? null, merchant_trans_id: f.merchant_trans_id ?? null };
  const fail = (error: number, error_note: string) => ({ ...base, error, error_note });
  const need = ["click_trans_id", "service_id", "merchant_trans_id", "amount", "action", "sign_time", "sign_string"];
  if (need.some((k) => f[k] === undefined || f[k] === "")) return fail(-8, "Error in request from click");
  const action = f.action;
  if (action !== "0" && action !== "1") return fail(-3, "Action not found");
  const secret = process.env.CLICK_SECRET_KEY ?? "";
  const signed = f.click_trans_id + f.service_id + secret + f.merchant_trans_id + (action === "1" ? (f.merchant_prepare_id ?? "") : "") + f.amount + action + f.sign_time;
  if (!secret || f.service_id !== process.env.CLICK_SERVICE_ID || !safeEqual(md5(signed), String(f.sign_string).toLowerCase())) {
    paymentRefused("Click");
    return fail(-1, "SIGN CHECK FAILED!");
  }

  const d = db();
  const order = d.prepare("SELECT id, status, amount_uzs FROM orders WHERE id = ?").get(Number(f.merchant_trans_id)) as { id: number; status: string; amount_uzs: number } | undefined;
  if (!order) return fail(-5, "User does not exist");
  if (Math.abs(Number(f.amount) - order.amount_uzs) > 0.01) return fail(-2, "Incorrect parameter amount");

  if (action === "0") {
    const existing = d.prepare("SELECT * FROM click_transactions WHERE click_trans_id = ?").get(f.click_trans_id) as Row | undefined;
    if (order.status === "paid") return fail(-4, "Already paid");
    if (existing?.status === "cancelled") return fail(-9, "Transaction cancelled");
    if (!ensureHeld(order.id)) return fail(-9, "Transaction cancelled");
    const id = existing?.id ?? Number(
      d.prepare("INSERT INTO click_transactions (click_trans_id, click_paydoc_id, order_id, amount, status) VALUES (?,?,?,?, 'prepared')")
        .run(f.click_trans_id, f.click_paydoc_id ?? null, order.id, Number(f.amount)).lastInsertRowid
    );
    return { ...base, merchant_prepare_id: id, error: 0, error_note: "Success" };
  }

  const t = d.prepare("SELECT * FROM click_transactions WHERE id = ? AND click_trans_id = ?").get(Number(f.merchant_prepare_id), f.click_trans_id) as Row | undefined;
  if (!t) return fail(-6, "Transaction does not exist");
  if (t.status === "completed") return fail(-4, "Already paid");
  if (t.status === "cancelled") return fail(-9, "Transaction cancelled");
  const mark = (status: string) => d.prepare("UPDATE click_transactions SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, t.id);
  // Click reports its own failure with a negative error: cancel on our side too.
  if (Number(f.error) < 0 || !ensureHeld(order.id, 5)) {
    mark("cancelled");
    cancelUnpaid(order.id);
    return fail(-9, "Transaction cancelled");
  }
  d.transaction(() => {
    markOrderPaid(order.id, "click", f.click_trans_id);
    mark("completed");
  })();
  audit(null, "click_complete", "order", order.id, { click_trans_id: f.click_trans_id });
  return { ...base, merchant_confirm_id: t.id, error: 0, error_note: "Success" };
}
