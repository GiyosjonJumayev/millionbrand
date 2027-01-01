// Phase 7 checks: the tiled wall and its caching, the installable app, the cached home page,
// and markets (payment methods and currency by the brand's country).
// Start the app first (npm run build && npm start), then: npm run test:scale
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { request } from "playwright";
import { wallLive } from "./wall-helper.mjs";

const fakeIp = () => ({ "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}` });
const B = process.env.BASE_URL ?? "http://localhost:3000";
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const db = new Database(path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db"));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const ctx = () => request.newContext({ baseURL: B, extraHTTPHeaders: fakeIp() });

try {
  const v = await ctx();

  // The wall in tiles
  const sum = await (await v.get("/api/wall")).json();
  ok(Number.isInteger(sum.version) && sum.tile === 100 && Array.isArray(sum.bigItems) && Array.isArray(sum.held), "the wall summary gives a version, big blocks and held areas");
  ok(sum.bigItems.every((r) => r[3] * r[4] >= sum.big), "the summary carries only big blocks");
  const live = await wallLive(v);
  const all = db.prepare("SELECT COUNT(*) n FROM placements p JOIN brands b ON b.id = p.brand_id WHERE p.status = 'live' AND b.status = 'live'").get().n;
  ok(live.length === all, `the tiles together hold every live block (${live.length})`);
  const t = await v.get(`/api/wall/tile/44?v=${sum.version}`);
  ok(/immutable/.test(t.headers()["cache-control"] ?? ""), "a versioned tile may be cached for good");
  const unpinned = await v.get("/api/wall/tile/44");
  ok(!/immutable/.test(unpinned.headers()["cache-control"] ?? ""), "a tile without a version is cached only briefly");
  const again = await v.get(`/api/wall/tile/44?v=${sum.version}`, { headers: { "if-none-match": t.headers().etag } });
  ok(again.status() === 304, "an unchanged tile answers 304 Not Modified");
  ok((await v.get("/api/wall/tile/100")).status() === 404, "tiles outside the wall are refused");
  const coarse = await (await v.get(`/api/wall/tile/44?v=${sum.version}`)).json();
  ok(coarse.items.every((r) => r[3] * r[4] >= 16) && Number.isInteger(coarse.small), "a tile carries blocks of 16+ units and counts the small ones");
  const fine = await (await v.get(`/api/wall/fine/0?v=${sum.version}`)).json();
  ok(Array.isArray(fine.items) && fine.items.every((r) => r[3] * r[4] < 16), "a fine tile carries only small blocks");
  ok((await v.get("/api/wall/fine/1600")).status() === 404, "fine tiles outside the wall are refused");
  const ov = await v.get(`/api/wall/overview?v=${sum.version}`);
  const png = await ov.body();
  ok(ov.headers()["content-type"] === "image/png" && png.readUInt32BE(16) === 1000 && png.readUInt32BE(20) === 1000, "the overview is a 1000 × 1000 image, a pixel per unit");
  ok((await v.get(`/api/wall/overview?v=${sum.version}&category=food-drink`)).ok(), "the overview can pick out one category");

  // The version moves when the wall changes, and only then
  const ver = () => db.prepare("SELECT value FROM counters WHERE key = 'wall'").get().value;
  const before = ver();
  const silk = db.prepare("SELECT id, name, tagline FROM brands WHERE slug = 'silk-road-coffee'").get();
  db.prepare("UPDATE brands SET tagline = ? WHERE id = ?").run(silk.tagline + " ", silk.id);
  ok(ver() === before, "editing text the wall doesn't show keeps the version");
  db.prepare("UPDATE brands SET tagline = ? WHERE id = ?").run(silk.tagline, silk.id);
  db.prepare("UPDATE brands SET name = ? WHERE id = ?").run(silk.name + "!", silk.id);
  ok(ver() === before + 1, "renaming a brand on the wall bumps the version");
  db.prepare("UPDATE brands SET name = ? WHERE id = ?").run(silk.name, silk.id);
  const sumNow = await (await v.get("/api/wall")).json();
  ok(sumNow.version === ver(), "the summary reports the new version");

  // Unit totals kept by triggers match a full count
  const counted = db.prepare("SELECT COALESCE(SUM(CASE WHEN status IN ('live','in_review') THEN w*h END),0) sold, COALESCE(SUM(CASE WHEN status = 'reserved' THEN w*h END),0) held FROM placements").get();
  const kept = Object.fromEntries(db.prepare("SELECT key, value FROM counters WHERE key IN ('sold','held')").all().map((r) => [r.key, r.value]));
  ok(kept.sold === counted.sold && kept.held === counted.held, `running unit totals match a full count (${kept.sold} sold, ${kept.held} held)`);

  // Installable app
  const man = await v.get("/manifest.webmanifest");
  const mj = await man.json();
  ok(man.ok() && mj.display === "standalone" && mj.icons.some((i) => i.purpose === "maskable") && mj.icons.some((i) => i.sizes === "512x512"), "the web app manifest has a standalone display and 512 px icons");
  for (const i of mj.icons) ok((await v.get(i.src)).ok(), `icon ${i.src} is served`);
  const sw = await v.get("/sw.js");
  ok(sw.ok() && /no-store/.test(sw.headers()["cache-control"] ?? "") && (await sw.text()).includes("offline.html"), "the service worker is served uncached and knows the offline page");
  ok((await v.get("/offline.html")).ok(), "the offline page is served");
  const homeHtml = await (await v.get("/en")).text();
  ok(homeHtml.includes('rel="manifest"') && homeHtml.includes("apple-touch-icon"), "pages link the manifest and the home screen icon");

  // The home page is cached for everyone; account links come from a hint cookie
  const home = await v.get("/en");
  ok(/s-maxage=10/.test(home.headers()["cache-control"] ?? ""), "the home page may be cached for 10 seconds");
  const u = await ctx();
  const email = `scale-${uniq()}@example.com`;
  await u.post("/api/auth/register", { data: { name: "Scale Test", email, password: "blue tea at noon 7" } });
  const who = (await u.storageState()).cookies.find((c) => c.name === "mb_who");
  ok(who?.value === "u" && !who.httpOnly, "signing in sets the readable account hint");
  await u.post("/api/auth/logout");
  ok(!(await u.storageState()).cookies.some((c) => c.name === "mb_who" && c.value), "signing out clears it");

  // Markets
  await u.post("/api/auth/login", { data: { email, password: "blue tea at noon 7" } });
  const r = await u.post("/api/brands", { multipart: { data: JSON.stringify({ name: `Steppe Tea ${uniq()}`, category: "food-drink", country: "Қазақстан", city: "Almaty", tagline: "Tea", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
  const brandId = (await r.json()).id;
  const spot = await (await u.get("/api/wall/suggest?w=2&h=2")).json();
  const o = await (await u.post("/api/orders", { data: { brandId, ...spot, lang: "en" } })).json();
  const page = await (await u.get(`/en/checkout/${o.orderId}`)).text();
  ok(/₸|KZT/.test(page), "a Kazakh brand sees its price in tenge");
  ok(!page.includes(">payme<") && !page.includes(">click<"), "Payme and Click are not offered outside Uzbekistan");
  const pm = await u.post("/api/payments/start", { data: { orderId: o.orderId, provider: "payme", lang: "en" } });
  ok(pm.status() === 404, "a Payme payment can't be started for a Kazakh brand");
  await u.delete(`/api/orders/${o.orderId}`);
  const adminC = await ctx();
  await adminC.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  const ad = await (await adminC.get("/en/admin/payments")).text();
  ok(ad.includes("Countries") && ad.includes("Kazakhstan") && ad.includes("Kaspi Pay"), "admins see payment methods per country");

  // Kazakh and Turkish stay off until reviewed
  ok((await v.get("/kk", { maxRedirects: 0 })).status() !== 200, "Kazakh pages are off by default");
} catch (e) {
  console.error(e);
  failed++;
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll scale checks passed");
process.exit(failed ? 1 : 0);
