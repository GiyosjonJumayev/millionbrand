// Catalog checks: owners list products and services with prices, photos, groups and stock; visitors pick items and
// send an order request that reaches the owner as a lead, on Telegram and by email. Start the app with the Telegram
// variables of tests/telegram.mjs (TELEGRAM_API=http://127.0.0.1:3999), then: npm run test:catalog
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const DATA = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const db = new Database(path.join(DATA, "millionbrands.db"));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const ip = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
const ctx = (h = {}) => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": ip(), ...h } });
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const err = async (r) => (await r.json().catch(() => ({}))).error ?? "";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

const sent = [];
const tg = http.createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => { try { sent.push(JSON.parse(body || "{}")); } catch { /* ignore */ } res.setHeader("Content-Type", "application/json"); res.end('{"ok":true,"result":{}}'); });
});
await new Promise((r) => tg.listen(3999, "127.0.0.1", r));

const browser = await chromium.launch();
try {
  const admin = await ctx();
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  // An owner with a live brand in Uzbekistan, with Telegram alerts on
  const c = await ctx();
  const email = `cat-${uniq()}@example.com`;
  await c.post("/api/auth/register", { data: { name: "Shop Owner", email, password: "blue tea at noon 7" }, headers: { cookie: "mb_lang=en" } });
  const name = `Catbrand ${uniq()}`;
  const r = await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "food-drink", tagline: "Bread and pastries", city: "Tashkent", country: "Uzbekistan", rights_confirmed: true, main_lang: "en", items: [{ name: "Old item", description: "From sign-up" }] }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
  const brandId = (await r.json()).id;
  const spot = await (await c.get("/api/wall/suggest?w=2&h=2")).json();
  const o = await (await c.post("/api/orders", { data: { brandId, ...spot, lang: "en" } })).json();
  await c.post("/api/payments/demo/confirm", { data: { orderId: o.orderId } });
  await admin.post("/api/admin/moderate", { data: { placementId: o.placementId, decision: "approved" } });
  const slug = db.prepare("SELECT slug FROM brands WHERE id = ?").get(brandId).slug;
  const chat = String(6_100_000_000 + Math.floor(Math.random() * 1e8));
  db.prepare("UPDATE users SET telegram_chat_id = ?, lang = 'en' WHERE email = ?").run(chat, email);
  const api = `/api/brands/${brandId}/items`;
  const items = () => db.prepare("SELECT * FROM products_services WHERE brand_id = ? ORDER BY position, id").all(brandId);
  const add = (data, photo) => c.post(api, { multipart: { data: JSON.stringify(data), ...(photo ? { photo: { name: "p.png", mimeType: "image/png", buffer: photo } } : {}) } });

  ok(items().length === 1 && items()[0].name === "Old item", "items from sign-up start the catalog");

  // Owner builds the catalog
  const a1 = await add({ name: "Patir non", description: "Layered flatbread", price: "8 000", currency: "UZS", grp: "Bread", price_text: "each" }, LOGO);
  const id1 = (await a1.json()).id;
  const row1 = items().find((i) => i.id === id1);
  ok(a1.ok() && row1.price === 8000 && row1.currency === "UZS" && row1.grp === "Bread" && row1.available === 1, "owner adds an item with price, group and note");
  ok(/^b\d+-i-[0-9a-f]{16}\.webp$/.test(row1.photo) && fs.existsSync(path.join(DATA, "uploads", row1.photo)), "its photo is stored as WebP with a random name");
  ok((await c.get(`/api/photo/${row1.photo}`)).headers()["content-type"] === "image/webp", "the photo is served");
  const id2 = (await (await add({ name: "Samsa", price: "7000", currency: "UZS", grp: "Pastry" })).json()).id;
  const id3 = (await (await add({ name: "Wedding trays", kind: "service", price: "", grp: "Catering" })).json()).id;
  const id4 = (await (await add({ name: "Cake", price: "120000", currency: "UZS", grp: "Pastry" })).json()).id;
  ok(items().find((i) => i.id === id3).price === null && items().find((i) => i.id === id3).kind === "service", "an empty price means price on request");
  const usd = await add({ name: "Gift box", price: "12.499", currency: "USD" });
  const usdId = (await usd.json()).id;
  ok(items().find((i) => i.id === usdId).price === 12.5, "dollar prices keep cents");
  // Sending a cookie header replaces the context's cookies, so keep the session cookie alongside the language.
  const jar = (await c.storageState()).cookies.map((k) => `${k.name}=${k.value}`).join("; ");
  const bad = await c.post(api, { multipart: { data: JSON.stringify({ name: "Bad", price: "cheap" }) }, headers: { cookie: `${jar}; mb_lang=en` } });
  ok(bad.status() === 400 && /number/.test(await err(bad)), "a price that isn't a number is refused");
  const ru = await c.post(api, { multipart: { data: JSON.stringify({ name: "x" }) }, headers: { cookie: `${jar}; mb_lang=ru` } });
  ok(ru.status() === 400 && /название/.test(await err(ru)), "errors are translated (Russian)");
  const stranger = await ctx();
  await stranger.post("/api/auth/register", { data: { name: "Nosy", email: `n-${uniq()}@example.com`, password: "blue tea at noon 7" } });
  ok((await stranger.post(api, { multipart: { data: JSON.stringify({ name: "Hack" }) } })).status() === 404, "nobody else can add items");
  ok((await stranger.patch(api, { data: { id: id1, available: false } })).status() === 404, "nobody else can change stock");

  // Edit, stock, order, delete
  const ed = await c.post(api, { multipart: { id: String(id2), data: JSON.stringify({ name: "Beef samsa", price: "7500", currency: "UZS", grp: "Pastry", i18n: { ru: { name: "Самса с говядиной" }, uz: { name: "Go‘shtli somsa" } } }) } });
  const row2 = items().find((i) => i.id === id2);
  ok(ed.ok() && row2.name === "Beef samsa" && row2.price === 7500 && JSON.parse(row2.i18n).ru.name === "Самса с говядиной", "owner edits an item and its translations");
  await c.patch(api, { data: { id: id4, available: false } });
  ok(items().find((i) => i.id === id4).available === 0, "owner marks an item sold out");
  const all = items().map((i) => i.id);
  await c.patch(api, { data: { order: [id1, id2, id3, id4, ...all.filter((x) => ![id1, id2, id3, id4].includes(x))] } });
  ok(items()[0].id === id1 && items()[1].id === id2, "owner reorders the catalog");
  const oldId = items().find((i) => i.name === "Old item").id;
  const photoDel = (await (await add({ name: "Temp", price: "1" }, LOGO)).json()).id;
  const tmpFile = items().find((i) => i.id === photoDel).photo;
  await c.delete(`${api}?id=${photoDel}`);
  await c.delete(`${api}?id=${oldId}`);
  ok(!items().some((i) => i.id === photoDel) && !fs.existsSync(path.join(DATA, "uploads", tmpFile)), "deleting an item deletes its photo");

  // Saving the profile no longer touches the catalog
  const before = items().length;
  await c.patch(`/api/brands/${brandId}`, { multipart: { data: JSON.stringify({ name, category: "food-drink", tagline: "Bread and pastries, fresh", city: "Tashkent", country: "Uzbekistan", main_lang: "en" }) } });
  ok(items().length === before && items()[0].photo, "saving the profile keeps the catalog and its photos");

  // The free limit is 12 items; Page Plus holds 120
  while (items().length < 12) await add({ name: `Filler ${items().length}`, price: "1000" });
  const over = await add({ name: "Thirteenth" });
  ok(over.status() === 400 && /Page Plus/.test(await err(over)), "a free page lists 12 items, then offers Page Plus");
  db.prepare("UPDATE brands SET plus_until = datetime('now', '+1 day') WHERE id = ?").run(brandId);
  ok((await add({ name: "Thirteenth" })).ok(), "Page Plus lists more");
  // When Plus lapses, visitors see the first 12 and orders can't reach the rest.
  db.prepare("UPDATE brands SET plus_until = datetime('now', '-1 day') WHERE id = ?").run(brandId);
  const thirteenth = items().find((i) => i.name === "Thirteenth").id;

  // Order requests: prices come from the catalog, not the visitor
  // Each request comes from its own visitor: the endpoint allows 5 requests per address in 10 minutes.
  const order = async (data) => (await ctx({ cookie: "mb_lang=en" })).post(`/api/brands/${brandId}/order`, { data: { name: "Dilnoza", phone: "+998 90 555 44 33", lang: "en", ...data } });
  ok((await order({ items: [{ id: id1, qty: 2 }], phone: "" })).status() === 400, "an order needs a phone number");
  const soldOut = await order({ items: [{ id: id4, qty: 1 }] });
  ok(soldOut.status() === 400 && /available/.test(await err(soldOut)), "sold-out items can't be ordered");
  ok((await order({ items: [{ id: thirteenth, qty: 1 }] })).status() === 400, "items past the plan's limit can't be ordered");
  ok((await order({ items: [{ id: id1, qty: 1 }], company_site: "spam" })).status() === 400, "the bot trap stops form robots");
  sent.length = 0;
  const good = await order({ items: [{ id: id1, qty: 3, price: 1 }, { id: id2, qty: 2 }, { id: id2, qty: 5 }, { id: 999999, qty: 1 }, { id: id3, qty: 0 }], note: "Deliver to Chilonzor 7" });
  ok(good.ok(), "a visitor sends an order request");
  const lead = db.prepare("SELECT l.*, e.name, e.phone, e.message FROM leads l JOIN enquiries e ON e.id = l.enquiry_id WHERE l.brand_id = ? AND l.kind = 'order' ORDER BY l.id DESC").get(brandId);
  const detail = JSON.parse(lead.detail);
  ok(detail.lines.length === 2 && detail.lines[0].qty === 3 && detail.lines[1].qty === 2, "repeated, unknown and zero lines are dropped");
  ok(detail.total === 3 * 8000 + 2 * 7500 && detail.currency === "UZS", "the total uses the catalog's prices");
  ok(lead.phone === "+998 90 555 44 33" && lead.status === "new" && /Patir non × 3/.test(lead.message) && /Chilonzor/.test(lead.message), "the order is a new lead with the items, phone and note");
  await wait(300);
  const alert = sent.find((m) => String(m.chat_id) === chat);
  ok(alert && /New order request/.test(alert.text) && /Patir non × 3/.test(alert.text) && /39[,\s\u00a0]?000/.test(alert.text), "the owner gets the order on Telegram with the total");
  const mixed = await order({ items: [{ id: id1, qty: 1 }, { id: id3, qty: 1 }] });
  const mixedLead = JSON.parse(db.prepare("SELECT detail FROM leads WHERE brand_id = ? AND kind = 'order' ORDER BY id DESC").get(brandId).detail);
  ok(mixed.ok() && mixedLead.total === null, "with a price on request, the business confirms the total");
  await c.patch(api, { data: { ordersOn: false } });
  ok((await order({ items: [{ id: id1, qty: 1 }] })).status() === 404, "owners can turn order requests off");
  await c.patch(api, { data: { ordersOn: true } });
  const leadsApi = await (await c.get("/api/leads/export")).text();
  ok(/order/.test(leadsApi), "order leads are in the CSV export");

  // The brand page shows the catalog and sends an order request
  const vctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": ip() } });
  const p = await vctx.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message.slice(0, 80)}`));
  await p.goto(`${B}/en/b/${slug}`);
  ok(await p.isVisible("[data-testid=catalog] >> text=Products and prices"), "the brand page shows the catalog");
  ok((await p.locator("[data-testid=shop-item]").count()) === 12, "visitors see the items the plan holds");
  ok(await p.isVisible("[data-testid=shop-item]:has-text('Patir non') >> text=8,000 soʻm"), "prices show in so'm");
  ok(await p.isVisible("[data-testid=shop-item]:has-text('Wedding trays') >> text=Price on request"), "items without a price say so");
  ok(await p.isVisible("[data-testid=shop-item]:has-text('Cake') >> text=Sold out") && !(await p.isVisible("[data-testid=shop-item]:has-text('Cake') [data-testid=shop-add]")), "sold-out items can't be added");
  ok(await p.locator("[data-testid=shop-item]:has-text('Patir non') img").count() === 1, "items show their photo");
  await p.click("button[aria-pressed]:has-text('Pastry')");
  ok((await p.locator("[data-testid=shop-item]").count()) === 2, "group chips filter the catalog");
  await p.click("button[aria-pressed]:has-text('All')");
  await p.locator("[data-testid=shop-item]:has-text('Patir non') [data-testid=shop-add]").click();
  await p.locator("[data-testid=shop-item]:has-text('Patir non') button[aria-label^='Add one more']").click();
  await p.locator("[data-testid=shop-item]:has-text('Beef samsa') [data-testid=shop-add]").click();
  ok(await p.isVisible("[data-testid=order-bar] >> text=3 in your order") && await p.isVisible("[data-testid=order-bar] >> text=23,500 soʻm"), "the order bar shows the count and total");
  await p.reload();
  await p.waitForSelector("[data-testid=order-bar]", { timeout: 5000 }).catch(() => {});
  ok(await p.isVisible("[data-testid=order-bar] >> text=3 in your order"), "the order is kept after a reload");
  await p.click("[data-testid=order-review]");
  ok(await p.isVisible("[data-testid=order-dialog] >> text=Your order request") && (await p.textContent("[data-testid=order-total]")).includes("23,500"), "the review shows the lines and total");
  await p.fill("#or-name", "Jasur");
  await p.fill("#or-phone", "+998 93 777 66 55");
  await p.fill("#or-note", "After 6 pm");
  await p.click("[data-testid=order-send]");
  await p.waitForSelector("text=Request sent", { timeout: 5000 }).catch(() => {});
  ok(await p.isVisible("text=Request sent"), "the visitor sees that the request was sent");
  const webLead = db.prepare("SELECT e.name, l.detail FROM leads l JOIN enquiries e ON e.id = l.enquiry_id WHERE l.brand_id = ? AND l.kind = 'order' ORDER BY l.id DESC").get(brandId);
  ok(webLead.name === "Jasur" && JSON.parse(webLead.detail).total === 23500, "the request from the page reached the owner");
  await p.click("text=Close");
  ok(!(await p.isVisible("[data-testid=order-bar]")), "the order is cleared after sending");
  const ld = JSON.parse(await p.locator("script[type='application/ld+json']").first().textContent());
  ok(ld.hasOfferCatalog?.itemListElement?.some((x) => x.itemOffered.name === "Patir non" && x.price === 8000 && x.priceCurrency === "UZS"), "search engines see the products and prices");

  // Russian and Uzbek visitors
  await p.goto(`${B}/ru/b/${slug}`);
  ok(await p.isVisible("text=Товары и цены") && await p.isVisible("text=8 000 сум") && await p.isVisible("text=Самса с говядиной"), "the catalog is translated (Russian), with the owner's item names");
  await p.goto(`${B}/uz/b/${slug}`);
  ok(await p.isVisible("text=Mahsulotlar va narxlar") && await p.isVisible("text=8 000 soʻm") && await p.isVisible("text=Go‘shtli somsa"), "the catalog is translated (Uzbek)");

  // Phones: the catalog and the order dialog fit
  const phone = await browser.newContext({ viewport: { width: 360, height: 740 }, extraHTTPHeaders: { "x-forwarded-for": ip() } });
  const pp = await phone.newPage();
  await pp.goto(`${B}/ru/b/${slug}`);
  await pp.locator("[data-testid=shop-add]").first().click();
  await pp.click("[data-testid=order-review]");
  ok(await pp.evaluate(() => { scrollTo(200, 0); const d = document.querySelector("[data-testid=order-dialog]").getBoundingClientRect(); return scrollX === 0 && d.right <= innerWidth && d.left >= 0; }), "the catalog and order dialog fit a phone");
  await phone.close();

  // The owner's leads show the order
  const oc = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await oc.addCookies((await c.storageState()).cookies);
  const op = await oc.newPage();
  op.on("pageerror", (e) => errors.push(`${op.url()}: ${e.message.slice(0, 80)}`));
  await op.goto(`${B}/en/dashboard/inbox`);
  ok(await op.isVisible("li[data-kind=order] >> text=Jasur") && await op.isVisible("li[data-kind=order] >> text=Orders"), "the order is in the owner's leads");
  await op.locator("li[data-kind=order]:has-text('Jasur') button[aria-expanded]").click();
  ok(await op.isVisible("li[data-kind=order] >> a[href^='tel:+998937776655']"), "the owner can call back from the lead");

  // The owner's catalog editor
  await op.goto(`${B}/en/dashboard/brand/${brandId}`);
  ok(await op.isVisible("[data-testid=to-catalog]"), "the profile form points to the catalog");
  await op.click("text=Catalog");
  await op.waitForSelector("[data-testid=item-list]");
  ok((await op.textContent("[data-testid=item-count]")).includes("of 12"), "the editor shows how many items the plan holds");
  ok(await op.isVisible("[data-testid=catalog-full]") && await op.isVisible("text=Get Page Plus"), "a full free catalog offers Page Plus");
  for (let k = 0; k < 2; k++) {
    await op.locator("[data-testid=item-row]:has-text('Filler') [data-testid=item-delete]").first().click();
    await op.locator("[data-testid=item-delete-yes]").click();
    await wait(500);
  }
  await op.waitForSelector("[data-testid=item-add]", { timeout: 5000 }).catch(() => {});
  await op.click("[data-testid=item-add]");
  await op.fill("#ci-name", "Honey cake");
  await op.fill("#ci-price", "95000");
  await op.fill("#ci-grp", "Pastry");
  await op.setInputFiles("[data-testid=item-photo]", { name: "cake.png", mimeType: "image/png", buffer: LOGO });
  await op.click("[data-testid=item-save]");
  await op.waitForSelector("[data-testid=item-row]:has-text('Honey cake')", { timeout: 8000 }).catch(() => {});
  const honey = items().find((i) => i.name === "Honey cake");
  ok(honey && honey.price === 95000 && honey.grp === "Pastry" && honey.photo, "the owner adds an item with a photo from the editor");
  await op.locator("[data-testid=item-row]:has-text('Honey cake') [data-testid=item-stock]").click();
  await wait(400);
  ok(items().find((i) => i.name === "Honey cake").available === 0, "one tap marks it sold out");
  await op.locator("[data-testid=item-row]:has-text('Honey cake') [data-testid=item-edit]").click();
  await op.fill("#ci-name", "Honey cake (whole)");
  await op.click("[data-testid=item-save]");
  await wait(600);
  ok(items().some((i) => i.name === "Honey cake (whole)"), "the owner renames it");
  await op.locator("[data-testid=orders-on]").uncheck();
  await wait(400);
  ok(db.prepare("SELECT orders_on FROM brands WHERE id = ?").get(brandId).orders_on === 0, "the owner turns order requests off from the editor");
  await p.goto(`${B}/en/b/${slug}`);
  ok(await p.isVisible("[data-testid=catalog]") && (await p.locator("[data-testid=shop-add]").count()) === 0, "with orders off, visitors see prices but no order buttons");
  await op.goto(`${B}/ru/dashboard/brand/${brandId}/catalog`);
  ok(await op.isVisible("text=Принимать заявки на заказ"), "the editor is translated (Russian)");
  await op.goto(`${B}/uz/dashboard/brand/${brandId}/catalog`);
  ok(await op.isVisible("text=Buyurtma so‘rovlarini qabul qilish"), "the editor is translated (Uzbek)");

  ok(errors.length === 0, `no errors in the browser${errors.length ? ": " + errors.join("; ") : ""}`);
} finally {
  await browser.close();
  tg.close();
}
console.log(failed ? `\n${failed} catalog checks failed` : "\nAll catalog checks passed");
process.exit(failed ? 1 : 0);
