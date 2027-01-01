// Scam protection checks: new names, logos and links on public pages wait for an admin, names that look like a
// well-known brand, and the "don't pay in advance" note on brands that aren't verified.
// Start the app first (npm run build && npm start), then: npm run test:safety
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

async function liveOwner(admin) {
  const c = await ctx();
  await c.post("/api/auth/register", { data: { name: "Safety Tester", email: `safe-${uniq()}@example.com`, password: "blue tea at noon 7" }, headers: { cookie: "mb_lang=en" } });
  const name = `Safebrand ${uniq()}`;
  const r = await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "food-drink", website: "https://safebrand.example/", tagline: "Fresh bread daily", address: "Amir Temur 1", city: "Tashkent", country: "Uzbekistan", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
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

  // ---------- A public page can't quietly change ----------
  const a = await liveOwner(admin);
  const api = `/api/brands/${a.brandId}`;
  const row = () => db.prepare("SELECT * FROM brands WHERE id = ?").get(a.brandId);
  const change = () => { const c = db.prepare("SELECT * FROM brand_changes WHERE brand_id = ? AND status = 'pending'").get(a.brandId); return c && { ...c, data: JSON.parse(c.data) }; };
  const base = { name: a.name, category: "food-drink", website: "https://safebrand.example/", tagline: "Fresh bread daily", city: "Tashkent", country: "Uzbekistan", main_lang: "en" };
  const en = { cookie: "mb_lang=en" };
  const save = async (over = {}, logo, c = a.c) => (await c.patch(api, { multipart: { data: JSON.stringify({ ...base, ...over }), ...(logo ? { logo: { name: "l.png", mimeType: "image/png", buffer: logo } } : {}) } })).json();
  const page = async (lang = "en") => (await (await ctx()).get(`/${lang}/b/${a.slug}`)).text();
  const decide = (decision, notes = "", over = {}) => { const c = change(); return admin.post(`/api/admin/changes/${c?.id}`, { data: { decision, notes, version: c?.version, ...over } }); };
  ok(row().status === "live", "test brand is live");

  ok((await save({ tagline: "Bread from 6 am" })).waiting === false && row().tagline === "Bread from 6 am" && !change(), "text changes show at once");
  ok((await save({ website: "http://www.safebrand.example" })).waiting === false && !change(), "the same website written another way needs no check");
  ok((await save({ website: "https://safebrand.example/menu" })).waiting === false && row().website.endsWith("/menu"), "another page of the brand's own website needs no check");
  await save();

  const newName = `Other ${uniq()}`;
  const before = row();
  const r1 = await save({ name: newName, website: "https://phish.example/login", tagline: "New line", socials: { telegram: "https://t.me/otherbrand" } });
  ok(r1.waiting === true && row().name === a.name && row().website === "https://safebrand.example/" && row().socials === "{}", "a new name, website and social link wait");
  ok(row().tagline === "New line", "the rest of the same save shows at once");
  const html = await page();
  ok(html.includes(a.name) && !html.includes(newName) && !html.includes("phish.example") && !html.includes("otherbrand"), "visitors still see the old name and links");
  ok(change().data.name === newName && change().data.website === "https://phish.example/login" && change().data.socials.telegram === "https://t.me/otherbrand", "what is new is kept for the reviewer");

  // Phone and WhatsApp numbers
  await decide("rejected", "Another business");
  const put0 = async (body) => (await a.c.put(`${api}/page`, { data: body })).json();
  const call = (v) => ({ design: { buttons: [{ id: "call", kind: "call", label: "", value: v }] } });
  ok((await save({ phone: "+998 90 111 22 33" })).waiting === true && row().phone === "" && !(await page()).includes("111 22 33"), "a new phone number waits");
  ok((await a.c.get(`/en/dashboard/brand/${a.brandId}`)).ok() && change().data.phone === "+998 90 111 22 33", "the number is kept for the reviewer");
  await decide("approved");
  ok(row().phone === "+998 90 111 22 33" && (await page()).includes("111 22 33"), "an approved number shows");
  ok((await save({ phone: "(90) 111-22-33" })).waiting === false && row().phone === "(90) 111-22-33", "the same number written another way needs no check");
  ok((await save({ phone: "90 111 22 33 t.me/scam" })).waiting === true && row().phone === "(90) 111-22-33", "words can't be slipped in beside a checked number");
  await save({ phone: "(90) 111-22-33" });
  ok(!change(), "going back to the old number leaves nothing waiting");
  ok((await put0({ whatsapp: "+998 90 111 22 33" })).waiting === false && row().whatsapp === "998901112233", "the checked phone number can be used for WhatsApp at once");
  ok((await put0({ whatsapp: "+998 97 777 77 77" })).waiting === true && row().whatsapp === "998901112233" && !(await page()).includes("998977777777"), "a new WhatsApp number waits, visitors keep the old one");
  await save({ phone: "(90) 111-22-33", tagline: "Still waiting" }); await put0({ hours: "9-18" });
  ok(change()?.data.whatsapp === "998977777777", "saving other things keeps it waiting");
  ok((await (await a.c.get(`/en/dashboard/brand/${a.brandId}/site`)).text()).includes("+998977777777"), "the page editor shows the number that waits");
  ok((await put0(call("+998 93 333 33 33"))).waiting === true && !/tel:\+998933333333/.test(await page()), "a new number on a button waits too");
  ok(/Number on a button/.test(await (await admin.get("/en/admin/review", { headers: en })).text()), "the reviewer sees the numbers");
  await decide("approved");
  ok(row().whatsapp === "998977777777" && /tel:\+998933333333/.test(await page()), "approved numbers show");
  ok((await put0({ whatsapp: "", design: { buttons: [] } })).waiting === false && row().whatsapp === "", "taking a number away needs no check");
  await save({ phone: "" });
  ok(row().phone === "" && !change(), "also in the profile");
  await save({ name: newName, website: "https://phish.example/login", socials: { telegram: "https://t.me/otherbrand" } });

  // Logo
  const other = await sharp({ create: { width: 300, height: 300, channels: 3, background: "#0f766e" } }).composite([{ input: await sharp(LOGO).resize(120, 120).toBuffer(), gravity: "centre" }]).png().toBuffer();
  await save({ name: newName, website: "https://phish.example/login" }, other);
  ok(row().logo_file === before.logo_file && row().logo_version === before.logo_version && change().data.logo, "a new logo waits too");
  ok(!change().data.socials, "a link the owner took out again no longer waits");
  ok((await a.c.get(`${api}/logo`)).ok() && (await admin.get(`${api}/logo`)).ok(), "the owner and admins can see the waiting logo");
  ok((await (await ctx()).get(`${api}/logo`)).status() === 401 && (await (await liveOwner(admin)).c.get(`${api}/logo`)).status() === 404, "nobody else can");
  const firstLogo = change().data.logo.file;
  await save({ name: newName, website: "https://phish.example/login" });
  ok(change().data.logo.file === firstLogo, "saving again keeps the waiting logo");
  await save({ name: newName, website: "https://phish.example/login" }, other);
  ok(change().data.logo.file !== firstLogo && !fs.existsSync(path.join(process.env.DATA_DIR ?? "data", "uploads", firstLogo)), "a newer logo replaces the waiting one");

  // Deciding
  ok((await a.c.post(`/api/admin/changes/${change().id}`, { data: { decision: "approved", version: change().version } })).status() === 403, "the owner can't approve their own change");
  ok((await decide("rejected")).status() === 400, "declining needs a reason");
  ok((await decide("approved", "", { version: change().version - 1 })).status() === 409, "a change edited after the reviewer opened it can't be approved unseen");
  ok((await (await admin.get("/en/admin/review")).text()).includes("phish.example/login"), "the admin page lists the change");
  const waitingFile = change().data.logo.file;
  ok((await decide("rejected", "This is another business")).ok() && !change() && row().name === a.name && row().logo_file === before.logo_file, "a declined change leaves the page as it was");
  ok(!fs.existsSync(path.join(process.env.DATA_DIR ?? "data", "uploads", waitingFile)), "the declined logo is deleted");
  const email = db.prepare("SELECT email FROM users WHERE id = ?").get(row().user_id).email;
  const mail = () => db.prepare("SELECT subject, body FROM mail_outbox WHERE to_email = ? ORDER BY id DESC LIMIT 1").get(email);
  ok(mail().body.includes("This is another business"), "the owner gets the reason by email");
  ok((await (await a.c.get(`/en/dashboard/brand/${a.brandId}`)).text()).includes("This is another business"), "and sees it in the editor");

  await save({ name: newName, website: "https://newsite.example/", socials: { instagram: "https://instagram.com/newsafe" } }, other);
  ok((await decide("approved")).ok() && row().name === newName && row().website === "https://newsite.example/" && JSON.parse(row().socials).instagram && row().logo_version === before.logo_version + 1, "an approved change goes live whole");
  ok((await page()).includes("newsite.example") && row().slug === a.slug, "visitors see it, at the same address");
  ok(mail().body.includes(`/b/${a.slug}`), "the owner is told");
  Object.assign(base, { name: newName, website: "https://newsite.example/", socials: { instagram: "https://instagram.com/newsafe" } });

  await save({ website: "", socials: {} });
  ok(row().website === "" && row().socials === "{}" && !change(), "taking links away needs no check");
  Object.assign(base, { website: "", socials: {} });

  await save({ name: "Something Else Now" });
  ok((await (await ctx()).delete(`${api}/changes`)).status() === 401 && (await a.c.delete(`${api}/changes`)).ok() && !change() && row().name === newName, "the owner can take a waiting change back");

  ok((await save({ name: `${newName} Admin` }, null, admin)).waiting === false && row().name === `${newName} Admin`, "an admin's own edit needs no check");
  base.name = `${newName} Admin`;

  // ---------- Links in the page builder ----------
  db.prepare("UPDATE brands SET pro_until = datetime('now', '+30 days') WHERE id = ?").run(a.brandId);
  const design = (buttons, notice = {}) => ({ buttons, notice });
  const link = (value, label = "Shop") => ({ id: "x", kind: "link", label, value });
  const put = async (body, c = a.c) => (await c.put(`${api}/page`, { data: body })).json();
  const banner = (url) => ({ kind: "banner", on: true, title: "Sale today", body: "Everything", data: { url, label: "Open" } });
  const p1 = await put({ design: design([link("https://pay-here.example/a")], { on: true, text: "Big news", url: "https://notice.example/n", label: "More" }), blocks: [banner("https://banner.example/b"), { kind: "video", on: true, title: "Film", data: { url: "https://youtu.be/dQw4w9WgXcQ" } }] });
  let h = await page();
  ok(p1.waiting === true && !/pay-here\.example|notice\.example|banner\.example/.test(h), "new links from the page builder stay hidden");
  ok(h.includes("Sale today") && h.includes("Big news") && h.includes('data-testid="video"'), "the sections themselves show at once");
  ok(change().data.links.length === 3, "each new page link waits for a check");
  await save({ tagline: "Again" });
  ok(change()?.data.links.length === 3, "saving the profile keeps them waiting");
  await decide("approved");
  h = await page();
  ok(/pay-here\.example/.test(h) && /notice\.example/.test(h) && /banner\.example/.test(h), "approved page links show");
  const p2 = await put({ design: design([link("https://pay-here.example/a"), link("https://evil.example/x", "Pay")]) });
  h = await page();
  ok(p2.waiting && h.includes("pay-here.example") && !h.includes("evil.example"), "only the new link waits; approved ones stay");
  await decide("rejected", "We don't know this site");
  ok(!row().page_design.includes("evil.example") && row().page_design.includes("pay-here.example"), "a declined link is taken out of the page");
  await save({ website: "https://newsite.example/" }); await decide("approved"); base.website = "https://newsite.example/";
  ok((await put({ design: design([link("https://pay-here.example/a"), link("https://newsite.example/prices", "Prices")]) })).waiting === false && (await page()).includes("newsite.example/prices"), "a link into the brand's own checked website needs no check");
  await save({ website: "" }); base.website = "";
  h = await page();
  ok(h.includes("newsite.example/prices"), "links that were fine stay when the website is removed");

  // A page that isn't public is checked whole, so nothing waits there.
  const dc = await ctx();
  await dc.post("/api/auth/register", { data: { name: "Draft", email: `draft-${uniq()}@example.com`, password: "blue tea at noon 7" }, headers: en });
  const dn = `Draft ${uniq()}`;
  const did = (await (await dc.post("/api/brands", { multipart: { data: JSON.stringify({ name: dn, category: "food-drink", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } })).json()).id;
  const dr = await (await dc.patch(`/api/brands/${did}`, { multipart: { data: JSON.stringify({ name: `${dn} B`, category: "food-drink", website: "https://draft.example", main_lang: "en" }) } })).json();
  ok(dr.waiting === false && db.prepare("SELECT name FROM brands WHERE id = ?").get(did).name === `${dn} B`, "a page that isn't public yet changes freely");

  // ---------- Names that look like a well-known one ----------
  const like = async (name, c) => (await (await (c ?? (await ctx())).get(`/api/brands/name-check?name=${encodeURIComponent(name)}`)).json()).like;
  for (const [name, brand] of [
    ["Uzum Market", "Uzum"], ["G00gle Pay", "Google"], ["Сlick", "Click"], ["Pay Me", "Payme"], ["Корзинка", "Korzinka"], ["Samsunq Service", "Samsung"], ["Applle", "Apple"], ["Korzinkaa.uz", "Korzinka"], ["Яндекс Доставка", "Yandex"], ["McDonalds", "McDonald's"], ["Wildberies", "Wildberries"],
  ]) ok((await like(name)) === brand, `“${name}” looks like ${brand}`);
  for (const name of ["Zarafshon", "Silk Road Bakery", "Humoyun Savdo", "Pineapple Juice", "Bahor Choyxona", "Artelier", "Clock House", "Нон ва Чой", "Tashkent Taxi 24"])
    ok((await like(name)) === null, `“${name}” is left alone`);
  db.prepare("UPDATE brands SET verified = 1, name = 'Nurafshon Textile' WHERE id = ?").run(a.brandId);
  ok((await like("Nurafshan Textile")) === "Nurafshon Textile", "a name like a verified brand on the site is noticed");
  ok((await like("Nurafshan Textile", a.c)) === null, "but not for the brand's own owner");
  const twin = await liveOwner(admin);
  await twin.c.patch(`/api/brands/${twin.brandId}`, { multipart: { data: JSON.stringify({ name: "Uzuum Bonus", category: "food-drink", main_lang: "en" }) } });
  const queue = await (await admin.get("/en/admin/review")).text();
  ok(/data-flag="trademark"[^>]*>[^<]*(<!-- -->)?[^<]*Uzum/.test(queue), "the reviewer sees the warning on a renamed page");

  // ---------- The browser ----------
  const words = {
    en: ["Don't pay a stranger in advance.", "Waiting for a quick check", "looks like"], ru: ["Не платите незнакомым продавцам заранее.", "Ждёт быстрой проверки", "похоже на"], uz: ["Notanish sotuvchiga oldindan pul to‘lamang.", "Qisqa tekshiruv kutilmoqda", "o‘xshaydi"],
  };
  db.prepare("INSERT INTO products_services (brand_id, kind, name, price, currency) VALUES (?, 'product', 'Loaf', 9000, 'UZS')").run(twin.brandId);
  const { cookies } = await twin.c.storageState();
  for (const lang of ["en", "ru", "uz"]) {
    const [pay, wait, looks] = words[lang];
    const v = await (await browser.newContext({ extraHTTPHeaders: fakeIp(), viewport: { width: 390, height: 844 } })).newPage();
    const errors = []; v.on("pageerror", (e) => errors.push(e.message));
    await v.goto(`${B}/${lang}/b/${twin.slug}`, { waitUntil: "networkidle" });
    await v.click('[data-testid="shop-add"]'); await v.click('[data-testid="order-review"]');
    ok((await v.textContent('[data-testid="order-dialog"] [data-testid="pay-later"]')).includes(pay), `${lang}: the order form warns about paying in advance`);
    ok(await v.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${lang}: nothing sticks out on a phone`);
    if (process.env.SHOTS) await v.screenshot({ path: `${process.env.SHOTS}/order-${lang}.png` });
    const o = await browser.newContext({ extraHTTPHeaders: fakeIp(), viewport: { width: 1200, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
    await o.addCookies(cookies);
    const e = await o.newPage(); e.on("pageerror", (x) => errors.push(x.message));
    await e.goto(`${B}/${lang}/dashboard/brand/${twin.brandId}`, { waitUntil: "networkidle" });
    ok((await e.textContent('[data-testid="change-waiting"]')).includes(wait) && (await e.inputValue("#bf-name")) === "Uzuum Bonus", `${lang}: the editor says the new name waits`);
    await e.fill("#bf-name", "Payme Shop");
    await e.waitForSelector('[data-testid="name-like"]');
    ok((await e.textContent('[data-testid="name-like"]')).includes(looks), `${lang}: the form says the name looks like a known brand`);
    if (process.env.SHOTS) await e.screenshot({ path: `${process.env.SHOTS}/owner-${lang}.png`, fullPage: true });
    ok(errors.length === 0, `${lang}: no page errors ${errors.join("; ")}`);
    if (lang === "uz") {
      await e.click('[data-testid="change-withdraw"]');
      await e.waitForSelector('[data-testid="change-waiting"]', { state: "detached" });
      ok(db.prepare("SELECT COUNT(*) n FROM brand_changes WHERE brand_id = ? AND status = 'pending'").get(twin.brandId).n === 0, "the owner takes the change back in the editor");
    }
  }
  const ver = await (await browser.newContext({ extraHTTPHeaders: fakeIp() })).newPage();
  db.prepare("UPDATE brands SET verified = 1 WHERE id = ?").run(twin.brandId);
  await ver.goto(`${B}/en/b/${twin.slug}`, { waitUntil: "networkidle" });
  await ver.click('[data-testid="shop-add"]'); await ver.click('[data-testid="order-review"]');
  ok((await ver.locator('[data-testid="pay-later"]').count()) === 0, "a verified brand's order form has no warning");

  // Reviewing in the admin page
  await twin.c.patch(`/api/brands/${twin.brandId}`, { multipart: { data: JSON.stringify({ name: "Bakery Renamed", category: "food-drink", website: "https://renamed.example/", main_lang: "en" }), logo: { name: "l.png", mimeType: "image/png", buffer: other } } });
  const ac = await browser.newContext({ extraHTTPHeaders: fakeIp(), viewport: { width: 1200, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
  await ac.addCookies((await admin.storageState()).cookies);
  const ap = await ac.newPage();
  await ap.goto(`${B}/en/admin/review`, { waitUntil: "networkidle" });
  const card = ap.locator(`[data-change="${twin.brandId}"]`);
  if (process.env.SHOTS) await card.screenshot({ path: `${process.env.SHOTS}/admin-en.png` });
  await card.getByRole("button", { name: "Approve change" }).click();
  await card.waitFor({ state: "detached" });
  ok(db.prepare("SELECT name FROM brands WHERE id = ?").get(twin.brandId).name === "Bakery Renamed", "an admin approves the change from the page");

  // Deleting the account forgets what was waiting
  await save({ name: "Gone Soon" });
  await a.c.post("/api/me/delete", { data: { password: "blue tea at noon 7", confirm: true } });
  ok(!db.prepare("SELECT 1 FROM brand_changes WHERE brand_id = ?").get(a.brandId), "deleting the account forgets its changes");
} catch (e) {
  console.error(e);
  failed++;
} finally {
  await browser.close();
  db.close();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll safety checks passed");
process.exit(failed ? 1 : 0);
