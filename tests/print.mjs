// Things to print: poster, table cards and stickers with the brand's QR code on the Promote page.
// Run against a fresh server: npm run test:print   (SHOTS=dir also saves the PDFs, pictures and screenshots)
// Codes are read back from the previews, and from the PDFs themselves where pdftoppm (poppler) is installed.
import { execFileSync, spawnSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import jsQR from "jsqr";
import sharp from "sharp";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const SHOTS = process.env.SHOTS;
const db = new Database(path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db"));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const ip = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
const ctx = () => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": ip() } });
const uniq = () => crypto.randomBytes(3).toString("hex");
const save = (name, buf) => { if (SHOTS) fs.writeFileSync(path.join(SHOTS, name), buf); };
const poppler = !spawnSync("pdftoppm", ["-v"]).error;
if (!poppler) console.log("note: pdftoppm is not installed, so codes are read from the previews only");

async function read(img) {
  const { data, info } = await sharp(img).flatten({ background: "#ffffff" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data ?? null;
}
/** The printed sheet as a picture, 150 dots an inch. */
function print(pdf) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "print-"));
  fs.writeFileSync(path.join(dir, "a.pdf"), pdf);
  execFileSync("pdftoppm", ["-r", "150", "-png", path.join(dir, "a.pdf"), path.join(dir, "p")]);
  const pages = fs.readdirSync(dir).filter((f) => f.endsWith(".png"));
  const png = fs.readFileSync(path.join(dir, pages[0]));
  fs.rmSync(dir, { recursive: true });
  return { png, pages: pages.length };
}

const admin = await ctx();
await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
async function owner(name) {
  const c = await ctx();
  await c.post("/api/auth/register", { data: { name: "Print Owner", email: `print-${uniq()}@example.com`, password: "blue tea at noon 7" } });
  const r = await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "food-drink", city: "Tashkent", country: "Uzbekistan", rights_confirmed: true, main_lang: "en", items: [] }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
  const id = (await r.json()).id;
  return { c, name, id, slug: db.prepare("SELECT slug FROM brands WHERE id = ?").get(id).slug };
}
async function goLive(o) {
  const spot = await (await o.c.get("/api/wall/suggest?w=2&h=2")).json();
  const order = await (await o.c.post("/api/orders", { data: { brandId: o.id, ...spot, lang: "en" } })).json();
  await o.c.post("/api/payments/demo/confirm", { data: { orderId: order.orderId } });
  await admin.post("/api/admin/moderate", { data: { placementId: order.placementId, decision: "approved" } });
}
const url = (id, format, lang = "en", say = "page", more = "") => `/api/brands/${id}/print?format=${format}&lang=${lang}&say=${say}${more}`;
const FORMATS = ["poster", "card", "sticker"];

