import crypto from "node:crypto";
import dns from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import { domainToUnicode } from "node:url";
import { audit, db } from "./db";
import { HttpError, type User } from "./auth";
import type { Brand } from "./brands";
import { siteHost } from "./hosts";
import { isShared } from "./lookalike";
import { getState, setState } from "./ops";
import { PROOF_PATH } from "./proof";

/*
 * A page's own web address, such as www.mybrand.uz: a paid extra, by the year. The owner already has the address (we
 * don't sell them); they point it here with two DNS records.
 *
 *   waiting  → an admin looks at the address, adds it at our hosting (Railway) and copies the records it gives
 *   records  → the owner adds the records where they bought the address; we look every few minutes
 *   live     → visitors open the page there
 *   declined → the owner can ask for another one
 *   removing → given up or not renewed: visitors go to the page on the main site until an admin takes it off the hosting
 *
 * The hosting holds only so many addresses (Railway: 2 for each service on Hobby, 20 on Pro, the main site's included),
 * so an admin says how many owners can have one, and no more are sold.
 */

export type AddressStatus = "waiting" | "records" | "live" | "declined" | "removing";
/** What the last check saw: each record, and whether the page itself opened. */
export type Seen = { cname?: "ok" | "missing" | "other"; txt?: "ok" | "missing" | "other"; opens?: boolean };
export type Address = {
  id: number; brand_id: number | null; host: string; status: AddressStatus; token: string; cname: string; txt_name: string; txt_value: string;
  note: string; seen: string; checked_at: string | null; down_since: string | null; down_told: number; live_at: string | null; created_at: string;
};

/** After the paid year, visitors are sent to the main site for this long before the address is given up. */
export const KEEP_DAYS = 30;
/** Each change is handwork for an admin. */
const CHANGES = 3;
export const REMIND_DAYS = 14;

const NOW = "datetime('now')";

// ---------- Places ----------

export const addressPlaces = () => Number(getState("address_places")?.value ?? 0);
export function setAddressPlaces(adminId: number, raw: unknown) {
  const n = Number(raw);
  if (raw === "" || !Number.isInteger(n) || n < 0 || n > 1000) throw new HttpError(400, "Enter a whole number from 0 to 1000.");
  setState("address_places", String(n));
  audit(adminId, "address_places", "address", null, { n });
}

/** Addresses on the hosting, and pages that paid, or are paying, and don't have one there yet. */
export function usedPlaces(): number {
  return (db().prepare(
    `SELECT (SELECT COUNT(*) FROM brand_addresses WHERE cname != '') +
       (SELECT COUNT(*) FROM (SELECT id FROM brands WHERE address_until > ${NOW}
          UNION SELECT json_extract(meta, '$.brandId') FROM orders WHERE kind = 'address' AND status = 'pending')
        WHERE id NOT IN (SELECT brand_id FROM brand_addresses WHERE cname != '' AND status != 'removing' AND brand_id IS NOT NULL)) n`
  ).get() as { n: number }).n;
}
/** Whether this page can buy, or renew, an own address. Those who have one can always renew. */
export function addressOffered(brandId: number): boolean {
  const has = db().prepare(
    `SELECT 1 FROM brands b WHERE b.id = ? AND (b.address_until > ${NOW} OR EXISTS (SELECT 1 FROM brand_addresses a WHERE a.brand_id = b.id AND a.cname != '')
       OR EXISTS (SELECT 1 FROM orders o WHERE o.kind = 'address' AND o.status = 'pending' AND json_extract(o.meta, '$.brandId') = b.id))`
  ).get(brandId);
  return !!has || usedPlaces() < addressPlaces();
}

// ---------- The address itself ----------

/** Endings such as co.uz, under which people buy names. */
const SECOND = new Set(["co", "com", "org", "net", "gov", "edu", "ac"]);
/** The part that was bought: "mybrand.uz" for "shop.mybrand.uz". */
export function rootOf(host: string): string {
  const p = host.split(".");
  return p.slice(p.length > 2 && SECOND.has(p.at(-2)!) && p.at(-1)!.length === 2 ? -3 : -2).join(".");
}
/** A record's name the way DNS panels ask for it: without the bought part, "@" for the bought part itself. */
export const recordName = (full: string, host: string) => {
  const root = rootOf(host);
  return full === root ? "@" : full.endsWith(`.${root}`) ? full.slice(0, -root.length - 1) : full;
};
/** The address as people write it, with its own letters. */
export const showHost = (host: string) => domainToUnicode(host) || host;

