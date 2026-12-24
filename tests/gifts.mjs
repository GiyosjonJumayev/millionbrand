// Free spots: an admin puts businesses on the wall without payment, 10 x 10 at most, and hands the page to its owner.
// Run against a fresh server: npm run test:gifts   (SHOTS=dir also saves screenshots)
import crypto from "node:crypto";
import path from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import Database from "better-sqlite3";
import { chromium, request } from "playwright";
import { wallLive } from "./wall-helper.mjs";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const FILE = fileURLToPath(new URL("./fixtures/logo.png", import.meta.url));
const db = new Database(path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db"));
const LOGO = fs.readFileSync(FILE);
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const ip = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
const ctx = () => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": ip() } });
const uniq = () => crypto.randomBytes(4).toString("hex");
const PW = "blue tea at noon 7";
const join = async (name) => { const c = await ctx(); await c.post("/api/auth/register", { data: { name, email: `gift-${uniq()}@example.com`, password: PW } }); return c; };
const brand = async (c, name) => (await (await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "food-drink", city: "Tashkent", rights_confirmed: true, main_lang: "en", items: [] }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } })).json()).id;
const spot = async (c, w, h) => (await c.get(`/api/wall/suggest?w=${w}&h=${h}`)).json();
const give = (c, data) => c.post("/api/admin/gifts", { data });

