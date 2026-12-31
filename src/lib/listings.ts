import crypto from "node:crypto";
import fs from "node:fs";
import { dropFollowers } from "./followers";
import { dropAddress } from "./domains";
import { db, audit } from "./db";
import { HttpError, type User } from "./auth";
import { brandById, httpsOrEmpty, isUnclaimed, uniqueSlug, type Brand } from "./brands";
import { CATEGORIES } from "./config";
import { MARKETS } from "./markets";
import { citySlug, placeSlug } from "./places";
import { validLatLng } from "./geo";
import { bannedWords } from "./screening";
import { documentPath, readDocument, storeDocument } from "./verification";
import { photosOf, removeFile } from "./pages";
import { dropChanges } from "./changes";
import { dropSetups, paidSetupOpen } from "./setups";
import { getDict } from "@/i18n/dict";
import { ALL_LOCALES, LOCALES, type Locale } from "@/i18n/config";

/**
 * Free starter pages. An admin uploads a list of local businesses and each gets a simple page,
 * clearly marked as unclaimed. The real owner proves the business is theirs, by a code sent to the
 * address on the page or by an admin's check, and takes the page over; or has it removed, after
 * which later uploads skip that business.
 */

/** Unclaimed pages belong to this account, which nobody can sign in to. */
export const LISTINGS_EMAIL = "starter-pages@system.invalid";
function holderId() {
  const d = db();
  d.prepare("INSERT OR IGNORE INTO users (email, name, password_hash, status, digest) VALUES (?, 'Starter pages', 'none', 'suspended', 'off')").run(LISTINGS_EMAIL);
  return (d.prepare("SELECT id FROM users WHERE email = ?").get(LISTINGS_EMAIL) as { id: number }).id;
}

/** New rows don't move the wall's version by themselves, and the counts and city lists are cached by it. */
const refreshCounts = () => db().prepare("UPDATE counters SET value = value + 1 WHERE key = 'wall'").run();

// ---------- Telling businesses apart ----------

const phoneKey = (phone: string) => {
  let n = phone.replace(/\D/g, "");
  if (n.length === 9) n = `998${n}`;
  return n.length >= 9 ? `phone:${n}` : "";
};
const siteKey = (url: string) => {
  try { const u = new URL(url); return `site:${(u.hostname.replace(/^www\./, "") + u.pathname.replace(/\/+$/, "")).toLowerCase()}`; } catch { return ""; }
};
type Ident = { name: string; city: string; phone: string; website: string };
/** What makes two rows the same business: the name in the same city, the phone number, or the website. */
export function identKeys(b: Ident) {
  const name = placeSlug(b.name);
  return [name && b.city ? `name:${name}|${citySlug(b.city)}` : "", phoneKey(b.phone), siteKey(b.website)].filter(Boolean);
}
const hashKey = (k: string) => crypto.createHash("sha256").update(k).digest("hex");

/** An unclaimed page for the same business as this brand, if there is one. */
export function listingTwin(b: Ident) {
  const mine = new Set(identKeys(b));
  const rows = db().prepare("SELECT id, slug, name, city, phone, website FROM brands WHERE listing = 1").all() as (Ident & { id: number; slug: string })[];
  return rows.find((r) => identKeys(r).some((k) => mine.has(k)));
}

// ---------- Reading a list ----------

const FIELDS = ["name", "category", "city", "country", "address", "phone", "website", "email", "hours", "telegram", "instagram", "lat", "lng",
  "description", "description_uz", "description_ru", "description_en"] as const;
type Field = (typeof FIELDS)[number];
const norm = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

