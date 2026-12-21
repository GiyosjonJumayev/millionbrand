import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { db, UPLOAD_DIR, audit } from "./db";
import { HttpError } from "./auth";
import { PAGE_LIMITS } from "./config";
import type { Brand } from "./brands";

/**
 * A brand's own page: cover photo, a photo gallery, sections the owner writes, opening hours and WhatsApp.
 * Every brand gets a free page; Page Plus (a yearly upgrade) raises the photo and section limits.
 */

export type Photo = { id: number; file: string; caption: string; w: number; h: number; position: number };
export type Section = { id: number; title: string; body: string; position: number };

export const isPlus = (b: Pick<Brand, "plus_until">) => !!b.plus_until && b.plus_until > new Date().toISOString().slice(0, 19).replace("T", " ");
export const limitsFor = (b: Pick<Brand, "plus_until">) => (isPlus(b) ? PAGE_LIMITS.plus : PAGE_LIMITS.free);
export const photoUrl = (file: string) => `/api/photo/${file}`;

export const photosOf = (brandId: number) =>
  db().prepare("SELECT id, file, caption, w, h, position FROM brand_photos WHERE brand_id = ? ORDER BY position, id").all(brandId) as Photo[];
export const sectionsOf = (brandId: number) =>
  db().prepare("SELECT id, title, body, position FROM brand_sections WHERE brand_id = ? ORDER BY position, id").all(brandId) as Section[];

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

/** Saves the page's text: hours, WhatsApp and the owner's sections (replaced as a whole, in the given order). */
export function savePage(b: Brand, userId: number, input: { hours?: unknown; whatsapp?: unknown; sections?: unknown }) {
  const hours = clean(input.hours, 400);
  const whatsapp = cleanWhatsapp(input.whatsapp);
  const list = Array.isArray(input.sections) ? input.sections : [];
  const sections = list
    .map((s) => ({ title: clean((s as Section)?.title, 80), body: clean((s as Section)?.body, 3000) }))
    .filter((s) => s.title || s.body);
  const max = limitsFor(b).sections;
  if (sections.length > max) throw new HttpError(400, isPlus(b) ? "Your page has the most sections it can hold." : "Free pages hold 2 sections. Get Page Plus for up to 12.");
  if (sections.some((s) => !s.title)) throw new HttpError(400, "Every section needs a title.");
  if (sections.some((s) => !s.body)) throw new HttpError(400, "Every section needs some text.");
  const d = db();
  d.transaction(() => {
    d.prepare("UPDATE brands SET hours = ?, whatsapp = ?, updated_at = datetime('now') WHERE id = ?").run(hours, whatsapp, b.id);
    d.prepare("DELETE FROM brand_sections WHERE brand_id = ?").run(b.id);
    const ins = d.prepare("INSERT INTO brand_sections (brand_id, title, body, position) VALUES (?,?,?,?)");
    sections.forEach((s, i) => ins.run(b.id, s.title, s.body, i));
  })();
  audit(userId, "page_save", "brand", b.id, { sections: sections.length });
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
