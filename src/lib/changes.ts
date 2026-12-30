import fs from "node:fs";
import path from "node:path";
import { db, audit, UPLOAD_DIR } from "./db";
import { HttpError, type User } from "./auth";
import { brandById, type Brand, type sanitizeBrand } from "./brands";
import { checkedLinks, linkCheck, linkKey, onlyLinks, pageLinks, telLink } from "./links";
import { blocksOf, designOf } from "./pages";

/**
 * A page that passed its check can't quietly turn into another one. Once a brand is public, a new name, logo, website,
 * social link, page link, phone or WhatsApp number waits for an admin, and visitors keep seeing the old one until then. Everything else, and
 * taking a link or number away, is saved at once.
 */

type Logo = { file: string; color: string };
export type Proposal = { name?: string; website?: string; phone?: string; whatsapp?: string; socials?: Record<string, string>; logo?: Logo; links?: string[] };
export type Change = {
  id: number; brand_id: number; user_id: number; version: number; data: Proposal;
  status: "pending" | "approved" | "rejected" | "withdrawn"; notes: string; created_at: string; decided_at: string | null;
};
type Row = Omit<Change, "data"> & { data: string };
const read = (r: Row | undefined): Change | undefined => r && { ...r, data: JSON.parse(r.data) as Proposal };

const socialsOf = (b: Pick<Brand, "socials">) => JSON.parse(b.socials || "{}") as Record<string, string>;

export const waitingChange = (brandId: number) => read(db().prepare("SELECT * FROM brand_changes WHERE brand_id = ? AND status = 'pending'").get(brandId) as Row | undefined);

/** The last answer, while it is still news for the owner. */
export const declinedChange = (brandId: number) => {
  const c = read(db().prepare("SELECT * FROM brand_changes WHERE brand_id = ? ORDER BY id DESC LIMIT 1").get(brandId) as Row | undefined);
  return c?.status === "rejected" && Date.now() - Date.parse(c.decided_at!.replace(" ", "T") + "Z") < 14 * 864e5 ? c : undefined;
};

export const waitingChanges = () =>
  (db().prepare(
    `SELECT c.*, u.email who FROM brand_changes c JOIN users u ON u.id = c.user_id WHERE c.status = 'pending' ORDER BY c.id`
  ).all() as (Row & { who: string })[]).flatMap((r) => { const brand = brandById(r.brand_id); return brand ? [{ ...read(r)!, who: r.who, brand }] : []; });

/** Changes to this brand wait for a check, unless it isn't public yet (it will be checked whole) or an admin makes them. */
export const mustWait = (user: User, b: Pick<Brand, "status">) => b.status !== "draft" && user.role !== "admin";

const empty = (p: Proposal) => !p.name && !p.website && !p.phone && !p.whatsapp && !p.logo && !p.links?.length && !Object.keys(p.socials ?? {}).length;
const dropLogo = (l: Logo | undefined) => { if (l) fs.rmSync(path.join(UPLOAD_DIR, path.basename(l.file)), { force: true }); };

/** Writes what is waiting for this brand: one entry per brand, replaced as the owner keeps editing. */
function store(brandId: number, userId: number, data: Proposal) {
  const d = db();
  const old = waitingChange(brandId);
  if (old?.data.logo && old.data.logo.file !== data.logo?.file) dropLogo(old.data.logo);
  if (empty(data)) { if (old) d.prepare("DELETE FROM brand_changes WHERE id = ?").run(old.id); return; }
  const json = JSON.stringify(data);
  if (!old) d.prepare("INSERT INTO brand_changes (brand_id, user_id, data) VALUES (?,?,?)").run(brandId, userId, json);
  else if (JSON.stringify(old.data) !== json) d.prepare("UPDATE brand_changes SET data = ?, user_id = ?, version = version + 1 WHERE id = ?").run(json, userId, old.id);
}

const saveOk = (brandId: number, keys: string[]) => db().prepare("UPDATE brands SET ok_links = ? WHERE id = ?").run(JSON.stringify([...new Set(keys.filter(Boolean))]), brandId);

/** Notes the links visitors see right now, so they stay when the page or the website changes. */
function settle(b: Brand, more: string[] = []) {
  // A page that isn't public will be checked whole before it is.
  if (b.status === "draft") { db().prepare("UPDATE brands SET ok_links = NULL WHERE id = ?").run(b.id); return; }
  const pass = linkCheck(b);
  saveOk(b.id, [...checkedLinks(b), ...[...pageLinks(designOf(b), blocksOf(b.id)).filter(pass), ...more].map(linkKey)]);
}

