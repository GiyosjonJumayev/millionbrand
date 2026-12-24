import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { db, UPLOAD_DIR, audit } from "./db";
import { HttpError } from "./auth";
import { PAGE_LIMITS } from "./config";
import type { Locale } from "@/i18n/config";
import { httpsOrEmpty, type Brand } from "./brands";
import {
  BUTTONS, CATALOG_VIEWS, CORNERS, FILLS, FONTS, HEROES, HEX, LAYOUTS, MAX_BUTTONS, PAGE_TYPES, PHOTO_VIEWS, defaultDesign, effective, isBuiltin, isCustom, publicBlocks, withBuiltins, youtubeId,
  type Block, type BlockItem, type ButtonKind, type Design, type PageButton, type Plan,
} from "./design";
import { linkCheck, onlyLinks } from "./links";
import { tr as machine } from "./translate";

/**
 * A brand's own page: its look and buttons, cover photo, a photo gallery, sections of many kinds, opening hours and
 * WhatsApp. Every brand gets a free page; Page Plus and Page Pro (paid by the month or year) add to it. The rules for
 * page types, sections and plans are in design.ts.
 */

export type Photo = { id: number; file: string; caption: string; w: number; h: number; position: number };
export type Section = { id: number; title: string; body: string; position: number };

type Plans = Pick<Brand, "plus_until" | "pro_until">;
const running = (until: string | null | undefined) => !!until && until > new Date().toISOString().slice(0, 19).replace("T", " ");
/** The page plan a brand has right now. */
export const planOf = (b: Plans): Plan => (running(b.pro_until) ? "pro" : running(b.plus_until) ? "plus" : "free");
/** Any paid page plan. */
export const isPlus = (b: Plans) => planOf(b) !== "free";
export const limitsFor = (b: Plans) => PAGE_LIMITS[planOf(b)];
export const photoUrl = (file: string) => `/api/photo/${file}`;

export const photosOf = (brandId: number) =>
  db().prepare("SELECT id, file, caption, w, h, position FROM brand_photos WHERE brand_id = ? ORDER BY position, id").all(brandId) as Photo[];
export const sectionsOf = (brandId: number) =>
  (db().prepare("SELECT id, kind, title, body, position FROM brand_sections WHERE brand_id = ? ORDER BY position, id").all(brandId) as (Section & { kind: string })[]).filter((s) => isCustom(s.kind));

const object = (s: string | undefined) => { try { const v = JSON.parse(s || "{}"); return v && typeof v === "object" && !Array.isArray(v) ? v : {}; } catch { return {}; } };

/** A brand's saved design. A page nobody has designed yet has the standard look. */
export const designOf = (b: Pick<Brand, "page_design">): Design => ({ ...defaultDesign(), ...object(b.page_design) });

/** Every section of the page in order, the built-in ones included. */
export function blocksOf(brandId: number): Block[] {
  const rows = db().prepare("SELECT id, kind, title, body, data, hidden FROM brand_sections WHERE brand_id = ? ORDER BY position, id").all(brandId) as
    { id: number; kind: string; title: string; body: string; data: string; hidden: number }[];
  return withBuiltins(rows.filter((r) => isBuiltin(r.kind) || isCustom(r.kind))
    .map((r) => ({ id: isBuiltin(r.kind) ? r.kind : `s${r.id}`, kind: r.kind as Block["kind"], on: !r.hidden, title: r.title, body: r.body, data: object(r.data) })));
}

/** The page as visitors get it: what the plan includes, in the visitor's language, without links still waiting for a check. */
export function publicPage(b: Brand, lang: Locale) {
  const plan = planOf(b);
  let auto = false;
  const say = (s: string) => { const t = machine(b.auto_translate, b.main_lang, s, lang); auto ||= t.auto; return t.text; };
  const checked = onlyLinks(designOf(b), blocksOf(b.id), linkCheck(b));
  const design = effective(checked.design, plan);
  design.buttons = design.buttons.map((x) => ({ ...x, label: say(x.label) }));
  if (design.notice.on) design.notice = { ...design.notice, text: say(design.notice.text), label: say(design.notice.label) };
  const blocks = publicBlocks(checked.blocks, plan, PAGE_LIMITS[plan].sections).map((x) => ({
    ...x, title: say(x.title), body: say(x.body),
    data: { ...x.data, ...(x.data.label ? { label: say(x.data.label) } : {}), ...(x.data.items ? { items: x.data.items.map((i) => ({ ...i, title: x.kind === "team" ? i.title : say(i.title), text: say(i.text) })) } : {}) },
  }));
  return { plan, design, blocks, auto };
}

