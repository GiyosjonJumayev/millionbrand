// Bank transfer for companies: settings, the invoice and contract, holds, limits, marking paid, late money, refunds, reminders,
// and who may see what.
// Run against a fresh server: npm run test:bank   (SHOTS=dir also saves screenshots)
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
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
const mail = (to, like) => until(() => db.prepare("SELECT 1 FROM mail_outbox WHERE to_email = ? AND (subject || ' ' || body) LIKE ?").get(to, `%${like}%`));
const day = (n = 0) => new Date(Date.now() + 5 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const dot = (d) => d.split("-").reverse().join(".");
const order = (id) => db.prepare("SELECT o.*, p.status place, p.expires_at hold FROM orders o JOIN placements p ON p.id = o.placement_id WHERE o.id = ?").get(id);
const inv = (id) => db.prepare("SELECT * FROM bank_invoices WHERE order_id = ?").get(id);

const shop = async (name, country = "Uzbekistan") => {
  const c = await ctx(), email = `bank-${uniq()}@example.com`;
  await c.post("/api/auth/register", { data: { name: `${name} Owner`, email, password: PW }, headers: { cookie: "mb_lang=en" } });
  const brand = (await (await c.post("/api/brands", { multipart: { data: JSON.stringify({ name: `${name} ${uniq()}`, category: "food-drink", city: "Tashkent", country, phone: "+998 71 200 00 11", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } })).json()).id;
  return { c, email, brand, id: db.prepare("SELECT id FROM users WHERE email = ?").get(email).id };
};
/** Free blocks for this test. Looks for a free place first: orders are limited per hour, so a big spot can't be found by trying. */
const hold = async (s, w = 10, h = 10) => {
  const taken = db.prepare("SELECT 1 FROM placements WHERE status IN ('reserved','in_review','live') AND x < ? AND x + w > ? AND y < ? AND y + h > ? LIMIT 1");
  for (let i = 0; i < 20000; i++) {
    const x = Math.floor(Math.random() * (390 - w)), y = Math.floor(Math.random() * (1000 - h));
    if (taken.get(x + w, x, y + h, y)) continue;
    const r = await s.c.post("/api/orders", { data: { brandId: s.brand, x, y, w, h, lang: "en" } });
    if (r.ok()) return (await r.json()).orderId;
    if (r.status() !== 409) throw new Error(await r.text());
  }
  throw new Error("no space");
};
const COMPANY = { name: "\"Registon Savdo\" MChJ", inn: "301 234 567", address: "Samarqand sh., Registon ko‘chasi 5", director: "Karimova Nodira Aliyevna", phone: "+998 90 123 45 67", bank: "", account: "", mfo: "" };
const US = { name: "\"Million Brands\" MChJ", inn: "309876543", address: "Toshkent sh., Amir Temur ko‘chasi 1", director: "Jumayev G.", bank: "Sinov Bank ATB", account: "2020 8000 1234 5678 9001", mfo: "00999", city: "Toshkent", phone: "+998 71 200 00 00", email: "hisob@example.com", vat: "12", days: "7", min: "50", on: "on" };
const ask = (s, id, extra = {}) => s.c.post(`/api/orders/${id}/invoice`, { data: { ...COMPANY, ...extra } });

const browser = await chromium.launch();
try {
  const admin = await ctx();
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  const set = (data = {}, c = admin) => c.post("/api/admin/transfers", { data: { ...US, ...data } });
  const act = (id, action, extra = {}, c = admin) => c.post(`/api/admin/transfers/${id}`, { data: { action, ...extra } });
  const refund = (id, data = {}) => admin.post(`/api/admin/orders/${id}/refund`, { data });
  /** What the page shows: its scripts carry the whole dictionary, which would match any wording. */
  const text = async (c, url) => (await (await c.get(url)).text()).replace(/<script[\s\S]*?<\/script>/g, "").replace(/<!-- -->/g, "").replace(/&#x27;/g, "'").replace(/&quot;/g, '"');
  const approve = (id) => admin.post("/api/admin/moderate", { data: { placementId: order(id).placement_id, decision: "approved" } });

  // Off until an admin fills in the details
  const a = await shop("Registon");
  const a1 = await hold(a);
  ok(!(await text(a.c, `/en/checkout/${a1}`)).includes("bank-option") && (await ask(a, a1)).status() === 404, "bank transfer is off until the admin sets it up");
  ok((await text(admin, "/en/admin/transfers")).includes('data-testid="bank-off"') && (await text(admin, "/en/admin/launch")).includes('data-check="bank" data-status="warn"'), "the admin pages say it is off");
  for (const [f, why] of [[{ account: "2020" }, "a short account"], [{ inn: "12" }, "a wrong tax number"], [{ mfo: "1" }, "a wrong MFO"], [{ bank: "" }, "no bank"], [{ director: "" }, "no director"], [{ city: "" }, "no city"], [{ days: "0" }, "no days to pay"], [{ min: "0" }, "no smallest order"], [{ vat: "90" }, "odd VAT"]])
    ok((await set(f)).status() === 400, `it can't be switched on with ${why}`);
  ok((await set({}, a.c)).status() === 403 && (await a.c.get("/en/admin/transfers")).status() === 404, "owners can't touch the bank details");
  ok((await set()).ok() && (await text(admin, "/en/admin/launch")).includes('data-check="bank" data-status="ok"'), "with full details it goes on");

  // Asking for an invoice
  ok((await text(a.c, `/en/checkout/${a1}`)).includes('data-testid="bank-option"'), "checkout offers it");
  for (const [f, why] of [[{ inn: "1234" }, "a wrong tax number"], [{ name: "" }, "no name"], [{ account: "123", bank: "X Bank", mfo: "00999" }, "a wrong account"]])
    ok((await ask(a, a1, f)).status() === 400 && !inv(a1), `an invoice with ${why} is refused`);
  const other = await shop("Other");
  ok((await ask(other, a1)).status() === 404 && (await ask({ c: await ctx() }, a1)).status() === 401, "nobody else can ask for it");
  const short = order(a1).hold;
  ok((await ask(a, a1)).ok(), "a company gets its invoice");
  const i1 = inv(a1), held = Date.parse(order(a1).hold);
  ok(i1.due_on === day(7) && i1.amount_uzs === order(a1).amount_uzs && JSON.parse(i1.buyer).inn === "301234567", "it has the order's amount, 7 days to pay and the clean tax number");
  ok(order(a1).hold > short && held > Date.parse(`${day(9)}T23:00:00+05:00`) && held < Date.parse(`${day(10)}T01:00:00+05:00`), "the spot is kept until the due day and two days for the bank");
  ok(await mail(a.email, `MB-${a1}`) && await mail("admin@millionbrands.test", "Registon Savdo"), "the buyer and the admins hear about it");

  // The documents
  const docs = Object.fromEntries(await Promise.all(["en", "ru", "uz"].map(async (l) => [l, await text(a.c, `/${l}/invoice/${a1}`)])));
  const vat = Math.round((i1.amount_uzs * 1200) / 112) / 100;
  ok(docs.en.includes("Registon Savdo") && docs.en.includes("20208000123456789001") && docs.en.includes(dot(day(7))) && docs.en.includes(`including VAT 12%: ${vat.toLocaleString("en-US")}`), "the invoice names both sides, our account, the date and the VAT");
  ok(i1.amount_uzs === 1270000 && docs.en.includes("one million two hundred seventy thousand") && docs.ru.includes("один миллион двести семьдесят тысяч") && docs.uz.includes("bir million ikki yuz yetmish ming"), "the amount is written in words in all three languages");
  ok(["en", "ru", "uz"].every((l) => !/\{\w+\}/.test(docs[l])), "no blanks are left in the contract");
  ok((await other.c.get(`/en/invoice/${a1}`)).status() === 404 && (await admin.get(`/en/invoice/${a1}`)).ok(), "only the buyer's side and admins can open it");
  ok((await a.c.get("/en/invoice/sample")).status() === 404 && (await text(admin, "/en/invoice/sample")).includes("Million Brands"), "admins can look at a sample");

  // The invoice fixes the order
  ok((await ask(a, a1, { name: "\"Registon Plus\" MChJ" })).ok() && JSON.parse(inv(a1).buyer).name.includes("Plus") && inv(a1).due_on === day(7), "details can be corrected, the due day stays");
  await admin.post("/api/admin/promos", { data: { code: "BANK10", percent: 10 } });
  db.prepare("INSERT OR IGNORE INTO promo_codes (code, percent) VALUES ('BANK10', 10)").run();
  ok((await a.c.post(`/api/orders/${a1}/promo`, { data: { code: "BANK10" } })).status() === 409 && (await a.c.post(`/api/orders/${a1}/boost`, { data: { on: true } })).status() === 409, "the amount can't change under the invoice");
  const payme = async (method, params) => (await (await ctx()).post("/api/payments/payme", { data: { id: 1, method, params }, headers: { authorization: "Basic " + Buffer.from(`Paycom:${process.env.PAYME_KEY ?? "testkey"}`).toString("base64") } })).json();
  const check = (id) => payme("CheckPerformTransaction", { amount: order(id).amount_uzs * 100, account: { order_id: String(id) } });
  ok((await a.c.post("/api/payments/start", { data: { orderId: a1, provider: "payme", lang: "en" } })).status() === 409 && !!(await check(a1)).error, "Payme can't take money for it meanwhile");
  const dash = await text(a.c, "/en/dashboard");
  ok(dash.includes("Waiting for transfer") && dash.includes(`/en/invoice/${a1}`), "the dashboard says we wait for the transfer");
  ok((await text(admin, "/en/admin")).includes('data-testid="transfers-waiting"'), "admins see a number on the tab");

  // Changing one's mind
  ok((await a.c.delete(`/api/orders/${a1}/invoice`)).ok() && Date.parse(order(a1).hold) < Date.now() + 16 * 60_000 && inv(a1).withdrawn_at, "the buyer can go back to other ways, with a short hold");
  ok(!!(await check(a1)).result?.allow, "Payme works again");
  ok((await text(a.c, `/en/invoice/${a1}`)).includes("No longer valid"), "the old invoice says it isn't valid");
  ok((await ask(a, a1)).ok() && !inv(a1).withdrawn_at, "and can ask for the invoice again");

  // Limits
  const a2 = await hold(a), a3 = await hold(a);
  ok((await ask(a, a2)).ok() && (await ask(a, a3)).status() === 409, "two unpaid invoices at most");
  const small = await hold(a, 2, 2);
  ok((await ask(a, small)).status() === 404 && (await text(a.c, `/en/checkout/${small}`)).includes('data-testid="bank-note"'), "small orders are told where it starts");
  const kz = await shop("Almaty Tea", "Kazakhstan");
  ok((await ask(kz, await hold(kz))).status() === 404, "it is for businesses in Uzbekistan");
  const st = await shop("Started"), s1 = await hold(st);
  await payme("CreateTransaction", { id: uniq(), time: Date.now(), amount: order(s1).amount_uzs * 100, account: { order_id: String(s1) } });
  ok((await ask(st, s1)).status() === 409, "no invoice once Payme has started");
  const both = await shop("Double"), d1 = await hold(both);
  ok((await Promise.all([ask(both, d1), ask(both, d1)])).every((r) => r.ok()) && db.prepare("SELECT COUNT(*) n FROM mail_outbox WHERE to_email = ? AND subject LIKE ?").get(both.email, `%MB-${d1}%`).n === 1, "a double press makes one invoice and one email");
  const big = await shop("Big"), many = [];
  for (let k = 0; k < 2; k++) { many.push(await hold(big, 200, 200)); ok((await ask(big, many[k])).ok(), `a company can hold a big spot (${k + 1})`); }
  const big2 = await shop("Big Two"), b2 = await hold(big2, 150, 150);
  ok((await ask(big2, b2)).status() === 409, "all invoices together can hold only a tenth of the wall");
  for (const id of many) ok((await act(id, "cancel")).ok() && order(id).status === "cancelled" && !db.prepare("SELECT 1 FROM ad_units WHERE placement_id = ?").get(order(id).placement_id), "an admin can cancel an invoice, which frees the spot");
  ok(await mail(big.email, "was cancelled"), "the buyer hears it was cancelled");

  // The money arrives
  ok((await act(a1, "paid", { paidOn: day() }, a.c)).status() === 403, "buyers can't mark it paid");
  ok((await act(a1, "paid", { paidOn: day(1) })).status() === 400 && (await act(a1, "paid", {})).status() === 400 && (await act(a1, "paid", { paidOn: day(-3) })).status() === 400, "the day must make sense");
  const twice = await Promise.all([act(a1, "paid", { paidOn: day(), docNo: "118" }), act(a1, "paid", { paidOn: day(), docNo: "118" })]);
  ok(twice.map((r) => r.status()).sort().join() === "200,409" && order(a1).status === "paid" && order(a1).place === "in_review", "the admin marks it paid once, and the logo goes to review");
  ok(await mail(a.email, "Payment received") || await mail(a.email, `#${a1}`), "the buyer gets the usual confirmation");
  const receipt = await text(a.c, `/en/receipt/${a1}`);
  ok(receipt.includes("Bank transfer") && receipt.includes("Registon Savdo") && receipt.includes("118"), "the receipt names the company and the payment order");
  ok((await approve(a1)).ok() && order(a1).place === "live", "the spot goes live");
  ok((await text(admin, "/en/admin/payments")).includes(`MB-${a1} / 118`) && (await text(admin, "/api/admin/payments")).split("\n").some((l) => l.includes(`MB-${a1}`) && l.endsWith('""')), "it is in the payments list without a problem");

  // Refund
  const back = await (await refund(a1)).json();
  ok(back.manual?.includes("bank") && order(a1).status === "refunded" && (await text(admin, "/en/admin/payments")).includes("send the money back from your bank account"), "a refund waits for the admin to send the money back");
  ok((await refund(a1, { returned: true })).ok() && inv(a1).returned_at && !(await text(admin, "/en/admin/payments")).includes("send the money back from your bank account") && (await refund(a1, { returned: true })).status() === 404, "and is ticked off once");

  // Not paid in time
  const lapse = (id) => db.prepare("UPDATE placements SET expires_at = ? WHERE id = ?").run(new Date(Date.now() - 1000).toISOString(), order(id).placement_id);
  lapse(a2);
  ok((await text(a.c, `/en/checkout/${a2}`)).includes("paid in time") && order(a2).status === "expired", "an unpaid invoice lapses and the page explains it");
  ok((await act(a2, "extend")).ok() && order(a2).status === "pending" && inv(a2).due_on === day(14), "an admin can bring it back with more time");
  lapse(a2);
  await text(a.c, `/en/checkout/${a2}`);
  ok((await act(a2, "paid", { paidOn: day() })).ok() && order(a2).place === "in_review", "late money still counts when the spot is free");
  lapse(d1);
  await text(both.c, `/en/checkout/${d1}`);
  const spot = db.prepare("SELECT x, y, w, h FROM placements WHERE id = ?").get(order(d1).placement_id);
  ok((await other.c.post("/api/orders", { data: { brandId: other.brand, ...spot, lang: "en" } })).ok(), "someone else takes the lapsed spot");
  ok((await act(d1, "extend")).status() === 409, "then it can't be brought back");
  ok((await (await act(d1, "paid", { paidOn: day() })).json()).needsRefund && (await text(admin, "/en/admin/transfers")).includes('data-testid="refunds-due"'), "money for a lost spot goes to the refund list");

  // Upgrades: page plans can be paid this way, dated adverts can't
  const up = await shop("Upgrades"), u0 = await hold(up);
  await up.c.post("/api/payments/demo/confirm", { data: { orderId: u0 } }); await approve(u0);
  const buy = async (data) => Number((await (await up.c.post(`/api/brands/${up.brand}/upgrades`, { data: { lang: "en", ...data } })).json()).checkoutUrl.split("/").pop());
  const pro = await buy({ kind: "pro", period: "year", weeks: 1 });
  ok((await ask(up, pro)).ok() && Date.parse(order(pro).expires_at) > Date.now() + 7 * 864e5, "a page plan can wait for a transfer");
  ok((await text(up.c, `/en/invoice/${pro}`)).includes("Page Pro, 1 year") && (await act(pro, "paid", { paidOn: day() })).ok() && !!db.prepare("SELECT pro_until FROM brands WHERE id = ?").get(up.brand).pro_until, "and starts when the money arrives");
  // Money for an invoice that was cancelled buys nothing, so sending it back must not shorten what another order paid for.
  const planEnd = () => db.prepare("SELECT pro_until FROM brands WHERE id = ?").get(up.brand).pro_until;
  const paidUntil = planEnd(), late = await buy({ kind: "pro", period: "year", weeks: 1 });
  ok((await ask(up, late)).ok() && (await act(late, "cancel")).ok() && (await (await act(late, "paid", { paidOn: day() })).json()).needsRefund && planEnd() === paidUntil, "money for a cancelled page plan gives no time");
  ok((await refund(late)).ok() && order(late).status === "refunded" && planEnd() === paidUntil, "and refunding it takes none away");
  ok((await refund(pro)).ok() && Date.parse(planEnd()) < Date.now() + 864e5, "refunding the plan that did start ends it");
  const sponsor = await buy({ kind: "sponsor", weeks: 1 });
  ok((await ask(up, sponsor)).status() === 404 && (await text(up.c, `/en/checkout/${sponsor}`)).includes('data-testid="bank-note"'), "adverts with dates can't, and checkout says so");

  // Reminder, once
  const r = await shop("Reminder"), r1 = await hold(r);
  await ask(r, r1);
  db.prepare("UPDATE bank_invoices SET due_on = ? WHERE order_id = ?").run(day(1), r1);
  const cron = async () => (await (await admin.post("/api/cron/daily", { headers: { authorization: `Bearer ${process.env.CRON_SECRET ?? "cronsecret"}` } })).json()).invoiceReminders;
  ok(await cron() === 1 && await cron() === 0 && await mail(r.email, "please pay by"), "one reminder before the due day");

  // Personal data
  const exported = await (await r.c.get("/api/me/export")).json();
  ok(exported.bank_invoices?.[0]?.order_id === r1, "invoices are in the data export");
  ok((await r.c.post("/api/me/delete", { data: { password: PW } })).ok() && !inv(r1) && order(r1).status === "cancelled", "closing the account drops an unpaid invoice and frees the spot");

  // In the browser: from checkout to paid
  const open = async (c, width = 1280) => {
    const x = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: process.env.SHOTS ? 2 : 1, extraHTTPHeaders: { "x-forwarded-for": ip() } });
    await x.addCookies((await c.storageState()).cookies);
    const p = await x.newPage(); p.errors = [];
    p.on("pageerror", (e) => p.errors.push(e.message));
    return p;
  };
  const w = await shop("Navro‘z Choy"), w1 = await hold(w, 20, 20);
  const p = await open(w.c), q = await open(admin);
  const look = async (name, c, url, prep) => {
    await Promise.all(["uz", "ru", "en"].flatMap((lang) => [["phone", 360], ["wide", 1280]].map(async ([size, width]) => {
      const v = await open(c, width);
      await v.goto(`${B}/${lang}${url}`, { waitUntil: "networkidle" });
      if (prep) await prep(v);
      const over = await v.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      const holes = (await v.innerText("main")).match(/\{\w+\}|undefined|NaN/);
      ok(over <= 0 && !holes && !v.errors.length, `${name} fits and has no gaps (${lang}, ${size})${over > 0 ? ` over by ${over}` : ""}${holes ?? ""}${v.errors[0] ?? ""}`);
      if (process.env.SHOTS) await v.screenshot({ path: path.join(process.env.SHOTS, `${name}-${lang}-${size}.png`), fullPage: true });
      await v.context().close();
    })));
  };
  await look("checkout-form", w.c, `/checkout/${w1}`, (v) => v.click('[data-testid="bank-option"] summary'));
  await look("cancelled", big.c, `/checkout/${many[0]}`);
  await p.goto(`${B}/en/checkout/${w1}`);
  await p.click('[data-testid="bank-option"] summary');
  for (const [k, v] of Object.entries({ name: "\"Navro‘z Choy\" MChJ", inn: "302345678", address: "Toshkent sh., Chilonzor 5", director: "Aliyev Bobur Karimovich" })) await p.fill(`#co-${k}`, v);
  await p.click('[data-testid="bank-option"] form button');
  await p.waitForURL(`**/en/invoice/${w1}`);
  ok((await p.innerText('[data-testid="invoice-state"]')) === "Waiting for payment", "browser: the company gets its documents");
  if (process.env.SHOTS) for (const l of ["uz", "ru", "en"]) { const v = await open(w.c); await v.goto(`${B}/${l}/invoice/${w1}`, { waitUntil: "networkidle" }); await v.pdf({ path: path.join(process.env.SHOTS, `invoice-${l}.pdf`), format: "A4", margin: { top: "15mm", bottom: "15mm", left: "15mm", right: "15mm" } }); await v.context().close(); }
  await look("documents", w.c, `/invoice/${w1}`);
  await look("checkout-waiting", w.c, `/checkout/${w1}`);
  await look("admin", admin, "/admin/transfers");
  await look("dashboard", w.c, "/dashboard");
  await p.goto(`${B}/en/checkout/${w1}`);
  await p.click('[data-testid="invoice-edit"]');
  await p.fill("#co-phone", "+998 90 000 00 01");
  await p.click("form:has(#co-phone) button");
  ok(await until(() => JSON.parse(inv(w1).buyer).phone === "+998 90 000 00 01"), "browser: the company corrects a detail");
  await q.goto(`${B}/en/admin/transfers`);
  await q.click(`[data-invoice="${w1}"] [data-testid="transfer-paid"]`);
  await q.fill(`#tr-doc-${w1}`, "207");
  await q.click(`[data-invoice="${w1}"] [data-testid="transfer-confirm"]`);
  ok(await until(() => order(w1).status === "paid") && inv(w1).doc_no === "207", "browser: the admin marks the money as arrived");
  await q.waitForSelector(`[data-testid="transfers-closed"] [data-invoice="${w1}"]`);
  await q.uncheck('input[name="on"]');
  await q.click("form:has(#bs-name) button");
  ok(await until(() => !JSON.parse(db.prepare("SELECT value FROM ops_state WHERE key = 'bank'").get().value).on), "browser: the admin switches it off");
  ok(!p.errors.length && !q.errors.length, `browser: no script errors ${[...p.errors, ...q.errors][0] ?? ""}`);
  ok(!(await text(a.c, `/en/checkout/${a3}`)).includes("bank-option"), "and checkout stops offering it");
} finally {
  await browser.close();
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
