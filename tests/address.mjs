// Own web addresses: selling only what the hosting holds, naming an address, the DNS records, the page on its own address and
// what must stay closed there, changing and giving up, and the end of the paid year.
// Start the app with ADDRESS_DNS=127.0.0.1:3997 ADDRESS_ORIGIN=http://127.0.0.1:3000 and CRON_SECRET, then: npm run test:address.
// Reads the app's database (DATA_DIR, default ./data), so run it on the same machine.
import crypto from "node:crypto";
import dgram from "node:dgram";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const PORT = Number(new URL(B).port || 80);
const LOGO = fs.readFileSync(fileURLToPath(new URL("./fixtures/logo.png", import.meta.url)));
const db = new Database(path.join(process.env.DATA_DIR ?? path.join(process.cwd(), "data"), "millionbrands.db"));
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };
const ip = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
const ctx = (lang = "en") => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": ip() },
  storageState: { cookies: [{ name: "mb_lang", value: lang, domain: new URL(B).hostname, path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }], origins: [] } });
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const mails = (to, text) => db.prepare("SELECT * FROM mail_outbox WHERE to_email = ? ORDER BY id").all(to).filter((m) => m.subject.includes(text) || m.body.includes(text));
const why = async (r) => (await r.json()).error ?? "";
const SHOTS = process.env.SHOTS;

// A small DNS server: answers CNAME (5) and TXT (16) from this list.
const zone = {};
const dnsServer = dgram.createSocket("udp4");
dnsServer.on("message", (q, from) => {
  let i = 12; const labels = [];
  while (q[i]) { labels.push(q.subarray(i + 1, i + 1 + q[i]).toString()); i += q[i] + 1; }
  const type = q.readUInt16BE(i + 1), question = q.subarray(12, i + 5);
  const found = zone[`${type === 5 ? "CNAME" : type === 16 ? "TXT" : "?"} ${labels.join(".").toLowerCase()}`];
  const name = (n) => Buffer.concat([...n.split(".").map((l) => Buffer.concat([Buffer.from([l.length]), Buffer.from(l)])), Buffer.from([0])]);
  const data = found && (type === 5 ? name(found) : Buffer.concat([Buffer.from([found.length]), Buffer.from(found)]));
  const head = Buffer.alloc(12); q.copy(head, 0, 0, 2); head.writeUInt16BE(found ? 0x8180 : 0x8183, 2); head.writeUInt16BE(1, 4); head.writeUInt16BE(found ? 1 : 0, 6);
  const answer = found ? Buffer.concat([Buffer.from([0xc0, 12, 0, type, 0, 1, 0, 0, 0, 1, data.length >> 8, data.length & 255]), data]) : Buffer.alloc(0);
  dnsServer.send(Buffer.concat([head, question, answer]), from.port, from.address);
});
await new Promise((r) => dnsServer.bind(3997, "127.0.0.1", r));

/** A request to this server as if it came to another host. */
const at = (host, url = "/", { method = "GET", headers = {}, body } = {}) => new Promise((done, fail) => {
  const r = http.request({ host: "127.0.0.1", port: PORT, path: url, method, headers: { host, "x-forwarded-for": ip(), ...headers } }, (res) => {
    let text = ""; res.setEncoding("utf8"); res.on("data", (c) => (text += c)); res.on("end", () => done({ status: res.statusCode, headers: res.headers, text }));
  });
  r.on("error", fail); r.end(body);
});