const NAME = /^(?=.{4,190}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;
const RESERVED = ["localhost", "local", "internal", "invalid", "test", "onion", "arpa", "railway.app", "railway.internal"];

export function cleanHost(raw: unknown): string {
  const s = String(raw ?? "").trim();
  let u: URL;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); } catch { throw new HttpError(400, "Enter an address such as www.mybrand.uz."); }
  const host = u.hostname.replace(/\.$/, "");
  if (u.port || u.username || !NAME.test(host)) throw new HttpError(400, "Enter an address such as www.mybrand.uz.");
  const site = siteHost();
  if (isShared(host) || RESERVED.some((r) => host === r || host.endsWith(`.${r}`)) || (site && (host === site || host.endsWith(`.${site}`))))
    throw new HttpError(400, "This address can't be used. It must be one you bought yourself.");
  return host;
}

export const addressOf = (brandId: number) =>
  db().prepare("SELECT * FROM brand_addresses WHERE brand_id = ? AND status != 'removing'").get(brandId) as Address | undefined;
const byId = (id: number) => db().prepare("SELECT * FROM brand_addresses WHERE id = ?").get(id) as Address | undefined;

export const addressPaid = (b: { address_until?: string | null }) => !!b.address_until && b.address_until > new Date().toISOString().slice(0, 19).replace("T", " ");

/** Takes an address away from its page. One that is on the hosting stays listed until an admin has removed it there. */
function retire(a: Address) {
  if (a.cname) db().prepare("UPDATE brand_addresses SET status = 'removing' WHERE id = ?").run(a.id);
  else db().prepare("DELETE FROM brand_addresses WHERE id = ?").run(a.id);
}

/** The owner names the address. Returns it when an admin has to look at it, or null when nothing changed. */
export function askAddress(user: User, b: Brand, raw: unknown): Address | null {
  if (!addressPaid(b)) throw new HttpError(402, "Buy the web address extra first.");
  const host = cleanHost(raw);
  const d = db();
  return d.transaction(() => {
    const old = addressOf(b.id);
    if (old?.host === host && old.status !== "declined") return null;
    const asked = (d.prepare(`SELECT COUNT(*) n FROM audit_log WHERE action = 'address_ask' AND entity = 'brand' AND entity_id = ? AND created_at > datetime('now', '-30 days')`).get(b.id) as { n: number }).n;
    if (asked >= CHANGES && user.role !== "admin") throw new HttpError(429, "You changed the address 3 times this month. Please write to us.");
    if (old) retire(old);
    const taken = d.prepare("SELECT * FROM brand_addresses WHERE host = ? AND status != 'declined'").get(host) as Address | undefined;
    let id: number;
    if (taken && taken.brand_id === b.id) {
      // Their own earlier address, still on the hosting: its records are still right.
      d.prepare("UPDATE brand_addresses SET status = 'records', seen = '{}', checked_at = NULL, down_since = NULL, down_told = 0 WHERE id = ?").run(taken.id);
      id = taken.id;
    } else {
      if (taken) throw new HttpError(409, "This address is already used for another page. If it is yours, please write to us.");
      id = Number(d.prepare("INSERT INTO brand_addresses (brand_id, host, token) VALUES (?,?,?)").run(b.id, host, crypto.randomBytes(12).toString("hex")).lastInsertRowid);
    }
    audit(user.id, "address_ask", "brand", b.id, { host });
    const a = byId(id)!;
    return a.status === "waiting" ? a : null;
  })();
}

export function giveUpAddress(user: User, brandId: number) {
  const a = addressOf(brandId);
  if (!a) throw new HttpError(404, "Not available.");
  retire(a);
  audit(user.id, "address_remove", "brand", brandId, { host: a.host });
}

// ---------- Paid time ----------

export function extendAddress(brandId: number) {
  const d = db();
  d.prepare(`UPDATE brands SET address_until = datetime(MAX(COALESCE(address_until, ${NOW}), ${NOW}), '+365 days'), address_reminded = NULL WHERE id = ?`).run(brandId);
  // Renewed after the address was given up but before it left the hosting: it simply goes on.
  if (!addressOf(brandId))
    d.prepare("UPDATE brand_addresses SET status = 'records', checked_at = NULL, down_since = NULL, down_told = 0 WHERE id = (SELECT MAX(id) FROM brand_addresses WHERE brand_id = ? AND status = 'removing')").run(brandId);
}
export const takeBackAddress = (brandId: number) =>
  db().prepare("UPDATE brands SET address_until = datetime(address_until, '-365 days') WHERE id = ? AND address_until IS NOT NULL").run(brandId);

