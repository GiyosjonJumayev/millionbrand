import { db, audit } from "./db";
import { HttpError } from "./auth";
import { CATALOG_LIMITS, CURRENCIES } from "./config";
import { localizeItem, type Brand, type Item } from "./brands";
import { isPlus, removeFile, storeImage } from "./pages";
import { decimalsOf, formatPrice } from "./price";
import { notifyBrandTeam } from "./telegram";
import { sendMail } from "./mail";
import { getDict } from "@/i18n/dict";
import { fill, isLocale, LOCALES, type Locale } from "@/i18n/config";

/**
 * The catalog: products and services with a real price, a photo, a group and whether it's available now.
 * Visitors pick items and send an order request; it reaches the owner as a lead, on Telegram and by email.
 */

export type CatalogItem = Item & { price: number | null; currency: string; photo: string | null; available: number; grp: string; position: number };
export type Currency = (typeof CURRENCIES)[number];

export const catalogLimit = (b: Pick<Brand, "plus_until">) => (isPlus(b) ? CATALOG_LIMITS.plus : CATALOG_LIMITS.free);

export const catalogOf = (brandId: number) =>
  db().prepare("SELECT * FROM products_services WHERE brand_id = ? ORDER BY position, id").all(brandId) as CatalogItem[];

/** The catalog as visitors see it: in their language, and no more items than the page's plan holds. */
export function publicCatalog(b: Brand, lang: Locale) {
  return catalogOf(b.id).slice(0, catalogLimit(b)).map((i) => localizeItem(i, lang, b.main_lang, b.auto_translate) as CatalogItem);
}

export { decimalsOf, formatPrice } from "./price";

const clean = (v: unknown, max: number) => String(v ?? "").replace(/\r\n/g, "\n").replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, "").trim().slice(0, max);

type Tr = Partial<Record<Locale, Record<string, string>>>;
function cleanTr(input: unknown) {
  const out: Tr = {};
  const src = (input && typeof input === "object" ? input : {}) as Record<string, Record<string, unknown>>;
  for (const l of LOCALES) {
    const name = clean(src[l]?.name, 80), description = clean(src[l]?.description, 300);
    if (name || description) out[l] = { ...(name ? { name } : {}), ...(description ? { description } : {}) };
  }
  return JSON.stringify(out);
}

export type ItemInput = { kind?: unknown; name?: unknown; description?: unknown; price?: unknown; currency?: unknown; price_text?: unknown; grp?: unknown; available?: unknown; i18n?: unknown };

/** Checks an item from the owner's form. An empty price means "ask for the price". */
export function cleanItem(input: ItemInput) {
  const name = clean(input.name, 80);
  if (name.length < 2) throw new HttpError(400, "Please give the item a name.");
  const rawPrice = String(input.price ?? "").replace(/\s/g, "").replace(",", ".");
  let price: number | null = null;
  const currency = (CURRENCIES as readonly string[]).includes(String(input.currency)) ? String(input.currency) : "UZS";
  if (rawPrice) {
    const n = Number(rawPrice);
    if (!Number.isFinite(n) || n < 0 || n > 1e12) throw new HttpError(400, "Enter the price as a number, or leave it empty.");
    const f = 10 ** decimalsOf(currency);
    price = Math.round(n * f) / f;
  }
  return {
    kind: input.kind === "service" ? "service" : "product",
    name, description: clean(input.description, 300), price, currency,
    price_text: clean(input.price_text, 40), grp: clean(input.grp, 40),
    available: input.available === false || input.available === "0" || input.available === 0 ? 0 : 1,
    i18n: cleanTr(input.i18n),
  };
}

const owned = (brandId: number, id: number) => {
  const it = db().prepare("SELECT * FROM products_services WHERE id = ? AND brand_id = ?").get(id, brandId) as CatalogItem | undefined;
  if (!it) throw new HttpError(404, "Item not found.");
  return it;
};

export async function createItem(b: Brand, userId: number, input: ItemInput, photo?: File | null) {
  const n = (db().prepare("SELECT COUNT(*) n FROM products_services WHERE brand_id = ?").get(b.id) as { n: number }).n;
  const max = catalogLimit(b);
  if (n >= max) throw new HttpError(400, isPlus(b) ? "Your catalog is full. Remove an item first." : "Free pages list 12 items. Get Page Plus for up to 120.");
  const i = cleanItem(input);
  const img = photo && photo.size ? await storeImage(b.id, photo, "i") : null;
  const id = Number(db().prepare(
    "INSERT INTO products_services (brand_id, kind, name, description, price_text, price, currency, grp, available, i18n, photo, position) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)"
  ).run(b.id, i.kind, i.name, i.description, i.price_text, i.price, i.currency, i.grp, i.available, i.i18n, img?.file ?? null, n).lastInsertRowid);
  audit(userId, "item_add", "brand", b.id, { id });
  return id;
}

export async function updateItem(b: Brand, userId: number, id: number, input: ItemInput & { removePhoto?: unknown }, photo?: File | null) {
  const old = owned(b.id, id);
  const i = cleanItem(input);
  let file = old.photo;
  if (photo && photo.size) file = (await storeImage(b.id, photo, "i")).file;
  else if (input.removePhoto === true || input.removePhoto === "1") file = null;
  db().prepare(
    "UPDATE products_services SET kind=?, name=?, description=?, price_text=?, price=?, currency=?, grp=?, available=?, i18n=?, photo=? WHERE id=?"
  ).run(i.kind, i.name, i.description, i.price_text, i.price, i.currency, i.grp, i.available, i.i18n, file, id);
  if (file !== old.photo) removeFile(old.photo);
  audit(userId, "item_update", "brand", b.id, { id });
}

