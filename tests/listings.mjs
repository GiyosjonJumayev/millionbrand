// Free starter pages: uploading a list, the unclaimed page, claiming by code and by review, undoing a claim,
// removal on request, and buying a first spot after a claim. Run against a fresh server: npm run test:listings
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import Database from "better-sqlite3";
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
const DATA = process.env.DATA_DIR ?? path.join(process.cwd(), "data");
const LOGO_FILE = fileURLToPath(new URL("./fixtures/logo.png", import.meta.url));
const LOGO = fs.readFileSync(LOGO_FILE);
const db = new Database(path.join(DATA, "millionbrands.db"));
let failed = 0;
const ok = (c, m, extra) => { console.log(c ? "ok  " : "FAIL", m, !c && extra !== undefined ? JSON.stringify(extra) : ""); if (!c) failed++; };
const ip = () => `10.${[0, 0, 0].map(() => Math.floor(Math.random() * 250) + 1).join(".")}`;
const ctx = (h = {}) => request.newContext({ baseURL: B, extraHTTPHeaders: { "x-forwarded-for": ip(), ...h } });
const uniq = () => `${Date.now().toString(36)}${crypto.randomBytes(2).toString("hex")}`;
const html = async (c, p) => (await c.get(p)).text();
const brand = (name) => db.prepare("SELECT * FROM brands WHERE name = ? ORDER BY id DESC").get(name);
const mailTo = (to) => db.prepare("SELECT * FROM mail_outbox WHERE to_email = ? ORDER BY id DESC").get(to);
const codeIn = (m) => m.subject.match(/^(\d{6}):/)?.[1];
const PASSWORD = "blue tea at noon 7";