/** File names are random so a photo can't be guessed before its brand is live. */
export const PHOTO_NAME = /^b\d+-(?:p|c|i)-[0-9a-f]{16}\.webp$/;

const ACCEPTED = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const MAX_BYTES = 8 * 1024 * 1024;

/**
 * Checks an uploaded photo and stores it as WebP. Re-encoding drops EXIF (including GPS) and anything hidden in
 * the original. Gallery photos fit inside 1600 px; covers are cropped to a 3:1 banner of 1800 × 600.
 */
export async function storeImage(brandId: number, file: File, kind: "p" | "c" | "i") {
  if (!ACCEPTED.has(file.type)) throw new HttpError(400, "Photos must be PNG, JPG, WebP or GIF images.");
  if (file.size > MAX_BYTES) throw new HttpError(400, "Photos must be 8 MB or smaller.");
  const sharp = (await import("sharp")).default;
  const input = Buffer.from(await file.arrayBuffer());
  let meta;
  try { meta = await sharp(input).metadata(); } catch { throw new HttpError(400, "That file is not a readable image."); }
  const [mw, mh] = kind === "i" ? [200, 200] : [300, 200];
  if (!meta.width || !meta.height || meta.width < mw || meta.height < mh) throw new HttpError(400, kind === "i" ? "Product photos must be at least 200 × 200 pixels." : "Photos must be at least 300 × 200 pixels.");
  const img = sharp(input, { animated: false }).rotate();
  const out = kind === "c"
    ? await img.resize(1800, 600, { fit: "cover", position: "attention" }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true })
    : kind === "i"
    ? await img.resize(800, 800, { fit: "cover", position: "attention" }).webp({ quality: 80 }).toBuffer({ resolveWithObject: true })
    : await img.resize(1600, 1600, { fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
  const name = `b${brandId}-${kind}-${crypto.randomBytes(8).toString("hex")}.webp`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), out.data);
  return { file: name, w: out.info.width, h: out.info.height };
}

export const removeFile = (file: string | null | undefined) => {
  if (file && PHOTO_NAME.test(file)) fs.rmSync(path.join(UPLOAD_DIR, file), { force: true });
};

const clean = (v: unknown, max: number) => String(v ?? "").replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max);

export async function addPhoto(b: Brand, userId: number, file: File, caption: unknown) {
  const n = (db().prepare("SELECT COUNT(*) n FROM brand_photos WHERE brand_id = ?").get(b.id) as { n: number }).n;
  if (n >= limitsFor(b).photos) throw new HttpError(400, isPlus(b) ? "Your page has the most photos it can hold. Remove one first." : "Free pages hold 4 photos. Get Page Plus for up to 24.");
  const img = await storeImage(b.id, file, "p");
  const id = Number(db().prepare("INSERT INTO brand_photos (brand_id, file, caption, w, h, position) VALUES (?,?,?,?,?,?)")
    .run(b.id, img.file, clean(caption, 140), img.w, img.h, n).lastInsertRowid);
  audit(userId, "photo_add", "brand", b.id, { id });
  return id;
}

export function captionPhoto(brandId: number, id: number, caption: unknown) {
  const r = db().prepare("UPDATE brand_photos SET caption = ? WHERE id = ? AND brand_id = ?").run(clean(caption, 140), id, brandId);
  if (!r.changes) throw new HttpError(404, "Photo not found.");
}

export function deletePhoto(brandId: number, userId: number, id: number) {
  const p = db().prepare("SELECT file FROM brand_photos WHERE id = ? AND brand_id = ?").get(id, brandId) as { file: string } | undefined;
  if (!p) throw new HttpError(404, "Photo not found.");
  db().prepare("DELETE FROM brand_photos WHERE id = ?").run(id);
  removeFile(p.file);
  audit(userId, "photo_delete", "brand", brandId, { id });
}

/** Puts the brand's photos in the given order; ids it doesn't own are ignored. */
export function orderPhotos(brandId: number, ids: unknown) {
  if (!Array.isArray(ids)) throw new HttpError(400, "Unknown action.");
  const set = db().prepare("UPDATE brand_photos SET position = ? WHERE id = ? AND brand_id = ?");
  db().transaction(() => ids.slice(0, 100).forEach((id, i) => set.run(i, Number(id), brandId)))();
}

export async function setCover(b: Brand, userId: number, file: File) {
  const img = await storeImage(b.id, file, "c");
  db().prepare("UPDATE brands SET cover_file = ?, updated_at = datetime('now') WHERE id = ?").run(img.file, b.id);
  removeFile(b.cover_file);
  audit(userId, "cover_set", "brand", b.id, {});
  return img.file;
}