/** Quick switch from the list: in stock or sold out. */
export function setAvailable(brandId: number, id: number, available: unknown) {
  owned(brandId, id);
  db().prepare("UPDATE products_services SET available = ? WHERE id = ?").run(available ? 1 : 0, id);
}

export function deleteItem(brandId: number, userId: number, id: number) {
  const it = owned(brandId, id);
  db().prepare("DELETE FROM products_services WHERE id = ?").run(id);
  removeFile(it.photo);
  audit(userId, "item_delete", "brand", brandId, { id });
}

export function orderCatalog(brandId: number, ids: unknown) {
  if (!Array.isArray(ids)) throw new HttpError(400, "Unknown action.");
  const set = db().prepare("UPDATE products_services SET position = ? WHERE id = ? AND brand_id = ?");
  db().transaction(() => ids.slice(0, 200).forEach((id, i) => set.run(i, Number(id), brandId)))();
}

export function setOrdersOn(b: Brand, userId: number, on: unknown) {
  db().prepare("UPDATE brands SET orders_on = ? WHERE id = ?").run(on ? 1 : 0, b.id);
  audit(userId, "orders_toggle", "brand", b.id, { on: !!on });
}

export type OrderLine = { id: number; name: string; qty: number; price: number | null; currency: string };
export type OrderDetail = { lines: OrderLine[]; total: number | null; currency: string | null };

/** Text of an order for the owner: one line per item, then the total when every line has a price in one currency. */
export function orderText(d: OrderDetail, lang: Locale) {
  const t = getDict(lang).catalog;
  const lines = d.lines.map((l) => `• ${l.name} × ${l.qty}${l.price != null ? ` — ${formatPrice(l.price * l.qty, l.currency, lang)}` : ""}`);
  if (d.total != null && d.currency) lines.push(fill(t.totalLine, { total: formatPrice(d.total, d.currency, lang) }));
  return lines.join("\n");
}

/**
 * A visitor's order request: the items and how many, a name and a phone number. Prices come from the catalog,
 * never from the request. It becomes a message and an "order" lead, with alerts on Telegram and by email.
 */
export async function placeOrder(b: Brand, input: { items?: unknown; name?: unknown; phone?: unknown; note?: unknown; lang?: unknown }, siteUrl: string) {
  if (b.status !== "live" || !b.orders_on) throw new HttpError(404, "Brand not found.");
  const name = clean(input.name, 80);
  const phone = clean(input.phone, 40);
  const digits = phone.replace(/\D/g, "");
  if (name.length < 2 || digits.length < 7 || digits.length > 15) throw new HttpError(400, "Please enter your name and a phone number.");
  const note = clean(input.note, 500);
  const wanted = (Array.isArray(input.items) ? input.items : []).slice(0, 30) as { id?: unknown; qty?: unknown }[];
  const catalog = new Map(catalogOf(b.id).slice(0, catalogLimit(b)).map((i) => [i.id, i]));
  const lines: OrderLine[] = [];
  for (const w of wanted) {
    const it = catalog.get(Number(w.id));
    const qty = Math.floor(Number(w.qty));
    if (!it || !it.available || !(qty >= 1 && qty <= 99) || lines.some((l) => l.id === it.id)) continue;
    lines.push({ id: it.id, name: it.name, qty, price: it.price, currency: it.currency || "UZS" });
  }
  if (!lines.length) throw new HttpError(400, "Choose at least one item that is available.");
  const one = lines.every((l) => l.price != null && l.currency === lines[0].currency);
  const detail: OrderDetail = {
    lines,
    total: one ? Math.round(lines.reduce((a, l) => a + l.price! * l.qty, 0) * 100) / 100 : null,
    currency: one ? lines[0].currency : null,
  };
  const lang = isLocale(input.lang) ? input.lang : "uz";
  const message = [orderText(detail, lang), note].filter(Boolean).join("\n\n");
  const d = db();
  const leadId = d.transaction(() => {
    const enquiryId = Number(d.prepare("INSERT INTO enquiries (brand_id, name, email, phone, message) VALUES (?,?,?,?,?)").run(b.id, name, "", phone, message).lastInsertRowid);
    return Number(d.prepare("INSERT INTO leads (brand_id, kind, enquiry_id, detail) VALUES (?, 'order', ?, ?)").run(b.id, enquiryId, JSON.stringify(detail)).lastInsertRowid);
  })();

  // Each person on the team hears about it in their own language.
  await notifyBrandTeam(b.id, (ul) => {
    const l = isLocale(ul) ? ul : "uz";
    const t = getDict(l);
    return `${fill(t.catalog.alert, { brand: b.name, name, phone })}\n${orderText(detail, l)}${note ? `\n\n${note}` : ""}\n\n${fill(t.leads.alertLink, { url: `${siteUrl}/${l}/dashboard/inbox` })}`;
  }, (u) => u.lead_alerts !== "off");
  const owner = d.prepare("SELECT email, lang FROM users WHERE id = ?").get(b.user_id) as { email: string; lang: string } | undefined;
  if (owner) {
    const l = isLocale(owner.lang) ? owner.lang : "uz";
    const t = getDict(l).catalog;
    await sendMail(owner.email, fill(t.mailSubject, { brand: b.name }), fill(t.mailBody, {
      brand: b.name, name, phone, order: orderText(detail, l), note: note || "—", url: `${siteUrl}/${l}/dashboard/inbox`,
    }));
  }
  return leadId;
}
