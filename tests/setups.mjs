// Page set-up by our team: asking free or paying, messages and files, the admin building the page, the owner checking it,
// refunds, locks between two editors, and who may see what.
// Run against a fresh server: npm run test:setups   (SHOTS=dir also saves screenshots)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import sharp from "sharp";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const DATA = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
const db = new Database(path.join(DATA, "millionbrands.db"));
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const PW = "blue tea at noon 7";
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const ip = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
const ctx = () => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": ip() } });
const uniq = () => crypto.randomBytes(4).toString("hex");
const until = async (fn, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { if (await fn()) return true; await new Promise((r) => setTimeout(r, 50)); } return false; };
const join = async (name, extra = {}) => {
  const c = await ctx(), email = `setup-${uniq()}@example.com`;
  await c.post("/api/auth/register", { data: { name, email, password: PW, ...extra }, headers: { cookie: "mb_lang=en" } });
  return { c, email, id: db.prepare("SELECT id FROM users WHERE email = ?").get(email).id };
};
const addBrand = async (s, name) => {
  s.brand = (await (await s.c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "food-drink", city: "Tashkent", phone: "+998 71 200 00 11", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } })).json()).id;
  s.slug = db.prepare("SELECT slug FROM brands WHERE id = ?").get(s.brand).slug;
  return s;
};
const shop = async (name, extra) => addBrand(await join(`${name} Owner`, extra), `${name} ${uniq()}`);
const NOTE = "Plov and shashlik by the river, open 10 to 23, delivery in Tashkent.";
const photo = async (hue, w = 900, h = 600) => ({ name: "dish.jpg", mimeType: "image/jpeg", buffer: await sharp({ create: { width: w, height: h, channels: 3, background: { r: hue, g: 120, b: 60 } } }).withMetadata({ exif: { IFD0: { Copyright: "secret-place" } } }).jpeg().toBuffer() });
const PDF = { name: "prices.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF") };
/** Playwright's multipart takes one value per name, so several files go in one form. */
const form = (fields, files = []) => { const f = new FormData(); for (const [k, v] of Object.entries(fields)) f.set(k, String(v)); for (const x of files) f.append("files", new File([x.buffer], x.name, { type: x.mimeType })); return f; };
const ask = (s, fields = {}, files) => s.c.post(`/api/brands/${s.brand}/setup`, { multipart: form({ note: NOTE, contact: "@plovhouse", lang: "en", ...fields }, files) });
const act = (s, action, fields = {}, files) => s.c.post(`/api/setups/${setup(s).id}`, { multipart: form({ action, lang: "en", ...fields }, files) });
const setup = (s) => db.prepare("SELECT * FROM page_setups WHERE brand_id = ? ORDER BY id DESC LIMIT 1").get(s.brand);
const order = (id) => db.prepare("SELECT * FROM orders WHERE id = ?").get(id);
const files = (id) => db.prepare("SELECT * FROM page_setup_files WHERE setup_id = ? ORDER BY id").all(id);
const orderOf = async (r) => Number((await r.json()).checkoutUrl.split("/").pop());
const pay = (s, orderId) => s.c.post("/api/payments/demo/confirm", { data: { orderId } });
const mail = (to, like) => until(() => db.prepare("SELECT 1 FROM mail_outbox WHERE to_email = ? AND (subject || ' ' || body) LIKE ?").get(to, `%${like}%`));
const cookies = async (c) => (await c.storageState()).cookies;

