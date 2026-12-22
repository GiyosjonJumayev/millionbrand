import type { NextRequest } from "next/server";
import { db, audit } from "@/lib/db";
import { handle, requireUser, HttpError } from "@/lib/auth";
import { saveItems, sanitizeBrand, searchBrands, uniqueSlug, logoUrl } from "@/lib/brands";
import { processLogoUpload } from "@/lib/logo";

export const dynamic = "force-dynamic";

export const GET = handle(async (req: NextRequest) => {
  const p = req.nextUrl.searchParams;
  const { rows, total } = searchBrands({ q: p.get("q") ?? "", category: p.get("category") ?? "", limit: Math.min(Number(p.get("limit") ?? 8), 50) });
  return Response.json({ total, rows: rows.map((b) => ({ slug: b.slug, name: b.name, category: b.category, city: b.city, country: b.country, logo: logoUrl(b) })) });
});

// Creates a brand profile (draft until a paid placement is approved). Multipart: "data" JSON + optional "logo" file.
export const POST = handle(async (req: Request) => {
  const user = await requireUser();
  const form = await req.formData();
  const input = JSON.parse(String(form.get("data") ?? "{}"));
  if (!input.rights_confirmed) throw new HttpError(400, "Please confirm you have the right to use this logo and content.");
  const b = sanitizeBrand(input);
  const logo = form.get("logo");
  if (!(logo instanceof File) || !logo.size) throw new HttpError(400, "Please upload your logo.");
  const d = db();
  const id = Number(
    d.prepare(
      `INSERT INTO brands (user_id, slug, name, tagline, description, category, country, city, website, email, phone, address, socials, main_lang, i18n, rights_confirmed)
       VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1)`
    ).run(user.id, uniqueSlug(b.name), b.name, b.tagline, b.description, b.category, b.country, b.city, b.website, b.email, b.phone, b.address, b.socials, b.main_lang, b.i18n).lastInsertRowid
  );
  try {
    const { file, color } = await processLogoUpload(id, logo);
    d.prepare("UPDATE brands SET logo_file = ?, color = ? WHERE id = ?").run(file, color, id);
  } catch (e) {
    d.prepare("DELETE FROM brands WHERE id = ?").run(id);
    throw e;
  }
  saveItems(id, b.items);
  audit(user.id, "create", "brand", id);
  return Response.json({ id });
});