export function removeCover(b: Brand, userId: number) {
  db().prepare("UPDATE brands SET cover_file = NULL WHERE id = ?").run(b.id);
  removeFile(b.cover_file);
  audit(userId, "cover_remove", "brand", b.id, {});
}

/** WhatsApp number as digits with country code, e.g. 998901234567; empty to remove. */
export function cleanWhatsapp(v: unknown) {
  const raw = String(v ?? "").trim();
  if (!raw) return "";
  const digits = raw.replace(/[\s()+.-]/g, "");
  if (!/^\d{8,15}$/.test(digits)) throw new HttpError(400, "Enter the WhatsApp number with its country code, for example +998 90 123 45 67.");
  return digits;
}

const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (list.includes(v as T) ? (v as T) : fallback);
const colour = (v: unknown, fallback: string) => { const s = String(v ?? "").toLowerCase(); return HEX.test(s) ? s : fallback; };
const link = (v: unknown) => {
  const raw = clean(v, 300);
  const url = httpsOrEmpty(raw);
  if (raw && !url) throw new HttpError(400, "Enter the link in full, for example https://example.com.");
  return url;
};

/** What a button opens, checked for its kind. Empty means "use the brand's own contact". */
function buttonValue(kind: ButtonKind, v: unknown) {
  const raw = clean(v, 300);
  if (!raw) return "";
  if (kind === "whatsapp") return cleanWhatsapp(raw);
  if (kind === "call") {
    if (!/^\+?[\d\s().-]{3,30}$/.test(raw)) throw new HttpError(400, "Enter a phone number for the call button.");
    return raw;
  }
  if (kind === "telegram") {
    const name = /^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/([\w+/-]{3,100})\/?$/i.exec(raw)?.[1] ?? /^@?(\w{4,40})$/.exec(raw)?.[1];
    if (!name) throw new HttpError(400, "Enter a Telegram name like @mybrand or a t.me link.");
    return `https://t.me/${name}`;
  }
  if (kind === "email") {
    if (!/^[^\s@?&]+@[^\s@?&]+\.[^\s@?&]+$/.test(raw)) throw new HttpError(400, "That email address doesn't look right.");
    return raw;
  }
  return kind === "website" || kind === "link" ? link(raw) : "";
}

/** Keeps only known settings, so a saved design can always be shown. */
export function cleanDesign(input: unknown): Design {
  const d = (input && typeof input === "object" ? input : {}) as Partial<Record<keyof Design, unknown>>;
  const base = defaultDesign();
  const n = (d.notice && typeof d.notice === "object" ? d.notice : {}) as Partial<Record<keyof Design["notice"], unknown>>;
  const seen = new Set<string>();
  const buttons: PageButton[] = (Array.isArray(d.buttons) ? d.buttons : base.buttons)
    .filter((b) => b && BUTTONS.includes(b.kind) && (b.kind === "link" || !seen.has(b.kind)) && seen.add(b.kind))
    .slice(0, MAX_BUTTONS)
    .map((b, i) => ({ id: b.kind === "link" ? `link${i}` : b.kind, kind: b.kind, label: clean(b.label, 40), value: buttonValue(b.kind, b.value) }));
  return {
    type: oneOf(d.type, PAGE_TYPES, base.type), hero: oneOf(d.hero, HEROES, base.hero), layout: oneOf(d.layout, LAYOUTS, base.layout),
    catalog: oneOf(d.catalog, CATALOG_VIEWS, base.catalog), photos: oneOf(d.photos, PHOTO_VIEWS, base.photos),
    bg: colour(d.bg, base.bg), bg2: colour(d.bg2, base.bg2), fill: oneOf(d.fill, FILLS, base.fill), accent: colour(d.accent, ""),
    font: oneOf(d.font, FONTS, base.font), corners: oneOf(d.corners, CORNERS, base.corners),
    buttons, bar: d.bar !== false,
    notice: { on: n.on === true, text: clean(n.text, 160), url: link(n.url), label: clean(n.label, 40), until: /^\d{4}-\d{2}-\d{2}$/.test(String(n.until)) ? String(n.until) : "" },
  };
}

