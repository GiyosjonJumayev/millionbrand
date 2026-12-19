// Protocol tests for the Payme and Click callbacks, refunds and receipts.
// Start the app with: PAYMENT_PROVIDERS=demo,payme,click PAYME_MERCHANT_ID=test PAYME_KEY=testkey
//   CLICK_SERVICE_ID=1 CLICK_MERCHANT_ID=1 CLICK_SECRET_KEY=clicksecret UZS_PER_USD=12700 npm start
// then: npm run test:payments
import crypto from "node:crypto";
import { wallLive } from "./wall-helper.mjs";
import { request } from "playwright";

// Each test visitor gets its own network address, so rate limits apply per visitor and runs can repeat.
const fakeIp = () => ({ "x-forwarded-for": `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}` });
const B = process.env.BASE_URL ?? "http://localhost:3000";
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };

const user = await request.newContext({ baseURL: B, extraHTTPHeaders: fakeIp() });
await user.post("/api/auth/login", { data: { email: "demo@millionbrands.test", password: "demo1234" } });
const brandId = (await wallLive(user)).find((x) => x.slug === "silk-road-coffee").brandId;
async function newOrder(w = 2, h = 2) {
  const spot = await (await user.get(`/api/wall/suggest?w=${w}&h=${h}`)).json();
  const r = await user.post("/api/orders", { data: { brandId, ...spot, lang: "ru" } });
  return { id: (await r.json()).orderId, tiyin: w * h * 12700 * 100 };
}
const payme = (method, params, key = "testkey") =>
  user.post("/api/payments/payme", {
    headers: { Authorization: "Basic " + Buffer.from(`Paycom:${key}`).toString("base64") },
    data: { jsonrpc: "2.0", id: 1, method, params },
  }).then((r) => r.json());
const orderStatus = async (id) => (await (await user.get(`/ru/checkout/${id}`)).text()).match(/Оплата получена|отменён|возвращ/)?.[0] ?? "pending";