// Column names people use, in any of the site's languages.
const ALIASES: Record<Field, string[]> = {
  name: ["name", "business name", "business", "company", "nomi", "nom", "biznes nomi", "korxona", "название", "наименование", "компания", "имя"],
  category: ["category", "type", "business type", "toifa", "turi", "biznes turi", "soha", "категория", "тип", "тип бизнеса", "вид", "сфера"],
  city: ["city", "town", "shahar", "город"],
  country: ["country", "mamlakat", "страна"],
  address: ["address", "street", "manzil", "адрес"],
  phone: ["phone", "phone number", "telephone", "telefon", "telefon raqami", "телефон", "тел", "номер телефона"],
  website: ["website", "site", "web", "url", "sayt", "veb-sayt", "сайт", "веб-сайт"],
  email: ["email", "e-mail", "mail", "elektron pochta", "pochta", "почта", "эл. почта", "электронная почта"],
  hours: ["hours", "opening hours", "working hours", "ish vaqti", "часы работы", "режим работы", "время работы", "график работы"],
  telegram: ["telegram", "телеграм"],
  instagram: ["instagram", "инстаграм"],
  lat: ["lat", "latitude", "kenglik", "широта"],
  lng: ["lng", "lon", "long", "longitude", "uzunlik", "долгота"],
  description: ["description", "about", "tavsif", "biznes haqida", "описание", "о компании"],
  description_uz: ["description uz", "tavsif uz", "описание uz", "описание узб"],
  description_ru: ["description ru", "tavsif ru", "описание ru", "описание рус"],
  description_en: ["description en", "tavsif en", "описание en", "описание англ"],
};
const COLUMN = new Map(FIELDS.flatMap((f) => ALIASES[f].map((a) => [norm(a), f] as const)));

// Everyday words for a business, so a list doesn't have to use our category names.
const KINDS: Record<string, string> = {
  "food-drink": "cafe kafe restaurant restoran coffee bakery novvoyxona oshxona choyxona canteen fastfood кафе ресторан кофейня пекарня столовая чайхана еда фастфуд",
  health: "pharmacy dorixona clinic klinika hospital dentist stomatologiya beauty salon sartaroshxona barbershop fitness sport аптека клиника стоматология салонкрасоты парикмахерская барбершоп фитнес медицина красота gozalliksaloni",
  education: "school maktab courses kurs kurslar oquvmarkazi kindergarten bogcha university школа курсы учебныйцентр детскийсад университет обучение",
  auto: "autoservice avtoservis carwash avtomoyka autoparts ehtiyotqismlar автосервис автомойка автозапчасти шиномонтаж",
  travel: "hotel mehmonxona hostel travelagency turagentlik turfirma гостиница отель хостел турагентство турфирма",
  retail: "shop store dokon supermarket market bozor магазин супермаркет маркет рынок",
  home: "furniture mebel construction qurilish repair tamirlash hardware мебель строительство стройматериалы ремонт",
  fashion: "clothes kiyim shoes poyabzal jewelry zargarlik одежда обувь ювелирный ателье atelye",
  technology: "it computers kompyuter electronics elektronika software электроника компьютеры программы",
  finance: "bank insurance sugurta accounting buxgalteriya банк страхование бухгалтерия",
  services: "law yurist notary notarius cleaning tozalash delivery yetkazibberish logistics logistika юрист нотариус клининг доставка логистика услуги",
  media: "advertising reklama printing bosmaxona photo foto studio cinema kino реклама типография фото студия кино",
};
let categoryWords: Map<string, string> | undefined;
export function findCategory(v: string): string {
  if (!categoryWords) {
    categoryWords = new Map();
    for (const [slug, words] of Object.entries(KINDS)) for (const w of words.split(" ")) categoryWords.set(norm(w), slug);
    for (const { slug } of CATEGORIES) {
      categoryWords.set(norm(slug), slug);
      for (const l of ALL_LOCALES) categoryWords.set(norm((getDict(l).categories as Record<string, string>)[slug]), slug);
    }
  }
  return categoryWords.get(norm(v)) ?? "";
}

/** Text of an uploaded file: Excel saves CSV as UTF-8, UTF-16 or, on Russian Windows, windows-1251. */
function decode(buf: Buffer) {
  if (buf[0] === 0xff && buf[1] === 0xfe) return new TextDecoder("utf-16le").decode(buf);
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); } catch { return new TextDecoder("windows-1251").decode(buf); }
}

