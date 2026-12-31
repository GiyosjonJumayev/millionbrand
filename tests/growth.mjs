// Growth checks: price steps, centre zone, partner codes, referral credit, featured weeks,
// category sponsors, offers, reviews and the treasure hunt.
// Start the app first (npm run build && npm start, with CRON_SECRET=cronsecret), then: npm run test:growth
import crypto from "node:crypto";
import { wallLive } from "./wall-helper.mjs";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { request } from "playwright";

const fakeIp = () => ({ "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}` });
const B = process.env.BASE_URL ?? "http://localhost:3000";
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const db = new Database(path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db"));
db.pragma("busy_timeout = 5000");
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const ctx = () => request.newContext({ baseURL: B, extraHTTPHeaders: fakeIp() });
const order = (id) => db.prepare("SELECT * FROM orders WHERE id = ?").get(id);
const html = async (c, url) => (await c.get(url)).text();
const CENTRE = { x: 400, y: 400, w: 200, h: 200 };
const inCentre = (r) => r.x >= CENTRE.x && r.y >= CENTRE.y && r.x + r.w <= CENTRE.x + CENTRE.w && r.y + r.h <= CENTRE.y + CENTRE.h;
const overlapsCentre = (r) => r.x < CENTRE.x + CENTRE.w && r.x + r.w > CENTRE.x && r.y < CENTRE.y + CENTRE.h && r.y + r.h > CENTRE.y;

async function newOrder(c, brandId, w = 2, h = 2, zone = "standard") {
  const spot = await (await c.get(`/api/wall/suggest?w=${w}&h=${h}&zone=${zone}`)).json();
  const r = await c.post("/api/orders", { data: { brandId, ...spot, lang: "en" } });
  return { ...(await r.json()), spot, status: r.status() };
}
async function signup(c, ref) {
  const email = `growth-${uniq()}@example.com`;
  await c.post("/api/auth/register", { data: { name: "Grower Test", email, password: "blue tea at noon 7", ref } });
  return email;
}
async function makeBrand(c, name) {
  const r = await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "services", tagline: "Test", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
  return (await r.json()).id;
}

try {
  const demo = await ctx();
  await demo.post("/api/auth/login", { data: { email: "demo@millionbrands.test", password: "demo1234" } });
  const admin = await ctx();
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  const silk = (await wallLive(demo)).find((x) => x.slug === "silk-road-coffee").brandId;

  // Price steps and the centre zone
  const home = await html(demo, "/en");
  ok(/\$1 per unit until 100,000 units are sold/.test(home), "home page says honestly how long $1 per unit lasts");
  ok(/1 dollarlik|birlik sotilguncha/.test(await html(demo, "/uz")), "the price step is explained in Uzbek too");
  const std = await (await demo.get("/api/wall/suggest?w=10&h=10")).json();
  ok(!overlapsCentre(std), "a normal \"find a spot\" stays out of the centre zone");
  const c1 = await newOrder(demo, silk, 3, 3, "centre");
  ok(inCentre(c1.spot), "a centre-zone search finds a spot inside the centre");
  ok(order(c1.orderId)?.amount_cents === 9 * 200, "centre units cost twice as much ($18 for 9 units)");
  await demo.delete(`/api/orders/${c1.orderId}`);

  // Partner codes
  const code = `HALF${uniq()}`.toUpperCase().slice(0, 16);
  ok((await admin.post("/api/admin/promos", { data: { code, percent: 50, partner: "Tashkent Business Club", max_uses: 1 } })).ok(), "admin creates a partner code");
  ok((await demo.post("/api/admin/promos", { data: { code: "HACK", percent: 100 } })).status() === 403, "only admins create codes");
  const o1 = await newOrder(demo, silk, 2, 2);
  ok((await demo.post(`/api/orders/${o1.orderId}/promo`, { data: { code: "NOPE" } })).status() === 400, "an unknown code is refused");
  ok((await demo.post(`/api/orders/${o1.orderId}/promo`, { data: { code: code.toLowerCase() } })).ok(), "a code works in any letter case");
  ok(order(o1.orderId).amount_cents === 200 && order(o1.orderId).discount_cents === 200, "the code takes 50% off ($4 → $2)");
  ok(order(o1.orderId).amount_uzs === 25400, "the so'm amount follows the discount");
  ok((await demo.post(`/api/orders/${o1.orderId}/promo`, { data: { code } })).status() === 409, "only one code per order");
  ok((await html(demo, `/en/checkout/${o1.orderId}`)).includes(`Partner code ${code}`), "checkout shows the discount line");
  const o2 = await newOrder(demo, silk, 2, 2);
  ok((await demo.post(`/api/orders/${o2.orderId}/promo`, { data: { code } })).status() === 400, "a code with one use is used up while an order holds it");
  await demo.delete(`/api/orders/${o1.orderId}`);
  ok((await demo.post(`/api/orders/${o2.orderId}/promo`, { data: { code } })).ok(), "cancelling the first order frees the code");
  await demo.delete(`/api/orders/${o2.orderId}`);
  const free = `FREE${uniq()}`.toUpperCase().slice(0, 16);
  await admin.post("/api/admin/promos", { data: { code: free, percent: 100, max_uses: 5 } });
  const o3 = await newOrder(demo, silk, 1, 1);
  await demo.post(`/api/orders/${o3.orderId}/promo`, { data: { code: free } });
  ok(order(o3.orderId).status === "paid", "a 100% code completes the order without a payment page");

  // Referral credit
  const inviter = await ctx();
  await signup(inviter);
  const refCode = (await html(inviter, "/en/dashboard/invite")).match(/\?ref=([A-Z0-9]+)/)?.[1];
  ok(!!refCode, "every account has an invite link");
  const invited = await ctx();
  await signup(invited, refCode);
  const bid = await makeBrand(invited, `Invited ${uniq()}`);
  const i0 = await newOrder(invited, bid, 2, 2);
  await invited.post("/api/payments/demo/confirm", { data: { orderId: i0.orderId } });
  const bal = async (c) => (await html(c, "/en/dashboard/invite")).match(/data-testid="credit-balance">([^<]+)</)?.[1];
  ok((await bal(inviter)) === "$0" && (await bal(invited)) === "$0", "a payment under $20 earns nothing, so nobody can earn by inviting themselves");
  const i1 = await newOrder(invited, bid, 5, 5);
  await invited.post("/api/payments/demo/confirm", { data: { orderId: i1.orderId } });
  ok((await admin.post(`/api/admin/orders/${i1.orderId}/refund`, { data: {} })).ok() && (await bal(inviter)) === "$0" && (await bal(invited)) === "$0", "a refund takes the reward back");
  const i1b = await newOrder(invited, bid, 5, 5);
  await invited.post("/api/payments/demo/confirm", { data: { orderId: i1b.orderId } });
  ok((await bal(inviter)) === "$10", "the inviter gets $10 credit when the invited business pays $20 or more");
  ok((await bal(invited)) === "$10", "the invited business gets $10 credit too");
  const i2 = await newOrder(invited, bid, 2, 2);
  ok(order(i2.orderId).status === "paid" && order(i2.orderId).credit_cents === 400, "credit pays a $4 order in full");
  const i3 = await newOrder(invited, bid, 3, 3);
  ok(order(i3.orderId).amount_cents === 300 && order(i3.orderId).credit_cents === 600, "credit covers part of a $9 order ($3 left to pay)");
  await invited.delete(`/api/orders/${i3.orderId}`);
  ok((await bal(invited)) === "$6", "cancelling gives the credit back");
  const i4 = await newOrder(invited, bid, 1, 1);
  await invited.post("/api/payments/demo/confirm", { data: { orderId: i4.orderId } });
  ok((await bal(inviter)) === "$10", "the reward is paid only once per invited business");

  // Featured week
  ok((await invited.post(`/api/brands/${bid}/upgrades`, { data: { kind: "featured", weeks: 1 } })).status() === 400, "upgrades need a brand that is already on the wall");
  const f = await (await demo.post(`/api/brands/${silk}/upgrades`, { data: { kind: "featured", weeks: 2, lang: "en" } })).json();
  ok(order(f.orderId)?.amount_cents === 9800 && order(f.orderId).kind === "featured", "two featured weeks cost $98");
  ok((await html(demo, `/en/checkout/${f.orderId}`)).includes("Featured brand, 2 week(s)"), "checkout describes the upgrade");
  await demo.post("/api/payments/demo/confirm", { data: { orderId: f.orderId } });
  ok((await html(demo, `/en/dashboard/brand/${silk}/promote`)).includes("Featured until"), "the owner sees until when the brand is featured");
  const units = db.prepare("SELECT COUNT(*) n FROM ad_units a JOIN placements p ON p.id = a.placement_id WHERE p.brand_id = ? AND p.status = 'live'").get(silk).n;
  ok(units > 0, "an upgrade never touches the brand's wall space");

  // Category sponsor
  const sp = await (await demo.post(`/api/brands/${silk}/upgrades`, { data: { kind: "sponsor", weeks: 1, lang: "en" } })).json();
  await demo.post("/api/payments/demo/confirm", { data: { orderId: sp.orderId } });
  const dir = await html(demo, "/en/brands?category=food-drink");
  const firstCard = dir.slice(dir.indexOf('class="card group'));
  ok(firstCard.slice(0, 1500).includes("Silk Road Coffee") && firstCard.slice(0, 1500).includes(">Sponsor<"), "the sponsor leads its category with a Sponsor badge");
  ok((await html(demo, `/en/dashboard/brand/${silk}/promote`)).includes("You are the sponsor"), "the owner sees their sponsorship");
  ok((await admin.post(`/api/admin/orders/${sp.orderId}/refund`, { data: { note: "test" } })).ok(), "admin refunds the sponsorship");
  ok(!(await html(demo, "/en/brands?category=food-drink")).includes(">Sponsor<"), "a refunded sponsorship ends at once");
  ok(units === db.prepare("SELECT COUNT(*) n FROM ad_units a JOIN placements p ON p.id = a.placement_id WHERE p.brand_id = ? AND p.status = 'live'").get(silk).n, "refunding an upgrade keeps the wall space");

  // Offers
  ok((await demo.post(`/api/brands/${silk}/offers`, { data: { title: "Casino night special" } })).status() === 400, "an offer with prohibited words is refused");
  const of = await (await demo.post(`/api/brands/${silk}/offers`, { data: { title: "10% off your first coffee", code: "SILK10", ends_at: "2099-01-01" } })).json();
  ok((await invited.post(`/api/brands/${silk}/offers`, { data: { title: "Not mine" } })).status() === 404, "only the brand's team can add offers");
  const page = await html(invited, "/en/b/silk-road-coffee");
  ok(page.includes("10% off your first coffee") && page.includes("SILK10"), "the brand page shows the offer and its code");
  await demo.delete(`/api/brands/${silk}/offers?offer=${of.id}`);
  ok(!(await html(invited, "/en/b/silk-road-coffee")).includes("SILK10"), "an ended offer disappears");

  // Reviews
  ok((await demo.post(`/api/brands/${silk}/reviews`, { data: { rating: 5, body: "We are the best coffee in town!" } })).status() === 403, "owners can't review their own brand");
  ok((await invited.post(`/api/brands/${silk}/reviews`, { data: { rating: 6, body: "Lovely place and friendly staff." } })).status() === 400, "ratings are 1 to 5");
  const rv = await (await invited.post(`/api/brands/${silk}/reviews`, { data: { rating: 4, body: "Lovely place and friendly staff." } })).json();
  ok(!(await html(demo, "/en/b/silk-road-coffee")).includes("Lovely place"), "a new review waits for moderation");
  ok((await admin.post(`/api/admin/reviews/${rv.id}`, { data: { decision: "approved" } })).ok(), "admin publishes the review");
  const withReview = await html(demo, "/en/b/silk-road-coffee");
  ok(withReview.includes("Lovely place") && withReview.includes("Grower T."), "the review shows with a short name");
  ok(/"aggregateRating":\{"@type":"AggregateRating","ratingValue":\d/.test(withReview), "search engines get the rating");
  ok((await demo.post(`/api/reviews/${rv.id}`, { data: { reply: "Thank you, come again!" } })).ok(), "the owner replies");
  ok((await html(invited, "/en/b/silk-road-coffee")).includes("Thank you, come again!"), "the reply shows under the review");
  ok((await invited.post(`/api/reviews/${rv.id}`, { data: { reply: "hijack" } })).status() === 404, "only the brand can reply");

  // Treasure hunt
  const today = new Date().toISOString().slice(0, 10);
  const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const hunt = await (await admin.post("/api/admin/hunts", { data: { action: "create", name: "Winter Hunt", starts: today, ends: tomorrow } })).json();
  ok((await admin.post("/api/admin/hunts", { data: { action: "spot", huntId: hunt.id, slug: "silk-road-coffee", hint: "Where the caravans stopped for a cup", prize: "Free cappuccino", code: "HUNT1" } })).ok(), "admin hides a prize on a brand page");
  const h = await html(invited, "/en");
  ok(h.includes("Winter Hunt") && h.includes("Where the caravans stopped for a cup") && !h.includes("Free cappuccino"), "the home page shows hints, not prizes");
  ok((await html(invited, "/en/b/silk-road-coffee")).includes("You found a hidden prize!"), "the brand page reveals the prize");
  await admin.post("/api/admin/hunts", { data: { action: "end", huntId: hunt.id } });
  ok(!(await html(invited, "/en")).includes("Winter Hunt"), "an ended hunt disappears");

  // Daily job
  ok((await demo.post("/api/cron/daily")).status() === 401, "the daily job needs its secret");
  const cron = await demo.post("/api/cron/daily", { headers: { authorization: "Bearer cronsecret" } });
  ok(cron.ok() && "featuredReminders" in (await cron.json()), "the daily job runs renewal reminders");
  const soon = db.prepare("SELECT b.id, b.status, b.featured_until, b.featured_reminded, u.email FROM brands b JOIN users u ON u.id = b.user_id WHERE b.status = 'live' LIMIT 1").get();
  const reminded = () => db.prepare("SELECT featured_reminded r FROM brands WHERE id = ?").get(soon.id).r;
  const daily = () => demo.post("/api/cron/daily", { headers: { authorization: "Bearer cronsecret" } });
  db.prepare("UPDATE brands SET status = 'hidden', featured_until = datetime('now', '+1 day'), featured_reminded = NULL WHERE id = ?").run(soon.id);
  await daily();
  const quiet = reminded() === null;
  db.prepare("UPDATE brands SET status = 'live' WHERE id = ?").run(soon.id);
  await daily();
  ok(quiet && reminded() !== null, "a hidden page gets no renewal reminder, a live one does");
  db.prepare("UPDATE brands SET status = ?, featured_until = ?, featured_reminded = ? WHERE id = ?").run(soon.status, soon.featured_until, soon.featured_reminded, soon.id);

  // Admin growth page
  const g = await html(admin, "/en/admin/growth");
  ok(g.includes(code) && g.includes("Price steps") && g.includes("Share from upgrades"), "the admin growth page lists codes, price steps and upgrade revenue");
} catch (e) {
  console.error(e);
  failed++;
}
db.close();
console.log(failed ? `\n${failed} check(s) failed` : "\nAll growth checks passed");
process.exit(failed ? 1 : 0);
