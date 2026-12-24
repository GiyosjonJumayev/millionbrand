// Sales agents: codes at sign-up, commission on real money, refunds, payments to agents, and who may see what.
// Run against a fresh server: npm run test:agents   (SHOTS=dir also saves screenshots)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const db = new Database(path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db"));
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const PW = "blue tea at noon 7";
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const ip = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
const ctx = () => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": ip() } });
const uniq = () => crypto.randomBytes(4).toString("hex");
const join = async (name, extra = {}) => {
  const c = await ctx(), email = `agent-${uniq()}@example.com`;
  const r = await c.post("/api/auth/register", { data: { name, email, password: PW, ...extra } });
  return { c, email, status: r.status(), id: db.prepare("SELECT id FROM users WHERE email = ?").get(email)?.id };
};
const user = (id) => db.prepare("SELECT * FROM users WHERE id = ?").get(id);
const brand = async (s, name) => (s.brand = (await (await s.c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "food-drink", city: "Tashkent", rights_confirmed: true, main_lang: "en", items: [] }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } })).json()).id);
const hold = async (s, w, h) => (await s.c.post("/api/orders", { data: { brandId: s.brand, ...(await (await s.c.get(`/api/wall/suggest?w=${w}&h=${h}`)).json()) } })).json();
const pay = (s, orderId) => s.c.post("/api/payments/demo/confirm", { data: { orderId } });
const buy = async (s, w, h) => { const o = await hold(s, w, h); await pay(s, o.orderId); return o; };
const comm = (orderId) => db.prepare("SELECT * FROM agent_commissions WHERE order_id = ?").get(orderId);
const tile = async (a, k) => (await (await a.c.get("/en/dashboard/agent")).text()).match(new RegExp(`data-testid="agent-${k}">([^<]+)<`))?.[1];