/** CSV or cells pasted from a spreadsheet: tabs, semicolons or commas, with quoted cells. */
export function parseTable(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, "").replace(/^sep=.\r?\n/i, "");
  const first = s.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const sep = ["\t", ";", ","].map((c) => [c, first.split(c).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && cell === "") quoted = true;
    else if (c === sep) { row.push(cell); cell = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell); rows.push(row); row = []; cell = "";
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

export const MAX_ROWS = 5000;
const MAX_FILE = 5 * 1024 * 1024;

/** The rows of an uploaded .xlsx or CSV file. */
export async function readList(file: File): Promise<string[][]> {
  if (file.size > MAX_FILE) throw new HttpError(400, "The list must be 5 MB or smaller.");
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.subarray(0, 2).toString("latin1") !== "PK") {
    // The old .xls format, PDFs and pictures are not text.
    if (buf.subarray(0, 4).equals(Buffer.from([0xd0, 0xcf, 0x11, 0xe0])) || (buf.includes(0) && buf[0] !== 0xff)) throw new HttpError(400, "Save the list as .xlsx or .csv and try again.");
    return parseTable(decode(buf));
  }
  try {
    const { readSheet } = await import("read-excel-file/node");
    const rows = (await readSheet(buf)) as unknown[][];
    return rows.map((r) => r.map((c) => (c == null ? "" : String(c))));
  } catch {
    throw new HttpError(400, "Save the list as .xlsx or .csv and try again.");
  }
}

export type Defaults = { category?: string; city?: string; country?: string; lang?: string };
/** Why a row is skipped (the first group) or what was left out of it (the second). */
export type Issue = "noName" | "noCategory" | "noCity" | "banned" | "twice" | "exists" | "removed" | "badEmail" | "badWebsite" | "badPoint";
const SKIP = new Set<Issue>(["noName", "noCategory", "noCity", "banned", "twice", "exists", "removed"]);
export type Row = {
  line: number; add: boolean; issues: { kind: Issue; detail: string }[];
  name: string; category: string; city: string; country: string; address: string; phone: string; website: string; email: string; hours: string;
  socials: Record<string, string>; lat: number | null; lng: number | null; main_lang: Locale; description: string; i18n: Record<string, { description: string }>;
};

/** One number, written the usual way: lists often hold several in a cell, or lose the plus sign in Excel. */
function cleanPhone(v: string) {
  const one = v.split(/[,;/\n]/)[0].trim().slice(0, 40);
  const n = one.replace(/\D/g, "");
  const uz = n.length === 9 && !one.startsWith("+") ? `998${n}` : n;
  return /^998\d{9}$/.test(uz) ? `+998 ${uz.slice(3, 5)} ${uz.slice(5, 8)} ${uz.slice(8, 10)} ${uz.slice(10)}` : one;
}
const social = (v: string, host: string) => {
  const s = v.trim();
  if (!s) return "";
  if (/^@?[\w.]{3,40}$/.test(s) && !s.includes(".com")) return `https://${host}/${s.replace(/^@/, "")}`;
  const u = httpsOrEmpty(s);
  return u && new URL(u).hostname.replace(/^www\./, "").endsWith(host) ? u : "";
};
const oneLine = (s: string, max: number) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);
const manyLines = (s: string, max: number) => s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ").trim().slice(0, max);
/** Countries are kept by their English name, as the brand form does. */
const EN_NAMES: Record<string, string> = { UZ: "Uzbekistan", KZ: "Kazakhstan", KG: "Kyrgyzstan", TR: "Turkey" };
const countryOf = (v: string) => {
  const s = v.trim();
  const m = Object.values(MARKETS).find((x) => x.names.includes(s.toLowerCase()));
  return m ? EN_NAMES[m.id] ?? s : s.slice(0, 60);
};