type Profile = { name: string; website: string; phone: string; socials: string };
const plain = (s: string) => s.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();

/**
 * Called when a profile is saved. Returns the name and links to store now; the new ones that need a check are put
 * aside. A new logo goes aside too, except the first one on a page that had none.
 */
export function holdProfile(user: User, b: Brand, next: Profile, logo: Logo | null): { now: Profile; logo: Logo | null; waiting: boolean } {
  const old = waitingChange(b.id);
  if (!mustWait(user, b)) {
    settle(b);
    if (!old) return { now: next, logo, waiting: false };
    // The form already carried the waiting name and links, so they are saved with it.
    if (b.status !== "draft") {
      store(b.id, user.id, { logo: logo ? undefined : old.data.logo, links: old.data.links, whatsapp: old.data.whatsapp });
      return { now: next, logo, waiting: false };
    }
    // Not public any more: nothing has to wait, and a waiting logo and WhatsApp number join what is saved.
    if (old.data.whatsapp) db().prepare("UPDATE brands SET whatsapp = ? WHERE id = ?").run(old.data.whatsapp, b.id);
    if (logo) dropLogo(old.data.logo);
    db().prepare("DELETE FROM brand_changes WHERE id = ?").run(old.id);
    return { now: next, logo: logo ?? old.data.logo ?? null, waiting: false };
  }
  settle(b);
  const pass = linkCheck(brandById(b.id)!);
  const now: Profile = { ...next };
  const data: Proposal = { logo: old?.data.logo, links: old?.data.links, whatsapp: old?.data.whatsapp };
  if (plain(next.name) !== plain(b.name)) { data.name = next.name; now.name = b.name; }
  if (next.website && !pass(next.website)) { data.website = next.website; now.website = b.website; }
  if (next.phone && !pass(telLink(next.phone))) { data.phone = next.phone; now.phone = b.phone; }
  const was = socialsOf(b), want = JSON.parse(next.socials) as Record<string, string>;
  const held: Record<string, string> = {};
  for (const [k, url] of Object.entries(want)) if (!pass(url)) {
    held[k] = url;
    if (was[k]) want[k] = was[k]; else delete want[k];
  }
  if (Object.keys(held).length) data.socials = held;
  now.socials = JSON.stringify(want);
  const wait = !!logo && !!b.logo_file;
  if (wait) data.logo = logo!;
  store(b.id, user.id, data);
  return { now, logo: wait ? null : logo, waiting: !empty(data) };
}

/** Saves a brand's profile and its new logo, if any. Returns whether anything waits for a check. */
export function saveProfile(user: User, id: number, b: Omit<ReturnType<typeof sanitizeBrand>, "items" | "main_lang"> & { main_lang: string }, uploaded: Logo | null): boolean {
  const d = db();
  return d.transaction(() => {
    // On a public page a new name, logo, link or phone number waits for an admin; `now` is what is saved at once.
    const { now, logo, waiting } = holdProfile(user, brandById(id)!, { name: b.name, website: b.website, phone: b.phone, socials: b.socials }, uploaded);
    d.prepare(
      `UPDATE brands SET name=?, tagline=?, description=?, category=?, country=?, city=?, website=?, email=?, phone=?, address=?, socials=?, main_lang=?, i18n=?, profile_rev=profile_rev+1, updated_at=datetime('now') WHERE id=?`
    ).run(now.name, b.tagline, b.description, b.category, b.country, b.city, now.website, b.email, now.phone, b.address, now.socials, b.main_lang, b.i18n, id);
    if (logo) d.prepare("UPDATE brands SET logo_file = ?, color = ?, logo_version = logo_version + 1 WHERE id = ?").run(logo.file, logo.color, id);
    audit(user.id, "update", "brand", id, { logoChanged: !!uploaded, waiting });
    return waiting;
  })();
}

/**
 * Runs a save of the page and puts aside its new links and numbers. `whatsapp` says that the save includes the
 * WhatsApp number. Returns whether anything new waits for a check.
 */
export function holdLinks(user: User, b: Brand, whatsapp: boolean, save: () => void): boolean {
  return db().transaction(() => {
    settle(brandById(b.id)!);
    const before = brandById(b.id)!;
    save();
    let after = brandById(b.id)!;
    const links = pageLinks(designOf(after), blocksOf(b.id));
    const old = waitingChange(b.id);
    if (!mustWait(user, after)) {
      if (after.status !== "draft") saveOk(b.id, [...checkedLinks(after), ...links.map(linkKey)]);
      if (old) store(b.id, user.id, { ...old.data, links: undefined, ...(whatsapp ? { whatsapp: undefined } : {}) });
      return false;
    }
    let number = whatsapp ? undefined : old?.data.whatsapp;
    if (whatsapp && after.whatsapp && !linkCheck(before)(telLink(after.whatsapp))) {
      number = after.whatsapp;
      db().prepare("UPDATE brands SET whatsapp = ? WHERE id = ?").run(before.whatsapp ?? "", b.id);
      after = brandById(b.id)!;
    }
    const fresh = links.filter((l) => !linkCheck(after)(l));
    store(b.id, user.id, { ...old?.data, links: fresh.length ? fresh : undefined, whatsapp: number });
    return fresh.length > 0 || !!number;
  })();
}