const browser = await chromium.launch();
try {
  const admin = await ctx();
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  const act = (data, c = admin) => c.post("/api/admin/agents", { data });
  const review = (o, decision) => admin.post("/api/admin/moderate", { data: { placementId: o.placementId, decision, notes: "test" } });
  const refund = (o) => admin.post(`/api/admin/orders/${o.orderId}/refund`, { data: {} });
  ok((await act({ action: "rules", percent: 20, months: 12 })).ok(), "the admin sets the general rule");

  // Making agents
  const agent = await join("Aziz Agent");
  const code = `AZ${uniq().slice(0, 5).toUpperCase()}`;
  ok((await act({ action: "add", account: agent.email }, agent.c)).status() === 403, "only admins make agents");
  ok((await act({ action: "add", account: "nobody@example.com" })).status() === 404, "the person needs an account first");
  for (const bad of ["AB", "TOO-LONG-CODE", "ЖАҲОН"]) ok((await act({ action: "add", account: agent.email, code: bad })).status() === 400, `code ${bad} is refused`);
  for (const percent of [0, 51, 12.5, -5]) ok((await act({ action: "add", account: agent.email, percent })).status() === 400, `a rate of ${percent}% is refused`);
  ok((await agent.c.get("/en/dashboard/agent")).url().endsWith("/en/dashboard"), "the agent page isn't for ordinary accounts");
  ok((await act({ action: "add", account: agent.email.toUpperCase(), code: code.toLowerCase() })).ok(), "an account becomes an agent with its own code");
  ok((await act({ action: "add", account: agent.email })).status() === 409, "the same person can't be added twice");
  const other = await join("Other Agent");
  ok((await act({ action: "add", account: other.email, code })).status() === 409, "two agents can't share a code");
  const inviteCode = (await (await other.c.get("/en/dashboard/invite")).text()).match(/\?ref=([A-Z0-9]+)/)[1];
  ok((await act({ action: "add", account: other.email, code: inviteCode })).status() === 409, "an agent code can't be someone's invite code");
  const made = await (await act({ action: "add", account: other.email, percent: 10 })).json();
  ok(/^[A-Z2-9]{6}$/.test(made.code), "without a code, one is made up");

  // Signing up
  ok((await join("Typo Shop", { code: "NOSUCH1" })).status === 400, "a mistyped code is an error, so the sale isn't lost");
  ok((await join("Old link", { ref: "NOSUCH1" })).status === 200, "a link with a dead code doesn't block sign-up");
  const shop = await join("Shop Owner", { code: code.toLowerCase() });
  ok(user(shop.id).agent_id === agent.id && !user(shop.id).referred_by, "a typed code ties the shop to the agent");
  const linked = await join("Link Shop", { ref: code });
  ok(user(linked.id).agent_id === agent.id, "a code from the link does too");

  // Commission
  await brand(shop, `Plov House ${uniq()}`);
  const o1 = await buy(shop, 10, 10);
  ok(comm(o1.orderId)?.amount_cents === 2000 && comm(o1.orderId).percent === 20, "$100 of wall space earns 20%, $20");
  ok((await tile(agent, "waiting")) === "$20" && (await tile(agent, "owed")) === "$0", "it waits until the logo is approved");
  ok((await act({ action: "pay", id: agent.id, amount: 20 })).status() === 409, "waiting commission can't be paid out");
  await pay(shop, o1.orderId);
  ok(db.prepare("SELECT COUNT(*) n FROM agent_commissions WHERE order_id = ?").get(o1.orderId).n === 1, "a repeated payment message earns once");
  await review(o1, "approved");
  ok((await tile(agent, "owed")) === "$20" && (await tile(agent, "waiting")) === "$0", "after approval it is owed");
  ok(db.prepare("SELECT COUNT(*) n FROM credits WHERE user_id IN (?,?)").get(shop.id, agent.id).n === 0, "no invite credit on top");
  const mail = db.prepare("SELECT COUNT(*) n FROM mail_outbox WHERE to_email = ? AND (subject LIKE '%$20%' OR subject LIKE '%20 $%')").get(agent.email).n;
  ok(mail === 1, "the agent gets one message about the sale");

  const o2 = await buy(shop, 5, 5);
  await review(o2, "rejected");
  ok(comm(o2.orderId).reversed_at && (await tile(agent, "owed")) === "$20", "a declined logo earns nothing");
  const up = await (await shop.c.post(`/api/brands/${shop.brand}/upgrades`, { data: { kind: "featured", weeks: 1 } })).json();
  await pay(shop, up.orderId);
  ok(comm(up.orderId)?.amount_cents === 980 && (await tile(agent, "owed")) === "$29.80", "a $49 upgrade earns $9.80 at once");

  // Only real money counts
  db.prepare("INSERT INTO credits (user_id, amount_cents, reason) VALUES (?, 1500, 'admin')").run(shop.id);
  const o3 = await buy(shop, 5, 5);
  ok(comm(o3.orderId)?.sale_cents === 1000 && comm(o3.orderId).amount_cents === 200, "a $25 order with $15 of credit earns from the $10 charged");
  await refund(o3);
  db.prepare("INSERT INTO credits (user_id, amount_cents, reason) VALUES (?, 10000, 'admin')").run(shop.id);
  const o4 = await hold(shop, 2, 2);
  ok(db.prepare("SELECT status FROM orders WHERE id = ?").get(o4.orderId).status === "paid" && !comm(o4.orderId), "an order paid fully with credit earns nothing");
  db.prepare("DELETE FROM credits WHERE user_id = ?").run(shop.id);

  // Paying the agent
  ok((await act({ action: "pay", id: agent.id, amount: 29.81 })).status() === 409, "more than is owed can't be recorded");
  for (const amount of [0, -5, "abc", ""]) ok((await act({ action: "pay", id: agent.id, amount })).status() === 400, `an amount of "${amount}" is refused`);
  ok((await act({ action: "pay", id: agent.id, amount: 29.8 }, agent.c)).status() === 403, "agents can't record their own payments");
  const twice = await Promise.all([1, 2].map(() => act({ action: "pay", id: agent.id, amount: "29.80", note: "Card" })));
  ok(twice.filter((r) => r.ok()).length === 1 && (await tile(agent, "owed")) === "$0" && (await tile(agent, "paid")) === "$29.80", "a double press records one payment");
  const pid = db.prepare("SELECT id FROM agent_payouts WHERE agent_id = ? AND undone_at IS NULL").get(agent.id).id;
  ok((await act({ action: "undo", id: other.id, payoutId: pid })).status() === 404, "a payment can't be undone through another agent");
  await act({ action: "undo", id: agent.id, payoutId: pid });
  ok((await tile(agent, "owed")) === "$29.80", "undoing a payment brings the debt back");
  await act({ action: "pay", id: agent.id, amount: "29.80" });
  await refund(o1);
  ok((await tile(agent, "owed")) === "-$20" || (await tile(agent, "owed")) === "$-20", "a refund after payout comes off the next commission");

  // Rates and the time limit
  await act({ action: "percent", id: agent.id, percent: 30 });
  const o5 = await buy(shop, 10, 10);
  ok(comm(o5.orderId).amount_cents === 3000 && comm(up.orderId).percent === 20, "an agent's own rate applies to new sales only");
  await act({ action: "percent", id: agent.id, percent: "" });
  db.prepare("UPDATE users SET agent_at = datetime('now', '-13 months') WHERE id = ?").run(shop.id);
  const o6 = await buy(shop, 2, 2);
  ok(!comm(o6.orderId), "after 12 months a shop's payments earn nothing");
  db.prepare("UPDATE users SET agent_at = datetime('now') WHERE id = ?").run(shop.id);

  // Shops added by hand
  const lost = await join("Forgot The Code");
  ok((await act({ action: "shop", id: agent.id, account: agent.email })).status() === 400, "an agent can't be their own customer");
  ok((await act({ action: "shop", id: agent.id, account: lost.email })).ok() && user(lost.id).agent_id === agent.id, "the admin adds a shop that forgot the code");
  ok((await act({ action: "shop", id: other.id, account: lost.email })).status() === 409, "a shop can't be moved to a second agent");
  const invited = await join("Invited Shop", { ref: inviteCode });
  ok(user(invited.id).referred_by === other.id && (await act({ action: "shop", id: agent.id, account: invited.email })).status() === 409, "an invited shop keeps its invite reward and gets no agent");

  // Stopping
  await act({ action: "stop", id: agent.id });
  ok((await join("Late Shop", { code })).status === 400, "a stopped agent's code signs nobody up");
  const o7 = await buy(shop, 2, 2);
  ok(!comm(o7.orderId), "a stopped agent earns nothing new");
  await act({ action: "start", id: agent.id });

  // Privacy
  const page = await (await agent.c.get("/en/dashboard/agent")).text();
  ok(page.includes("Plov House") && !page.includes(shop.email), "the agent sees the shop's name but not its email");
  ok((await agent.c.get("/en/admin/agents")).status() === 404 && (await agent.c.get(`/en/admin/agents/${other.id}`)).status() === 404, "the admin pages are closed to agents");
  await review(o5, "approved");
  ok((await agent.c.post("/api/me/delete", { data: { password: PW } })).status() === 409, "an agent who is owed money can't delete the account by mistake");
  const mine = await (await agent.c.get("/api/me/export")).json();
  ok(mine.sales_agent?.code === code && mine.sales_agent.commissions.length > 0, "the data download includes the agent's commission");

  // In the browser: the QR link fills the code in, in three languages
  const label = { uz: "Agent yoki taklif kodi", ru: "Код агента или приглашения", en: "Agent or invite code" };
  for (const lang of ["uz", "ru", "en"]) {
    const bc = await browser.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { "x-forwarded-for": ip() } });
    const p = await bc.newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    await p.goto(`${B}/${lang}/register?ref=${code}`);
    await p.waitForFunction((c) => document.querySelector("#signup-code")?.value === c, code);
    ok((await p.textContent("label[for=signup-code]")).startsWith(label[lang]) && !errors.length, `the link fills in the code (${lang})`);
    if (lang === "en") {
      const email = `agent-${uniq()}@example.com`;
      await p.fill("#name", "Phone Shop"); await p.fill("#email", email); await p.fill("#password", PW);
      await p.click("form[method=post] button.btn-primary");
      await p.waitForURL(/dashboard/);
      ok(user(db.prepare("SELECT id FROM users WHERE email = ?").get(email).id).agent_id === agent.id, "signing up on the phone ties the shop to the agent");
    }
    await bc.close();
  }

  // Pages fit and read well in each language
  const cookies = async (c) => (await c.storageState()).cookies;
  for (const [who, c, url] of [["agent", agent.c, "/dashboard/agent"], ["admin", admin, "/admin/agents"], ["admin-one", admin, `/admin/agents/${agent.id}`]])
    for (const lang of ["uz", "ru", "en"])
      for (const [size, width] of [["phone", 360], ["wide", 1280]]) {
        const bc = await browser.newContext({ viewport: { width, height: 800 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 });
        await bc.addCookies(await cookies(c));
        const p = await bc.newPage();
        const errors = [];
        p.on("pageerror", (e) => errors.push(String(e)));
        await p.goto(`${B}/${lang}${url}`, { waitUntil: "networkidle" });
        const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        const holes = (await p.innerText("main")).match(/\{\w+\}/);
        ok(over <= 0 && !holes && !errors.length, `${who} page fits and has no gaps (${lang}, ${size})${over > 0 ? ` over by ${over}` : ""}${holes ?? ""}${errors[0] ?? ""}`);
        if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, `${who}-${lang}-${size}.png`), fullPage: true });
        await bc.close();
      }

  // The admin's form in the browser
  const bc = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await bc.addCookies(await cookies(admin));
  const p = await bc.newPage();
  await p.goto(`${B}/en/admin/agents`);
  await p.fill("#ar-percent", "25");
  await p.click("form:has(#ar-percent) button");
  await p.waitForSelector("text=An agent now earns 25%");
  ok((await p.inputValue("#ar-percent")) === "25", "changing the general commission shows at once");
  await act({ action: "rules", percent: 20, months: 12 });
} finally {
  await browser.close();
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