/** Checks every row without saving anything. */
export function checkList(table: string[][], def: Defaults): Row[] {
  const start = table.findIndex((r) => r.some((c) => c.trim()));
  const head = start < 0 ? [] : table[start].map((c) => COLUMN.get(norm(c)));
  if (!head.includes("name")) throw new HttpError(400, "The first row must hold the column names, and one of them must be Name.");
  const body = table.slice(start + 1).map((cells, i) => ({ cells, line: start + i + 2 })).filter((r) => r.cells.some((c) => c.trim()));
  if (!body.length) throw new HttpError(400, "The list has no businesses in it.");
  if (body.length > MAX_ROWS) throw new HttpError(400, "A list can hold up to 5,000 businesses. Split it into smaller files.");

  const known = new Set<string>();
  for (const b of db().prepare("SELECT name, city, phone, website FROM brands").all() as Ident[]) for (const k of identKeys(b)) known.add(k);
  const blocked = new Set((db().prepare("SELECT key FROM listing_blocks").all() as { key: string }[]).map((r) => r.key));
  const seen = new Set<string>();
  const defCategory = CATEGORIES.some((c) => c.slug === def.category) ? def.category! : "";
  const fallbackLang = LOCALES.find((l) => l === def.lang) ?? "uz";

  return body.map(({ cells, line }) => {
    const v = Object.fromEntries(FIELDS.map((f) => [f, ""])) as Record<Field, string>;
    head.forEach((f, i) => { if (f && !v[f]) v[f] = cells[i] ?? ""; });
    const issues: Row["issues"] = [];
    const flag = (kind: Issue, detail = "") => issues.push({ kind, detail });

    const name = oneLine(v.name, 80);
    if (name.length < 2) flag("noName");
    const category = findCategory(v.category) || defCategory;
    if (!category) flag("noCategory", oneLine(v.category, 60));
    const city = oneLine(v.city, 60) || oneLine(def.city ?? "", 60);
    if (!city) flag("noCity");
    const email = oneLine(v.email, 120).toLowerCase();
    const emailOk = !email || /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(email);
    if (!emailOk) flag("badEmail", email);
    const rawSite = oneLine(v.website, 300);
    const site = httpsOrEmpty(rawSite);
    const website = site && new URL(site).hostname.includes(".") ? site : "";
    if (rawSite && !website) flag("badWebsite", rawSite);
    const hasPoint = v.lat.trim() !== "" || v.lng.trim() !== "";
    const point = hasPoint ? validLatLng(v.lat.trim().replace(",", "."), v.lng.trim().replace(",", ".")) : null;
    if (hasPoint && !point) flag("badPoint", `${v.lat} ${v.lng}`.trim());

    // Texts by language; the first one there is becomes the page's main language.
    const texts: Partial<Record<Locale, string>> = {};
    for (const l of ["uz", "ru", "en"] as const) { const s = manyLines(v[`description_${l}`], 3000); if (s) texts[l] = s; }
    const plain = manyLines(v.description, 3000);
    if (plain && !texts[fallbackLang]) texts[fallbackLang] = plain;
    const main = texts[fallbackLang] ? fallbackLang : LOCALES.find((l) => texts[l]) ?? fallbackLang;
    const i18n = Object.fromEntries(Object.entries(texts).filter(([l]) => l !== main).map(([l, description]) => [l, { description: description! }]));

    const bad = bannedWords([name, website, ...Object.values(texts)].join(" "));
    if (bad.length) flag("banned", bad.join(", "));

    const row = {
      line, name, category, city, country: countryOf(v.country || def.country || "Uzbekistan"), address: oneLine(v.address, 200), phone: cleanPhone(v.phone), website,
      email: emailOk ? email : "", hours: manyLines(v.hours, 400), lat: point?.lat ?? null, lng: point?.lng ?? null, main_lang: main, description: texts[main] ?? "", i18n,
      socials: Object.fromEntries(Object.entries({ telegram: social(v.telegram, "t.me"), instagram: social(v.instagram, "instagram.com") }).filter(([, u]) => u)),
    };
    if (name.length >= 2) {
      const keys = identKeys(row);
      if (keys.some((k) => blocked.has(hashKey(k)))) flag("removed");
      else if (keys.some((k) => known.has(k))) flag("exists");
      else if (keys.some((k) => seen.has(k))) flag("twice");
      if (!issues.some((i) => SKIP.has(i.kind))) keys.forEach((k) => seen.add(k));
    }
    return { ...row, issues, add: !issues.some((i) => SKIP.has(i.kind)) };
  });
}

