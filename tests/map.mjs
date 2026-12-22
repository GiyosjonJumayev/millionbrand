// Map checks: brands as pins (exact or near their city), business type and name filters, "near me" sorted by
// distance, the owner's pin in the page builder, links from brand pages. Map tiles are answered locally.
// Start the app first, then: npm run test:map
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const db = new Database(path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db"));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const ip = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
const ctx = () => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": ip() } });
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const TILE = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=", "base64");
const tiles = async (c) => c.route(/tile\.openstreetmap\.org/, (r) => r.fulfill({ status: 200, contentType: "image/png", body: TILE }));

const browser = await chromium.launch();
try {
  const anon = await ctx();
  const all = await (await anon.get("/api/map")).json();
  const live = db.prepare("SELECT COUNT(*) n FROM brands WHERE status = 'live'").get().n;
  ok(all.total > 300 && all.total <= live, "the map shows live brands that have a city we know");
  ok(all.points.every((p) => typeof p.lat === "number" && typeof p.lng === "number" && p.logo.startsWith("/api/logo/")), "each point has a position and a logo");
  const tash = all.points.filter((p) => p.city === "Tashkent");
  ok(tash.length > 10 && tash.every((p) => Math.abs(p.lat - 41.31) < 0.05 && Math.abs(p.lng - 69.28) < 0.05), "brands without a pin sit near their city centre");
  ok(new Set(tash.map((p) => `${p.lat},${p.lng}`)).size === tash.length, "brands of one city are spread out, not stacked");
  const food = await (await anon.get("/api/map?category=food-drink")).json();
  ok(food.total > 0 && food.points.every((p) => p.category === "food-drink"), "filter by business type");
  const bad = await (await anon.get("/api/map?category=nope&lat=abc&lng=1")).json();
  ok(bad.total === all.total && bad.points.every((p) => p.km === undefined), "unknown types and bad positions are ignored");
  const near = await (await anon.get("/api/map?lat=41.3&lng=69.28")).json();
  ok(near.points.every((p, i, a) => i === 0 || a[i - 1].km <= p.km) && near.points[0].km < 5, "near me sorts by distance");
  ok((await anon.get("/api/map?lat=41.3&lng=69.28")).headers()["cache-control"].includes("no-store"), "answers with a position are never cached");

  // An owner pins their business
  const admin = await ctx();
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  const c = await ctx();
  await c.post("/api/auth/register", { data: { name: "Map Owner", email: `map-${uniq()}@example.com`, password: "blue tea at noon 7" }, headers: { cookie: "mb_lang=en" } });
  const name = `Mapbrand ${uniq()}`;
  const brandId = (await (await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "food-drink", tagline: "Plov", address: "Chorsu", city: "Toshkent", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } })).json()).id;
  const spot = await (await c.get("/api/wall/suggest?w=2&h=2")).json();
  const o = await (await c.post("/api/orders", { data: { brandId, ...spot, lang: "en" } })).json();
  await c.post("/api/payments/demo/confirm", { data: { orderId: o.orderId } });
  await admin.post("/api/admin/moderate", { data: { placementId: o.placementId, decision: "approved" } });
  const slug = db.prepare("SELECT slug FROM brands WHERE id = ?").get(brandId).slug;
  const mine = async () => (await (await anon.get(`/api/map?q=${encodeURIComponent(name)}`)).json()).points[0];
  ok((await mine())?.exact === false, "a brand in 'Toshkent' (Uzbek spelling) shows near Tashkent before it has a pin");
  ok((await c.put(`/api/brands/${brandId}/location`, { data: { lat: 41.30051, lng: 69.28012 } })).ok(), "owner saves a pin");
  const pinned = await mine();
  ok(pinned.exact === true && pinned.lat === 41.30051 && pinned.lng === 69.28012, "the brand shows exactly at the pin");
  ok((await c.put(`/api/brands/${brandId}/location`, { data: { lat: 120, lng: 69 } })).status() === 400, "impossible positions are refused");
  ok((await c.put(`/api/brands/${brandId}/location`, { data: { lat: "", lng: "" } })).status() === 400, "empty positions are refused");
  const s = await ctx();
  await s.post("/api/auth/register", { data: { name: "Nosy", email: `n-${uniq()}@example.com`, password: "blue tea at noon 7" } });
  ok((await s.put(`/api/brands/${brandId}/location`, { data: { lat: 1, lng: 1 } })).status() === 404, "nobody else can move the pin");
  const near2 = await (await anon.get("/api/map?lat=41.3005&lng=69.2801")).json();
  ok(near2.points[0].slug === slug && near2.points[0].km < 0.1, "the pinned brand is first for someone standing next to it");

  // The map page
  const vc = await browser.newContext({ permissions: ["geolocation"], geolocation: { latitude: 41.3004, longitude: 69.2800 }, viewport: { width: 1280, height: 900 } });
  await tiles(vc);
  const p = await vc.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message.slice(0, 80)}`));
  let mapCalls = 0;
  p.on("request", (r) => { if (r.url().includes("/api/map")) mapCalls++; });
  await p.goto(`${B}/en/map`);
  await p.waitForSelector(".mb-pin", { timeout: 15000 }).catch(() => {});
  ok((await p.locator(".mb-pin").count()) > 50, "the map shows logo pins");
  ok(await p.isVisible("text=OpenStreetMap"), "the map credits OpenStreetMap");
  await p.waitForTimeout(1500);
  ok(mapCalls <= 2, `the map loads its brands once, not over and over (${mapCalls} requests)`);
  ok((await p.locator("[data-testid=map-list] > li").count()) > 50, "a list of brands sits beside the map");
  await p.selectOption("#maptype", "technology");
  await p.waitForTimeout(800);
  const techList = await p.locator("[data-testid=map-list] > li").count();
  ok(techList > 0 && techList === (await (await anon.get("/api/map?category=technology")).json()).points.slice(0, 200).length, "the type filter narrows the map and list");
  await p.selectOption("#maptype", "");
  await p.fill("#mapq", name);
  await p.waitForFunction(() => document.querySelectorAll("[data-testid=map-list] > li").length === 1, null, { timeout: 8000 }).catch(() => {});
  ok((await p.locator("[data-testid=map-list] > li").count()) === 1, "search by name finds the brand");
  await p.fill("#mapq", "");
  await p.click("[data-testid=near-me]");
  await p.waitForSelector("[data-testid=km]", { timeout: 8000 }).catch(() => {});
  ok(await p.isVisible("text=nearest first"), "near me uses the browser's position");
  ok((await p.locator("[data-testid=map-list] > li").first().textContent()).includes(name), "the nearest brand is listed first");
  await p.locator("[data-testid=map-list] > li button").first().click();
  ok(await p.isVisible(".leaflet-popup >> text=Open the page"), "choosing a brand opens its pin");
  await p.goto(`${B}/en/map?brand=${slug}`);
  await p.waitForSelector(".leaflet-popup", { timeout: 15000 }).catch(() => {});
  await p.waitForTimeout(1500);
  ok(await p.isVisible(`.leaflet-popup >> text=${name}`) && (await p.locator(".leaflet-popup").count()) === 1, "a link from a brand page opens the map at that brand");

  // Denied location
  const dc = await browser.newContext({ permissions: [] });
  await tiles(dc);
  const d = await dc.newPage();
  await d.goto(`${B}/en/map`);
  await d.waitForSelector(".mb-pin", { timeout: 15000 }).catch(() => {});
  await d.click("[data-testid=near-me]");
  await d.waitForSelector("text=We couldn't get your location", { timeout: 12000 }).catch(() => {});
  ok(await d.isVisible("text=We couldn't get your location"), "without permission, the map explains and keeps working");

  // The brand page links to the map; the builder sets a pin by clicking
  await p.goto(`${B}/en/b/${slug}`);
  ok((await p.getAttribute("[data-testid=on-map]", "href")) === `/en/map?brand=${slug}`, "brand page links to its place on the map");
  const oc = await browser.newContext({ storageState: await c.storageState(), viewport: { width: 1280, height: 900 } });
  await tiles(oc);
  const op = await oc.newPage();
  op.on("pageerror", (e) => errors.push(`${op.url()}: ${e.message.slice(0, 80)}`));
  await op.goto(`${B}/en/dashboard/brand/${brandId}/site`);
  await op.waitForSelector("[data-testid=pin-map] .leaflet-tile-pane", { timeout: 15000 }).catch(() => {});
  await op.locator("[data-testid=pin-map]").scrollIntoViewIfNeeded();
  const box = await op.locator("[data-testid=pin-map]").boundingBox();
  await op.mouse.click(box.x + box.width / 2 + 60, box.y + box.height / 2 + 20);
  await op.click("[data-testid=pin-save]");
  await op.waitForSelector("text=Your business shows at this point", { timeout: 8000 }).catch(() => {});
  const after = db.prepare("SELECT lat, lng FROM brands WHERE id = ?").get(brandId);
  ok(after.lat !== 41.30051 && Math.abs(after.lat - 41.3005) < 0.01 && Math.abs(after.lng - 69.2801) < 0.01, "clicking the builder's map moves the pin");
  await op.click("button:has-text('Remove the pin')");
  await op.waitForSelector("text=near your city's centre again", { timeout: 8000 }).catch(() => {});
  ok(db.prepare("SELECT lat FROM brands WHERE id = ?").get(brandId).lat === null, "the owner can remove the pin");

  // Navigation, headers, translations
  await p.goto(`${B}/en`);
  ok(await p.isVisible("header a:has-text('Map')"), "the header links to the map");
  const h = (await anon.get("/en/map")).headers();
  ok(/img-src[^;]*https:\/\/tile\.openstreetmap\.org/.test(h["content-security-policy"]) && /geolocation=\(self\)/.test(h["permissions-policy"]), "headers allow map tiles and location on this site only");
  ok((await (await anon.get("/sitemap.xml")).text()).includes("/en/map"), "the map is in the sitemap");
  await p.goto(`${B}/ru/map`);
  await p.waitForSelector("text=Рядом со мной", { timeout: 8000 }).catch(() => {});
  ok(await p.isVisible("text=Рядом со мной"), "the map is translated (Russian)");
  await p.goto(`${B}/uz/map`);
  await p.waitForSelector("text=Yonimda", { timeout: 8000 }).catch(() => {});
  ok(await p.isVisible("text=Yonimda"), "the map is translated (Uzbek)");

  // Small phones: nothing may push the page sideways.
  const wide = [];
  for (const width of [320, 360]) {
    const phone = await browser.newContext({ viewport: { width, height: 700 } });
    await tiles(phone);
    const pp = await phone.newPage();
    for (const l of ["uz", "ru", "en"]) for (const path of ["", "/map", "/brands"]) {
      await pp.goto(`${B}/${l}${path}`);
      await pp.waitForTimeout(300);
      // The header must also keep its own margin, so a slightly wider font can't push it out.
      if (await pp.evaluate(() => { scrollTo(200, 0); const m = document.querySelector("[data-testid=mobile-menu]").getBoundingClientRect(); return scrollX > 0 || innerWidth - m.right < 12; })) wide.push(`${width}px /${l}${path}`);
    }
    await phone.close();
  }
  ok(wide.length === 0, `pages fit small phones without sideways scrolling${wide.length ? ": " + wide.join(", ") : ""}`);
  ok(errors.length === 0, `no errors in the browser${errors.length ? ": " + errors.join("; ") : ""}`);
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} map checks failed` : "\nAll map checks passed");
process.exit(failed ? 1 : 0);