const browser = await chromium.launch();
try {
  const admin = await ctx();
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  const run = (data, c = admin) => c.post("/api/admin/setups", { data });
  const step = (s, action, extra = {}, c = admin) => c.post(`/api/admin/setups/${setup(s).id}`, { data: { action, ...extra } });
  const page = (s, body, c = s.c) => c.put(`/api/brands/${s.brand}/page`, { data: body });
  const text = async (c, url) => (await c.get(url)).text();
  const stranger = await join("Stranger");

  // Asking for it free
  const a = await shop("Plov House");
  ok((await text(a.c, `/en/dashboard`)).includes("We set up your page for you"), "the dashboard offers help with a new page");
  ok((await text(a.c, `/en/dashboard/brand/${a.brand}/setup`)).includes("$19"), "the page names the price, $19 to begin with");
  for (const [f, why] of [[{ note: "Plov" }, "too little text"], [{ contact: "" }, "no contact"]]) ok((await ask(a, f)).status() === 400, `a request with ${why} is refused`);
  ok((await ask({ ...a, c: stranger.c })).status() === 404 && (await ask({ ...a, c: await ctx() })).status() === 401, "strangers can't ask for someone else's page");
  ok((await ask(a, {}, [{ name: "a.pdf", mimeType: "application/pdf", buffer: Buffer.from("<script>alert(1)</script>") }])).status() === 400, "a file that only calls itself a PDF is refused");
  ok((await ask(a, {}, [{ name: "a.svg", mimeType: "image/png", buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>') }])).status() === 400 && !setup(a), "an SVG is refused, and nothing is saved");
  const both = await Promise.all([1, 2].map(async () => ask(a, { free: 1 }, [await photo(200), await photo(90), PDF])));
  ok(both.map((r) => r.status()).sort().join() === "200,409" && db.prepare("SELECT COUNT(*) n FROM page_setups WHERE brand_id = ?").get(a.brand).n === 1, "a double press sends one request");
  ok(setup(a).status === "asked" && !setup(a).order_id && files(setup(a).id).length === 3, "a free request waits for an admin, with its files");
  ok(await mail("admin@millionbrands.test", "Plov and shashlik"), "admins hear about it by email");
  ok((await text(admin, "/en/admin/setups")).includes("@plovhouse") && (await text(admin, "/en/admin")).includes('data-testid="setups-waiting"'), "it shows in the admin area with a number on the tab");

  // Files are private
  const [f1, , pdf] = files(setup(a).id), url = (f) => `/api/setups/${f.setup_id}/files/${f.id}`;
  const img = await a.c.get(url(f1));
  ok(img.ok() && !(await img.body()).includes("secret-place") && (await img.headers())["cache-control"].includes("no-store"), "the owner sees the photo, without its hidden data");
  const doc = await admin.get(url(pdf));
  ok(doc.ok() && (await doc.headers())["content-disposition"].startsWith("attachment"), "the admin can download the PDF");
  ok((await stranger.c.get(url(f1))).status() === 404 && (await (await ctx()).get(url(f1))).status() === 401, "nobody else can open the files");
  const b = await shop("Second Shop");
  await ask(b, { free: 1 });
  ok((await b.c.get(`/api/setups/${setup(b).id}/files/${f1.id}`)).status() === 404, "a file can't be read through another request");
  ok(fs.readdirSync(path.join(DATA, "private", "setup")).length === 3, "the refused double press left no files behind");

  // Only admins act as admins
  ok((await step(a, "free", {}, a.c)).status() === 403 && (await run({ action: "rules", price: 0, days: 1 }, a.c)).status() === 403 && (await a.c.get("/en/admin/setups")).status() === 404, "owners can't approve themselves or change the price");
  ok((await stranger.c.post(`/api/setups/${setup(a).id}`, { multipart: form({ action: "withdraw" }) })).status() === 404, "strangers can't touch a request");
  ok((await step(a, "start")).status() === 409 && (await step(a, "ready")).status() === 409 && (await act(a, "approve")).status() === 409, "steps can't be skipped");

  // The admin does it free
  ok((await step(a, "free")).ok() && setup(a).status === "todo" && setup(a).price_cents === 0, "the admin agrees to do it free");
  ok(await mail(a.email, "set up the page of Plov House"), "the owner hears it by email");
  const before = await text(a.c, `/en/dashboard/brand/${a.brand}/site`);
  ok(!before.includes('data-testid="setup-bar"') && (await page(a, { rev: 0, hours: "Mon-Fri 9-18" })).ok(), "until the work begins the owner can still edit");
  ok((await step(a, "start")).ok() && setup(a).status === "working" && setup(a).admin_id, "the admin starts");
  ok((await page(a, { hours: "old tab" })).status() === 409, "now the owner's own save is refused");
  ok((await a.c.fetch(`/api/brands/${a.brand}`, { method: "PATCH", multipart: { data: JSON.stringify({ name: "Plov House", category: "food-drink" }) } })).status() === 409, "the profile is locked too");
  const rev = db.prepare("SELECT page_rev FROM brands WHERE id = ?").get(a.brand).page_rev;
  const saved = await page(a, { rev, hours: "Daily 10-23", design: { type: "menu" }, blocks: [{ kind: "text", title: "Our plov", body: "Cooked over fire." }] }, admin);
  ok(saved.ok() && (await saved.json()).rev === rev + 1, "the admin builds the page in the owner's editor");
  ok((await page(a, { rev, hours: "older" }, admin)).status() === 409, "a second open editor can't overwrite the newer page");
  ok((await step(a, "file", { fileId: f1.id, as: "photo" })).ok() && (await step(a, "file", { fileId: f1.id, as: "cover" })).ok() && db.prepare("SELECT cover_file FROM brands WHERE id = ?").get(a.brand).cover_file && db.prepare("SELECT COUNT(*) n FROM brand_photos WHERE brand_id = ?").get(a.brand).n === 1, "the owner's photo goes into the gallery and on the cover");
  ok((await step(a, "file", { fileId: pdf.id, as: "photo" })).status() === 404 && (await step(b, "file", { fileId: f1.id, as: "photo" })).status() === 404, "a PDF or another shop's photo can't");
  ok((await admin.post(`/api/brands/${a.brand}/items`, { multipart: { data: JSON.stringify({ name: "Plov", price: 45000, currency: "UZS", kind: "product" }) } })).ok(), "the admin adds a product");
  const plan = await admin.post(`/api/brands/${a.brand}/upgrades`, { data: { kind: "plus", period: "month", lang: "en" } });
  ok(!(await text(admin, `/en/dashboard/brand/${a.brand}/site`)).includes('data-testid="buy-plus"'), `an admin isn't asked to buy a plan for the owner (${plan.status()})`);

  // Talking
  ok((await step(a, "message", { text: "Which photo shall go first?" })).ok() && (await mail(a.email, "Which photo shall go first?")), "the admin's question reaches the owner");
  ok((await act(a, "message", { text: "The one with the river <b>please</b>" }, [await photo(30)])).ok() && (await mail("admin@millionbrands.test", "The one with the river")), "the answer reaches the admins, with a photo");
  ok((await act(a, "message", {})).status() === 400 && files(setup(a).id).length === 4, "an empty message is refused");
  ok((await text(admin, "/en/admin/setups")).includes("&lt;b&gt;please"), "what the owner writes shows as plain text");
  ok((await act(a, "message", {}, await Promise.all(Array.from({ length: 17 }, (_, i) => photo(i, 80, 80))))).status() === 400 && files(setup(a).id).length === 4, "more than 20 files altogether are refused");

  // Checking
  ok((await step(a, "ready")).ok() && (await mail(a.email, `/b/${a.slug}`)), "the owner hears the page is ready, with its address");
  ok((await text(a.c, "/en/dashboard")).includes("Check the page"), "the dashboard asks the owner to check");
  ok((await page(a, { hours: "Daily 11-23" })).ok(), "the owner can edit again");
  ok((await act(a, "changes", { text: "" })).status() === 400 && setup(a).status === "ready", "asking for changes needs words");
  ok((await act(a, "changes", { text: "Make it red" })).ok() && setup(a).status === "working" && (await mail("admin@millionbrands.test", "Make it red")), "changes go back to the admins");
  await step(a, "ready");
  const kept = files(setup(a).id).map((f) => path.join(DATA, "private", "setup", f.file));
  const ends = await Promise.all([act(a, "approve"), act(a, "approve")]);
  ok(ends.map((r) => r.status()).sort().join() === "200,409" && setup(a).status === "done", "the owner says it's good, once");
  ok(!files(setup(a).id).length && !kept.some((f) => fs.existsSync(f)) && db.prepare("SELECT cover_file FROM brands WHERE id = ?").get(a.brand).cover_file, "the sent files are deleted; what is on the page stays");
  ok((await act(a, "message", { text: "One more thing" })).status() === 409, "a finished request takes no more messages");

  // Not free: pay instead
  ok((await step(b, "price")).ok() && setup(b).status === "unpaid" && (await mail(b.email, "$19")), "the admin can ask for payment instead");
  const two = await Promise.all([act(b, "pay"), act(b, "pay")]);
  const ids = await Promise.all(two.map(orderOf));
  ok(ids[0] === ids[1] && order(ids[0]).amount_cents === 1900 && order(ids[0]).kind === "setup", "a double press opens one checkout, for $19");
  ok((await text(b.c, `/en/checkout/${ids[0]}`)).includes("Page set-up by our team"), "the checkout says what is bought");
  await pay(b, ids[0]);
  ok(setup(b).status === "todo" && setup(b).price_cents === 1900, "paying puts it on the admin's list");
  ok((await mail(b.email, "for setting up the page of Second Shop")), "the owner gets a message about the payment");
  ok((await act(b, "withdraw")).status() === 409 && setup(b).status === "todo", "a paid request can't be dropped by accident");
  ok((await b.c.post("/api/me/delete", { data: { password: PW } })).status() === 409, "the account can't be deleted while paid work is open");
  const mine = await (await b.c.get("/api/me/export")).json();
  ok(mine.page_setups?.[0]?.note === NOTE, "the data download includes the request");
  ok((await step(b, "decline", { text: " " })).status() === 400, "closing needs a reason");
  ok((await step(b, "decline", { text: "We can't reach you" })).ok() && setup(b).status === "cancelled" && order(ids[0]).status === "refunded" && (await mail(b.email, "We can't reach you")), "closing a paid request refunds it and tells the owner why");

  // Paying straight away, an agent's commission, and a refund from the payments page
  const agent = await join("Agent"), code = `SU${uniq().slice(0, 5).toUpperCase()}`;
  await admin.post("/api/admin/agents", { data: { action: "add", account: agent.email, code } });
  const c = await shop("Paid Shop", { code });
  const o = await orderOf(await ask(c));
  ok(setup(c).status === "unpaid" && !(await until(() => db.prepare("SELECT 1 FROM mail_outbox WHERE body LIKE ? AND to_email LIKE 'admin@%'").get(`%Paid Shop%`), 300)), "admins aren't bothered before the money arrives");
  await pay(c, o); await pay(c, o);
  const comm = () => db.prepare("SELECT * FROM agent_commissions WHERE order_id = ?").all(o);
  ok(setup(c).status === "todo" && comm().length === 1 && comm()[0].amount_cents === 380, "a paid set-up earns the agent 20%, once");
  await step(c, "start");
  await admin.post(`/api/admin/orders/${o}/refund`, { data: {} });
  ok(setup(c).status === "cancelled" && comm()[0].reversed_at, "a refund from the payments page stops the set-up and takes the commission back");

  // Payments that come at the wrong moment
  const d = await shop("Late Shop");
  const late = await orderOf(await ask(d));
  db.prepare("UPDATE orders SET expires_at = '2020-01-01T00:00:00.000Z' WHERE id = ?").run(late);
  ok((await text(d.c, `/en/checkout/${late}`)).includes(`/dashboard/brand/${d.brand}/setup`) && order(late).status === "expired" && setup(d).status === "unpaid", "a lapsed checkout leads back to the request, which is kept");
  const again = await orderOf(await act(d, "pay"));
  ok(again !== late && (await act(d, "withdraw")).ok() && order(again).status === "cancelled", "taking the request back stops its checkout");
  ok(!(await pay(d, again)).ok() || order(again).status !== "paid", "nobody can pay for a request that is gone");
  const e = await shop("Gift Shop");
  const stopped = await orderOf(await ask(e));
  ok((await step(e, "free")).ok() && setup(e).status === "todo" && order(stopped).status === "cancelled", "an admin can make an unpaid request free, and its checkout stops");

  // The price is the admin's to change
  for (const bad of [{ price: -1, days: 3 }, { price: 1001, days: 3 }, { price: "", days: 3 }, { price: 10, days: 0 }, { price: 10, days: 2.5 }]) ok((await run({ action: "rules", free: 1, ...bad })).status() === 400, `price "${bad.price}" with ${bad.days} days is refused`);
  await run({ action: "rules", price: "24.50", days: 5 });
  const f = await shop("New Price");
  const seen = await text(f.c, `/en/dashboard/brand/${f.brand}/setup`);
  ok(seen.includes("$24.50") && seen.includes("5 working days") && !seen.includes('data-testid="setup-free"'), "a new price and time show at once, and free asking can be turned off");
  ok((await ask(f, { free: 1 })).status() === 400, "then a free request is refused");
  ok(order(await orderOf(await ask(f))).amount_cents === 2450, "the new price is charged");
  await run({ action: "rules", price: 0, days: 5 });
  const g = await shop("Free For All");
  ok((await (await ask(g)).json()).checkoutUrl === undefined && setup(g).status === "todo", "at $0 nobody pays");
  await run({ action: "rules", price: 19, days: 3, free: 1 });

  // Starting without a request
  const h = await shop("Phone Call");
  ok((await run({ action: "begin", business: "no such shop" })).status() === 404, "an unknown business is not found");
  const begun = await run({ action: "begin", business: `${B}/en/b/${h.slug}`, note: "Asked by phone" });
  ok(begun.ok() && setup(h).status === "working" && (await mail(h.email, "has started setting up")), "an admin can start by the page's address, and the owner is told");
  ok((await run({ action: "begin", business: h.email })).status() === 409, "but not twice");
  db.prepare("UPDATE page_setups SET busy_at = datetime('now', '-2 days') WHERE brand_id = ?").run(h.brand);
  ok((await page(h, { hours: "Mine" })).ok(), "the lock lapses after a day without work");
  await step(h, "ready");
  const cron = () => admin.post("/api/cron/daily", { headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? "cronsecret"}` } });
  await cron();
  ok(setup(h).status === "ready", "the owner has time to look");
  db.prepare("UPDATE page_setups SET ready_at = datetime('now', '-8 days') WHERE brand_id = ?").run(h.brand);
  ok((await (await cron()).json()).setupsClosed === 1 && setup(h).status === "done", "after a week without a word the page counts as good");
  ok((await e.c.post("/api/me/delete", { data: { password: PW } })).ok() && setup(e).status === "cancelled" && !setup(e).note, "deleting the account closes a free request and forgets its text");

  // In the browser, start to finish on a phone and a computer
  const open = async (c, width = 1280) => { const bc = await browser.newContext({ viewport: { width, height: 850 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1 }); await bc.addCookies(await cookies(c)); const p = await bc.newPage(); p.errors = []; p.on("pageerror", (x) => p.errors.push(String(x))); return p; };
  const w = await shop("Shirin Bakery");
  const op = await open(w.c, 390), ap = await open(admin);
  await op.goto(`${B}/en/dashboard/brand/${w.brand}/setup`);
  await op.fill("#su-note", NOTE);
  await op.setInputFiles("#su-files", [{ ...(await photo(220)) }, PDF]);
  await op.waitForSelector("text=Files chosen: 2");
  await op.click('[data-testid="setup-order"]');
  await op.waitForURL(/checkout/);
  ok((await op.innerText("main")).includes("$19"), "browser: ordering opens the checkout");
  await pay(w, Number(op.url().split("/").pop()));
  await op.reload();
  await op.click("text=Open the request");
  await op.waitForSelector('[data-testid="setup-open"][data-status="todo"]');
  ok((await op.locator('[data-testid="setup-files"] li').count()) === 2, "browser: after paying the owner sees the request and its files");
  await ap.goto(`${B}/en/admin/setups`);
  const card = ap.locator('[data-testid="setup-card"]', { hasText: "Shirin Bakery" });
  await card.getByTestId("act-start").click();
  await ap.waitForSelector('[data-testid="setup-card"][data-status="working"]:has-text("Shirin Bakery")');
  await card.getByTestId("use-cover").click();
  await card.locator("text=On the page").waitFor();
  await card.getByTestId("setup-edit").locator("a").nth(1).click();
  await ap.waitForSelector('[data-testid="helper-bar"]');
  ok((await ap.textContent('[data-testid="helper-bar"]')).includes("You are setting up Shirin Bakery"), "browser: the admin's editor says whose page it is");
  // The owner has the editor open too, from before: their save is refused with words they understand.
  await op.goto(`${B}/en/dashboard/brand/${w.brand}`);
  ok((await op.textContent('[data-testid="setup-bar"]')).includes("Our team is building your page"), "browser: the owner sees that the page is locked");
  await ap.getByTestId("setup-step").click();
  await until(() => setup(w).status === "ready");
  await op.goto(`${B}/en/dashboard/brand/${w.brand}/setup`);
  await op.fill("#su-text", "Please add our second address");
  await op.click('[data-testid="setup-send"]');
  await op.waitForSelector('[data-status="working"]');
  ok((await op.textContent('[data-testid="setup-messages"]')).includes("second address"), "browser: the owner asks for a change");
  await step(w, "ready");
  await op.reload();
  await op.click('[data-testid="setup-approve"]');
  await op.waitForSelector('[data-testid="setup-done"]');
  ok(setup(w).status === "done", "browser: the owner says it's good");
  ok(!op.errors.length && !ap.errors.length, `browser: no script errors ${[...op.errors, ...ap.errors][0] ?? ""}`);

  // Every page fits and reads well in each language and state
  const s = await shop("Oq Choy");
  const views = [];
  const look = async (name, c, url) => {
    for (const lang of ["uz", "ru", "en"]) for (const [size, width] of [["phone", 360], ["wide", 1280]]) views.push([name, c, url, lang, size, width]);
    const todo = views.splice(0);
    await Promise.all(todo.map(async ([name, c, url, lang, size, width]) => {
      const p = await open(c, width);
      await p.goto(`${B}/${lang}${url}`, { waitUntil: "networkidle" });
      const over = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const holes = (await p.innerText("main")).match(/\{\w+\}|undefined|NaN/);
      ok(over <= 0 && !holes && !p.errors.length, `${name} fits and has no gaps (${lang}, ${size})${over > 0 ? ` over by ${over}` : ""}${holes ?? ""}${p.errors[0] ?? ""}`);
      if (process.env.SHOTS) await p.screenshot({ path: path.join(process.env.SHOTS, `${name}-${lang}-${size}.png`), fullPage: true });
      await p.context().close();
    }));
  };
  const own = `/dashboard/brand/${s.brand}/setup`;
  await look("dashboard-offer", s.c, "/dashboard");
  await look("owner-ask", s.c, own);
  await look("editor-offer", s.c, `/dashboard/brand/${s.brand}/site`);
  await ask(s, { note: "Yashil va qora choy, shirinliklar.\nHar kuni 9:00 dan 22:00 gacha, Chilonzor 5.", contact: "+998 90 123 45 67", free: 1 }, [await photo(60), await photo(180), PDF]);
  await look("owner-asked", s.c, own);
  await step(s, "price");
  await look("owner-unpaid", s.c, own);
  await step(s, "free");
  await look("owner-todo", s.c, own);
  await step(s, "start");
  await step(s, "message", { text: "Salom! Qaysi rasm birinchi tursin?" });
  await act(s, "message", { text: "Yashil choynakli rasm, rahmat!" });
  const s2 = await shop("Navro‘z Gullari"); await ask(s2, { free: 1 });
  const s3 = await shop("Temir Usta"); await pay(s3, await orderOf(await ask(s3)));
  await look("owner-working", s.c, own);
  await look("admin-list", admin, "/admin/setups");
  await look("admin-editor", admin, `/dashboard/brand/${s.brand}/site?tab=plan`);
  await look("admin-profile", admin, `/dashboard/brand/${s.brand}`);
  await look("owner-locked", s.c, `/dashboard/brand/${s.brand}`);
  await step(s, "ready");
  await look("owner-ready", s.c, own);
  await look("dashboard-ready", s.c, "/dashboard");
  await look("business", stranger.c, "/business");

  // The price form in the browser
  await ap.goto(`${B}/en/admin/setups`);
  await ap.fill("#sr-price", "29");
  await ap.click("form:has(#sr-price) button");
  await until(async () => (await ap.innerText("main")) && db.prepare("SELECT value FROM ops_state WHERE key = 'setup_rules'").get().value.includes("2900"));
  await ap.reload();
  ok((await ap.inputValue("#sr-price")) === "29" && (await ap.isChecked('input[name="free"]')), "browser: the admin changes the price and free asking stays on");
  await run({ action: "rules", price: 19, days: 3, free: 1 });
} finally {
  await browser.close();
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
