import { audit, db } from "./db";
import fs from "node:fs";
import { HttpError, verifyPassword } from "./auth";
import { documentPath } from "./verification";
import { dropChanges } from "./changes";
import { dropAddress } from "./domains";
import { dropSetups, exportSetups, paidSetupOpen } from "./setups";
import { upcomingFor } from "./booking";
import { cancelUnpaid } from "./inventory";
import { dropFollowers, followerCount } from "./followers";
import { agentOf, agentTotals, commissionsOf, payoutsOf } from "./agents";

/** Everything the site keeps about one person, as plain JSON they can download. */
export function exportAccount(userId: number) {
  const d = db();
  const user = d.prepare("SELECT id, email, name, role, lang, created_at, telegram_username, digest FROM users WHERE id = ?").get(userId);
  const brands = d.prepare("SELECT * FROM brands WHERE user_id = ?").all(userId) as { id: number }[];
  const ids = brands.map((b) => b.id);
  const inList = ids.length ? `(${ids.map(() => "?").join(",")})` : "(NULL)";
  const many = (sql: string) => d.prepare(sql.replace("(:ids)", inList)).all(...ids);
  return {
    exported_at: new Date().toISOString(),
    account: user,
    brands,
    products_and_services: many("SELECT * FROM products_services WHERE brand_id IN (:ids)"),
    page_sections: many("SELECT * FROM brand_sections WHERE brand_id IN (:ids)"),
    photos: many("SELECT id, brand_id, file, caption, created_at FROM brand_photos WHERE brand_id IN (:ids)"),
    placements: many("SELECT id, brand_id, x, y, w, h, status, created_at FROM placements WHERE brand_id IN (:ids)"),
    orders: d.prepare("SELECT id, kind, units, amount_cents, currency, status, created_at, paid_at, refunded_at FROM orders WHERE user_id = ?").all(userId),
    bank_invoices: d.prepare("SELECT i.order_id, i.buyer, i.amount_uzs, i.issued_on, i.due_on, i.paid_on FROM bank_invoices i JOIN orders o ON o.id = i.order_id WHERE o.user_id = ?").all(userId),
    leads: many("SELECT * FROM leads WHERE brand_id IN (:ids)"),
    messages: many("SELECT * FROM enquiries WHERE brand_id IN (:ids)"),
    bookings: many("SELECT id, brand_id, service, minutes, starts_at, ends_at, tz, name, phone, email, guests, note, status, cancelled_by, created_at FROM bookings WHERE brand_id IN (:ids)"),
    booking_services: many("SELECT * FROM booking_services WHERE brand_id IN (:ids)"),
    assistant_chats: many("SELECT c.brand_id, c.id chat, m.role, m.body, m.created_at FROM assistant_messages m JOIN assistant_chats c ON c.id = m.chat_id WHERE c.brand_id IN (:ids) ORDER BY m.id"),
    offers: many("SELECT * FROM brand_offers WHERE brand_id IN (:ids)"),
    coupons: many("SELECT id, offer_id, brand_id, code, valid_until, used_at, amount, created_at FROM coupons WHERE brand_id IN (:ids)"),
    // Who they are stays with them: the owner only ever sees the number.
    followers: ids.map((id) => ({ brand_id: id, on_telegram: followerCount(id) })),
    brands_i_follow: d.prepare("SELECT b.name, f.lang, f.created_at FROM brand_followers f JOIN brands b ON b.id = f.brand_id JOIN users u ON f.chat_id IN (u.telegram_id, u.telegram_chat_id) WHERE u.id = ?").all(userId),
    web_addresses: many("SELECT brand_id, host, status, live_at, created_at FROM brand_addresses WHERE brand_id IN (:ids)"),
    page_setups: ids.flatMap(exportSetups),
    page_claims: d.prepare("SELECT brand_id, method, name, role, phone, note, status, reason, created_at, decided_at FROM brand_claims WHERE user_id = ?").all(userId),
    sales_agent: agentOf(userId) ? { code: agentOf(userId)!.code, commissions: commissionsOf(userId, 100_000).map((c) => ({ order_id: c.order_id, percent: c.percent, amount_cents: c.amount_cents, state: c.state, created_at: c.created_at })), payouts: payoutsOf(userId) } : null,
    sign_ins: d.prepare("SELECT ip, ua, created_at, last_seen FROM sessions WHERE user_id = ?").all(userId),
  };
}

/**
 * Closes an account for good. Brands come off the wall and the directory; visitors' messages to them are erased;
 * the account keeps no name, e-mail, password or Telegram link. Orders stay, without the person's details,
 * because payment records must be kept for accounting.
 */
