// City and business type pages for search engines: /in/<city>, /in/<city>/<type>, /type/<type> and /cities, in three
// languages, with the spellings of a city folded together. Run against a fresh server: npm run test:places
import crypto from "node:crypto";
import fs from "node:fs";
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
const html = async (c, p) => (await c.get(p)).text();
const h1 = (s) => (s.match(/<h1[^>]*>([\s\S]*?)<\/h1>/) ?? [])[1]?.replace(/<[^>]+>/g, "").replace(/&amp;/g, "&");

const admin = await ctx();
await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
async function owner(label, city, category = "food-drink") {
  const c = await ctx();
  await c.post("/api/auth/register", { data: { name: `${label} Owner`, email: `pl-${uniq()}@example.com`, password: "blue tea at noon 7" } });
  const name = `${label} ${uniq()}`;
  const r = await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category, tagline: `${label} tagline`, city, country: "Uzbekistan", rights_confirmed: true, main_lang: "en", items: [] }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
  const id = (await r.json()).id;
  const spot = await (await c.get("/api/wall/suggest?w=1&h=1")).json();
  const o = await (await c.post("/api/orders", { data: { brandId: id, ...spot, lang: "en" } })).json();
  await c.post("/api/payments/demo/confirm", { data: { orderId: o.orderId } });
  await admin.post("/api/admin/moderate", { data: { placementId: o.placementId, decision: "approved" } });
  return { c, id, name, slug: db.prepare("SELECT slug FROM brands WHERE id = ?").get(id).slug };
}

const browser = await chromium.launch();
try {
  const uz = await owner("Toshkentnon", "Toshkent");
  const ru = await owner("Tashkentcafe", "Ташкент");
  const tech = await owner("Tashkentit", "tashkent", "technology");
  const sam = await owner("Samarqandnon", "Samarqand");
  const tiny = await owner("Chirchiqshop", "Chirchiq", "retail");
  const v = await ctx();

  // A city page gathers every spelling
  const city = await html(v, "/en/in/tashkent");
  ok(h1(city) === "Businesses in Tashkent", "the city page has a clear heading");
  const techPage = await html(v, "/en/in/tashkent/technology");
  ok(!city.includes(sam.name) && techPage.includes(tech.name) && (await html(v, "/en/in/tashkent/food-drink")).includes(ru.name), "Toshkent, Ташкент and tashkent are one city; Samarkand is not in it");
  ok(city.includes('href="/en/in/tashkent/food-drink"') && city.includes('href="/en/in/tashkent/technology"'), "it links to each business type in the city");
  ok(city.includes('"@type":"BreadcrumbList"') && city.includes('"@type":"ItemList"'), "it tells search engines its place and list");
  ok(/rel="canonical" href="[^"]*\/en\/in\/tashkent"/.test(city) && /hrefLang="ru" href="[^"]*\/ru\/in\/tashkent"/.test(city), "it has a canonical address and language versions");
  ok(!city.includes('name="robots" content="noindex'), "a city with several businesses can be indexed");
  ok(h1(await html(v, "/ru/in/tashkent")) === "Компании в городе Ташкент", "the city name and heading are in Russian");
  ok(h1(await html(v, "/uz/in/tashkent")) === "Toshkent shahridagi bizneslar", "and in Uzbek, with the Uzbek spelling");
  ok((await v.get("/en/in/atlantis")).status() === 404, "an unknown city is not found");

  // City and type
  const food = await html(v, "/en/in/tashkent/food-drink");
  ok(h1(food) === "Food & drink in Tashkent", "the city and type page has a clear heading");
  ok(food.includes(uz.name) && food.includes(ru.name) && !food.includes(tech.name) && !food.includes(sam.name), "it lists only that type in that city");
  ok(food.includes('href="/en/in/samarkand/food-drink"'), "it links to the same type in other cities");
  ok(h1(await html(v, "/ru/in/tashkent/food-drink")) === "Еда и напитки в городе Ташкент", "it is translated (Russian)");
  ok((await v.get("/en/in/tashkent/spaceships")).status() === 404, "an unknown type is not found");
  const none = await html(v, "/en/in/tashkent/fashion");
  ok(none.includes("No fashion businesses in Tashkent yet.") && none.includes('name="robots" content="noindex'), "an empty combination says so and stays out of search engines");

  // Small places
  const small = await html(v, "/en/in/chirchiq");
  ok(small.includes(tiny.name) && small.includes('name="robots" content="noindex'), "a city typed by an owner gets a page, kept out of search until it has more");

  // Business type pages and the city list
  const type = await html(v, "/en/type/food-drink");
  ok(h1(type) === "Food & drink: businesses" && type.includes('href="/en/in/tashkent/food-drink"') && type.includes('href="/en/in/samarkand/food-drink"'), "a business type page links to its cities");
  ok((await v.get("/en/type/nope")).status() === 404, "an unknown type page is not found");
  const list = await html(v, "/en/cities");
  ok(list.includes('href="/en/in/tashkent"') && list.includes('href="/en/in/chirchiq"'), "the city list links to every city");
  ok(h1(await html(v, "/uz/cities")) === "Shaharlar bo‘yicha bizneslar", "the city list is translated (Uzbek)");

  // Links into the pages
  const page = await html(v, `/en/b/${uz.slug}`);
  ok(page.includes('href="/en/in/tashkent"') && page.includes('href="/en/in/tashkent/food-drink"'), "brand pages link to their city and type pages");
  ok((await html(v, "/en")).includes('href="/en/cities"'), "the footer links to the city list");
  const map = await html(v, "/sitemap.xml");
  ok(map.includes("/uz/in/tashkent</loc>") && map.includes("/uz/in/tashkent/food-drink</loc>") && map.includes("/uz/type/food-drink</loc>") && map.includes("/uz/cities</loc>"), "the sitemap lists the city and type pages");
  ok(!map.includes("/in/chirchiq<") && !map.includes("/in/tashkent/fashion<"), "but not thin ones");

  // Moving city moves the brand
  const jar = (await sam.c.storageState()).cookies.filter((k) => k.name !== "mb_lang").map((k) => `${k.name}=${k.value}`).join("; ");
  await sam.c.patch(`/api/brands/${sam.id}`, { multipart: { data: JSON.stringify({ name: sam.name, category: "food-drink", tagline: "t", city: "Toshkent", country: "Uzbekistan", main_lang: "en" }) }, headers: { cookie: jar } });
  ok((await html(v, "/en/in/tashkent/food-drink")).includes(sam.name), "a brand that changes city shows on the new city's page at once");

  // Business type ads show for advertisers in that city only
  const book = async (o) => {
    const r = await o.c.post(`/api/brands/${o.id}/upgrades`, { data: { kind: "ad", adKind: "category", weeks: 1, lang: "en" } });
    await o.c.post("/api/payments/demo/confirm", { data: { orderId: (await r.json()).orderId } });
  };
  const far = await owner("Buxorocafe", "Buxoro");
  await book(uz); await book(far);
  const withAds = await html(v, "/en/in/tashkent/food-drink");
  const strip = (withAds.match(/data-testid="ads"[\s\S]*?<\/section>/) ?? [""])[0];
  ok(strip.includes(uz.name) && !strip.includes(far.name), "type ads show for advertisers in the same city");

  const phone = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const pp = await phone.newPage();
  for (const p of ["/en/in/tashkent", "/ru/in/tashkent/food-drink", "/uz/cities", "/ru/type/food-drink"]) {
    await pp.goto(B + p);
    ok(await pp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `${p} fits a small phone`);
  }
  await phone.close();
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll city and type page checks passed");
process.exit(failed ? 1 : 0);
