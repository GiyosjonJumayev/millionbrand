// Paid ad slots: brands rent a place at the top of the directory for a search word or their business type,
// pay through the normal checkout, and see views and clicks. Run against a fresh server: npm run test:ads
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
const err = async (r) => (await r.json().catch(() => ({}))).error ?? "";
const html = async (c, p) => (await c.get(p)).text();

const admin = await ctx();
await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });

/** An owner with a live brand in Food & drink. */
async function owner(label, category = "food-drink") {
  const c = await ctx();
  await c.post("/api/auth/register", { data: { name: `${label} Owner`, email: `ad-${uniq()}@example.com`, password: "blue tea at noon 7" } });
  const name = `${label} ${uniq()}`;
  const r = await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category, tagline: `${label} tagline`, city: "Tashkent", country: "Uzbekistan", rights_confirmed: true, main_lang: "en", items: [] }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
  const id = (await r.json()).id;
  const spot = await (await c.get("/api/wall/suggest?w=1&h=1")).json();
  const o = await (await c.post("/api/orders", { data: { brandId: id, ...spot, lang: "en" } })).json();
  await c.post("/api/payments/demo/confirm", { data: { orderId: o.orderId } });
  await admin.post("/api/admin/moderate", { data: { placementId: o.placementId, decision: "approved" } });
  const jar = (await c.storageState()).cookies.filter((k) => k.name !== "mb_lang").map((k) => `${k.name}=${k.value}`).join("; ");
  const book = (data) => c.post(`/api/brands/${id}/upgrades`, { data: { kind: "ad", weeks: 1, lang: "en", ...data }, headers: { cookie: `${jar}; mb_lang=en` } });
  const pay = (orderId) => c.post("/api/payments/demo/confirm", { data: { orderId } });
  return { c, id, name, slug: db.prepare("SELECT slug FROM brands WHERE id = ?").get(id).slug, book, pay };
}
const slots = (brandId) => db.prepare("SELECT * FROM ad_slots WHERE brand_id = ? ORDER BY id").all(brandId);
const adIds = (page) => [...page.matchAll(/href="\/api\/ad\/(\d+)\?lang=\w+"/g)].map((m) => Number(m[1]));
const adSection = (page) => (page.match(/data-testid="ads"[\s\S]*?<\/section>/) ?? [""])[0];

