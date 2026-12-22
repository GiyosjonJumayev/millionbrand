// Your data: download everything, delete the account. Run against a fresh server: npm run test:account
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
const ctx = () => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": ip() } });
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const PW = "blue tea at noon 7";

const admin = await ctx();
await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });

async function owner() {
  const c = await ctx();
  const email = `acct-${uniq()}@example.com`;
  await c.post("/api/auth/register", { data: { name: "Leaving Owner", email, password: PW } });
  const name = `Leaving ${uniq()}`;
  const r = await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "food-drink", tagline: "We are leaving", city: "Tashkent", country: "Uzbekistan", phone: "+998 90 000 00 00", rights_confirmed: true, main_lang: "en", items: [] }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } });
  const id = (await r.json()).id;
  const spot = await (await c.get("/api/wall/suggest?w=1&h=1")).json();
  const o = await (await c.post("/api/orders", { data: { brandId: id, ...spot, lang: "en" } })).json();
  await c.post("/api/payments/demo/confirm", { data: { orderId: o.orderId } });
  await admin.post("/api/admin/moderate", { data: { placementId: o.placementId, decision: "approved" } });
  const slug = db.prepare("SELECT slug FROM brands WHERE id = ?").get(id).slug;
  return { c, email, id, name, slug, placementId: o.placementId };
}

const browser = await chromium.launch();
try {
  const o = await owner();
  const v = await ctx();
  await v.post("/api/enquiries", { data: { brandId: o.id, name: "Customer Aziza", email: "aziza@example.com", message: "Do you deliver to Chilonzor?" } });

  // Download
  const ex = await o.c.get("/api/me/export");
  ok(ex.ok() && (ex.headers()["content-disposition"] ?? "").includes("attachment"), "the data download is a file");
  const data = await ex.json();
  ok(data.account?.email === o.email && data.brands?.some((b) => b.id === o.id), "it holds the account and its brands");
  ok(data.messages?.some((m) => m.message.includes("Chilonzor")) && data.orders?.length >= 1 && data.placements?.length >= 1, "and messages, orders and wall places");
  ok(!JSON.stringify(data).includes("scrypt$") && !("password_hash" in (data.account ?? {})), "but never the password hash");
  ok((await (await ctx()).get("/api/me/export")).status() === 401, "nobody signed out can download anything");

  // Delete: proof and guards
  ok((await o.c.post("/api/me/delete", { data: { password: "wrong password here" } })).status() === 403, "deleting needs the right password");
  ok((await admin.post("/api/me/delete", { data: { password: process.env.ADMIN_PASSWORD ?? "admin1234" } })).status() === 400, "an admin can't delete their account from here");
  db.prepare("UPDATE placements SET status = 'in_review' WHERE id = ?").run(o.placementId);
  ok((await o.c.post("/api/me/delete", { data: { password: PW } })).status() === 409, "an account with a paid place still in review waits");
  db.prepare("UPDATE placements SET status = 'live' WHERE id = ?").run(o.placementId);
  ok((await (await ctx()).get(`/en/b/${o.slug}`)).status() === 200, "the brand is live before deletion");

  // Delete for real
  const del = await o.c.post("/api/me/delete", { data: { password: PW } });
  ok(del.ok(), "the owner deletes the account");
  ok((await o.c.get("/api/me/export")).status() === 401, "and is signed out");
  const fresh = await ctx();
  ok((await fresh.post("/api/auth/login", { data: { email: o.email, password: PW } })).status() >= 400, "the old e-mail and password no longer sign in");
  ok((await fresh.get(`/en/b/${o.slug}`)).status() === 404, "the brand page is gone");
  const wall = await (await fresh.get(`/api/wall/find?q=${encodeURIComponent(o.name)}`)).text();
  ok(!wall.includes(o.name), "and the brand is off the wall search");
  const u = db.prepare("SELECT email, name, password_hash, status FROM users WHERE email LIKE 'deleted-%' ORDER BY id DESC LIMIT 1").get();
  ok(u && u.name === "Deleted account" && u.password_hash === "deleted" && u.status === "suspended" && !db.prepare("SELECT 1 FROM users WHERE email = ?").get(o.email), "the account keeps no name, e-mail or password");
  ok(!db.prepare("SELECT 1 FROM enquiries WHERE brand_id = ?").get(o.id) && !db.prepare("SELECT 1 FROM leads WHERE brand_id = ?").get(o.id), "customers' messages to the brand are erased");
  ok(db.prepare("SELECT COUNT(*) n FROM orders WHERE placement_id = ?").get(o.placementId).n === 1, "the payment record stays for accounting");
  ok((await fresh.post("/api/auth/register", { data: { name: "Back Again", email: o.email, password: PW } })).ok(), "the e-mail can be used for a new account");

  // The page, in Russian
  const o2 = await owner();
  const p = await browser.newPage({ locale: "ru-RU", extraHTTPHeaders: { "x-forwarded-for": ip() } });
  await p.context().addCookies((await o2.c.storageState()).cookies.filter((c) => c.name !== "mb_lang"));
  await p.goto(B + "/ru/dashboard/security");
  ok(await p.isVisible("text=Ваши данные"), "the security page has a Your data section in Russian");
  ok(await p.isVisible("[data-testid=export]"), "with a download button");
  await p.click("[data-testid=delete-open]");
  ok(await p.isDisabled("[data-testid=delete-confirm]"), "deleting needs the box ticked first");
  await p.fill("#del-proof", PW);
  await p.check("[data-testid=delete-sure]");
  await p.click("[data-testid=delete-confirm]");
  await p.waitForURL((u) => !u.pathname.includes("dashboard"));
  ok(p.url().endsWith("/ru"), "after deleting, the visitor lands on the home page");
  ok((await (await ctx()).get(`/ru/b/${o2.slug}`)).status() === 404, "and that brand is gone too");
  const legal = await (await ctx()).get("/en/legal");
  ok((await legal.text()).includes("delete your account at any time"), "the privacy rules say how to download data and delete the account");
} finally {
  await browser.close();
}
console.log(failed ? `${failed} account check(s) failed` : "All account checks passed");
process.exit(failed ? 1 : 0);
