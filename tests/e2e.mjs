// End-to-end check of the main journeys in all three languages.
// Start the app first (npm run build && npm start), then: npm run e2e
// BASE_URL defaults to http://localhost:3000. Uses a fresh or sample database.
import { chromium } from "playwright";
import { wallLive } from "./wall-helper.mjs";
import { fileURLToPath } from "node:url";

// Each test visitor gets its own network address, so rate limits apply per visitor and runs can repeat.
const fakeIp = () => ({ "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}` });
const B = process.env.BASE_URL ?? "http://localhost:3000";
const LOGO = fileURLToPath(new URL("./fixtures/logo.png", import.meta.url));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };

const browser = await chromium.launch();
const errors = [];
const page = async (locale, opts = {}) => {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, locale, extraHTTPHeaders: fakeIp(), ...opts });
  const p = await ctx.newPage();
  p.on("pageerror", (e) => errors.push(`${p.url()} ${e.message}`));
  return p;
};

try {
  // Language: browser preference, switcher, remembered choice, search in Cyrillic
  const r = await page("ru-RU");
  await r.goto(B + "/");
  ok(r.url().endsWith("/ru"), "a Russian browser lands on /ru");
  ok((await r.getAttribute("html", "lang")) === "ru", "<html lang> follows the page language");
  await r.click("a[hreflang=en]"); await r.waitForURL("**/en");
  // The switcher stores the choice when its click runs, which can be just after the page
  // finishes loading on a first visit.
  await r.waitForFunction(() => document.cookie.includes("mb_lang=en"), null, { timeout: 5000 }).catch(() => {});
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
  ok(p.url().includes("/uz/register?next=") && await p.isVisible("[data-testid=account-first]"), "reserving a spot starts with an account, in Uzbek");
  await p.fill("#name", "Sinov"); await p.fill("#email", `t${Date.now()}@example.com`); await p.fill("#password", "blue tea at noon 7");
  await p.click("main form button.btn-primary");
  await p.waitForURL("**/uz/advertise?pkg=business");
  ok(true, "after signing up, the visitor is back at the chosen package");
  await p.waitForTimeout(1200);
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
  await p.check("[data-testid=rights]");
  await p.click("button.btn-primary:has-text('Ko‘rish')"); await p.waitForTimeout(1000);
  await p.click("aside button.btn-primary");
  await p.waitForURL("**/uz/checkout/**");
  ok(true, "checkout opens in Uzbek");
  await p.click("button.btn-primary.w-full"); await p.waitForURL("**/uz/dashboard**");
  ok(await p.isVisible("[role=status]"), "payment confirmed on the dashboard");

  // Admin approves
  const a = await page("en-US");
  await a.goto(B + "/en/login");
  await a.fill("#email", "admin@millionbrands.test"); await a.fill("#password", process.env.ADMIN_PASSWORD ?? "admin1234");
  await a.click("form button"); await a.waitForURL("**/en/admin");
  ok(await a.isVisible("[data-testid=admin-console]") && await a.isVisible("[data-testid=numbers]"), "an admin lands on the admin dashboard");
  await a.goto(B + "/en/admin/review");
  await a.locator("article", { hasText: name }).locator("button:has-text('Approve')").click(); await a.waitForTimeout(800);
  const spot = (await wallLive(a.request, B)).find((x) => x.name === name);
  ok(spot && /^choyxona-/.test(spot.slug), "approved brand is on the wall, with a Latin web address");

  // Brand page per language
  const v = await page("en-US");
  await v.goto(B + "/ru/b/" + spot.slug);
  ok(await v.isVisible("text=Самый вкусный плов.") && await v.isVisible("text=Плов"), "Russian visitors see the Russian translation");
  await v.goto(B + "/uz/b/" + spot.slug);
  ok(await v.isVisible("text=Eng mazali palov."), "Uzbek visitors see the original");
  await v.goto(B + "/en/b/" + spot.slug);
  ok(await v.isVisible("text=This brand wrote its page in"), "English visitors get the original with a note");

  // Business owner tools (phase 3)
  await v.goto(B + "/en/b/" + spot.slug);
  await v.click("button:has-text('Contact business')");
  await v.fill("#enq-name", "Aziza"); await v.fill("#enq-email", "aziza@example.com"); await v.fill("#enq-phone", "+998 90 123 45 67");
  await v.fill("#enq-msg", "Do you cater weddings for 200 guests?");
  await v.click("form button.btn-primary"); await v.waitForSelector("p[role=status]");
  await p.goto(B + "/en/dashboard");
  ok(await p.isVisible("text=1 new"), "owner sees an unread message count");
  ok(await p.isVisible("text=Telegram alerts"), "dashboard offers Telegram alerts");
  await p.goto(B + "/en/dashboard/inbox");
  await p.click("button:has-text('Aziza')");
  ok(await p.isVisible("a[href^='tel:+998901234567']") && await p.isVisible("a[href^='mailto:aziza@example.com']"), "inbox shows the message with reply and call buttons");
  await p.selectOption("[data-kind=message] [data-testid=lead-status]", "contacted");
  await p.waitForTimeout(300);
  await p.goto(B + "/en/dashboard");
  ok(!(await p.isVisible("text=1 new")), "marking a message as contacted clears the new count");
  const brandId = spot.brandId;
  await p.goto(B + `/en/dashboard/brand/${brandId}/stats?days=7`);
  ok(await p.isVisible("text=From the wall to your door"), "statistics page shows the funnel");
  const csv = await p.request.get(B + `/api/brands/${brandId}/stats?days=7`);
  ok(csv.headers()["content-type"].startsWith("text/csv") && (await csv.text()).startsWith("date,impression"), "statistics download as CSV");
  await p.goto(B + `/en/dashboard/brand/${brandId}/promote`);
  const qr = await p.request.get(B + `/api/qr/${spot.slug}?lang=ru`);
  const badge = await p.request.get(B + `/api/badge/${spot.slug}?lang=en`);
  ok(qr.status() === 200 && (await qr.text()).includes("<svg") && (await badge.text()).includes("Find us on Million Brands"), "QR code and website badge are generated");
  const teammate = `team${Date.now()}@example.com`;
  await p.goto(B + `/en/dashboard/brand/${brandId}/team`);
  await p.fill("#invite-email", teammate); await p.click("form button.btn-primary");
  await p.waitForSelector("text=Invitation saved");
  ok(true, "owner invites a teammate by email");
  const tm = await page("en-US");
  await tm.goto(B + "/en/register");
  await tm.fill("#name", "Teammate"); await tm.fill("#email", teammate); await tm.fill("#password", "blue tea at noon 7");
  await tm.click("form button.btn-primary"); await tm.waitForURL("**/en/dashboard**");
  ok(await tm.isVisible(`text=${name}`) && await tm.isVisible("text=Shared with you"), "the teammate sees the brand after signing up");
  const edit = await tm.goto(B + `/en/dashboard/brand/${brandId}`);
  ok(edit.status() === 200, "the teammate can edit the brand page");
  await tm.goto(B + `/en/dashboard/brand/${brandId}/team`);
  ok(await tm.isVisible("text=Only the owner can change the team."), "only the owner can change the team");
  const outsider = await page("en-US");
  await outsider.request.post(B + "/api/auth/register", { data: { name: "Outsider", email: `o${Date.now()}@example.com`, password: "blue tea at noon 7" } });
  const codes = await Promise.all([1, 2, 3].map(async (n) => (await outsider.request.patch(B + `/api/enquiries/${n}`, { data: { read: true } })).status()));
  ok(codes.every((c) => c === 404), "people outside a brand can't touch its messages");
  const hook = await v.request.post(B + "/api/telegram/webhook", { data: { message: { text: "/start x", chat: { id: 1 } } } });
  ok(hook.status() === 403, "Telegram webhook refuses calls without the secret");

  // No double-selling, error in the buyer's language
  await p.goto(B + "/uz/dashboard");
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
  const found = w.waitForResponse((r) => r.url().includes("/api/wall/find?slug=silk-road-coffee"), { timeout: 10000 }).catch(() => null);
  await w.click("a:has-text('Show on the wall')");
  await w.waitForURL("**/en?at=silk-road-coffee**");
  const wallSpot = await (await found)?.json().catch(() => null);
  ok(wallSpot && Number.isInteger(wallSpot.x) && wallSpot.w > 0, "'Show on the wall' opens the wall at the brand");
  ok((await w.request.get(B + "/api/wall/find?slug=no-such-brand")).status() === 404, "finding an unknown brand on the wall answers 404");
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