const browser = await chromium.launch();
try {
  const admin = await ctx();
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  const revenue = async () => (await (await admin.get("/en/admin/revenue")).text()).match(/\$[\d,.]+/g)?.join() ?? "";
  const before = await revenue();
  const stats0 = await (await admin.get("/api/stats")).json();

  // Limits and permissions
  const id = await brand(admin, `Gift Cafe ${uniq()}`);
  for (const [w, h] of [[11, 10], [10, 11], [20, 5]]) {
    const r = await give(admin, { brandId: id, x: 5, y: 5, w, h });
    ok(r.status() === 400, `a ${w} x ${h} free spot is refused`);
  }
  for (const bad of [{ w: 0, h: 5 }, { w: 2.5, h: 5 }, { w: -5, h: -5 }])
    ok((await give(admin, { brandId: id, x: 5, y: 5, ...bad })).status() === 400, `size ${JSON.stringify(bad)} is refused`);
  const owner = await join("Friend");
  const s10 = await spot(admin, 10, 10);
  ok((await give(owner, { brandId: id, ...s10 })).status() === 403, "owners can't give free spots");
  ok((await give(await ctx(), { brandId: id, ...s10 })).status() === 401, "visitors can't give free spots");

  // Giving
  const res = await give(admin, { brandId: id, ...s10, note: "A friend" });
  const g = await res.json();
  ok(res.ok() && g.token, "admin gives a 10 x 10 spot and gets a link for the owner");
  ok((await wallLive(admin)).some((p) => p.slug === g.slug && p.w === 10 && p.h === 10), "it is on the wall at once");
  ok((await (await ctx()).get(`/en/b/${g.slug}`)).ok(), "visitors can open its page");
  ok((await give(admin, { brandId: id, ...(await spot(admin, 2, 2)) })).status() === 409, "one free spot per business");
  const other = await brand(owner, `Known Owner ${uniq()}`);
  ok((await give(admin, { brandId: other, ...s10 })).status() === 409, "a taken spot is refused");
  const o2 = await (await give(admin, { brandId: other, ...(await spot(admin, 3, 4)) })).json();
  ok(o2.placementId && o2.token === null, "a registered business gets a spot with no link needed");
  ok((await revenue()) === before, "income doesn't change");

  // Starter pages: never on the wall while nobody has claimed them; a claimed one keeps its page after a spot is taken back
  const known = `Starter Shop ${uniq()}`;
  await admin.post("/api/brands", { multipart: { data: JSON.stringify({ name: known, category: "retail", city: "Tashkent", rights_confirmed: true, main_lang: "en", items: [] }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
  const st = db.prepare("SELECT id, slug FROM brands WHERE name = ?").get(known);
  db.prepare("UPDATE brands SET listing = 1, status = 'live' WHERE id = ?").run(st.id);
  const s2 = await spot(admin, 2, 2);
  ok((await give(admin, { brandId: st.id, ...s2 })).status() === 404, "an unclaimed starter page can't go on the wall");
  ok(!(await (await admin.get("/en/admin/gifts")).text()).includes(known), "and isn't offered in the list");
  db.prepare("UPDATE brands SET listing = 2 WHERE id = ?").run(st.id);
  const claimed = await (await give(admin, { brandId: st.id, ...s2 })).json();
  await admin.delete(`/api/admin/gifts/${claimed.placementId}`);
  ok(claimed.placementId && db.prepare("SELECT status FROM brands WHERE id = ?").get(st.id).status === "live", "a claimed one gets a spot, and keeps its page when the spot is taken back");
  db.prepare("UPDATE brands SET logo_file = NULL WHERE id = ?").run(st.id);
  ok((await give(admin, { brandId: st.id, ...s2 })).status() === 400, "a business without a logo is refused");

  // Handing over
  ok((await admin.post("/api/handover", { data: { token: g.token } })).status() === 400, "the admin can't use the owner's link");
  ok((await (await ctx()).post("/api/handover", { data: { token: g.token } })).status() === 401, "the link needs an account");
  const renew = await (await admin.post(`/api/admin/gifts/${g.placementId}`)).json();
  ok((await owner.post("/api/handover", { data: { token: g.token } })).status() === 404, "a new link switches the old one off");
  ok((await owner.post(`/api/admin/gifts/${g.placementId}`)).status() === 403, "owners can't make links");

  const page = await (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": ip() } })).newPage();
  await page.goto(`${B}/en/handover/${renew.token}`);
  ok(await page.isVisible("h1:has-text('is on the wall')"), "the link shows the business before sign-in");
  await page.click("a[href*='/register?next']");
  await page.fill("#name", "Real Owner");
  await page.fill("#email", `real-${uniq()}@example.com`);
  await page.fill("#password", PW);
  await page.click("button.btn-primary");
  await page.waitForSelector("[data-testid=accept-handover]");
  await page.click("[data-testid=accept-handover]");
  await page.waitForURL("**/en/dashboard");
  ok(await page.isVisible("h2:has-text('Gift Cafe')"), "after signing up the owner manages the page");
  ok((await owner.post("/api/handover", { data: { token: renew.token } })).status() === 404, "the link works once");
  ok((await admin.post(`/api/admin/gifts/${g.placementId}`)).status() === 400, "no new link once the owner has the page");

  // Taking back
  ok((await owner.delete(`/api/admin/gifts/${o2.placementId}`)).status() === 403, "owners can't take spots back");
  ok((await admin.delete(`/api/admin/gifts/${g.placementId}`)).ok(), "admin takes the spot back");
  ok(!(await wallLive(admin)).some((p) => p.slug === g.slug), "it is off the wall");
  ok((await (await admin.get(`/api/wall/suggest?x=${s10.x}&y=${s10.y}&w=10&h=10`)).json()).free === true, "its space is free again");
  await admin.delete(`/api/admin/gifts/${o2.placementId}`);
  ok((await (await admin.get("/api/stats")).json()).sold === stats0.sold, "taken units are back where they started");
  const live = (await wallLive(admin))[0];
  ok((await admin.delete(`/api/admin/gifts/${live.id}`)).status() === 404, "a normal spot can't be removed this way");

  // The whole form, in each language and on a phone
  const texts = { en: "Free spots", ru: "Бесплатные места", uz: "Bepul joylar" };
  for (const [lang, title] of Object.entries(texts)) {
    const phone = lang === "uz";
    const p = await (await browser.newContext({ storageState: await admin.storageState(), viewport: phone ? { width: 390, height: 844 } : { width: 1280, height: 900 }, deviceScaleFactor: 2 })).newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    await p.goto(`${B}/${lang}/admin/gifts`);
    ok((await p.textContent("h1")) === title, `/${lang}/admin/gifts opens`);
    const name = `${{ en: "Friend Bakery", ru: "Пекарня друга", uz: "Do‘st novvoyxonasi" }[lang]} ${uniq().slice(0, 3)}`;
    await p.click("[data-testid=gift-give]");
    ok(await p.isVisible("[role=alert]:not(#__next-route-announcer__)"), `/${lang}: it asks for what is missing`);
    await p.setInputFiles("#bf-logo", FILE);
    await p.fill("#bf-name", name);
    await p.selectOption("#bf-category", "food-drink");
    await p.fill("#bf-city", "Tashkent");
    await p.check("[data-testid=rights]");
    await p.fill("#gift-w", "50");
    ok((await p.inputValue("#gift-w")) === "10", `/${lang}: the size field stops at 10`);
    await p.click("button.btn-ghost.w-full");
    await p.waitForSelector("[data-testid=gift-spot]");
    await p.fill("#gift-note", { en: "Example for new owners", ru: "Пример для новых владельцев", uz: "Yangi egalar uchun namuna" }[lang]);
    if (process.env.SHOTS) { await p.waitForTimeout(1200); await p.screenshot({ path: path.join(process.env.SHOTS, `form-${lang}.png`) }); }
    await p.click("[data-testid=gift-give]");
    await p.waitForSelector("[data-testid=gift-done]");
    ok((await p.inputValue("#new-link")).includes(`/${lang}/handover/`), `/${lang}: the owner's link is ready to copy`);
    await p.waitForSelector(`[data-testid=gifts] >> text=${name}`);
    ok((await p.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 0, `/${lang}: nothing sticks out sideways`);
    if (process.env.SHOTS) {
      const link = await p.inputValue("#new-link");
      await p.evaluate(() => scrollTo(0, 0)); await p.waitForTimeout(300);
      await p.screenshot({ path: path.join(process.env.SHOTS, `list-${lang}.png`) });
      const v = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 })).newPage();
      await v.goto(link); await v.screenshot({ path: path.join(process.env.SHOTS, `owner-${lang}.png`) });
    }
    if (lang === "en") {
      const row = p.locator("[data-testid=gifts] li", { hasText: name });
      await row.locator("button", { hasText: "Take back" }).click();
      await row.locator("button", { hasText: "from the wall" }).click();
      await row.waitFor({ state: "detached" });
      ok(true, "the list takes a spot back after asking once more");
    }
    ok(!errors.length, `/${lang}: no page errors ${errors.join("; ")}`);
  }
} catch (e) {
  console.error(e);
  failed++;
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll free spot checks passed");
process.exit(failed ? 1 : 0);