const COLORS = ["#1d4ed8", "#0f766e", "#b45309", "#7c3aed", "#be123c", "#15803d", "#0369a1", "#a21caf", "#475569", "#c2410c"];

/** Makes a page for every row that passed. All or nothing. */
export function addListings(adminId: number, rows: Row[], source: string) {
  const good = rows.filter((r) => r.add);
  if (!good.length) throw new HttpError(400, "There is nothing to add from this list.");
  const d = db();
  return d.transaction(() => {
    const holder = holderId();
    const batch = Number(d.prepare("INSERT INTO listing_batches (admin_id, source, added) VALUES (?,?,?)").run(adminId, oneLine(source, 200), good.length).lastInsertRowid);
    const ins = d.prepare(
      `INSERT INTO brands (user_id, slug, name, description, category, country, city, website, email, phone, address, hours, socials, color, lat, lng, main_lang, i18n, status, listing, listing_batch)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'live',1,?)`
    );
    for (const r of good) {
      const color = COLORS[crypto.createHash("md5").update(r.name).digest()[0] % COLORS.length];
      ins.run(holder, uniqueSlug(r.name), r.name, r.description, r.category, r.country, r.city, r.website, r.email, r.phone, r.address, r.hours,
        JSON.stringify(r.socials), color, r.lat, r.lng, r.main_lang, JSON.stringify(r.i18n), batch);
    }
    audit(adminId, "listings_add", "listing_batch", batch, { added: good.length });
    refreshCounts();
    return { batch, added: good.length };
  })();
}

// ---------- Codes by email ----------

const CODE_MINUTES = 20;
const codeHash = (brandId: number, code: string) => hashKey(`${brandId}:${code}`);
/** "info@lola.uz" → "i•••@lola.uz": enough for the owner to recognise it, not enough to copy. */
export const maskEmail = (e: string) => e.replace(/^(.)[^@]*/, "$1•••");

export function newCode(brandId: number, purpose: "claim" | "remove", userId = 0) {
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  db().prepare(
    `INSERT INTO listing_codes (brand_id, purpose, user_id, code_hash, expires_at) VALUES (?,?,?,?,?)
     ON CONFLICT(brand_id, purpose, user_id) DO UPDATE SET code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0`
  ).run(brandId, purpose, userId, codeHash(brandId, code), new Date(Date.now() + CODE_MINUTES * 60_000).toISOString());
  return code;
}

/** Uses up a code. Five wrong tries and it stops working. */
export function useCode(brandId: number, purpose: "claim" | "remove", userId: number, code: string) {
  const d = db();
  const row = d.prepare("SELECT code_hash, attempts, expires_at FROM listing_codes WHERE brand_id = ? AND purpose = ? AND user_id = ?").get(brandId, purpose, userId) as
    { code_hash: string; attempts: number; expires_at: string } | undefined;
  if (!row || row.expires_at < new Date().toISOString() || row.attempts >= 5) throw new HttpError(400, "This code has expired. Ask for a new one.");
  if (row.code_hash !== codeHash(brandId, code.replace(/\D/g, ""))) {
    d.prepare("UPDATE listing_codes SET attempts = attempts + 1 WHERE brand_id = ? AND purpose = ? AND user_id = ?").run(brandId, purpose, userId);
    throw new HttpError(400, "That code is not right.");
  }
  d.prepare("DELETE FROM listing_codes WHERE brand_id = ? AND purpose = ? AND user_id = ?").run(brandId, purpose, userId);
}

// ---------- Claiming ----------