/** The brand as it would be with the waiting name, logo and links, for the owner's form and the reviewer's checks. */
export function withChange(b: Brand, c: Change | undefined): Brand {
  if (!c) return b;
  const p = c.data;
  return {
    ...b, name: p.name ?? b.name, website: p.website ?? b.website, phone: p.phone ?? b.phone, whatsapp: p.whatsapp ?? b.whatsapp, socials: JSON.stringify({ ...socialsOf(b), ...p.socials }),
    logo_file: p.logo?.file ?? b.logo_file, color: p.logo?.color ?? b.color,
  };
}

/** Takes the links that never passed out of the page, so it holds only what visitors see. */
function removeLinks(b: Brand) {
  const d = db();
  const page = onlyLinks(designOf(b), blocksOf(b.id), linkCheck({ ...b, status: "live" }));
  if (b.page_design && b.page_design !== "{}") d.prepare("UPDATE brands SET page_design = ? WHERE id = ?").run(JSON.stringify(page.design), b.id);
  const set = d.prepare("UPDATE brand_sections SET data = ? WHERE id = ? AND brand_id = ?");
  for (const x of page.blocks) if (/^s\d+$/.test(x.id)) set.run(JSON.stringify(x.data), Number(x.id.slice(1)), b.id);
}

/** An admin's answer. `version` is the one they looked at: if the owner changed it since, they must look again. */
export function decideChange(adminId: number, id: number, version: number, decision: "approved" | "rejected", notes: string) {
  const d = db();
  return d.transaction(() => {
    const c = read(d.prepare("SELECT * FROM brand_changes WHERE id = ? AND status = 'pending'").get(id) as Row | undefined);
    if (!c) throw new HttpError(409, "This request was already decided.");
    if (c.version !== version) throw new HttpError(409, "The owner changed this since you opened it. Refresh the page and look again.");
    const b = brandById(c.brand_id)!;
    if (decision === "approved") {
      const next = withChange(b, c);
      settle(b, c.data.links);
      d.prepare("UPDATE brands SET name = ?, website = ?, phone = ?, whatsapp = ?, socials = ?, updated_at = datetime('now') WHERE id = ?").run(next.name, next.website, next.phone, next.whatsapp ?? "", next.socials, b.id);
      if (c.data.logo) d.prepare("UPDATE brands SET logo_file = ?, color = ?, logo_version = logo_version + 1 WHERE id = ?").run(next.logo_file, next.color, b.id);
    } else {
      dropLogo(c.data.logo);
      if (c.data.links?.length) removeLinks(b);
    }
    d.prepare("UPDATE brand_changes SET status = ?, notes = ?, reviewer_id = ?, decided_at = datetime('now') WHERE id = ?").run(decision, notes, adminId, id);
    audit(adminId, `change_${decision}`, "brand", b.id, { change: id, notes, ...c.data, old: { name: b.name, website: b.website, phone: b.phone, whatsapp: b.whatsapp, socials: socialsOf(b) } });
    return { ...c, brand: b };
  })();
}

/** The owner takes back what is waiting; the page stays as visitors see it. */
export function withdrawChange(user: User, b: Brand) {
  const d = db();
  d.transaction(() => {
    const c = waitingChange(b.id);
    if (!c) throw new HttpError(409, "This request was already decided.");
    dropLogo(c.data.logo);
    if (c.data.links?.length) removeLinks(b);
    d.prepare("UPDATE brand_changes SET status = 'withdrawn', decided_at = datetime('now') WHERE id = ?").run(c.id);
    audit(user.id, "change_withdrawn", "brand", b.id, { change: c.id });
  })();
}

/** Forgets a brand's changes: its page goes back to a starter page, or its owner deleted their account. */
export function dropChanges(brandId: number) {
  dropLogo(waitingChange(brandId)?.data.logo);
  db().prepare("DELETE FROM brand_changes WHERE brand_id = ?").run(brandId);
  db().prepare("UPDATE brands SET ok_links = NULL WHERE id = ?").run(brandId);
}
