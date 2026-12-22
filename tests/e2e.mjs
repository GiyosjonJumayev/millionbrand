// End-to-end check of the main journeys in all three languages.
// Start the app first (npm run build && npm start), then: npm run e2e
// BASE_URL defaults to http://localhost:3000. Uses a fresh or sample database.
import { chromium } from "playwright";
import { fileURLToPath } from "node:url";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const LOGO = fileURLToPath(new URL("./fixtures/logo.png", import.meta.url));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };

const browser = await chromium.launch();
const errors = [];
const page = async (locale, opts = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale, ...opts });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(e.message));
  return p;
};

try {
  // Language: browser preference, switcher, remembered choice, search in Cyrillic
  const r = await page("ru-RU");
  await r.goto(B + "/");
  ok(r.url().endsWith("/ru"), "a Russian browser lands on /ru");
  ok((await r.getAttribute("html", "lang")) === "ru", "<html lang> follows the page language");
  await r.click("a[hreflang=en]"); await r.waitForURL("**/en");
  ok(await r.isVisible("text=One wall. A million brands."), "language switcher opens English");
  await r.goto(B + "/brands");
  ok(r.url().includes("/en/brands"), "the chosen language is remembered");
  await r.goto(B + "/ru/brands?q=" + encodeURIComponent("кофе"));
  ok((await r.locator("a.card").count()) > 0, "Russian search finds a brand translated into Russian");
  await r.goto(B + "/uz/b/silk-road-coffee");
  ok((await r.content()).includes('hreflang="ru"'), "brand pages list their other languages for search engines");

  // Buy flow in Uzbek
  const name = `Чойхона ${Date.now().toString(36)}`;
  const p = await page("uz-UZ");
  await p.goto(B + "/uz/advertise?pkg=business");
  ok(p.url().includes("/uz/register"), "buying while signed out asks to register, in Uzbek");
  await p.fill("#name", "Sinov"); await p.fill("#email", `t${Date.now()}@example.com`); await p.fill("#password", "password123");
  await p.click("form button.btn-primary");
  await p.waitForURL("**/uz/advertise**"); await p.waitForTimeout(1200);
  await p.click("button:has-text('Davom etish')");
  ok(await p.isVisible("[role=alert]"), "a spot is required before continuing");
  await p.click("button:has-text('bo‘sh joy')"); await p.waitForTimeout(1000);
  await p.click("button:has-text('Davom etish')");
  await p.setInputFiles("#bf-logo", LOGO);
  await p.fill("#bf-name", name); await p.selectOption("#bf-category", "food-drink");
  ok((await p.inputValue("#bf-main-lang")) === "uz", "the page language is the brand's main language by default");
  await p.fill("#bf-tagline", "Eng mazali palov."); await p.fill("#bf-description", "Toshkentdagi oilaviy choyxona.");
  await p.fill("#bf-i-name-0", "Palov");
  await p.click("summary:has-text('Русский')");
  await p.fill("#bf-tr-ru-tagline", "Самый вкусный плов.");
  await p.fill("#bf-tr-ru-i0-name", "Плов");
  await p.check("input[type=checkbox]");
  await p.click("button.btn-primary:has-text('Ko‘rish')"); await p.waitForTimeout(1000);
  await p.click("aside button.btn-primary");
  await p.waitForURL("**/uz/checkout/**");
  ok(true, "checkout opens in Uzbek");
  await p.click("button.btn-primary"); await p.waitForURL("**/uz/dashboard**");
  ok(await p.isVisible("[role=status]"), "payment confirmed on the dashboard");

  // Admin approves
  const a = await page("en-US");
  await a.goto(B + "/en/login");
  await a.fill("#email", "admin@millionbrands.test"); await a.fill("#password", process.env.ADMIN_PASSWORD ?? "admin1234");
  await a.click("form button"); await a.waitForURL("**/en/dashboard");
  await a.goto(B + "/en/admin");
  await a.locator("article", { hasText: name }).locator("button:has-text('Approve')").click(); await a.waitForTimeout(800);
  const wall = await (await a.request.get(B + "/api/wall")).json();
  const spot = wall.live.find((x) => x.name === name);
  ok(spot && /^choyxona-/.test(spot.slug), "approved brand is on the wall, with a Latin web address");

  // Brand page per language
  const v = await page("en-US");
  await v.goto(B + "/ru/b/" + spot.slug);
  ok(await v.isVisible("text=Самый вкусный плов.") && await v.isVisible("text=Плов"), "Russian visitors see the Russian translation");
  await v.goto(B + "/uz/b/" + spot.slug);
  ok(await v.isVisible("text=Eng mazali palov."), "Uzbek visitors see the original");
  await v.goto(B + "/en/b/" + spot.slug);
  ok(await v.isVisible("text=This brand wrote its page in"), "English visitors get the original with a note");

  // No double-selling, error in the buyer's language
  const res = await p.request.post(B + "/api/orders", { data: { brandId: spot.brandId, x: spot.x, y: spot.y, w: 2, h: 2, lang: "uz" } });
  const body = await res.json();
  ok(res.status() === 409 && !body.error.startsWith("Part of"), "sold units can't be bought again; error is in Uzbek");

  // Visitor features (phase 2)
  const w = await page("en-US");
  await w.goto(B + "/en");
  ok(await w.waitForSelector("text=Welcome to the wall", { timeout: 5000 }).then(() => true, () => false), "first visit shows a short hint on the wall");
  await w.click("button:has-text('Got it')");
  await w.reload(); await w.waitForTimeout(800);
  ok(!(await w.isVisible("text=Welcome to the wall")), "the hint stays closed after that");
  ok(await w.isVisible("text=Brand of the day"), "home page shows a brand of the day");
  const lensBtn = w.locator("[role=toolbar] button", { hasText: "Food & drink" });
  await lensBtn.click();
  ok((await lensBtn.getAttribute("aria-pressed")) === "true", "category lens highlights one category on the wall");
  await w.goto(B + "/en/b/silk-road-coffee");
  await w.click("button:has-text('Save')");
  ok((await w.getAttribute("button[aria-pressed]", "aria-pressed")) === "true", "a brand can be saved");
  await w.goto(B + "/en/saved");
  await w.waitForSelector("text=Silk Road Coffee");
  ok(true, "saved brands are listed on the Saved page");
  await w.goto(B + "/en/b/silk-road-coffee");
  const ld = await w.locator("script[type='application/ld+json']").textContent();
  ok(JSON.parse(ld)["@type"] === "LocalBusiness", "brand pages carry structured data for search engines");
  await w.click("a:has-text('Show on the wall')");
  await w.waitForURL("**/en?at=silk-road-coffee**");
  ok(true, "'Show on the wall' opens the wall at the brand");
  const sm = await w.request.get(B + "/sitemap.xml");
  const smText = await sm.text();
  ok(sm.status() === 200 && smText.includes("/ru/b/silk-road-coffee"), "sitemap lists brand pages in every language");
  await w.goto(B + "/en/brands?city=Samarkand");
  const cities = await w.locator("a.card").allTextContents();
  ok(cities.length > 0 && cities.every((c) => c.includes("Samarkand")), "directory filters by city");

  ok(errors.length === 0, "no errors in the browser" + (errors.length ? `: ${errors.join("; ")}` : ""));
} finally {
  await browser.close();
}
process.exit(failed ? 1 : 0);