const browser = await chromium.launch({ args: ["--host-resolver-rules=MAP *.uz 127.0.0.1"] });
const errors = [];
const open = async (state, opts = {}) => {
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 900 }, extraHTTPHeaders: { "x-forwarded-for": ip() }, ...(state ? { storageState: await state.storageState() } : {}), ...opts })).newPage();
  p.on("pageerror", (e) => errors.push(`${p.url()}: ${e.message.slice(0, 200)}`));
  return p;
};
const shot = async (p, name) => { if (SHOTS) await p.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: true }); };
const phone = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 };
const placesBefore = db.prepare("SELECT value FROM ops_state WHERE key = 'address_places'").get()?.value ?? "0";
const admin = await ctx();
try {
  await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
  const places = (n) => admin.post("/api/admin/addresses", { data: { places: n } });
  const make = async (name) => {
    const c = await ctx(), mail = `own-${uniq()}@example.com`;
    await c.post("/api/auth/register", { data: { name: "Owner", email: mail, password: "blue tea at noon 7" } });
    db.prepare("UPDATE users SET lang = 'en' WHERE email = ?").run(mail);
    const id = (await (await c.post("/api/brands", { multipart: { data: JSON.stringify({ name, category: "food-drink", tagline: "Fresh bread every morning", description: "A family bakery in Tashkent. Tandir bread, samsa and cakes, baked from six in the morning.", phone: "+998 71 200 00 22", address: "Navoi 5", city: "Tashkent", country: "Uzbekistan", rights_confirmed: true, main_lang: "en" }), logo: { name: "logo.png", mimeType: "image/png", buffer: LOGO } } })).json()).id;
    const spot = await (await c.get("/api/wall/suggest?w=4&h=4")).json();
    const o = await (await c.post("/api/orders", { data: { brandId: id, ...spot, lang: "en" } })).json();
    await c.post("/api/payments/demo/confirm", { data: { orderId: o.orderId } });
    await admin.post("/api/admin/moderate", { data: { placementId: o.placementId, decision: "approved" } });
    return { c, id, mail, slug: db.prepare("SELECT slug FROM brands WHERE id = ?").get(id).slug, api: `/api/brands/${id}/address`, page: `/en/dashboard/brand/${id}/address` };
  };
  const key = uniq();
  const a = await make(`Non ${key}`), b = await make(`Choy ${key}`);
  const row = (x = a) => db.prepare("SELECT * FROM brand_addresses WHERE brand_id = ? AND status != 'removing'").get(x.id);
  const act = (id, data) => admin.post(`/api/admin/addresses/${id}`, { data });
  const buy = (x) => x.c.post(`/api/brands/${x.id}/upgrades`, { data: { kind: "address", lang: "en" } });

  // Selling
  await places(0);
  ok(!(await (await a.c.get(`/en/dashboard/brand/${a.id}`)).text()).includes(`/dashboard/brand/${a.id}/address`), "while no addresses are offered, owners see no tab");
  ok((await buy(a)).status() === 409, "and nothing can be bought");
  ok((await places(-1)).status() === 400 && (await a.c.post("/api/admin/addresses", { data: { places: 5 } })).status() === 403, "only an admin sets a sensible number of places");
  // One place more than is taken now
  const html = await (await admin.get("/en/admin/addresses")).text();
  const taken = Number(/Taken: (?:<!-- -->)?(\d+)/.exec(html)[1]);
  await places(taken + 1);
  ok((await a.c.put(a.api, { data: { host: `www.non-${key}.uz` } })).status() === 402, "the address can't be named before it is paid for");
  const order = await (await buy(a)).json();
  ok(order.amount === 1900, "a year costs $19");
  ok((await buy(b)).status() === 409, "the last place is held while its buyer pays");
  ok((await buy(a)).ok(), "the same owner can start again");
  await a.c.post("/api/payments/demo/confirm", { data: { orderId: order.orderId } });
  const until = () => db.prepare("SELECT address_until u FROM brands WHERE id = ?").get(a.id).u;
  const days = () => Math.round((Date.parse(until().replace(" ", "T") + "Z") - Date.now()) / 864e5);
  ok(days() === 365, "paying gives a year");
  ok((await (await a.c.get(`/en/checkout/${order.orderId}`)).text()).includes("Enter your address"), "the order leads on to the address");

  // Naming it
  const own = `www.non-${key}.uz`;
  for (const bad of ["", "nonsense", "http://127.0.0.1", "10.0.0.1", "localhost", "foo.railway.app", "instagram.com", "a b.uz", "shop.uz:8080", "x.internal", "[::1]"])
    ok((await a.c.put(a.api, { data: { host: bad } })).status() === 400, `"${bad}" is not accepted`);
  ok((await b.c.put(a.api, { data: { host: own } })).status() === 404, "nobody else can name it");
  const p = await open(a.c);
  await p.goto(B + a.page);
  await p.fill("#own-address", `https://Non-${key}.uz/`);
  await p.click('[data-testid="address-next"]');
  await p.waitForSelector('[data-testid="address-form"]');
  ok((await p.locator('[data-testid="address-form"]').innerText()).includes(own), "a bare address offers the www form first");
  await shot(p, "1-name-en");
  await p.click('[data-testid="address-next"]');
  await p.waitForSelector('[data-status="waiting"]');
  ok(row().host === own && row().status === "waiting", "the address waits for an admin");
  ok(mails("admin@millionbrands.test", own).length >= 1, "admins hear about it");
  ok((await (await admin.get("/en/admin/addresses")).text()).includes(own), "and see it in the list");
  ok(!(await at(own, "/")).text.includes(`Non ${key}`), "it doesn't show the page yet");

  // Someone else's or a famous name
  db.prepare("UPDATE brands SET address_until = datetime('now', '+100 days') WHERE id = ?").run(b.id);
  ok((await b.c.put(b.api, { data: { host: own } })).status() === 409, "one address belongs to one page");
  await b.c.put(b.api, { data: { host: "www.payme-bonus.uz" } });
  const ap = await open(admin);
  await ap.goto(`${B}/en/admin/addresses`);
  ok(await ap.locator('[data-host="www.payme-bonus.uz"] [data-testid="address-famous"]').isVisible(), "a famous name in the address is pointed out");
  await shot(ap, "2-admin-en");
  ok((await act(row(b).id, { action: "decline", note: "" })).status() === 400, "declining needs a reason");
  await act(row(b).id, { action: "decline", note: "Payme is another company" });
  ok(mails(b.mail, "Payme is another company").length === 1, "the owner reads the reason");
  ok((await (await b.c.get(b.page)).text()).includes("Payme is another company"), "also on the page, and can enter another");

  // Records
  ok((await act(row().id, { action: "records", cname: "", txt_name: "", txt_value: "" })).status() === 400, "the CNAME value is needed");
  ok((await act(row().id, { action: "records", cname: "abc.up.railway.app", txt_name: "x", txt_value: "" })).status() === 400, "half a TXT record isn't accepted");
  ok((await a.c.post(`/api/admin/addresses/${row().id}`, { data: { action: "records", cname: "abc.up.railway.app" } })).status() === 403, "owners can't set records themselves");
  await act(row().id, { action: "records", cname: "abc123.up.railway.app.", txt_name: "_railway-verify.www", txt_value: "railway-verify=k3y" });
  ok(row().status === "records" && row().txt_name === `_railway-verify.${own}` && row().cname === "abc123.up.railway.app", "the short TXT name is completed");
  ok(mails(a.mail, "abc123.up.railway.app").length === 1 && mails(a.mail, "abc123")[0].body.includes("Name: www"), "the owner gets the records by email");
  const check = async () => (await a.c.post(a.api)).json();
  // The page itself answers here at once, because the test calls the server directly: hold it back for the DNS part.
  db.prepare("UPDATE brand_addresses SET token = 'x' || token WHERE id = ?").run(row().id);
  const realToken = row().token;
  db.prepare("UPDATE brands SET status = 'hidden' WHERE id = ?").run(a.id);
  let seen = (await check()).seen;
  ok(seen.cname === "missing" && seen.txt === "missing", "records that aren't there yet are shown as missing");
  zone[`CNAME ${own}`] = "old-host.example.com"; zone[`TXT _railway-verify.${own}`] = "railway-verify=k3y";
  seen = (await check()).seen;
  ok(seen.cname === "other" && seen.txt === "ok", "a wrong value is told apart from a missing one");
  await p.goto(B + a.page);
  ok(await p.locator('[data-testid="record-CNAME"] [data-state="other"]').isVisible(), "the owner sees which record is wrong");
  await shot(p, "3-records-en");
  zone[`CNAME ${own}`] = "abc123.up.railway.app";
  ok(realToken === row().token, "the proof stays the same");
  db.prepare("UPDATE brands SET status = 'live' WHERE id = ?").run(a.id);
  const now = await check();
  ok(now.status === "live" && now.seen.cname === "ok", "with the right records the address goes live");
  ok(mails(a.mail, `${own} works`).length === 1, "and the owner is told once");
  await check();
  ok(mails(a.mail, `${own} works`).length === 1, "not again at the next look");

  // The page there
  const main = new URL(process.env.SITE_URL ?? "http://localhost:3000").origin;
  for (const [l, word] of [["en", "Page on Million Brands"], ["ru", "Страница на Million Brands"], ["uz", "Million Brands’dagi sahifa"]]) {
    const r = await at(own, `/${l}`);
    ok(r.status === 200 && r.text.includes(`Non ${key}`) && r.text.includes(word) && r.text.includes(`lang="${l}"`), `the page opens at /${l}`);
  }
  const home = await at(own, "/", { headers: { "accept-language": "ru" } });
  ok(home.status === 200 && home.text.includes('lang="ru"'), "the front address opens in the visitor's language");
  ok(home.text.includes(`<link rel="canonical" href="https://${own}/ru"`), "search engines are given this address");
  ok(!home.text.includes('href="/ru/brands"') && !home.text.includes("/ru/dashboard"), "without the site's menu");
  ok((await (await a.c.get(`/en/b/${a.slug}`)).text()).includes(`<link rel="canonical" href="https://${own}/en"`), "the page on the main site names it too");
  const map = await (await admin.get("/sitemap.xml")).text();
  ok(!map.includes(`/b/${a.slug}<`) && map.includes(`/b/${b.slug}<`), "the main sitemap leaves that page to its own address");
  ok((await at(own, "/sitemap.xml")).text.includes(`https://${own}/uz`) && (await at(own, "/robots.txt")).text.includes(`https://${own}/sitemap.xml`), "which has its own sitemap");
  ok(!/includesubdomains/i.test(home.headers["strict-transport-security"] ?? ""), "the owner's other subdomains aren't forced to HTTPS");
  // Without SITE_URL the main site is this very server, and Next.js then shortens the address to its path.
  const leads = (r, to) => r.status === 302 && [main + to, ...(process.env.SITE_URL ? [] : [to])].includes(r.headers.location);
  const moved = await at(own, "/uz/login?from=menu");
  ok(leads(moved, "/uz/login?from=menu"), "every other page leads to the main site");
  ok((await at(own, `/uz/b/${b.slug}`)).status === 302, "also another brand's page");
  ok((await at(own, `/site/en/${b.slug}`)).status === 302 && (await at("localhost", `/site/en/${a.slug}`)).status !== 200, "and the inner path opens nothing");

  // Closed there
  const cookie = (await a.c.storageState()).cookies.map((c) => `${c.name}=${c.value}`).join("; ");
  const json = { "content-type": "application/json", origin: `http://${own}` };
  ok((await at(own, "/api/auth/login", { method: "POST", headers: json, body: JSON.stringify({ email: a.mail, password: "blue tea at noon 7" }) })).status === 404, "nobody can sign in on an owner's address");
  ok((await at(own, "/api/me/export", { headers: { cookie } })).status === 404, "account data doesn't open there, even with a session");
  ok((await at(own, "/api/admin/addresses", { method: "POST", headers: json, body: "{}" })).status === 404, "nor do admin tools");
  const msg = await at(own, "/api/enquiries", { method: "POST", headers: json, body: JSON.stringify({ brandId: a.id, name: "Lola", email: "lola@example.com", message: "Do you deliver bread?" }) });
  ok(msg.status === 200 && !!db.prepare("SELECT 1 FROM enquiries WHERE brand_id = ? AND message LIKE '%deliver bread%'").get(a.id), "customers can write from it");
  ok((await at(own, "/api/enquiries", { method: "POST", headers: { ...json, origin: "https://evil.example" }, body: "{}" })).status === 403, "but not through another website");

  // The AI assistant of a Page Pro page works there too. An empty question is refused by the assistant itself, not by the address.
  const plan = db.prepare("SELECT pro_until, assistant FROM brands WHERE id = ?").get(a.id);
  db.prepare("UPDATE brands SET pro_until = datetime('now', '+1 day'), assistant = '{\"on\":true}' WHERE id = ?").run(a.id);
  ok((await at(own, "/en")).text.includes("assistant-open"), "the assistant is on the page there");
  const asked = await at(own, "/api/assistant", { method: "POST", headers: { ...json, cookie: "mb_lang=en" }, body: JSON.stringify({ brandId: a.id, text: "", lang: "en" }) });
  ok(asked.status === 400 && asked.text.includes("Please write a question."), "and takes questions");
  db.prepare("UPDATE brands SET pro_until = ?, assistant = ? WHERE id = ?").run(plan.pro_until, plan.assistant, a.id);

  // In a browser
  const v = await open(null, { locale: "en-US" });
  await v.goto(`http://${own}:${PORT}/`);
  ok(await v.locator('[data-testid="brand-page"]').isVisible(), "the page opens in a browser");
  ok(await v.evaluate(() => [...document.images].every((i) => i.complete && i.naturalWidth > 0)), "with its pictures");
  ok((await v.locator('[data-testid="type-link"]').getAttribute("href")).startsWith(main), "links to the site's own pages go to the main site");
  await shot(v, "4-own-page-en");
  await v.click('nav a[hreflang="ru"]');
  await v.waitForURL(/\/ru$/);
  ok((await v.locator("html").getAttribute("lang")) === "ru", "the language can be changed");
  const small = await open(null, { ...phone, locale: "uz-UZ" });
  await small.goto(`http://${own}:${PORT}/uz`);
  ok(await small.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), "nothing sticks out on a phone");
  await shot(small, "5-own-page-phone-uz");
  await p.goto(B + a.page);
  ok(await p.locator('[data-status="live"]').isVisible(), "the owner sees that it works");
  await shot(p, "6-live-en");

  // Down and back
  db.prepare("UPDATE brand_addresses SET token = 'changed', down_since = NULL WHERE id = ?").run(row().id);
  await check();
  ok(row().down_since === null && row().status === "live", "the proof is read fresh each time");
  db.prepare("UPDATE brand_addresses SET down_since = datetime('now', '-7 hours') WHERE id = ?").run(row().id);
  ok((await (await a.c.get(a.page)).text()).includes("open right now"), "when it stops opening the owner sees what to check");
  ok((await (await a.c.get(`/en/b/${a.slug}`)).text()).includes(`<link rel="canonical" href="${main}/en/b/${a.slug}"`), "and search engines get the main address meanwhile");
  await check();
  ok(row().down_since === null, "it recovers by itself");

  // Phones, other languages
  for (const [l, n] of [["uz", "7-records-phone-uz"], ["ru", "8-records-phone-ru"]]) {
    db.prepare("UPDATE brand_addresses SET status = 'records' WHERE id = ?").run(row().id);
    const m = await open(a.c, phone);
    await m.goto(`${B}/${l}/dashboard/brand/${a.id}/address`);
    ok(await m.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `the records fit on a phone (${l})`);
    await shot(m, n);
    await m.goto(`${B}/${l}/dashboard/brand/${b.id}/address`);
  }
  db.prepare("UPDATE brand_addresses SET status = 'live' WHERE id = ?").run(row().id);
  ok((await (await admin.get("/en/help")).text()).includes("own web address"), "Help explains it");

  // Changing it
  const second = `shop.non-${key}.uz`;
  ok((await a.c.put(a.api, { data: { host: second } })).ok() && row().host === second && row().status === "waiting", "the owner can use another address");
  const old = db.prepare("SELECT * FROM brand_addresses WHERE host = ?").get(own);
  ok(old.status === "removing", "the old one waits to be taken off the hosting");
  const gone = await at(own, "/ru");
  ok(leads(gone, `/ru/b/${a.slug}`), "and leads visitors to the main site until then");
  ok((await a.c.put(a.api, { data: { host: own } })).ok() && row().host === own && row().status === "records", "going back to it needs no new records");
  ok((await a.c.put(a.api, { data: { host: `third.non-${key}.uz` } })).status() === 429, "but not endlessly");
  await a.c.delete(a.api);
  ok(!row() && days() === 365, "disconnecting keeps the paid time");
  ok((await act(old.id, { action: "gone" })).ok() && !db.prepare("SELECT 1 FROM brand_addresses WHERE host = ?").get(own), "the admin confirms it is off the hosting");
  ok(!(await at(own, "/")).text.includes("Page on Million Brands"), "then the address is unknown here");

  // The end of the year
  db.prepare("INSERT INTO brand_addresses (brand_id, host, token, status, cname) VALUES (?,?,'t1','live','abc.up.railway.app')").run(a.id, own);
  const cron = () => fetch(`${B}/api/cron/daily`, { method: "POST", headers: { authorization: "Bearer cronsecret" } });
  const set = (d) => db.prepare("UPDATE brands SET address_until = datetime('now', ?) WHERE id = ?").run(d, a.id);
  set("+10 days"); await cron(); await cron();
  ok(mails(a.mail, "the paid year ends").length === 1, "one reminder before the year ends");
  set("-1 day");
  ok((await at(own, "/en")).status === 302, "after it, visitors go to the main site");
  await cron();
  ok(row()?.status === "live", "the address is kept for a month");
  const more = await (await buy(a)).json();
  await a.c.post("/api/payments/demo/confirm", { data: { orderId: more.orderId } });
  ok(days() === 365 && (await at(own, "/en")).status === 200, "renewing brings it straight back");
  await admin.post(`/api/admin/orders/${more.orderId}/refund`, { data: {} });
  ok(days() <= 0 && (await at(own, "/en")).status === 302, "a refund takes the year back");
  set("-31 days"); await cron();
  ok(!row() && db.prepare("SELECT status s FROM brand_addresses WHERE host = ?").get(own).s === "removing", "after a month it is given up");

  // Deleting the account
  db.prepare("DELETE FROM brand_addresses WHERE host = ?").run(own);
  set("+50 days");
  db.prepare("INSERT INTO brand_addresses (brand_id, host, token, status, cname) VALUES (?,?,'t2','live','abc.up.railway.app')").run(a.id, own);
  const del = await a.c.post("/api/me/delete", { data: { password: "blue tea at noon 7" } });
  ok(del.ok() && !row() && !(await at(own, "/en")).text.includes(`Non ${key}`), "a deleted account's address shows nothing");
  ok(errors.length === 0, `no errors in the browser ${errors.join(" | ")}`);
} catch (e) { console.error(e); failed++; } finally {
  await admin.post("/api/admin/addresses", { data: { places: Number(placesBefore) } });
  await browser.close();
  dnsServer.close();
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