const browser = await chromium.launch();
try {
  const a = await owner("Pizzeria");
  const word = `pizza${crypto.randomBytes(2).toString("hex")}`.replace(/\d/g, "x");

  // Booking and paying
  const r1 = await a.book({ adKind: "search", target: `  ${word.toUpperCase()} ` });
  const j1 = await r1.json();
  ok(r1.ok() && /\/en\/checkout\/\d+$/.test(j1.checkoutUrl), "an owner books a search ad and goes to checkout");
  const order = db.prepare("SELECT * FROM orders WHERE id = ?").get(j1.orderId);
  ok(order.kind === "ad" && order.list_cents === 1500 && JSON.parse(order.meta).target === word, "it costs $15 a week and keeps the word in lower case");
  ok(slots(a.id)[0]?.status === "held", "the place is held while the owner pays");
  ok(adIds(await html(await ctx(), `/en/brands?q=${word}`)).length === 0, "an unpaid ad is not shown");
  ok((await html(a.c, `/en/checkout/${j1.orderId}`)).includes(`Search ad for “${word}”, 1 week(s)`), "checkout describes the ad");
  await a.pay(j1.orderId);
  const s1 = slots(a.id)[0];
  ok(s1.status === "active" && s1.lane === 0, "paying starts the ad");

  // Rules for words
  ok(/2 to 40/.test(await err(await a.book({ adKind: "search", target: "x" }))), "a one-letter word is refused");
  ok(/letters, numbers/.test(await err(await a.book({ adKind: "search", target: "<script>" }))), "symbols are refused");
  const other = await owner("Bakehouse");
  ok(/another business's name/.test(await err(await a.book({ adKind: "search", target: other.name.toLowerCase() }))), "nobody can buy another business's name");
  ok((await a.book({ adKind: "search", target: a.name })).ok(), "but a brand can buy its own name");
  ok(/own business type/.test(await err(await a.book({ adKind: "category", target: "technology" }))), "category ads are only for the brand's own type");
  ok((await a.book({ adKind: "search", target: word })).status() === 409, "the same word can't be booked twice at once");
  ok((await a.book({ adKind: "search", target: "nice", weeks: 9 })).status() === 400, "at most four weeks at a time");
  const stranger = await ctx();
  await stranger.post("/api/auth/register", { data: { name: "Nosy", email: `n-${uniq()}@example.com`, password: "blue tea at noon 7" } });
  ok((await stranger.post(`/api/brands/${a.id}/upgrades`, { data: { kind: "ad", adKind: "search", target: "hello", weeks: 1 } })).status() === 404, "nobody else can book ads for a brand");
  const ru = await a.c.post(`/api/brands/${a.id}/upgrades`, { data: { kind: "ad", adKind: "search", target: "x", weeks: 1 }, headers: { cookie: `${(await a.c.storageState()).cookies.filter((k) => k.name !== "mb_lang").map((k) => `${k.name}=${k.value}`).join("; ")}; mb_lang=ru` } });
  ok(/от 2 до 40/.test(await err(ru)), "errors are translated (Russian)");

  // Showing in search
  const v = await ctx();
  const page = await html(v, `/en/brands?q=${word}`);
  ok(adIds(page).includes(s1.id) && adSection(page).includes(a.name) && adSection(page).includes(">Ad<"), "the ad leads the search results, labelled as an ad");
  ok(adSection(page).includes('rel="sponsored nofollow"'), "ad links are marked as sponsored for search engines");
  ok(slots(a.id)[0].views === 1, "the view is counted");
  await html(await ctx({ "user-agent": "Googlebot/2.1" }), `/en/brands?q=${word}`);
  ok(slots(a.id)[0].views === 1, "search engine robots are not counted");
  ok(adIds(await html(v, `/en/brands?q=best+${word}+in+town`)).includes(s1.id), "it matches the word inside a longer search");
  ok(!adIds(await html(v, `/en/brands?q=${word}s`)).includes(s1.id), "but only as a whole word");
  ok(!adIds(await html(v, `/en/brands?q=${word}&page=2`)).includes(s1.id), "ads are only on the first page");
  const ruPage = await html(v, `/ru/brands?q=${word}`);
  ok(adSection(ruPage).includes(">Реклама<"), "the ad label is translated (Russian)");
  ok(adSection(await html(v, `/uz/brands?q=${word}`)).includes(">Reklama<"), "and Uzbek");

  // Latin and Cyrillic
  const n = await owner("Tandir");
  const nonId = (await (await n.book({ adKind: "search", target: "non" })).json()).orderId;
  await n.pay(nonId);
  ok(adIds(await html(v, `/en/brands?q=${encodeURIComponent("нон")}`)).includes(slots(n.id)[0].id), "a Latin word also matches a Cyrillic search");

  // Clicks
  const click = await v.get(`/api/ad/${s1.id}?lang=ru`, { maxRedirects: 0 });
  ok(click.status() === 303 && click.headers().location === `/ru/b/${a.slug}`, "a click goes on to the brand's page in the visitor's language");
  ok(slots(a.id)[0].clicks === 1, "the click is counted");
  await v.get(`/api/ad/${s1.id}?lang=en`, { maxRedirects: 0 });
  ok(slots(a.id)[0].clicks === 1, "repeat clicks from the same visitor are counted once an hour");
  await (await ctx()).get(`/api/ad/${s1.id}`, { maxRedirects: 0 });
  ok(slots(a.id)[0].clicks === 2, "another visitor's click counts");
  const lost = await v.get("/api/ad/999999?lang=en", { maxRedirects: 0 });
  ok(lost.status() === 303 && lost.headers().location.endsWith("/en/brands"), "an unknown ad goes to the directory");

  // Three places per word; the fourth booking waits for the first free week
  const more = [await owner("Slice"), await owner("Crust"), await owner("Oven")];
  for (const o of more) await o.pay((await (await o.book({ adKind: "search", target: word })).json()).orderId);
  const lanes = more.map((o) => slots(o.id)[0]);
  ok(lanes[0].lane === 1 && lanes[1].lane === 2, "the next two bookings take the other places");
  ok(lanes[2].starts_at === s1.ends_at && lanes[2].lane === 0, "a fourth booking starts when the first one ends");
  const shown = adIds(await html(v, `/en/brands?q=${word}`));
  ok(shown.length === 3 && !shown.includes(lanes[2].id), "three ads show; the queued one waits");

  // Business type ads
  const c1 = await other.book({ adKind: "category" });
  await other.pay((await c1.json()).orderId);
  const catPage = await html(v, "/en/brands?category=food-drink");
  ok(adIds(catPage).includes(slots(other.id)[0].id) && db.prepare("SELECT list_cents FROM orders WHERE id = ?").get(slots(other.id)[0].order_id).list_cents === 2900, "a $29 business type ad leads its category");
  ok(adIds(await html(v, "/en/brands")).length === 0, "the full directory shows no ads");

  // Refunds take the ad down
  ok((await admin.post(`/api/admin/orders/${s1.order_id}/refund`, { data: { note: "test" } })).ok(), "admin refunds an ad");
  ok(slots(a.id)[0].status === "cancelled" && !adIds(await html(v, `/en/brands?q=${word}`)).includes(s1.id), "a refunded ad stops at once");
  ok((await html(admin, "/en/admin/revenue")).includes("Ad slots"), "ads show in the revenue report");

  // Owner's view
  const oc = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await oc.addCookies((await n.c.storageState()).cookies);
  const p = await oc.newPage();
  await p.goto(`${B}/en/dashboard/brand/${n.id}/promote`);
  const row = await p.textContent("[data-testid=my-ads] tbody tr");
  ok(row.includes("“non”") && row.includes("Running"), "owners see their ads and status");
  ok(await p.isDisabled("[data-testid=buy-ad]"), "the buy button waits for a word");
  await p.fill("#ad-word", "samsa");
  ok((await p.textContent("[data-testid=buy-ad]")).includes("$15"), "the price shows on the button");
  await p.check("[data-testid=ad-kind-category]");
  ok((await p.textContent("[data-testid=buy-ad]")).includes("$29") && !(await p.isVisible("#ad-word")), "choosing the business type switches price and hides the word");
  await p.check("[data-testid=ad-kind-search]");
  await p.click("[data-testid=buy-ad]");
  await p.waitForURL("**/en/checkout/**");
  ok((await p.textContent("main")).includes("Search ad for “samsa”"), "buying opens the checkout");
  await p.goto(`${B}/en/dashboard/brand/${n.id}/promote`);
  ok((await p.textContent("[data-testid=my-ads]")).includes("Awaiting payment"), "an unpaid ad says it is waiting for payment");
  const pr = await oc.newPage();
  await pr.goto(`${B}/ru/dashboard/brand/${n.id}/promote`);
  ok((await pr.textContent("[data-testid=ads-card]")).includes("Реклама в поиске и в разделах"), "the owner's ad tools are translated (Russian)");
  await oc.close();

  const phone = await browser.newContext({ viewport: { width: 360, height: 740 } });
  const pp = await phone.newPage();
  await pp.goto(`${B}/en/brands?q=${word}`);
  ok(await pp.isVisible("[data-testid=ads]") && await pp.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "ads fit a small phone");
  await pp.click("[data-testid=ads] a[data-ad]");
  await pp.waitForURL("**/en/b/**");
  ok(true, "tapping an ad opens the brand page");
  await phone.close();
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll ad slot checks passed");
process.exit(failed ? 1 : 0);