/** The page went back to being a starter page, or its owner deleted their account. */
export function dropAddress(brandId: number) {
  const a = addressOf(brandId);
  if (a) retire(a);
  db().prepare("UPDATE brands SET address_until = NULL WHERE id = ?").run(brandId);
}

/** Gives up the addresses that weren't renewed for a month. Returns how many. */
export function dropUnpaid(): number {
  const old = db().prepare(
    `SELECT a.* FROM brand_addresses a JOIN brands b ON b.id = a.brand_id WHERE a.status != 'removing' AND COALESCE(b.address_until, '') < datetime('now', '-${KEEP_DAYS} days')`
  ).all() as Address[];
  for (const a of old) { retire(a); audit(null, "address_ended", "brand", a.brand_id, { host: a.host }); }
  return old.length;
}

// ---------- Admin ----------

export type AdminAddress = Address & { brand: string; slug: string; email: string; until: string | null };
export const allAddresses = () => db().prepare(
  `SELECT a.*, COALESCE(b.name, '') brand, COALESCE(b.slug, '') slug, COALESCE(u.email, '') email, b.address_until until FROM brand_addresses a
   LEFT JOIN brands b ON b.id = a.brand_id LEFT JOIN users u ON u.id = b.user_id WHERE a.status != 'declined' ORDER BY a.id`
).all() as AdminAddress[];
export const addressesWaiting = () => (db().prepare("SELECT COUNT(*) n FROM brand_addresses WHERE status IN ('waiting','removing')").get() as { n: number }).n;