const browser = await chromium.launch();
try {
  const a = await owner("Navvat Bakery");
  ok((await a.c.get(url(a.id, "poster"))).status() === 404, "nothing to print before the brand is live");
  await goLive(a);

  for (const lang of ["uz", "ru", "en"]) for (const format of FORMATS) {
    const pic = await a.c.get(url(a.id, format, lang, "page", "&preview"));
    const svg = await pic.body();
    const got = pic.ok() ? await read(svg) : null;
    ok(pic.headers()["content-type"] === "image/svg+xml" && got?.endsWith(`/${lang}/b/${a.slug}`), `${lang} ${format}: the code opens the page in that language`);
    save(`${format}-${lang}.png`, await sharp(svg).png().toBuffer());
    const r = await a.c.get(url(a.id, format, lang));
    const pdf = await r.body();
    ok(r.headers()["content-type"] === "application/pdf" && pdf.subarray(0, 5).toString() === "%PDF-" && /MediaBox \[0 0 595\.28 841\.89\]/.test(pdf.toString("latin1")), `${lang} ${format}: an A4 PDF`);
    save(`${format}-${lang}.pdf`, pdf);
    if (!poppler) continue;
    // Every piece on the sheet, one by one; the upper cards are upside down.
    const { png, pages } = print(pdf);
    save(`${format}-${lang}-sheet.png`, png);
    const { width, height } = await sharp(png).metadata();
    const [cols, rows] = { poster: [1, 1], card: [2, 2], sticker: [2, 3] }[format];
    let good = 0;
    for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
      const w = Math.floor(width / cols), h = Math.floor(height / rows);
      if (await read(await sharp(png).extract({ left: col * w, top: row * h, width: w, height: h }).png().toBuffer()) === got) good++;
    }
    ok(pages === 1 && good === cols * rows, `${lang} ${format}: all ${cols * rows} printed code(s) scan, on one page`);
  }
  const dl = await a.c.get(url(a.id, "card", "ru"));
  ok(dl.headers()["content-disposition"] === `attachment; filename="${a.slug}-card-ru.pdf"`, "it is saved under a clear name");

  // Only the brand's own team
  ok((await (await ctx()).get(url(a.id, "poster"))).status() === 401, "visitors can't draw prints");
  const b = await owner(`Чайхана Ўзбегим Ғиждувон 🍇 ${uniq()}`);
  ok((await b.c.get(url(a.id, "poster"))).status() === 404, "nor can other owners");
  await goLive(b);

  // Headlines follow what the page shows
  ok((await a.c.get(url(a.id, "banner"))).status() === 404 && (await a.c.get(url(a.id, "poster", "en", "toString"))).status() === 404, "an unknown format or headline is refused");
  ok((await a.c.get(url(a.id, "poster", "en", "items"))).status() === 404, "no “see products” poster without products");
  ok((await read(await (await a.c.get(url(a.id, "poster", "en", "review", "&preview"))).body()))?.endsWith(`/en/b/${a.slug}#reviews`), "the review poster opens the reviews");
  db.prepare("INSERT INTO products_services (brand_id, kind, name, price, currency) VALUES (?, 'product', 'Navvat cake', 90000, 'UZS')").run(a.id);
  const items = await (await a.c.get(url(a.id, "sticker", "uz", "items", "&preview"))).body();
  save("sticker-items-uz.png", await sharp(items).png().toBuffer());
  ok((await read(items))?.endsWith(`/uz/b/${a.slug}#catalog`), "with products, the code opens the catalog");
  ok((await a.c.get(url(a.id, "poster", "en", "menu"))).status() === 404, "a page that isn't a menu doesn't say “menu”");

  // Names, logos and colours that are hard to draw
  const hard = async (label, set, more = "") => {
    db.prepare(`UPDATE brands SET ${set} WHERE id = ?`).run(b.id);
    for (const f of FORMATS) {
      const r = await b.c.get(url(b.id, f, "ru", "review", "&preview" + more));
      const buf = await r.body();
      ok(r.ok() && (await read(buf))?.includes(`/ru/b/${b.slug}`), `${label}: the ${f} still scans`);
      save(`hard-${label.replace(/\W+/g, "-")}-${f}.png`, await sharp(buf).png().toBuffer());
    }
    ok((await b.c.get(url(b.id, "sticker", "ru", "review"))).ok(), `${label}: the PDF works`);
  };
  await hard("cyrillic", "color = '#0f766e'");
  await hard("long name, no logo", "name = 'Toshkent shahridagi eng katta qurilish mollari va uy jihozlari do‘koni', logo_file = NULL, color = '#ffc21a'");
  await hard("white colour, unknown letters", "name = '東京 🍜', color = '#ffffff'");
  db.prepare("UPDATE brands SET listing = 1 WHERE id = ?").run(b.id);
  ok((await b.c.get(url(b.id, "poster"))).status() === 404, "no prints for a starter page nobody has claimed");

  // The Promote page
  const cookies = (await a.c.storageState()).cookies;
  const open = async (opts, lang) => {
    const c = await browser.newContext(opts);
    await c.addCookies(cookies);
    const p = await c.newPage();
    await p.goto(`${B}/${lang}/dashboard/brand/${a.id}/promote#print`);
    await p.locator("[data-testid=print-kit]").scrollIntoViewIfNeeded();
    return p;
  };
  const drawn = (p) => p.waitForFunction(() => { const i = [...document.querySelectorAll("[data-testid=print-kit] img")]; i.forEach((x) => { x.loading = "eager"; }); return i.length === 3 && i.every((x) => x.complete && x.naturalWidth > 0); }, null, { timeout: 20000 });
  const p = await open({ viewport: { width: 1280, height: 1300 }, deviceScaleFactor: 2 }, "en");
  const kit = p.locator("[data-testid=print-kit]");
  await drawn(p);
  if (SHOTS) await kit.screenshot({ path: path.join(SHOTS, "1-print-kit-en.png") });
  ok(await kit.locator("button[aria-pressed=true]:has-text('products and prices')").count() === 1, "a brand with products starts on the products headline");
  await kit.locator("button:has-text('Русский')").click();
  await kit.locator("button:has-text('leave a review')").click();
  await drawn(p);
  const [file] = await Promise.all([p.waitForEvent("download"), kit.locator("a:has-text('Download PDF')").first().click()]);
  ok(file.suggestedFilename() === `${a.slug}-poster-ru.pdf` && (await file.failure()) === null, "choosing Russian and a headline changes what is downloaded");

  const m = await open({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, "uz");
  await drawn(m);
  ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the page fits a small phone");
  if (SHOTS) await m.locator("[data-testid=print-kit]").screenshot({ path: path.join(SHOTS, "2-print-kit-phone-uz.png") });
} finally {
  await browser.close();
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
