// Ready-made posts: the "We're on the wall" pictures and caption on the Promote page, and the link to them in the
// approval message. Run against a fresh server: npm run test:share   (SHOTS=dir also saves the pictures and screenshots)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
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
const shot = (name, buf) => { if (SHOTS) fs.writeFileSync(path.join(SHOTS, name), buf); };

const admin = await ctx();
await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
async function owner(name) {
  const c = await ctx();
  const email = `share-${uniq()}@example.com`;
  await c.post("/api/auth/register", { data: { name: "Share Owner", email, password: "blue tea at noon 7" } });
  const r = await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "food-drink", city: "Tashkent", country: "Uzbekistan", rights_confirmed: true, main_lang: "en", items: [] }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
  return { c, email, name, id: (await r.json()).id };
}
async function goLive(o) {
  const spot = await (await o.c.get("/api/wall/suggest?w=2&h=2")).json();
  const order = await (await o.c.post("/api/orders", { data: { brandId: o.id, ...spot, lang: "en" } })).json();
  await o.c.post("/api/payments/demo/confirm", { data: { orderId: order.orderId } });
  await admin.post("/api/admin/moderate", { data: { placementId: order.placementId, decision: "approved" } });
}
const url = (id, format, lang = "en", more = "") => `/api/brands/${id}/share-image?format=${format}&lang=${lang}${more}`;