/** The smallest .xlsx Excel would open: stored files in a zip, text cells inline. */
function xlsx(rows) {
  const x = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
  const sheet = `<?xml version="1.0"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rows.map((r, i) =>
    `<row r="${i + 1}">${r.map((c, k) => { const ref = String.fromCharCode(65 + k) + (i + 1); return typeof c === "number" ? `<c r="${ref}"><v>${c}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t>${x(c)}</t></is></c>`; }).join("")}</row>`).join("")}</sheetData></worksheet>`;
  const files = {
    "[Content_Types].xml": `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`,
    "_rels/.rels": `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `<?xml version="1.0"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="List" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml": sheet,
  };
  const parts = [], dir = [];
  let at = 0;
  for (const [n, s] of Object.entries(files)) {
    const name = Buffer.from(n), data = Buffer.from(s), h = Buffer.alloc(30), c = Buffer.alloc(46);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt32LE(zlib.crc32(data), 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt32LE(zlib.crc32(data), 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(at, 42);
    parts.push(h, name, data); dir.push(c, name); at += 30 + name.length + data.length;
  }
  const cd = Buffer.concat(dir), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(5, 8); end.writeUInt16LE(5, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, cd, end]);
}
/** Russian text as Excel saves a CSV on Russian Windows. */
const cp1251 = (s) => Buffer.from([...s].map((c) => { const n = c.charCodeAt(0); return n >= 0x410 && n <= 0x44f ? n - 0x350 : n; }));

const admin = await ctx();
await admin.post("/api/auth/login", { data: { email: "admin@millionbrands.test", password: process.env.ADMIN_PASSWORD ?? "admin1234" } });
async function person(label) {
  const c = await ctx();
  const email = `li-${uniq()}@example.com`;
  await c.post("/api/auth/register", { data: { name: label, email, password: PASSWORD } });
  return { c, email, id: db.prepare("SELECT id FROM users WHERE email = ?").get(email).id };
}
const up = async (fields, c = admin) => { const r = await c.post("/api/admin/listings/import", { multipart: fields }); return { status: r.status(), ...(await r.json()) }; };
const file = (name, buffer) => ({ name, mimeType: "application/octet-stream", buffer });
const act = (data, c = admin) => c.post("/api/admin/listings", { data });
const stats = async () => (await admin.get("/api/stats")).json();

const browser = await chromium.launch();
try {
  const statsBefore = JSON.stringify(await stats());

  // ---------- Uploading ----------
  const u = uniq();
  const HEAD = "Name;Business type;City;Address;Phone;Website;Email;Opening hours;Telegram;Description UZ;Description RU";
  const csv = [HEAD,
    `Lola ${u};Kafe;Toshkent;"Navoiy ko‘chasi, 5";901234567;lola-${u}.uz;info@lola-${u}.uz;"Du–Ya 9:00–23:00";@lola_uz;Milliy taomlar.;Национальная кухня.`,
    `Shifo ${u};аптека;Ташкент;;+998 71 200 10 20;;not-an-email;;;;`,
    `;Kafe;Toshkent;;;;;;;;`,
    `Mystery ${u};spaceship;Toshkent;;;;;;;;`,
    `Nowhere ${u};Kafe;;;;;;;;;`,
    `LOLA ${u};Kafe;Tashkent;;;;;;;;`,
    `Usta ${u};avtoservis;Samarqand;;93 500 11 22;;;;;;`,
  ].join("\r\n");
  const pre = await up({ file: file("list.csv", Buffer.from("\uFEFF" + csv)), lang: "uz" });
  ok(pre.total === 7 && pre.add === 3 && pre.skip === 4, "a check counts what will be added and skipped", pre);
  const kinds = pre.issues?.map((r) => `${r.line}:${r.issues.map((i) => i.kind)}:${r.add}`).join(" ");
  ok(kinds === "3:badEmail:true 4:noName:false 5:noCategory:false 6:noCity:false 7:twice:false", "each problem row is named with its line", kinds);
  ok(!brand(`Lola ${u}`), "checking saves nothing");
  const done = await up({ file: file("list.csv", Buffer.from(csv)), lang: "uz", save: "1", source: "test list" });
  ok(done.added === 3, "saving adds the good rows", done);
  const lola = brand(`Lola ${u}`), shifo = brand(`Shifo ${u}`), usta = brand(`Usta ${u}`);
  ok(lola.listing === 1 && lola.status === "live" && lola.category === "food-drink" && shifo.category === "health" && usta.category === "auto", "everyday words in two languages find the business type");
  ok(lola.phone === "+998 90 123 45 67" && lola.website === `https://lola-${u}.uz/` && JSON.parse(lola.socials).telegram === "https://t.me/lola_uz" && lola.address === "Navoiy ko‘chasi, 5", "phone, website, Telegram and quoted cells are read", lola);
  ok(shifo.email === "", "a broken email is left out");
  const again = await up({ text: csv.replace(/;/g, "\t").replace(/"/g, "") });
  ok(again.add === 0 && again.issues.filter((r) => r.issues[0].kind === "exists").length >= 3, "uploading it again adds nothing", again);
  const win = await up({ file: file("win.csv", cp1251(`Название;Тип;Город\r\nПекарня ${u};Пекарня;Ташкент`)), save: "1" });
  ok(win.added === 1 && brand(`Пекарня ${u}`)?.category === "food-drink", "a CSV saved on Russian Windows is read right", win);
  const xl = await up({ file: file("list.xlsx", xlsx([["Nomi", "Biznes turi", "Shahar", "Telefon"], [`Gul & Co ${u}`, "do‘kon", "Buxoro", 998935554433]])), save: "1" });
  ok(xl.added === 1 && brand(`Gul & Co ${u}`)?.phone === "+998 93 555 44 33", "an Excel file is read, with a phone kept as a number", xl);
  const def = await up({ text: `Name\nPlain ${u}`, category: "retail", city: "Namangan", save: "1" });
  ok(def.added === 1 && brand(`Plain ${u}`).city === "Namangan" && brand(`Plain ${u}`).country === "Uzbekistan", "empty cells take the chosen defaults");
  ok((await up({ file: file("a.xls", Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0, 0])) })).error?.includes(".xlsx"), "an old .xls gets a clear message");
  ok((await up({ text: "Foo;Bar\n1;2" })).error?.match(/column names|ustun nomlari/), "a list without a name column gets a clear message");
  ok((await up({})).status === 400, "an empty form is refused");
  for (const l of ["uz", "ru", "en"]) {
    const { cookies, origins } = await admin.storageState();
    const lc = await request.newContext({ baseURL: B, storageState: { origins, cookies: [...cookies.filter((x) => x.name !== "mb_lang"), { name: "mb_lang", value: l, domain: "localhost", path: "/", expires: -1, httpOnly: false, secure: false, sameSite: "Lax" }] } });
    const tpl = await lc.get("/api/admin/listings/template");
    const body = await tpl.text();
    ok(body.includes({ uz: "Nomi", ru: "Название", en: "Name" }[l]), `the empty list is in the reader's language (${l})`);
    // Other suites on the same server may hold brands with the example's phone or website.
    const r = await up({ file: file("t.csv", Buffer.from(body.replace("+998 90 000 00 00", "+998 90 765 43 21").replace(/example\.com/g, `tpl-${u}.uz`))) });
    ok(tpl.ok() && r.total === 1 && r.add === 1 && r.issues.length === 0, `the empty list (${l}) can be uploaded as it is`, r);
  }

  // ---------- Permissions ----------
  const stranger = await person("Stranger");
  const anon = await ctx();
  ok([401, 403, 404].includes((await up({ text: csv }, stranger.c)).status) && [401, 403].includes((await up({ text: csv }, anon)).status), "only an admin can upload");
  ok([403, 404].includes((await act({ action: "delete", id: lola.id }, stranger.c)).status()), "only an admin can decide");
  ok((await stranger.c.get("/en/admin/listings")).status() === 404, "the admin page is hidden from others");

  // ---------- The unclaimed page ----------
  const pg = await html(anon, `/en/b/${lola.slug}`);
  ok(pg.includes("This page hasn&#x27;t been claimed") && pg.includes(`Lola ${u} hasn&#x27;t joined Million Brands`), "the page says it isn't claimed and the business hasn't joined");
  ok(pg.includes(`/en/claim/${lola.slug}`) && pg.includes(`/en/remove/${lola.slug}`), "it offers to claim or remove it");
  ok(!pg.includes('id="reviews"') && !pg.includes('aria-expanded="false">') && !pg.includes(`info@lola-${u}.uz`), "no messages, no reviews, and the email isn't shown");
  ok((await html(anon, `/ru/b/${lola.slug}`)).includes("У этой страницы пока нет владельца") && (await html(anon, `/uz/b/${lola.slug}`)).includes("Bu sahifaning hali egasi yo‘q"), "the note is in Russian and Uzbek");
  ok((await html(anon, `/ru/b/${lola.slug}`)).includes("Национальная кухня."), "descriptions show in the reader's language");
  const bare = await html(anon, `/en/b/${brand(`Plain ${u}`).slug}`);
  ok(bare.includes('name="robots" content="noindex') && !pg.includes('name="robots" content="noindex'), "a page with almost nothing on it stays out of search engines");
  const logo = await anon.get(`/api/logo/${lola.id}`);
  ok(logo.ok() && logo.headers()["content-type"].includes("svg"), "initials stand in for the logo");
  const map = await html(anon, "/sitemap.xml");
  ok(map.includes(`/b/${lola.slug}<`) && !map.includes(`/b/${brand(`Plain ${u}`).slug}<`), "the sitemap follows the same rule");
  const dir = await html(anon, `/en/brands?q=Lola%20${u}`);
  ok(dir.includes(`Lola ${u}`) && dir.includes("Not claimed yet"), "the directory shows it with a label");
  ok((await html(anon, "/en/in/bukhara")).includes(`Gul &amp; Co ${u}`), "the city page lists it");
  const after = await stats();
  ok(JSON.stringify(after) === statsBefore, "the public numbers don't count it", { statsBefore, after });
  ok((await anon.post("/api/enquiries", { data: { brandId: lola.id, name: "A", email: "a@example.com", message: "hello there" } })).status() === 404, "a message can't be sent to it");
  ok((await stranger.c.post(`/api/brands/${lola.id}/reviews`, { data: { rating: 5, body: "Lovely place, great food" } })).status() === 404, "a review can't be left on it");
  ok(!db.prepare("SELECT 1 FROM mail_outbox WHERE to_email = ?").get(`info@lola-${u}.uz`), "the business got no email it didn't ask for");

  // ---------- Claiming by code ----------
  const owner = await person("Lola Owner");
  ok((await anon.post(`/api/listings/${lola.id}/code`, { data: { purpose: "claim" } })).status() === 401, "a claim needs an account");
  const sent = await (await owner.c.post(`/api/listings/${lola.id}/code`, { data: { purpose: "claim" } })).json();
  ok(sent.to === `i•••@lola-${u}.uz`, "the code goes to the address on the page, shown only in part", sent);
  const code = codeIn(mailTo(`info@lola-${u}.uz`));
  const claim = (c, id, m) => c.post(`/api/listings/${id}/claim`, { multipart: m });
  const wrong = code === "111111" ? "222222" : "111111";
  ok((await claim(owner.c, lola.id, { code: wrong })).status() === 400, "a wrong code is refused");
  ok((await claim(stranger.c, lola.id, { code })).status() === 400, "someone else can't use the code");
  ok((await claim(owner.c, lola.id, { code })).ok() && brand(`Lola ${u}`).user_id === owner.id && brand(`Lola ${u}`).listing === 2, "the right code hands over the page at once");
  ok((await claim(stranger.c, lola.id, { name: "Stranger", phone: "+998901112233" })).status() === 409, "a claimed page can't be claimed again");
  const mine = await html(anon, `/en/b/${lola.slug}`);
  ok(!mine.includes('data-testid="unclaimed"') && mine.includes('id="reviews"'), "the note goes and the page works like any other");
  ok((await stranger.c.post(`/api/listings/${usta.id}/code`, { data: { purpose: "claim" } })).status() === 400, "a page without an email has no code");
  // Five wrong tries end a code.
  const guess = brand(`Shifo ${u}`);
  db.prepare("UPDATE brands SET email = ? WHERE id = ?").run(`info@shifo-${u}.uz`, guess.id);
  await stranger.c.post(`/api/listings/${guess.id}/code`, { data: { purpose: "claim" } });
  const c2 = codeIn(mailTo(`info@shifo-${u}.uz`));
  for (let i = 0; i < 5; i++) await claim(stranger.c, guess.id, { code: c2 === "111111" ? "222222" : "111111" });
  ok((await claim(stranger.c, guess.id, { code: c2 })).status() === 400 && brand(`Shifo ${u}`).listing === 1, "five wrong tries end a code");

  // ---------- Claiming by review ----------
  const shop = await person("Shop Owner"), rival = await person("Rival");
  ok((await claim(shop.c, usta.id, { name: "A", phone: "1" })).status() === 400, "a request needs a name and a phone number");
  const doc = { name: "doc.png", mimeType: "image/png", buffer: LOGO };
  ok((await claim(shop.c, usta.id, { name: "Aziz", role: "Owner", phone: "+998935001122", note: "Call me", document: doc })).ok(), "a request with a document is taken");
  ok((await claim(shop.c, usta.id, { name: "Aziz", phone: "+998935001122" })).status() === 409, "one request at a time");
  await claim(rival.c, usta.id, { name: "Rival", phone: "+998900000000" });
  ok(brand(`Usta ${u}`).listing === 1, "the page doesn't change hands before a check");
  const q = db.prepare("SELECT * FROM brand_claims WHERE brand_id = ? AND user_id = ?").get(usta.id, shop.id);
  ok((await admin.get(`/api/admin/claims/${q.id}/file`)).ok() && !(await shop.c.get(`/api/admin/claims/${q.id}/file`)).ok(), "only an admin opens the document");
  const adm = await html(admin, "/en/admin/listings");
  ok(adm.includes("+998 93 500 11 22") && adm.includes("Aziz, Owner") && adm.includes("Call me"), "the admin sees the listed phone next to the request");
  ok((await html(admin, "/ru/admin/listings")).includes("Стартовые страницы") && (await html(admin, "/uz/admin/listings")).includes("Boshlang‘ich sahifalar"), "the admin page is in three languages");
  ok((await act({ action: "claim", id: q.id, decision: "rejected" })).status() === 400, "a refusal needs a reason");
  ok((await act({ action: "claim", id: q.id, decision: "approved" })).ok() && brand(`Usta ${u}`).user_id === shop.id, "approval hands over the page");
  ok(mailTo(shop.email)?.body.includes(`/dashboard/brand/${usta.id}/site`) && mailTo(rival.email)?.body.includes(`/b/${usta.slug}`), "the owner and the other claimant both hear about it");
  ok((await act({ action: "claim", id: q.id, decision: "approved" })).status() === 409, "a request is decided once");
  // Refused, then tried again
  const pek = brand(`Пекарня ${u}`);
  await claim(rival.c, pek.id, { name: "Rival", phone: "+998900000000" });
  const q2 = db.prepare("SELECT id FROM brand_claims WHERE brand_id = ? AND user_id = ?").get(pek.id, rival.id);
  await act({ action: "claim", id: q2.id, decision: "rejected", reason: "The shop doesn't know you" });
  ok(mailTo(rival.email).body.includes("The shop doesn't know you") && (await html(rival.c, `/en/claim/${pek.slug}`)).includes("The shop doesn&#x27;t know you."), "a refused person sees why");

  // ---------- Undoing ----------
  await shop.c.post(`/api/brands/${usta.id}/logo`, { multipart: { logo: doc, rights: "1" } });
  db.prepare("UPDATE brands SET name = 'Taken over', phone = '+1' WHERE id = ?").run(usta.id);
  // What came in while the wrong person had the page: a booking, a chat with the assistant, and their settings.
  db.prepare(`UPDATE brands SET booking = '{"on":true}', assistant = '{"on":true,"notes":"Pay to my card"}' WHERE id = ?`).run(usta.id);
  db.prepare("INSERT INTO booking_services (brand_id, name, minutes) VALUES (?, 'Oil', 30)").run(usta.id);
  db.prepare("INSERT INTO bookings (brand_id, service, minutes, starts_at, ends_at, tz, name, phone, status, token) VALUES (?, 'Oil', 30, '2030-01-01 10:00:00', '2030-01-01 10:30:00', 'Asia/Tashkent', 'Customer', '+998901112233', 'confirmed', ?)").run(usta.id, `undo-${u}`);
  const chat = db.prepare("INSERT INTO assistant_chats (brand_id, token) VALUES (?, ?)").run(usta.id, `undo-${u}`).lastInsertRowid;
  db.prepare("INSERT INTO assistant_messages (chat_id, role, body) VALUES (?, 'user', 'My phone is +998901112233')").run(chat);
  ok((await act({ action: "undoClaim", id: usta.id })).ok(), "an admin can undo a claim");
  const back = db.prepare("SELECT * FROM brands WHERE id = ?").get(usta.id);
  ok(back.listing === 1 && back.name === `Usta ${u}` && back.phone === "+998 93 500 11 22" && back.logo_file === null, "the page is as it was before", back);
  const left = ["bookings", "booking_services", "assistant_chats"].filter((t) => db.prepare(`SELECT 1 FROM ${t} WHERE brand_id = ?`).get(usta.id));
  ok(!left.length && back.booking === "{}" && back.assistant === "{}" && !db.prepare("SELECT 1 FROM assistant_messages WHERE chat_id = ?").get(chat), "bookings, chats and their settings don't pass to the next owner", left);
  ok((await shop.c.get(`/en/dashboard/brand/${usta.id}`)).status() === 404, "the person can't open it any more");

  // ---------- Removing ----------
  ok((await anon.post(`/api/listings/${usta.id}/remove`, { data: { contact: "+998935001122", reason: "Not wanted", company_site: "" } })).ok() && brand(`Usta ${u}`), "a removal request waits for an admin");
  const r1 = db.prepare("SELECT id FROM listing_removals WHERE brand_id = ?").get(usta.id);
  ok((await html(admin, "/en/admin/listings")).includes("Not wanted"), "the admin sees it");
  ok((await act({ action: "removal", id: r1.id, decision: "remove" })).ok() && !brand(`Usta ${u}`), "the page goes");
  ok((await anon.get(`/en/b/${usta.slug}`)).status() === 404, "its address is empty");
  const re = await up({ text: `Name;Type;City\nUsta ${u};avtoservis;Samarkand` });
  ok(re.add === 0 && re.issues[0].issues[0].kind === "removed", "a later upload leaves it out, whatever the spelling of the city", re);
  ok(!JSON.stringify(db.prepare("SELECT * FROM listing_blocks").all()).includes("usta"), "only a fingerprint of it is kept");
  ok((await anon.post(`/api/listings/${lola.id}/remove`, { data: { contact: "x@example.com" } })).status() === 409, "a claimed page can't be removed this way");
  // Deleting an upload keeps claimed pages
  const batch = brand(`Lola ${u}`).listing_batch;
  const del = await (await act({ action: "deleteBatch", id: batch })).json();
  ok(del.deleted === 1 && brand(`Lola ${u}`) && !brand(`Shifo ${u}`), "deleting an upload keeps the claimed pages", del);

  // ---------- In the browser ----------
  const cx = await browser.newContext({ viewport: { width: 390, height: 844 }, extraHTTPHeaders: { "x-forwarded-for": ip() } });
  const page = await cx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await up({ text: `Name;Type;City;Email;Phone;Address\nNon ${u};non do‘koni;Toshkent;non@non-${u}.uz;901112233;Chorsu 1`, category: "food-drink", save: "1" });
  const non = brand(`Non ${u}`);
  await page.goto(`${B}/en/b/${non.slug}`);
  ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), "the page fits a phone");
  await page.click('[data-testid="unclaimed"] a:has-text("This is my business")');
  await page.waitForURL(/\/claim\//);
  await page.fill("#qa-name", "Non Owner");
  await page.fill("#qa-email", `non-${uniq()}@example.com`);
  await page.fill("#qa-password", PASSWORD);
  await page.click('[data-testid="quick-submit"]');
  await page.waitForSelector('[data-testid="email-code"]');
  ok(true, "a visitor signs up on the claim page and stays there");
  await page.click('[data-testid="email-code"] button');
  await page.waitForSelector("#listing-code");
  await page.fill("#listing-code", codeIn(mailTo(`non@non-${u}.uz`)));
  await page.click('[data-testid="email-code"] form .btn-primary');
  await page.waitForURL(/claimed=/);
  ok(await page.isVisible('[data-testid="claimed"]') && await page.isVisible('[data-testid="spot-nudge"]'), "the owner lands on the dashboard with the next steps");
  await page.click('[data-testid="spot-nudge"] a');
  await page.waitForURL(/advertise\?brand=/);
  await page.getByRole("button", { name: "Find a free spot for me" }).click();
  await page.waitForSelector("text=/^Spot chosen at/");
  await page.getByRole("button", { name: "Continue", exact: true }).click();
  await page.waitForSelector('[data-testid="logo-needed"]');
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  ok(await page.locator('p[role="alert"]').textContent() === "Please upload your logo.", "a claimed page needs a logo before it goes on the wall");
  await page.setInputFiles("#claimed-logo", LOGO_FILE);
  await page.check('[data-testid="logo-needed"] input[type="checkbox"]');
  await page.getByRole("button", { name: "Preview", exact: true }).click();
  await page.waitForSelector('aside button.btn-primary:has-text("$")');
  await page.click('aside button.btn-primary:has-text("$")');
  await page.waitForURL(/checkout\/\d+/);
  const placed = db.prepare("SELECT status FROM placements WHERE brand_id = ?").get(non.id);
  ok(placed?.status === "reserved" && brand(`Non ${u}`).logo_file, "the owner reaches the checkout for a first spot", placed);
  const order = Number(page.url().match(/checkout\/(\d+)/)[1]);
  await cx.request.post(`${B}/api/payments/demo/confirm`, { data: { orderId: order } });
  const pid = db.prepare("SELECT id FROM placements WHERE brand_id = ?").get(non.id).id;
  await admin.post("/api/admin/moderate", { data: { placementId: pid, decision: "approved" } });
  ok(db.prepare("SELECT status FROM placements WHERE id = ?").get(pid).status === "live", "the claimed brand goes live on the wall");
  ok((await act({ action: "undoClaim", id: non.id })).status() === 409, "a claim with a place on the wall is refunded before it is undone");

  // Removal by code
  await up({ text: `Name;Type;City;Email\nGone ${u};kafe;Toshkent;me@gone-${u}.uz`, save: "1" });
  const gone = brand(`Gone ${u}`);
  await page.goto(`${B}/uz/remove/${gone.slug}`);
  await page.click('[data-testid="email-code"] button');
  await page.waitForSelector("#listing-code");
  await page.fill("#listing-code", codeIn(mailTo(`me@gone-${u}.uz`)));
  await page.click('[data-testid="email-code"] form .btn-primary');
  await page.waitForSelector('[data-testid="remove-done"]');
  ok(!brand(`Gone ${u}`), "a business removes its page with a code and no account");
  ok(mailTo(`me@gone-${u}.uz`).body.includes("o‘chirishni so‘radi"), "the email is in the reader's language");

  // Admin upload in the browser
  const ax = await browser.newContext({ storageState: await admin.storageState(), viewport: { width: 1280, height: 900 } });
  const ap = await ax.newPage();
  ap.on("pageerror", (e) => errors.push(String(e)));
  await ap.goto(`${B}/en/admin/listings`);
  await ap.fill("#li-text", `Name\tType\tCity\nPaste ${u}\tkafe\tAndijon\n\tkafe\tAndijon`);
  await ap.click('button:has-text("Check the list")');
  await ap.waitForSelector('[data-testid="import-check"]');
  ok((await ap.textContent('[data-testid="import-check"]')).includes("1 of 2 rows are ready to add. 1 will be skipped."), "the admin sees the result before adding");
  await ap.click('button:has-text("Add pages: 1")');
  await ap.waitForSelector(`[data-testid="listing"]:has-text("Paste ${u}")`);
  ok(!!brand(`Paste ${u}`), "pasted cells become pages");
  const row = ap.locator(`[data-testid="listing"]:has-text("Paste ${u}")`);
  await row.getByRole("button", { name: "Delete" }).click();
  await row.getByRole("button", { name: "Sure? Click again" }).click();
  await row.waitFor({ state: "detached" });
  ok(!brand(`Paste ${u}`), "deleting asks twice");
  // An admin corrects a page
  await ap.goto(`${B}/en/dashboard/brand/${pek.id}`);
  await ap.fill("#bf-address", "Corrected 7");
  await ap.click('button[type="submit"], form .btn-primary, button.btn-primary');
  await ap.waitForTimeout(1500);
  const fixed = db.prepare("SELECT * FROM brands WHERE id = ?").get(pek.id);
  ok(fixed.address === "Corrected 7" && fixed.listing === 1 && fixed.status === "live", "an admin can correct an unclaimed page", { a: fixed.address, s: fixed.status });
  ok(errors.length === 0, "no script errors", errors);
  ok((await html(anon, "/en/business")).includes("Is your business already here?"), "the page for owners points to starter pages");
} catch (e) {
  ok(false, `stopped: ${e.stack}`);
} finally {
  await browser.close();
}
console.log(failed ? `${failed} failed` : "all passed");
process.exit(failed ? 1 : 0);
