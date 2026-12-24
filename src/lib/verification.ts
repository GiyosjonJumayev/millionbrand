import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { db, audit, DATA_DIR } from "./db";
import { HttpError, type User } from "./auth";

/**
 * Business verification: the owner sends the company's legal name, tax number (STIR / INN)
 * and a registration certificate. An admin checks it and the brand gets the verified badge.
 * Documents are kept outside the public upload folder and only admins can open them.
 */
export const PRIVATE_DIR = path.join(DATA_DIR, "private", "verification");
const MAX = 5 * 1024 * 1024;

export type Verification = {
  id: number; brand_id: number; user_id: number; legal_name: string; tax_id: string; file: string; file_type: string;
  status: "pending" | "approved" | "rejected"; notes: string; created_at: string; decided_at: string | null;
};

function sniff(buf: Buffer): { ext: string; type: string } | null {
  if (buf.subarray(0, 5).toString("latin1") === "%PDF-") return { ext: "pdf", type: "application/pdf" };
  if (buf[0] === 0x89 && buf.subarray(1, 4).toString("latin1") === "PNG") return { ext: "png", type: "image/png" };
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { ext: "jpg", type: "image/jpeg" };
  return null;
}

export const latestVerification = (brandId: number) =>
  db().prepare("SELECT * FROM brand_verifications WHERE brand_id = ? ORDER BY id DESC LIMIT 1").get(brandId) as Verification | undefined;

/** Checks an uploaded document (size, and that it really is a PDF, JPG or PNG). */
export async function readDocument(file: File) {
  if (file.size > MAX) throw new HttpError(400, "The document must be 5 MB or smaller.");
  const buf = Buffer.from(await file.arrayBuffer());
  const kind = sniff(buf);
  if (!kind) throw new HttpError(400, "The document must be a PDF, JPG or PNG file.");
  return { ...kind, buf };
}

/** Keeps a document in the private folder under a random name. */
export function storeDocument(brandId: number, doc: { ext: string; buf: Buffer }) {
  fs.mkdirSync(PRIVATE_DIR, { recursive: true });
  const name = `${brandId}-${crypto.randomBytes(12).toString("hex")}.${doc.ext}`;
  fs.writeFileSync(path.join(PRIVATE_DIR, name), doc.buf, { mode: 0o600 });
  return name;
}

export async function submitVerification(user: User, brandId: number, form: FormData) {
  const legal = String(form.get("legal_name") ?? "").trim().slice(0, 160);
  const tax = String(form.get("tax_id") ?? "").replace(/\s/g, "").toUpperCase();
  const file = form.get("document");
  if (legal.length < 2) throw new HttpError(400, "Please enter the company's legal name.");
  if (!/^[A-Z0-9-]{5,20}$/.test(tax)) throw new HttpError(400, "Please enter a valid tax number (STIR / INN).");
  if (!(file instanceof File) || file.size === 0) throw new HttpError(400, "Please attach the registration document.");
  const doc = await readDocument(file);
  if (latestVerification(brandId)?.status === "pending") throw new HttpError(409, "A request is already waiting for review.");
  const name = storeDocument(brandId, doc);
  const id = Number(
    db().prepare("INSERT INTO brand_verifications (brand_id, user_id, legal_name, tax_id, file, file_type) VALUES (?,?,?,?,?,?)")
      .run(brandId, user.id, legal, tax, name, doc.type).lastInsertRowid
  );
  audit(user.id, "verification_request", "brand", brandId, { request: id });
  return id;
}

export function decideVerification(adminId: number, id: number, decision: "approved" | "rejected", notes: string) {
  const d = db();
  return d.transaction(() => {
    const v = d.prepare("SELECT * FROM brand_verifications WHERE id = ?").get(id) as Verification | undefined;
    if (!v || v.status !== "pending") throw new HttpError(409, "This request was already decided.");
    d.prepare("UPDATE brand_verifications SET status = ?, notes = ?, reviewer_id = ?, decided_at = datetime('now') WHERE id = ?").run(decision, notes, adminId, id);
    if (decision === "approved") d.prepare("UPDATE brands SET verified = 1 WHERE id = ?").run(v.brand_id);
    audit(adminId, `verification_${decision}`, "brand", v.brand_id, { request: id, notes });
    return v;
  })();
}

export const documentPath = (v: { file: string }) => path.join(PRIVATE_DIR, path.basename(v.file));