const record = (v: unknown) => String(v ?? "").trim().toLowerCase().replace(/^https?:\/\//, "").replace(/[/.]+$/, "");

/** The admin added the address at the hosting and copies the records it gave. */
export function saveRecords(adminId: number, id: number, body: Record<string, unknown>): Address {
  const a = byId(id);
  if (!a || (a.status !== "waiting" && a.status !== "records")) throw new HttpError(409, "This request was already decided.");
  const cname = record(body.cname), value = String(body.txt_value ?? "").trim().replace(/^"|"$/g, "");
  let name = record(body.txt_name);
  if (!NAME.test(cname) || cname === a.host) throw new HttpError(400, "Copy the CNAME value from the hosting, such as abc123.up.railway.app.");
  if (!!name !== !!value || (name && !/^[a-z0-9_@][a-z0-9_.-]*$/.test(name)) || value.length > 255 || /[^\x20-\x7e]/.test(value)) throw new HttpError(400, "Copy both the name and the value of the TXT record.");
  // The hosting may show the short name.
  const root = rootOf(a.host);
  if (name === "@") name = root;
  else if (name && name !== root && !name.endsWith(`.${root}`)) name = `${name}.${root}`;
  db().prepare("UPDATE brand_addresses SET status = 'records', cname = ?, txt_name = ?, txt_value = ?, seen = '{}', checked_at = NULL WHERE id = ?").run(cname, name, value, id);
  audit(adminId, "address_records", "brand", a.brand_id, { host: a.host, cname });
  return byId(id)!;
}

export function declineAddress(adminId: number, id: number, note: unknown): Address {
  const a = byId(id), why = String(note ?? "").trim().slice(0, 500);
  if (a?.status !== "waiting") throw new HttpError(409, "This request was already decided.");
  if (!why) throw new HttpError(400, "Write the reason, so the owner knows what to change.");
  db().prepare("UPDATE brand_addresses SET status = 'declined', note = ? WHERE id = ?").run(why, id);
  audit(adminId, "address_declined", "brand", a.brand_id, { host: a.host, note: why });
  return byId(id)!;
}

/** The admin took an address that is no longer used off the hosting, which frees its place. */
export function addressGone(adminId: number, id: number) {
  const a = byId(id);
  if (a?.status !== "removing") throw new HttpError(409, "This request was already decided.");
  db().prepare("DELETE FROM brand_addresses WHERE id = ?").run(id);
  audit(adminId, "address_gone", "brand", a.brand_id, { host: a.host });
}

// ---------- Looking at the address from outside ----------

// Tests stand in for DNS and for the address itself, which need the real internet.
const DNS = process.env.ADDRESS_DNS, ORIGIN = process.env.ADDRESS_ORIGIN;

function resolver() {
  const r = new dns.promises.Resolver({ timeout: 3000, tries: 2 });
  if (DNS) r.setServers([DNS]);
  return r;
}
const orNone = <T>(p: Promise<T[]>) => p.catch(() => [] as T[]);

const inside = new net.BlockList();
for (const [ip, bits] of [["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15], ["224.0.0.0", 3]] as const) inside.addSubnet(ip, bits, "ipv4");
// Of IPv6, only 2000::/3 is the public internet, and 64:ff9b::/96 and mapped addresses can lead back to IPv4 ones.
const outside = new net.BlockList();
outside.addSubnet("2000::", 3, "ipv6");
export const isPublicIp = (ip: string) => (net.isIPv4(ip) ? !inside.check(ip, "ipv4") : net.isIPv6(ip) && outside.check(ip, "ipv6"));

/** The owner chooses where the name points, so it must never make the server call something on its own network. */
const publicOnly: net.LookupFunction = (host, _options, done) => {
  dns.lookup(host, { all: true }, (e, list) => {
    const ok = (list ?? []).filter((x) => isPublicIp(x.address));
    if (e || !ok.length) return done(e ?? new Error("No public address"), "", 4);
    if ((_options as { all?: boolean }).all) return (done as unknown as (e: null, l: dns.LookupAddress[]) => void)(null, ok);
    done(null, ok[0].address, ok[0].family);
  });
};

/** Opens the address as a visitor would and looks for this page's own answer. */
function opens(a: Address): Promise<boolean> {
  return new Promise((done) => {
    const answer = (res: http.IncomingMessage) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (c: string) => { body += c; if (body.length > 200) res.destroy(); });
      res.on("close", () => done(res.statusCode === 200 && body.trim() === a.token));
    };
    const req = ORIGIN
      ? http.get(ORIGIN + PROOF_PATH, { headers: { host: a.host }, timeout: 8000 }, answer)
      : https.get(`https://${a.host}${PROOF_PATH}`, { lookup: publicOnly, agent: false, timeout: 8000 }, answer);
    req.on("timeout", () => req.destroy());
    req.on("error", () => done(false));
  });
}

export type Found = { address: Address; news: "live" | "down" | null };

/** Looks at the records and the page once and stores what it saw. `news` is something the owner should hear. */
export async function checkAddress(id: number): Promise<Found | null> {
  const a = byId(id);
  if (!a || (a.status !== "records" && a.status !== "live")) return null;
  const r = resolver();
  const [cnames, txts, open] = await Promise.all([
    orNone(r.resolveCname(a.host)), a.txt_name ? orNone(r.resolveTxt(a.txt_name)) : [], opens(a),
  ]);
  const seen: Seen = {
    cname: cnames.some((c) => record(c) === a.cname) ? "ok" : cnames.length ? "other" : "missing",
    ...(a.txt_name ? { txt: txts.some((t) => t.join("") === a.txt_value) ? "ok" as const : txts.length ? "other" as const : "missing" as const } : {}),
    opens: open,
  };
  // The owner or an admin may have changed it while we looked.
  const now = byId(id);
  if (!now || now.status !== a.status || now.cname !== a.cname) return null;
  const d = db();
  d.prepare(`UPDATE brand_addresses SET seen = ?, checked_at = ${NOW} WHERE id = ?`).run(JSON.stringify(seen), id);
  let news: Found["news"] = null;
  if (open) {
    if (a.status === "records") news = "live";
    d.prepare(`UPDATE brand_addresses SET status = 'live', live_at = COALESCE(live_at, ${NOW}), down_since = NULL, down_told = 0 WHERE id = ?`).run(id);
  } else if (a.status === "live") {
    d.prepare(`UPDATE brand_addresses SET down_since = COALESCE(down_since, ${NOW}) WHERE id = ?`).run(id);
    // A restart or a short fault at the DNS company isn't worth a message.
    if (d.prepare("UPDATE brand_addresses SET down_told = 1 WHERE id = ? AND down_told = 0 AND down_since < datetime('now', '-6 hours')").run(id).changes) news = "down";
  }
  return { address: byId(id)!, news };
}

/** Addresses due for a look: new ones every few minutes at first, then hourly like the working ones. */
export const dueAddresses = () => db().prepare(
  `SELECT a.id FROM brand_addresses a JOIN brands b ON b.id = a.brand_id WHERE a.status IN ('records','live') AND b.status = 'live' AND b.address_until > ${NOW}
   AND (a.checked_at IS NULL OR a.checked_at < datetime('now', '-55 minutes') OR (a.down_since IS NOT NULL AND a.down_told = 0) OR (a.status = 'records' AND a.created_at > datetime('now', '-7 days')))`
).all().map((r) => (r as { id: number }).id);