export type Claim = {
  id: number; brand_id: number; user_id: number; method: "email" | "review"; name: string; role: string; phone: string; note: string;
  file: string | null; file_type: string | null; status: "pending" | "approved" | "rejected" | "undone"; reason: string; snapshot: string; created_at: string; decided_at: string | null;
};
export const myClaim = (brandId: number, userId: number) =>
  db().prepare("SELECT * FROM brand_claims WHERE brand_id = ? AND user_id = ? ORDER BY id DESC LIMIT 1").get(brandId, userId) as Claim | undefined;

export function unclaimed(id: number): Brand {
  const b = brandById(id);
  if (!b || b.status !== "live") throw new HttpError(404, "Brand not found.");
  if (!isUnclaimed(b)) throw new HttpError(409, "This page already has an owner. If that isn't right, report it from the page.");
  return b;
}

const KEPT = ["name", "tagline", "description", "category", "country", "city", "website", "email", "phone", "address", "hours", "socials", "color", "main_lang", "i18n", "lat", "lng"] as const;

const dropDocument = (c: { file: string | null }) => { if (c.file) fs.rmSync(documentPath({ file: c.file }), { force: true }); };

/** Hands an unclaimed page to its owner. The page as it was is kept with the claim, in case it has to be undone. */
function handOver(brandId: number, claimId: number, userId: number, reviewer: number | null) {
  const d = db();
  const b = unclaimed(brandId);
  const snapshot = JSON.stringify(Object.fromEntries(KEPT.map((k) => [k, (b as unknown as Record<string, unknown>)[k]])));
  d.prepare("UPDATE brand_claims SET status = 'approved', snapshot = ?, reviewer_id = ?, decided_at = datetime('now') WHERE id = ?").run(snapshot, reviewer, claimId);
  d.prepare("UPDATE brands SET user_id = ?, listing = 2, claimed_at = datetime('now'), rights_confirmed = 1, updated_at = datetime('now') WHERE id = ?").run(userId, brandId);
  d.prepare("DELETE FROM listing_codes WHERE brand_id = ?").run(brandId);
  // Someone else waiting for the same page gets an answer too.
  const others = d.prepare("SELECT * FROM brand_claims WHERE brand_id = ? AND status = 'pending'").all(brandId) as Claim[];
  d.prepare("UPDATE brand_claims SET status = 'rejected', reviewer_id = ?, decided_at = datetime('now'), file = NULL WHERE brand_id = ? AND status = 'pending'").run(reviewer, brandId);
  others.forEach(dropDocument);
  audit(reviewer ?? userId, "claim_approved", "brand", brandId, { claim: claimId, user: userId });
  refreshCounts();
  return { brand: b, others };
}

/** The code sent to the page's own address was right: the page is theirs at once. */
export function claimByCode(user: User, brandId: number, code: string) {
  unclaimed(brandId);
  // Outside the transaction, so a wrong try is counted even though it throws.
  useCode(brandId, "claim", user.id, code);
  return db().transaction(() => {
    const id = Number(db().prepare("INSERT INTO brand_claims (brand_id, user_id, method) VALUES (?,?,'email')").run(brandId, user.id).lastInsertRowid);
    return handOver(brandId, id, user.id, null);
  })();
}

/** Asks an admin to check: who they are, a phone number to call, and a document if they have one. */
export async function requestClaim(user: User, brandId: number, form: FormData) {
  const b = unclaimed(brandId);
  const s = (k: string, max: number) => oneLine(String(form.get(k) ?? ""), max);
  const name = s("name", 80), role = s("role", 80), phone = s("phone", 40), note = manyLines(String(form.get("note") ?? ""), 1000);
  if (name.length < 2 || phone.replace(/\D/g, "").length < 7) throw new HttpError(400, "Please enter your name and a phone number.");
  const file = form.get("document");
  const doc = file instanceof File && file.size ? await readDocument(file) : null;
  if (myClaim(b.id, user.id)?.status === "pending") throw new HttpError(409, "A request is already waiting for review.");
  const stored = doc ? storeDocument(b.id, doc) : null;
  const id = Number(db().prepare("INSERT INTO brand_claims (brand_id, user_id, method, name, role, phone, note, file, file_type) VALUES (?,?,'review',?,?,?,?,?,?)")
    .run(b.id, user.id, name, role, phone, note, stored, doc?.type ?? null).lastInsertRowid);
  audit(user.id, "claim_request", "brand", b.id, { claim: id });
  return id;
}