const browser = await chromium.launch();
try {
  const a = await owner(`Navvat Bakery ${uniq()}`);
  ok((await a.c.get(url(a.id, "post"))).status() === 404, "no picture before the brand is live");
  await goLive(a);
  db.prepare("UPDATE users SET lang = 'en' WHERE email = ?").run(a.email);

  const seen = new Set();
  for (const lang of ["uz", "ru", "en"]) for (const [format, h] of [["post", 1080], ["story", 1920]]) {
    const r = await a.c.get(url(a.id, format, lang));
    const buf = await r.body();
    const m = r.ok() ? await sharp(buf).metadata() : {};
    ok(r.headers()["content-type"] === "image/png" && m.width === 1080 && m.height === h, `${lang} ${format} is a 1080 x ${h} PNG`);
    seen.add(crypto.createHash("sha1").update(buf).digest("hex"));
    shot(`${format}-${lang}.png`, buf);
  }
  ok(seen.size === 6, "each language has its own picture");
  const dl = await a.c.get(url(a.id, "post", "en", "&download"));
  ok(/^attachment; filename="[a-z0-9-]+-post\.png"$/.test(dl.headers()["content-disposition"] ?? ""), "it can be saved as a file");
  ok((await a.c.get(url(a.id, "banner"))).status() === 404, "an unknown format is refused");

  // Only the brand's own team
  ok((await (await ctx()).get(url(a.id, "post"))).status() === 401, "visitors can't draw pictures");
  const b = await owner(`Чайхана Ўзбегим Ғиждувон 🍇 ${uniq()}`);
  ok((await b.c.get(url(a.id, "post"))).status() === 404, "nor can other owners");

  // On Million Brands but not on the wall: the words change
  const promote = async (o, lang) => (await (await o.c.get(`/${lang}/dashboard/brand/${o.id}/promote`)).text());
  ok((await promote(a, "en")).includes(`${a.name} now has its own spot on the Million Brands wall`), "the caption says the brand is on the wall");
  await goLive(b);
  const wallPic = await (await b.c.get(url(b.id, "post", "ru"))).body();
  shot("post-cyrillic.png", wallPic);
  db.prepare("DELETE FROM ad_units WHERE placement_id IN (SELECT id FROM placements WHERE brand_id = ?)").run(b.id);
  db.prepare("UPDATE placements SET status = 'expired' WHERE brand_id = ?").run(b.id);
  const offWall = await (await b.c.get(url(b.id, "post", "ru"))).body();
  shot("post-off-wall.png", offWall);
  ok(!offWall.equals(wallPic), "a brand without a live spot gets a picture that doesn't mention the wall");
  const html = await promote(b, "en");
  ok(html.includes(`${b.name} is now on Million Brands.`) && !html.includes(`${b.name} now has its own spot`), "and a caption that doesn't either");

  // Names and logos that are hard to draw
  db.prepare("UPDATE brands SET name = ?, logo_file = NULL WHERE id = ?").run("Toshkent shahridagi eng katta qurilish mollari va uy jihozlari do‘koni", b.id);
  const long = await b.c.get(url(b.id, "story", "uz"));
  shot("story-long-no-logo.png", await long.body());
  ok(long.ok(), "a long name without a logo still works");
  db.prepare("UPDATE brands SET name = ? WHERE id = ?").run("東京 🍜", b.id);
  ok((await b.c.get(url(b.id, "post"))).ok(), "a name in letters we can't draw still works");
  db.prepare("UPDATE brands SET listing = 1 WHERE id = ?").run(b.id);
  ok((await b.c.get(url(b.id, "post"))).status() === 404, "no pictures for a starter page nobody has claimed");

  const mail = db.prepare("SELECT body FROM mail_outbox WHERE to_email = ? AND body LIKE '%/promote#posts%'").get(a.email);
  ok(!!mail && mail.body.includes(`/dashboard/brand/${a.id}/promote#posts`), "the approval email links to the ready-made posts");

  // The Promote page
  const cookies = (await a.c.storageState()).cookies;
  const open = async (opts, lang, init) => {
    const c = await browser.newContext(opts);
    await c.addCookies(cookies);
    if (init) await c.addInitScript(init);
    const p = await c.newPage();
    await p.goto(`${B}/${lang}/dashboard/brand/${a.id}/promote#posts`);
    await p.locator("[data-testid=share-images]").scrollIntoViewIfNeeded();
    await p.waitForFunction(() => [...document.querySelectorAll("[data-testid=share-images] img")].every((i) => i.complete && i.naturalWidth === 1080), null, { timeout: 20000 });
    return p;
  };
  const p = await open({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 }, "en", () => { navigator.canShare = undefined; });
  const box = p.locator("[data-testid=share-images]");
  ok(await box.locator("button:has-text('Share')").count() === 0 && await box.locator("a:has-text('Save picture')").count() === 2, "a computer offers to save the pictures");
  if (SHOTS) await box.screenshot({ path: path.join(SHOTS, "1-ready-posts-en.png") });
  await box.locator("button:has-text('Русский')").click();
  ok((await box.locator("textarea").inputValue()).includes(`У ${a.name} теперь есть своё место`) && (await box.locator("img").first().getAttribute("src")).includes("lang=ru"), "choosing Russian changes the pictures and the caption");

  const fake = () => { navigator.canShare = () => true; navigator.share = async (d) => { window.__shared = { name: d.files[0].name, size: d.files[0].size, type: d.files[0].type, text: d.text }; }; };
  const m = await open({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }, "uz", fake);
  ok(await m.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the page fits a small phone");
  if (SHOTS) await m.locator("[data-testid=share-images]").screenshot({ path: path.join(SHOTS, "2-ready-posts-phone-uz.png") });
  await m.locator("[data-testid=share-images] button:has-text('Ulashish')").nth(1).click();
  await m.waitForFunction(() => window.__shared);
  const s = await m.evaluate(() => window.__shared);
  ok(s.name.endsWith("-story.png") && s.type === "image/png" && s.size > 10000 && s.text.includes(a.name), "a phone hands the story and its caption to the app the owner picks");
  await m.evaluate(() => { navigator.share = async () => { throw new Error("nope"); }; });
  await m.locator("[data-testid=share-images] button:has-text('Ulashish')").first().click();
  await m.waitForSelector("text=Rasmni ulashib bo‘lmadi");
  ok(true, "if sharing fails, the page says to save the picture instead");
} finally {
  await browser.close();
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
