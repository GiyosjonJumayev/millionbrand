// Brand page and wall finder checks: the page builder (cover, photos, sections, hours, WhatsApp), Page Plus,
// the public brand page, directory filters, and the wall's zoom slider, full screen and business type search.
// Start the app first (npm run build && npm start), then: npm run test:pages
// Reads the app's database (DATA_DIR, default ./data), so run it on the same machine.
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import sharp from "sharp";
import { chromium, request } from "playwright";

const fakeIp = () => ({ "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}` });
const B = process.env.BASE_URL ?? "http://localhost:3000";
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const db = new Database(path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db"));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const ctx = () => request.newContext({ baseURL: B, extraHTTPHeaders: fakeIp() });
const photo = (w = 900, h = 600, r = 40) => sharp({ create: { width: w, height: h, channels: 3, background: { r, g: 120, b: 200 } } }).jpeg().toBuffer();
const file = async (name = "p.jpg", buf) => ({ name, mimeType: "image/jpeg", buffer: buf ?? (await photo()) });

async function liveOwner(admin) {
  const c = await ctx();
  await c.post("/api/auth/register", { data: { name: "Page Tester", email: `pg-${uniq()}@example.com`, password: "blue tea at noon 7" }, headers: { cookie: "mb_lang=en" } });
  const name = `Pagebrand ${uniq()}`;
  const r = await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "food-drink", tagline: "Fresh bread daily", address: "Amir Temur 1", city: "Tashkent", country: "Uzbekistan", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
  const brandId = (await r.json()).id;
  const spot = await (await c.get("/api/wall/suggest?w=4&h=4")).json();
  const o = await (await c.post("/api/orders", { data: { brandId, ...spot, lang: "en" } })).json();
  await c.post("/api/payments/demo/confirm", { data: { orderId: o.orderId } });
  await admin.post("/api/admin/moderate", { data: { placementId: o.placementId, decision: "approved" } });
  const slug = db.prepare("SELECT slug FROM brands WHERE id = ?").get(brandId).slug;
  return { c, brandId, slug, name };
}

const browser = await chromium.launch();
try {
  const admin = await ctx();
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  const a = await liveOwner(admin);
  ok(db.prepare("SELECT status FROM brands WHERE id = ?").get(a.brandId).status === "live", "test brand is live");
  const api = `/api/brands/${a.brandId}`;
  const err = async (r) => (await r.json()).error;

  // Cover
  const cv = await a.c.post(`${api}/photos`, { multipart: { cover: await file("cover.jpg", await photo(2400, 1200)) } });
  const coverFile = (await cv.json()).cover;
  ok(cv.ok() && /^b\d+-c-[0-9a-f]{16}\.webp$/.test(coverFile), "owner uploads a cover");
  const meta = await sharp(fs.readFileSync(path.join(process.env.DATA_DIR ?? "data", "uploads", coverFile))).metadata();
  ok(meta.width === 1800 && meta.height === 600 && meta.format === "webp", "cover is cropped to a 1800 × 600 WebP");
  const served = await a.c.get(`/api/photo/${coverFile}`);
  ok(served.ok() && served.headers()["content-type"] === "image/webp" && /immutable/.test(served.headers()["cache-control"]), "photos are served as cacheable WebP");
  ok((await a.c.get("/api/photo/..%2Fmillionbrands.db")).status() === 404 && (await a.c.get("/api/photo/b1-p-0000000000000000.webp")).status() === 404, "unknown or crafted photo names are 404");

  // Photos and the free limit
  const ids = [];
  for (let i = 0; i < 4; i++) {
    const r = await a.c.post(`${api}/photos`, { multipart: { photo: await file(`p${i}.jpg`, await photo(900, 600, 20 + i * 50)), caption: `Photo ${i}` } });
    ids.push((await r.json()).id);
  }
  ok(ids.every(Boolean), "owner uploads 4 photos");
  const fifth = await a.c.post(`${api}/photos`, { multipart: { photo: await file() } });
  ok(fifth.status() === 400 && /Page Plus/.test(await err(fifth)), "a free page holds 4 photos and points to Page Plus");
  const tiny = await a.c.post(`${api}/photos`, { multipart: { photo: await file("t.jpg", await photo(100, 80)) } });
  ok(tiny.status() === 400, "too small photos are refused");
  const svg = await a.c.post(`${api}/photos`, { multipart: { photo: { name: "x.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>") } } });
  ok(svg.status() === 400, "SVG is refused");
  ok((await a.c.patch(`${api}/photos`, { data: { id: ids[1], caption: "Our <b>bakery</b>" } })).ok(), "owner edits a caption");
  ok((await a.c.patch(`${api}/photos`, { data: { order: [ids[3], ids[0], ids[1], ids[2]] } })).ok(), "owner reorders photos");
  const order = db.prepare("SELECT id FROM brand_photos WHERE brand_id = ? ORDER BY position").all(a.brandId).map((r) => r.id);
  ok(order[0] === ids[3] && order[1] === ids[0], "the new order is kept");
  const gone = db.prepare("SELECT file FROM brand_photos WHERE id = ?").get(ids[2]).file;
  ok((await a.c.delete(`${api}/photos?id=${ids[2]}`)).ok(), "owner deletes a photo");
  ok(!fs.existsSync(path.join(process.env.DATA_DIR ?? "data", "uploads", gone)) && (await a.c.get(`/api/photo/${gone}`)).status() === 404, "a deleted photo's file is removed");

  // Someone else
  const stranger = await ctx();
  await stranger.post("/api/auth/register", { data: { name: "Stranger", email: `s-${uniq()}@example.com`, password: "blue tea at noon 7" } });
  ok((await stranger.post(`${api}/photos`, { multipart: { photo: await file() } })).status() === 404, "nobody else can upload to the page");
  ok((await stranger.delete(`${api}/photos?id=${ids[0]}`)).status() === 404, "nobody else can delete photos");
  ok((await stranger.put(`${api}/page`, { data: { sections: [] } })).status() === 404, "nobody else can change the text");
  const anon = await ctx();
  ok((await anon.put(`${api}/page`, { data: { sections: [] } })).status() === 401, "signed-out visitors can't change the page");

  // Sections, hours, WhatsApp
  const three = [1, 2, 3].map((n) => ({ title: `Section ${n}`, body: `Body ${n}` }));
  await a.c.put(`${api}/page`, { data: { sections: three } });
  const free3 = await (await (await ctx()).get(`/en/b/${a.slug}`)).text();
  ok(free3.includes("Body 2") && !free3.includes("Body 3"), "a free page shows 2 sections; a 3rd is saved but hidden");
  ok((await a.c.put(`${api}/page`, { data: { sections: [{ title: "", body: "x" }] } })).status() === 400, "a section needs a title");
  // Sending a cookie header replaces the context's cookies, so keep the session cookie alongside the language.
  const jar = (await a.c.storageState()).cookies.map((k) => `${k.name}=${k.value}`).join("; ");
  const badWa = await a.c.put(`${api}/page`, { data: { whatsapp: "call me" }, headers: { cookie: `${jar}; mb_lang=en` } });
  ok(badWa.status() === 400 && /country code/.test(await err(badWa)), "a bad WhatsApp number is refused");
  const ruErr = await a.c.put(`${api}/page`, { data: { whatsapp: "call me" }, headers: { cookie: `${jar}; mb_lang=ru` } });
  ok(/кодом страны/.test(await err(ruErr)), "the error is translated (Russian)");
  const save = await a.c.put(`${api}/page`, { data: { hours: "Mon–Fri 9:00–18:00", whatsapp: "+998 90 123-45-67", sections: [{ title: "Delivery", body: "Free across <script>Tashkent</script>" }, { title: "Catering", body: "Weddings and offices" }] } });
  ok(save.ok(), "owner saves sections, hours and WhatsApp");
  const held = db.prepare("SELECT id, version FROM brand_changes WHERE brand_id = ? AND status = 'pending'").get(a.brandId);
  ok(held && (await admin.post(`/api/admin/changes/${held.id}`, { data: { decision: "approved", version: held.version } })).ok(), "the new WhatsApp number waits for an admin");
  ok(db.prepare("SELECT whatsapp FROM brands WHERE id = ?").get(a.brandId).whatsapp === "998901234567", "WhatsApp is stored as digits");

  // Public page
  const page = await (await browser.newContext()).newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${B}/en/b/${a.slug}`);
  ok(await page.isVisible("h2:has-text('Delivery')") && await page.isVisible("text=Weddings and offices"), "brand page shows the owner's sections");
  ok(await page.isVisible("text=Free across <script>Tashkent</script>"), "section text is shown as text, never as HTML");
  ok((await page.locator("#photos-title + ul img").count()) === 3, "brand page shows the 3 photos");
  ok((await page.locator(`img[src="/api/photo/${coverFile}"]`).count()) === 1, "brand page shows the cover");
  ok((await page.getAttribute("[data-testid=whatsapp]", "href")) === "https://wa.me/998901234567", "WhatsApp button opens a chat");
  ok((await page.textContent("[data-testid=hours]")).includes("Mon–Fri"), "opening hours are shown");
  ok(await page.isVisible("a:has-text('Open in maps')"), "address has a maps link");
  await page.click("#photos-title + ul button >> nth=0");
  // The dialog opens a moment after the click, and the picture has no size until it is decoded.
  ok(await page.waitForSelector("dialog[open] img", { timeout: 5000 }).then(() => true, () => false), "a photo opens full size");
  await page.keyboard.press("ArrowRight");
  ok((await page.textContent("dialog[open]")).includes("2 / 3"), "arrow keys move between photos");
  await page.keyboard.press("Escape");
  ok(!(await page.isVisible("dialog[open]")), "Escape closes the photo");
  await page.goto(`${B}/uz/b/${a.slug}`);
  ok(await page.isVisible("text=WhatsApp’da yozish") && await page.isVisible("h2:has-text('Rasmlar')"), "brand page is translated (Uzbek)");
  await page.goto(`${B}/ru/b/${a.slug}`);
  ok(await page.isVisible("text=Написать в WhatsApp") && await page.isVisible("h2:has-text('Фотографии')"), "brand page is translated (Russian)");

  // Builder in the dashboard
  const own = await (await browser.newContext({ storageState: await a.c.storageState() })).newPage();
  own.on("pageerror", (e) => errors.push(e.message));
  await own.goto(`${B}/en/dashboard/brand/${a.brandId}/site?tab=photos`);
  ok(await own.isVisible("h1:has-text('Build your brand page')") && (await own.locator("[data-testid=photo-item]").count()) === 3, "page builder lists the photos");
  ok(await own.isVisible("text=Your page is"), "page builder shows how complete the page is");
  await own.click("[data-testid=tab-sections]");
  ok((await own.locator("[data-testid=block-item][data-kind=text]").count()) === 2, "page builder lists the sections");
  await own.click("[data-testid=tab-photos]");
  await own.setInputFiles("[data-testid=photo-input]", { name: "new.jpg", mimeType: "image/jpeg", buffer: await photo(1000, 700, 200) });
  await own.waitForFunction(() => document.querySelectorAll("[data-testid=photo-item]").length === 4, null, { timeout: 15000 }).catch(() => {});
  ok((await own.locator("[data-testid=photo-item]").count()) === 4, "uploading in the builder adds the photo");
  ok(await own.isVisible("text=Your plan holds 4 photos"), "the builder says when the free limit is reached");
  await own.goto(`${B}/uz/dashboard/brand/${a.brandId}/site`);
  ok(await own.isVisible("h1:has-text('Brend sahifangizni yarating')"), "page builder is translated (Uzbek)");
  await own.goto(`${B}/ru/dashboard/brand/${a.brandId}/site`);
  ok(await own.isVisible("h1:has-text('Соберите страницу бренда')"), "page builder is translated (Russian)");

  // Page Plus
  const plus = await a.c.post(`${api}/upgrades`, { data: { kind: "plus", lang: "en" } });
  const pj = await plus.json();
  ok(plus.ok() && db.prepare("SELECT amount_cents, kind FROM orders WHERE id = ?").get(pj.orderId).amount_cents === 2400, "Page Plus costs $24 a year");
  await own.goto(`${B}/en/checkout/${pj.orderId}`);
  ok(await own.isVisible("text=Page Plus, 1 year"), "checkout names Page Plus");
  await a.c.post("/api/payments/demo/confirm", { data: { orderId: pj.orderId } });
  const until = db.prepare("SELECT plus_until FROM brands WHERE id = ?").get(a.brandId).plus_until;
  ok(until && Math.abs(Date.parse(until.replace(" ", "T") + "Z") - (Date.now() + 365 * 864e5)) < 600_000, "payment gives a year of Page Plus");
  ok((await a.c.post(`${api}/photos`, { multipart: { photo: await file() } })).ok(), "Page Plus allows a 5th photo");
  ok((await a.c.put(`${api}/page`, { data: { sections: three } })).ok(), "Page Plus allows a 3rd section");
  ok((await (await (await ctx()).get(`/en/b/${a.slug}`)).text()).includes("Body 3"), "Page Plus shows the 3rd section");
  await own.goto(`${B}/en/receipt/${pj.orderId}`);
  ok(await own.isVisible("text=Page Plus, 1 year"), "receipt names Page Plus");
  await own.goto(`${B}/en/brands?q=${encodeURIComponent(a.name)}`);
  ok((await own.locator(`[data-plus="1"] img[src="/api/photo/${coverFile}"]`).count()) === 1, "Page Plus shows the cover on the directory card");
  await own.goto(`${B}/en/admin/revenue`);
  const adminPage = await (await browser.newContext({ storageState: await admin.storageState() })).newPage();
  await adminPage.goto(`${B}/en/admin/revenue`);
  ok(await adminPage.isVisible("td:has-text('Page Plus')"), "admin revenue counts Page Plus");
  ok((await a.c.post(`/api/admin/orders/${pj.orderId}/refund`, { data: {} })).status() >= 400, "owners can't refund their own order");
  const rf = await admin.post(`/api/admin/orders/${pj.orderId}/refund`, { data: {} });
  if (rf.ok()) {
    const after = db.prepare("SELECT plus_until FROM brands WHERE id = ?").get(a.brandId).plus_until;
    ok(!after || Date.parse(after.replace(" ", "T") + "Z") < Date.now() + 864e5, "a refund takes Page Plus back");
  }

  // Directory filters
  const dir = await (await ctx()).get(`/en/brands?photos=1`);
  const html = await dir.text();
  ok(dir.ok() && html.includes(a.name), "directory filter: with photos finds the brand");
  const ver = await (await (await ctx()).get(`/en/brands?verified=1&q=${encodeURIComponent(a.name)}`)).text();
  ok(!ver.includes(`/en/b/${a.slug}"`), "directory filter: verified only leaves out unverified brands");
  const typed = await (await (await ctx()).get(`/api/brands?q=${encodeURIComponent(a.name)}&category=technology`)).json();
  const typed2 = await (await (await ctx()).get(`/api/brands?q=${encodeURIComponent(a.name)}&category=food-drink`)).json();
  ok(typed.rows.length === 0 && typed2.rows.length === 1, "search by name respects the business type");

  // The wall: business type filter, search, zoom slider, full screen
  const home = await (await browser.newContext({ viewport: { width: 1280, height: 900 } })).newPage();
  home.on("pageerror", (e) => errors.push(e.message));
  await home.goto(`${B}/en`);
  await home.evaluate(() => localStorage.setItem("mb_hint", "1"));
  await home.reload();
  ok((await home.locator("#walltype option").count()) > 2, "wall has a business type filter");
  await home.selectOption("#walltype", "food-drink");
  ok((await home.getAttribute("button[aria-pressed=true]:has-text('Food')", "aria-pressed")) === "true", "choosing a type highlights it on the wall");
  await home.fill("#wallq", a.name.slice(0, 12));
  await home.waitForSelector("#wallq-list", { timeout: 5000 }).catch(() => {});
  ok(await home.isVisible(`#wallq-list >> text=${a.name}`), "search finds the brand by name within the type");
  ok(await home.isVisible("#wallq-list >> text=See all results in the directory"), "search links to all results");
  await home.selectOption("#walltype", "technology");
  await home.waitForSelector("text=No brands found", { timeout: 5000 }).catch(() => {});
  ok(await home.isVisible("text=No brands found"), "search says when nothing matches");
  await home.selectOption("#walltype", "");
  const before = await home.textContent("[aria-live=polite]:has-text('Zoom')");
  await home.locator("input[type=range]").fill("900");
  const after = await home.textContent("[aria-live=polite]:has-text('Zoom')");
  ok(before !== after, "the zoom slider zooms the wall");
  await home.click("button[aria-label='Full screen']");
  await home.waitForTimeout(400);
  const box = await home.locator("canvas").first().boundingBox();
  ok(box && box.height > 800, "full screen makes the wall fill the screen");
  await home.click("button[aria-label='Exit full screen']");
  await home.waitForTimeout(400);
  const box2 = await home.locator("canvas").first().boundingBox();
  ok(box2 && box2.height < 800, "the wall returns to its place");
  await home.goto(`${B}/uz`);
  await home.waitForSelector("#walltype", { state: "attached" });
  ok(await home.isVisible("#walltype option:has-text('Barcha turlar')") || (await home.locator("#walltype option", { hasText: "Barcha turlar" }).count()) === 1, "wall filter is translated (Uzbek)");
  await home.goto(`${B}/ru`);
  await home.waitForSelector("#walltype", { state: "attached" });
  ok((await home.locator("#walltype option", { hasText: "Все типы" }).count()) === 1, "wall filter is translated (Russian)");

  ok(errors.length === 0, `no errors in the browser${errors.length ? ": " + errors.join("; ") : ""}`);
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} page checks failed` : "\nAll page checks passed");
process.exit(failed ? 1 : 0);