export function decideClaim(adminId: number, id: number, decision: "approved" | "rejected", reason: string) {
  const d = db();
  return d.transaction(() => {
    const c = d.prepare("SELECT * FROM brand_claims WHERE id = ?").get(id) as Claim | undefined;
    if (!c || c.status !== "pending") throw new HttpError(409, "This request was already decided.");
    if (decision === "approved") return { claim: c, ...handOver(c.brand_id, id, c.user_id, adminId) };
    d.prepare("UPDATE brand_claims SET status = 'rejected', reason = ?, reviewer_id = ?, decided_at = datetime('now'), file = NULL WHERE id = ?").run(reason, adminId, id);
    dropDocument(c);
    audit(adminId, "claim_rejected", "brand", c.brand_id, { claim: id, reason });
    return { claim: c, brand: brandById(c.brand_id)!, others: [] as Claim[] };
  })();
}

/** Takes a page back from someone who wasn't the owner: everything they added goes, and the page is as it was before. */
export function undoClaim(adminId: number, brandId: number) {
  const d = db();
  const files: (string | null | undefined)[] = [];
  d.transaction(() => {
    const b = brandById(brandId);
    const c = d.prepare("SELECT * FROM brand_claims WHERE brand_id = ? AND status = 'approved' ORDER BY id DESC LIMIT 1").get(brandId) as Claim | undefined;
    if (!b || b.listing !== 2 || !c) throw new HttpError(404, "Not available.");
    const busy = d.prepare("SELECT 1 FROM placements WHERE brand_id = ? AND status IN ('reserved','in_review','live')").get(brandId);
    if (busy) throw new HttpError(409, "This brand has a place on the wall. Refund it first, then undo the claim.");
    if (paidSetupOpen(brandId)) throw new HttpError(409, "This page has a paid set-up that isn't finished. Refund it first, then undo the claim.");
    files.push(b.cover_file, ...photosOf(brandId).map((p) => p.file),
      ...(d.prepare("SELECT photo FROM products_services WHERE brand_id = ? AND photo IS NOT NULL").all(brandId) as { photo: string }[]).map((p) => p.photo));
    const old = JSON.parse(c.snapshot) as Record<string, unknown>;
    d.prepare(
      `UPDATE brands SET ${KEPT.map((k) => `${k} = @${k}`).join(", ")}, user_id = @holder, listing = 1, claimed_at = NULL, rights_confirmed = 0, verified = 0, featured = 0, featured_until = NULL,
         plus_until = NULL, pro_until = NULL, page_design = '{}', booking = '{}', assistant = '{}', whatsapp = '', cover_file = NULL, logo_file = NULL, logo_version = logo_version + 1, status = 'live', updated_at = datetime('now') WHERE id = @id`
    ).run({ ...old, holder: holderId(), id: brandId });
    for (const t of ["brand_photos", "brand_sections", "page_campaigns", "products_services", "brand_offers", "coupon_tills", "bookings", "booking_services", "assistant_chats", "assistant_usage", "brand_members", "brand_invites", "leads", "enquiries", "reviews"])
      d.prepare(`DELETE FROM ${t} WHERE brand_id = ?`).run(brandId);
    d.prepare("UPDATE brand_verifications SET status = 'rejected', reviewer_id = ?, decided_at = datetime('now') WHERE brand_id = ? AND status = 'pending'").run(adminId, brandId);
    dropFollowers(brandId);
    dropChanges(brandId);
    dropAddress(brandId);
    dropSetups(brandId);
    d.prepare("UPDATE brand_claims SET status = 'undone' WHERE id = ?").run(c.id);
    audit(adminId, "claim_undone", "brand", brandId, { claim: c.id, user: c.user_id });
    refreshCounts();
  })();
  files.forEach(removeFile);
}