export function deleteAccount(userId: number, proof: { password?: string; telegramOnly?: boolean }) {
  const d = db();
  const u = d.prepare("SELECT id, email, password_hash, role FROM users WHERE id = ?").get(userId) as { id: number; email: string; password_hash: string; role: string } | undefined;
  if (!u) throw new HttpError(404, "Account not found.");
  if (u.role === "admin") throw new HttpError(400, "Admin accounts can't be deleted here.");
  const passwordOk = !!proof.password && verifyPassword(proof.password, u.password_hash);
  // An account made through Telegram has no password anyone knows; being signed in is the proof.
  const telegramOk = !!proof.telegramOnly && u.password_hash.startsWith("tg$");
  if (!passwordOk && !telegramOk) throw new HttpError(403, "That password is not right.");
  const waiting = d.prepare(
    `SELECT COUNT(*) n FROM placements p JOIN brands b ON b.id = p.brand_id WHERE b.user_id = ? AND p.status = 'in_review'`
  ).get(userId) as { n: number };
  if (waiting.n > 0) throw new HttpError(409, "A paid placement is still in review. Delete your account after the review finishes.");

  if ((d.prepare("SELECT id FROM brands WHERE user_id = ?").all(userId) as { id: number }[]).some((b) => paidSetupOpen(b.id)))
    throw new HttpError(409, "A page set-up you paid for isn't finished. Wait until it is done, or ask us to cancel it, then delete your account.");

  if ((d.prepare("SELECT id FROM brands WHERE user_id = ?").all(userId) as { id: number }[]).some((b) => upcomingFor(b.id) > 0))
    throw new HttpError(409, "You have upcoming bookings. Cancel them first, so your customers know, then delete your account.");

  const agent = agentTotals(userId);
  if (agent.owed + agent.waiting > 0) throw new HttpError(409, "You have agent commission that hasn't been paid yet. Get it paid first, then delete your account.");

  d.transaction(() => {
    d.prepare("UPDATE agents SET active = 0 WHERE user_id = ?").run(userId);
    const ids = (d.prepare("SELECT id FROM brands WHERE user_id = ?").all(userId) as { id: number }[]).map((b) => b.id);
    // Unpaid orders by this person or for their brands give back the wall space, dates and ad places they hold.
    const open = d.prepare("SELECT o.id FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id WHERE o.status = 'pending' AND (o.user_id = ? OR b.user_id = ?)").all(userId, userId) as { id: number }[];
    for (const o of open) cancelUnpaid(o.id);
    // Invoices that were paid stay for accounting; the others go with the company details in them.
    d.prepare("DELETE FROM bank_invoices WHERE paid_on IS NULL AND order_id IN (SELECT id FROM orders WHERE user_id = ?)").run(userId);
    for (const id of ids) {
      d.prepare("UPDATE brands SET status = 'hidden', email = '', phone = '', whatsapp = '', updated_at = datetime('now') WHERE id = ?").run(id);
      dropChanges(id);
      dropAddress(id);
      dropSetups(id);
      d.prepare("DELETE FROM bookings WHERE brand_id = ?").run(id);
      d.prepare("DELETE FROM booking_services WHERE brand_id = ?").run(id);
      d.prepare("DELETE FROM coupons WHERE brand_id = ?").run(id);
      d.prepare("DELETE FROM coupon_tills WHERE brand_id = ?").run(id);
      dropFollowers(id);
      d.prepare("UPDATE brands SET booking = '{}' WHERE id = ?").run(id);
      d.prepare("DELETE FROM assistant_chats WHERE brand_id = ?").run(id);
      d.prepare("UPDATE brands SET assistant = '{}' WHERE id = ?").run(id);
      d.prepare("DELETE FROM leads WHERE brand_id = ?").run(id);
      d.prepare("DELETE FROM enquiries WHERE brand_id = ?").run(id);
      d.prepare("DELETE FROM brand_members WHERE brand_id = ?").run(id);
      d.prepare("DELETE FROM brand_invites WHERE brand_id = ?").run(id);
    }
    d.prepare("DELETE FROM brand_members WHERE user_id = ?").run(userId);
    // The brands this person follows from the Telegram that belongs to the account.
    d.prepare("DELETE FROM brand_followers WHERE chat_id IN (SELECT telegram_id FROM users WHERE id = @id UNION SELECT telegram_chat_id FROM users WHERE id = @id)").run({ id: userId });
    // Requests to claim a starter page: waiting ones go, decided ones keep no personal details.
    const claims = d.prepare("SELECT file FROM brand_claims WHERE user_id = ? AND file IS NOT NULL").all(userId) as { file: string }[];
    for (const c of claims) fs.rmSync(documentPath(c), { force: true });
    d.prepare("DELETE FROM brand_claims WHERE user_id = ? AND status = 'pending'").run(userId);
    d.prepare("UPDATE brand_claims SET name = '', role = '', phone = '', note = '', file = NULL WHERE user_id = ?").run(userId);
    d.prepare("DELETE FROM listing_codes WHERE user_id = ?").run(userId);
    d.prepare("DELETE FROM sessions WHERE user_id = ?").run(userId);
    d.prepare("DELETE FROM password_resets WHERE user_id = ?").run(userId);
    d.prepare("DELETE FROM mfa_challenges WHERE user_id = ?").run(userId);
    d.prepare(
      `UPDATE users SET email = ?, name = 'Deleted account', password_hash = 'deleted', status = 'suspended',
         telegram_id = NULL, telegram_username = NULL, telegram_chat_id = NULL, telegram_link_token = NULL,
         totp_secret = NULL, totp_enabled = 0, digest = 'off', digest_token = NULL WHERE id = ?`
    ).run(`deleted-${userId}@deleted.invalid`, userId);
    audit(userId, "account.delete", "user", userId, { brands: ids.length });
  })();
}