/** Sections from the editor: known kinds, trimmed texts, and only photos that belong to this brand. */
function cleanBlocks(brandId: number, list: unknown[]): Omit<Block, "id">[] {
  const mine = new Set(photosOf(brandId).map((p) => p.file));
  const photo = (v: unknown) => (mine.has(String(v)) ? { photo: String(v) } : {});
  const seen = new Set<string>();
  const out: Omit<Block, "id">[] = [];
  for (const raw of list.slice(0, 80)) {
    const b = (raw && typeof raw === "object" ? raw : {}) as Partial<Block>;
    const kind = String(b.kind ?? "text") as Block["kind"];
    if (isBuiltin(kind)) {
      if (!seen.has(kind)) { seen.add(kind); out.push({ kind, on: b.on !== false, title: clean(b.title, 80), body: "", data: {} }); }
      continue;
    }
    if (!isCustom(kind)) continue;
    const d = (b.data && typeof b.data === "object" ? b.data : {}) as Block["data"];
    const items: BlockItem[] = (Array.isArray(d.items) ? d.items : []).slice(0, 24)
      .map((i) => ({ title: clean(i?.title, 140), text: clean(i?.text, 1000), ...photo(i?.photo) })).filter((i) => i.title || i.text);
    const url = d.url ? link(d.url) : "";
    if (kind === "video" && url && !youtubeId(url)) throw new HttpError(400, "Paste a YouTube link, for example https://youtu.be/…");
    const at = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}[+-]\d{2}:\d{2}$/.test(String(d.at)) ? String(d.at) : "";
    out.push({
      kind, on: b.on !== false, title: clean(b.title, 80), body: clean(b.body, 3000),
      data: { ...photo(d.photo), ...(items.length ? { items } : {}), ...(url ? { url } : {}), ...(d.label ? { label: clean(d.label, 40) } : {}), ...(at ? { at } : {}), ...(d.place ? { place: clean(d.place, 160) } : {}) },
    });
  }
  // Empty suggestions are kept, so the editor still shows them next time; only the number of sections is limited.
  if (out.filter((b) => isCustom(b.kind)).length > PAGE_LIMITS.pro.sections) throw new HttpError(400, "Your page has the most sections it can hold.");
  return out;
}

/**
 * Saves the page. Only what is sent changes: `design`, `hours`, `whatsapp`, and `blocks` (the whole list, in order).
 * `sections` is a short form for a page of plain text sections. Anything above the brand's plan is saved too, and
 * shown once the plan includes it. `rev` is the version the editor opened: if someone else saved since, nothing is
 * overwritten. `b` must be fresh.
 */
export function savePage(b: Brand, userId: number, input: { rev?: unknown; hours?: unknown; whatsapp?: unknown; sections?: unknown; blocks?: unknown; design?: unknown }) {
  if (input.rev !== undefined && Number(input.rev) !== (b.page_rev ?? 0)) throw new HttpError(409, "Someone else changed this page while you had it open. Reload the page to see the new version.");
  const hours = input.hours === undefined ? b.hours ?? "" : clean(input.hours, 400);
  const whatsapp = input.whatsapp === undefined ? b.whatsapp ?? "" : cleanWhatsapp(input.whatsapp);
  const design = input.design === undefined ? null : JSON.stringify(cleanDesign(input.design));
  const list = Array.isArray(input.blocks) ? input.blocks : Array.isArray(input.sections) ? input.sections.map((s) => ({ title: s?.title, body: s?.body, kind: "text" })) : null;
  const blocks = list && cleanBlocks(b.id, list);
  if (blocks?.some((s) => s.kind === "text" && s.body && !s.title)) throw new HttpError(400, "Every section needs a title.");
  const d = db();
  d.transaction(() => {
    d.prepare("UPDATE brands SET hours = ?, whatsapp = ?, page_design = COALESCE(?, page_design), page_rev = page_rev + 1, updated_at = datetime('now') WHERE id = ?").run(hours, whatsapp, design, b.id);
    if (!blocks) return;
    d.prepare("DELETE FROM brand_sections WHERE brand_id = ?").run(b.id);
    const ins = d.prepare("INSERT INTO brand_sections (brand_id, kind, title, body, data, hidden, position) VALUES (?,?,?,?,?,?,?)");
    blocks.forEach((s, i) => ins.run(b.id, s.kind, s.title, s.body, JSON.stringify(s.data), s.on ? 0 : 1, i));
  })();
  audit(userId, "page_save", "brand", b.id, { sections: blocks?.length, design: !!design });
}

/** How complete a page is, for the owner's checklist: each step a visitor would miss if it were empty. */
export function pageSteps(b: Brand, photos: number, sections: number) {
  return {
    cover: !!b.cover_file,
    photos: photos > 0,
    about: (b.description ?? "").length >= 80,
    sections: sections > 0,
    contact: !!(b.phone || b.email || b.whatsapp || b.website),
    hours: !!b.hours,
  };
}
