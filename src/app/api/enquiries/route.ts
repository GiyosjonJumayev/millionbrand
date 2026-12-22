import { db } from "@/lib/db";
import { handle, HttpError } from "@/lib/auth";
import { brandById, track } from "@/lib/brands";
import { notifyBrandTeam } from "@/lib/telegram";
import { getDict } from "@/i18n/dict";
import { fill, isLocale } from "@/i18n/config";

export const POST = handle(async (req: Request) => {
  const { brandId, name, email, message, phone } = await req.json();
  const brand = brandById(Number(brandId));
  if (!brand || brand.status !== "live") throw new HttpError(404, "Brand not found.");
  const n = String(name ?? "").trim(), e = String(email ?? "").trim(), m = String(message ?? "").trim();
  if (!n || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) || m.length < 5) throw new HttpError(400, "Please fill in your name, a valid email and a message.");
  const ph = String(phone ?? "").trim().slice(0, 40);
  db().prepare("INSERT INTO enquiries (brand_id, name, email, phone, message) VALUES (?,?,?,?,?)").run(brand.id, n.slice(0, 80), e.slice(0, 120), ph, m.slice(0, 2000));
  track([brand.id], "contact_click");
  await notifyBrandTeam(brand.id, (lang) =>
    fill(getDict(isLocale(lang) ? lang : "uz").tg.enquiry, { brand: brand.name, name: n, message: m.slice(0, 1500), contact: [e, ph].filter(Boolean).join(" · ") })
  );
  return Response.json({ ok: true });
});