// ---------- Removing ----------

/**
 * Takes an unclaimed page down. `block` remembers the business (as hashes only) so that later uploads
 * leave it out; without it, an admin is only fixing a mistake in a list.
 */
export function removeListing(id: number, actor: number | null, block: boolean) {
  const d = db();
  d.transaction(() => {
    const b = brandById(id);
    if (!b || !isUnclaimed(b)) throw new HttpError(404, "Brand not found.");
    if (block) for (const k of identKeys(b)) d.prepare("INSERT OR IGNORE INTO listing_blocks (key) VALUES (?)").run(hashKey(k));
    (d.prepare("SELECT file FROM brand_claims WHERE brand_id = ?").all(id) as { file: string | null }[]).forEach(dropDocument);
    // A page that was claimed, bought space and was taken back still has orders, which accounting needs: empty it instead.
    if (d.prepare("SELECT 1 FROM placements WHERE brand_id = ?").get(id))
      d.prepare("UPDATE brands SET status = 'hidden', listing = 0, tagline = '', description = '', website = '', email = '', phone = '', address = '', hours = '', socials = '{}', i18n = '{}', lat = NULL, lng = NULL WHERE id = ?").run(id);
    else d.prepare("DELETE FROM brands WHERE id = ?").run(id);
    audit(actor, block ? "listing_removed_on_request" : "listing_deleted", "brand", id);
    refreshCounts();
  })();
}

export function askRemoval(brandId: number, contactRaw: unknown, reasonRaw: unknown) {
  const b = unclaimed(brandId);
  const contact = oneLine(String(contactRaw ?? ""), 120);
  if (contact.length < 5) throw new HttpError(400, "Please leave a phone number or email so we can reach you.");
  db().prepare("INSERT INTO listing_removals (brand_id, contact, reason) VALUES (?,?,?)").run(b.id, contact, manyLines(String(reasonRaw ?? ""), 1000));
}

export function decideRemoval(adminId: number, id: number, remove: boolean) {
  const r = db().prepare("SELECT brand_id FROM listing_removals WHERE id = ? AND status = 'pending'").get(id) as { brand_id: number } | undefined;
  if (!r) throw new HttpError(409, "This request was already decided.");
  if (remove) return removeListing(r.brand_id, adminId, true);
  db().prepare("UPDATE listing_removals SET status = 'kept' WHERE id = ?").run(id);
  audit(adminId, "removal_declined", "brand", r.brand_id, { request: id });
}

/** Takes back a whole upload; pages that were claimed since stay with their owners. */
export function deleteBatch(adminId: number, batch: number) {
  const ids = (db().prepare("SELECT id FROM brands WHERE listing_batch = ? AND listing = 1").all(batch) as { id: number }[]).map((r) => r.id);
  db().transaction(() => { for (const id of ids) removeListing(id, adminId, false); })();
  return ids.length;
}

// ---------- For pages ----------

/** Search engines should only see a starter page that tells people something. */
export const worthIndexing = (b: Pick<Brand, "description" | "address" | "phone">) => !!b.description || (!!b.address && !!b.phone);

export const waitingListings = () => (db().prepare(
  `SELECT (SELECT COUNT(*) FROM brand_claims WHERE status = 'pending') + (SELECT COUNT(*) FROM listing_removals r JOIN brands b ON b.id = r.brand_id AND b.listing = 1 WHERE r.status = 'pending') n`
).get() as { n: number }).n;

/** The empty list to fill in, for Excel in the reader's language. */
export function template(lang: Locale) {
  const cols: Field[] = ["name", "category", "city", "address", "phone", "website", "email", "hours", "telegram", "instagram", "description_uz", "description_ru", "description_en"];
  const t = getDict(lang).listings;
  return "\uFEFF" + [cols.map((c) => (t.columns as Record<string, string>)[c]), t.example].map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(";")).join("\r\n") + "\r\n";
}