try {
  // Payme
  const o = await newOrder();
  ok((await payme("CheckPerformTransaction", { amount: o.tiyin, account: { order_id: o.id } }, "wrong")).error?.code === -32504, "Payme: wrong key is refused (-32504)");
  ok((await payme("CheckPerformTransaction", { amount: o.tiyin + 100, account: { order_id: o.id } })).error?.code === -31001, "Payme: wrong amount is refused (-31001)");
  ok((await payme("CheckPerformTransaction", { amount: o.tiyin, account: { order_id: 999999 } })).error?.code === -31050, "Payme: unknown order is refused (-31050)");
  ok((await payme("CheckPerformTransaction", { amount: o.tiyin, account: { order_id: o.id } })).result?.allow === true, "Payme: valid order can be paid");
  const pid = crypto.randomBytes(12).toString("hex");
  const c1 = await payme("CreateTransaction", { id: pid, time: Date.now(), amount: o.tiyin, account: { order_id: o.id } });
  ok(c1.result?.state === 1, "Payme: transaction created");
  const c2 = await payme("CreateTransaction", { id: pid, time: Date.now(), amount: o.tiyin, account: { order_id: o.id } });
  ok(c2.result?.transaction === c1.result.transaction, "Payme: repeating CreateTransaction returns the same transaction");
  ok((await payme("CreateTransaction", { id: crypto.randomBytes(12).toString("hex"), time: Date.now(), amount: o.tiyin, account: { order_id: o.id } })).error?.code === -31050, "Payme: a second transaction for the same order is refused");
  const p1 = await payme("PerformTransaction", { id: pid });
  ok(p1.result?.state === 2, "Payme: transaction performed");
  ok((await orderStatus(o.id)) === "Оплата получена", "Payme: order is paid and waiting for review");
  ok((await payme("PerformTransaction", { id: pid })).result?.perform_time === p1.result.perform_time, "Payme: repeating PerformTransaction is harmless");
  const cx = await payme("CancelTransaction", { id: pid, reason: 5 });
  ok(cx.result?.state === -2, "Payme: cancel after payment refunds (-2)");
  ok((await orderStatus(o.id)) === "возвращ", "Payme: order shows as refunded");
  const ct = await payme("CheckTransaction", { id: pid });
  ok(ct.result?.state === -2 && ct.result?.reason === 5, "Payme: CheckTransaction reports state and reason");
  const st = await payme("GetStatement", { from: Date.now() - 60_000, to: Date.now() + 60_000 });
  ok(st.result?.transactions?.some((t) => t.id === pid), "Payme: GetStatement lists the transaction");
  ok((await payme("PerformTransaction", { id: "nope" })).error?.code === -31003, "Payme: unknown transaction (-31003)");

  // Checkout link
  const o2 = await newOrder(1, 1);
  const start = await (await user.post("/api/payments/start", { data: { orderId: o2.id, provider: "payme", lang: "uz" } })).json();
  const decoded = Buffer.from(start.url.split("/").pop(), "base64").toString();
  ok(decoded.includes(`ac.order_id=${o2.id}`) && decoded.includes(`a=${o2.tiyin}`) && decoded.startsWith("m=test"), "Payme: checkout link carries merchant, order and amount in tiyin");
  const clickStart = await (await user.post("/api/payments/start", { data: { orderId: o2.id, provider: "click", lang: "uz" } })).json();
  ok(clickStart.url.startsWith("https://my.click.uz/services/pay?") && clickStart.url.includes(`transaction_param=${o2.id}`), "Click: checkout link carries the order");

  // Click
  const sign = (f, action, prep = "") => crypto.createHash("md5").update(f.click_trans_id + "1" + "clicksecret" + f.merchant_trans_id + prep + f.amount + action + f.sign_time).digest("hex");
  const click = (f) => user.post("/api/payments/click", { headers: { "Content-Type": "application/x-www-form-urlencoded" }, data: new URLSearchParams(f).toString() }).then((r) => r.json());
  const base = { click_trans_id: String(Date.now()), service_id: "1", click_paydoc_id: "77", merchant_trans_id: String(o2.id), amount: String(o2.tiyin / 100), error: "0", error_note: "", sign_time: "2026-12-18 10:00:00" };
  ok((await click({ ...base, action: "0", sign_string: "bad" })).error === -1, "Click: bad signature is refused (-1)");
  ok((await click({ ...base, amount: "1", action: "0", sign_string: sign({ ...base, amount: "1" }, "0") })).error === -2, "Click: wrong amount is refused (-2)");
  const prep = await click({ ...base, action: "0", sign_string: sign(base, "0") });
  ok(prep.error === 0 && prep.merchant_prepare_id > 0, "Click: prepare succeeds");
  const done = await click({ ...base, action: "1", merchant_prepare_id: String(prep.merchant_prepare_id), sign_string: sign(base, "1", String(prep.merchant_prepare_id)) });
  ok(done.error === 0 && done.merchant_confirm_id === prep.merchant_prepare_id, "Click: complete succeeds");
  ok((await orderStatus(o2.id)) === "Оплата получена", "Click: order is paid");
  ok((await click({ ...base, action: "1", merchant_prepare_id: String(prep.merchant_prepare_id), sign_string: sign(base, "1", String(prep.merchant_prepare_id)) })).error === -4, "Click: repeated complete says already paid (-4)");

  const o3 = await newOrder(1, 1);
  const b3 = { ...base, click_trans_id: String(Date.now() + 1), merchant_trans_id: String(o3.id) };
  const p3 = await click({ ...b3, action: "0", sign_string: sign(b3, "0") });
  const f3 = { ...b3, error: "-5017", action: "1", merchant_prepare_id: String(p3.merchant_prepare_id) };
  ok((await click({ ...f3, sign_string: sign(b3, "1", String(p3.merchant_prepare_id)) })).error === -9, "Click: a failed payment cancels the order (-9)");
  ok((await orderStatus(o3.id)) === "отменён", "Click: the spot is released");

  // Admin: reconciliation, refund, receipt
  const admin = await request.newContext({ baseURL: B, extraHTTPHeaders: fakeIp() });
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  const csv = await (await admin.get("/api/admin/payments")).text();
  ok(csv.includes(pid) && csv.includes(base.click_trans_id), "Reconciliation lists Payme and Click transactions");
  const r = await (await admin.post(`/api/admin/orders/${o2.id}/refund`, { data: {} })).json();
  ok(r.ok && r.manual.includes("click"), "Admin refund of a Click order asks to return money in the Click cabinet");
  ok((await (await admin.get("/api/admin/payments")).text()).includes("refundAtProvider"), "Reconciliation flags a refund still paid at the provider");
  const receipt = await user.get(`/en/receipt/${o.id}`);
  ok(receipt.status() === 200 && (await receipt.text()).includes("Payme"), "Receipt page shows the payment");
  const stranger = await request.newContext({ baseURL: B, extraHTTPHeaders: fakeIp() });
  await stranger.post("/api/auth/register", { data: { name: "Stranger", email: `s${Date.now()}@example.com`, password: "blue tea at noon 7" } });
  ok((await stranger.get(`/en/receipt/${o.id}`)).status() === 404, "Receipts are private");
} catch (e) {
  console.error(e); failed++;
}
process.exit(failed ? 1 : 0);
