// Help page checks: three languages, live prices, search, links to one answer, and where the page is linked from.
// Start the app (npm run build && npm start, with SUPPORT_TELEGRAM=@millionbrands_help), then: npm run test:help
import { chromium, request } from "playwright";

const B = process.env.BASE_URL ?? "http://localhost:3000";
let failed = 0;
const ok = (c, m) => { console.log(c ? "ok  " : "FAIL", m); if (!c) failed++; };

const browser = await chromium.launch();
try {
  const api = await request.newContext({ baseURL: B });
  const counts = [];
  for (const [lang, title, hit, miss] of [["en", "Help", "refund", "zzzz"], ["ru", "Помощь", "возврат", "ыыыы"], ["uz", "Yordam", "qaytar", "zzzz"]]) {
    const p = await (await browser.newContext()).newPage();
    const errors = [];
    p.on("pageerror", (e) => errors.push(e.message));
    const res = await p.goto(`${B}/${lang}/help`);
    ok(res.ok() && (await p.textContent("h1")) === title, `/${lang}/help opens`);
    const n = await p.locator("main details").count();
    counts.push(n);
    const text = await p.locator("main").evaluate((m) => [...m.querySelectorAll("details")].map((d) => d.textContent).join("\n"));
    ok(!/\{\w+\}|undefined|NaN/.test(text), `/${lang}: every blank in the answers is filled`);
    ok(text.includes("$100") && text.includes("$49"), `/${lang}: prices are the current ones`);
    ok(await p.isVisible("[data-testid=support] a[href='https://t.me/millionbrands_help']"), `/${lang}: shows how to reach us`);
    await p.fill("#help-q", hit);
    const some = await p.locator("main details").count();
    ok(some > 0 && some < n, `/${lang}: “${hit}” finds ${some} of ${n}`);
    await p.fill("#help-q", miss);
    ok(await p.isVisible("[data-testid=help-none]"), `/${lang}: says so when nothing is found`);
    ok(!errors.length, `/${lang}: no errors in the browser ${errors}`);
    // Every link in an answer leads somewhere.
    await p.fill("#help-q", "");
    const links = [...new Set(await p.locator("main details a").evaluateAll((a) => a.map((x) => x.getAttribute("href").split("#")[0])))];
    for (const l of links) ok((await api.get(l)).ok(), `${l} works`);
  }
  ok(new Set(counts).size === 1 && counts[0] > 25, `the same ${counts[0]} questions in every language`);

  const p = await (await browser.newContext()).newPage();
  await p.goto(`${B}/uz/help`);
  const find = async (q) => { await p.fill("#help-q", q); return p.locator("main details").count(); };
  const [a, b, c] = [await find("to‘lov"), await find("to'lov"), await find("тўлов")];
  ok(a > 0 && a === b && a === c, `Uzbek search works with any apostrophe and in Cyrillic (${a}, ${b}, ${c})`);

  await p.goto(`${B}/en/help#refund`);
  await p.waitForSelector("#refund[open]");
  ok(await p.locator("#refund p").first().isVisible(), "a link to one answer opens it");

  await p.goto(`${B}/en`);
  ok((await p.locator("footer a[href='/en/help']").count()) === 1, "the footer links to help");
  await p.goto(`${B}/en/business`);
  ok((await p.locator("main a[href='/en/help']").count()) === 1, "the page for owners links to help");
  ok((await (await api.get("/sitemap.xml")).text()).includes("/uz/help"), "help is in the sitemap");
  const html = await (await api.get("/en/help")).text();
  const ld = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
  ok(ld["@type"] === "FAQPage" && ld.mainEntity.length === counts[0], "search engines get the questions and answers");
} catch (e) {
  console.error(e);
  failed++;
} finally {
  await browser.close();
}
console.log(failed ? `\n${failed} check(s) failed` : "\nAll help checks passed");
process.exit(failed ? 1 : 0);
