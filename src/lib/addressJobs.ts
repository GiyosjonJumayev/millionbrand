import { db } from "./db";
import { addressOf, checkAddress, dueAddresses, REMIND_DAYS } from "./domains";
import { tellAddress } from "./notices";

/** One look at an address, and a message to its owner when it starts or stops working. */
export async function lookAtAddress(id: number) {
  const r = await checkAddress(id);
  if (r?.news) await tellAddress(r.address, r.news);
  return r?.address ?? null;
}

/** Looks at every address that is due, a few at a time. */
export async function lookAtAddresses() {
  const ids = dueAddresses();
  for (let i = 0; i < ids.length; i += 5) await Promise.all(ids.slice(i, i + 5).map(lookAtAddress));
  return ids.length;
}

/** Once for each paid year, two weeks before it ends. */
export async function remindAddresses() {
  const rows = db().prepare(
    `SELECT id, address_until until FROM brands WHERE status != 'hidden' AND address_until > datetime('now') AND address_until <= datetime('now', '+${REMIND_DAYS} days') AND (address_reminded IS NULL OR address_reminded != address_until)`
  ).all() as { id: number; until: string }[];
  let sent = 0;
  for (const r of rows) {
    const a = addressOf(r.id);
    if (a && a.status !== "declined") { await tellAddress(a, "ending", r.until); sent++; }
    db().prepare("UPDATE brands SET address_reminded = ? WHERE id = ?").run(r.until, r.id);
  }
  return sent;
}

/** Looks every five minutes, once per server. */
export function startAddressChecks() {
  const g = globalThis as typeof globalThis & { __mbaddresses?: NodeJS.Timeout };
  if (g.__mbaddresses) return;
  let busy = false;
  g.__mbaddresses = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await lookAtAddresses(); } catch (e) { console.error(JSON.stringify({ level: "error", at: "addresses", message: String(e) })); } finally { busy = false; }
  }, 5 * 60_000);
  g.__mbaddresses.unref();
}
