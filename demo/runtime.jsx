/**
 * The test version: the site's own pages, API and database running inside one web page, with no server.
 * It answers every /api/ address and every page address from the same code the real server uses. What it saves
 * stays in this visitor's browser. Built by build.mjs; the list of pages and addresses comes from "demo:routes".
 */
import { Fragment, isValidElement, createElement } from "react";
import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import initSqlJs from "sql.js/dist/sql-wasm-browser.js";
import wasm from "sql.js/dist/sql-wasm-browser.wasm";
import assets from "demo:assets";
import { pages, apis, Layout, Missing } from "demo:routes";
import { initSqlite } from "./shims/sqlite.js";
import { files } from "./shims/fs.js";
import { NotFound, Redirect, RouteContext } from "./shims/next.jsx";
import { enrich } from "./sample.js";
import { tile } from "./tiles.js";
import { db } from "@/lib/db";
import { followMessage } from "@/lib/followers";
import { createSession, destroySession } from "@/lib/auth";

const ORIGIN = process.env.SITE_URL;
const strip = (u) => { const x = new URL(u, ORIGIN + (here || "/en")); return x.origin === ORIGIN || x.origin === location.origin ? x.pathname + x.search + x.hash : null; };

// ---------- cookies ----------
const store = new Map();
const jar = {
  get: (name) => (store.has(name) ? { name, value: store.get(name) } : undefined),
  getAll: () => [...store].map(([name, value]) => ({ name, value })),
  has: (n) => store.has(n),
  set(n, v, o) {
    if (typeof n === "object") [n, v, o] = [n.name, n.value, n];
    if (o?.maxAge === 0 || (o?.expires && new Date(o.expires) < new Date())) store.delete(n); else store.set(n, String(v));
  },
  delete: (n) => void store.delete(typeof n === "object" ? n.name : n),
  header: () => [...store].map(([k, v]) => `${k}=${v}`).join("; "),
};
const cookieDoc = {
  get cookie() { return jar.header(); },
  set cookie(s) { const [kv, ...rest] = s.split(";"), i = kv.indexOf("="); jar.set(kv.slice(0, i).trim(), kv.slice(i + 1), /max-age=0/.test(rest.join()) ? { maxAge: 0 } : {}); },
};

// ---------- what this browser keeps ----------
const idb = () => new Promise((ok, no) => { const r = indexedDB.open("millionbrands-test", 1); r.onupgradeneeded = () => r.result.createObjectStore("s"); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const kept = async (mode, f) => { const d = await idb(); return new Promise((ok, no) => { const r = f(d.transaction("s", mode).objectStore("s")); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }); };
let timer;
function save() {
  clearTimeout(timer);
  timer = setTimeout(() => {
    if (busy) return save();
    const state = { db: db().bytes(), files: [...files].filter(([k]) => k.startsWith("/data/")).map(([k, v]) => [k, new Uint8Array(v)]), jar: [...store], at: Date.now() };
    kept("readwrite", (s) => s.put(state, "state")).catch(() => {});
  }, 700);
}

// ---------- the API ----------
const compile = (list) => list.map(([path, mod]) => ({ mod, path, names: [...path.matchAll(/\[(?:\.\.\.)?(\w+)\]/g)].map((m) => m[1]), rest: /\[\.\.\./.test(path), re: new RegExp("^" + path.replace(/\[\.\.\.\w+\]/g, "(.+)").replace(/\[\w+\]/g, "([^/]+)") + "$") }))
  // Fixed words win over [names], as in Next.js.
  .sort((a, b) => rank(a.path) < rank(b.path) ? -1 : 1);
const rank = (p) => p.split("/").map((s) => (s.startsWith("[...") ? "2" : s.startsWith("[") ? "1" : "0")).join("");
const PAGES = compile(pages), APIS = compile(apis);
const match = (list, path) => { for (const r of list) { const m = r.re.exec(path); if (m) return { ...r, params: Object.fromEntries(r.names.map((n, i) => [n, r.rest && i === r.names.length - 1 ? m[i + 1].split("/").map(decodeURIComponent) : decodeURIComponent(m[i + 1])])) }; } };

let busy = 0;
const realFetch = globalThis.fetch.bind(globalThis);
async function api(url, init = {}) {
  const path = strip(url), u = new URL(path, ORIGIN), hit = match(APIS, u.pathname), method = (init.method ?? "GET").toUpperCase();
  const fn = hit?.mod[method];
  if (!fn) return Response.json({ error: "Not found" }, { status: hit ? 405 : 404 });
  const req = new Request(u, { method, body: init.body, headers: init.headers });
  const headers = new Headers(req.headers);
  for (const [k, v] of Object.entries({ cookie: jar.header(), host: u.host, "user-agent": navigator.userAgent, "x-forwarded-for": "127.0.0.1" })) headers.set(k, v);
  Object.defineProperties(req, { headers: { value: headers }, nextUrl: { value: u } });
  busy++;
  try {
    const res = await fn(req, { params: Promise.resolve(hit.params) });
    if (method !== "GET") { if (!/\/(track|suggest)$/.test(u.pathname)) images.clear(); save(); }
    return res;
  } catch (e) { console.error(e); return Response.json({ error: "Something went wrong." }, { status: 500 }); } finally { busy--; }
}
const ours = (u) => typeof u === "string" && (u.startsWith("/api/") || u.startsWith(ORIGIN + "/api/"));
globalThis.fetch = (u, init) => { const s = u instanceof URL ? u.href : u; return ours(s) ? api(s, init) : realFetch(u, init); };
try { Object.defineProperty(navigator, "serviceWorker", { value: { register: async () => {} } }); } catch { /* not needed */ }
try { navigator.sendBeacon = (u, body) => { if (ours(u)) void api(u, { method: "POST", body }); return true; }; } catch { /* fetch is used instead */ }

// ---------- pictures: <img src="/api/..."> asks the same API ----------
const images = new Map();
const picture = (src) => {
  if (!images.has(src)) images.set(src, (async () => {
    if (assets.public[src.split("?")[0]]) return assets.public[src.split("?")[0]];
    const r = await api(src);
    if (!r.ok) throw new Error(`${r.status} ${src}`);
    return URL.createObjectURL(await r.blob());
  })());
  return images.get(src);
};
const srcOf = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, "src"), setAttr = Element.prototype.setAttribute;
const want = new WeakMap();
function setSrc(img, v) {
  want.set(img, v);
  const s = String(v), local = s.startsWith(ORIGIN) ? s.slice(ORIGIN.length) : s;
  const map = /^https:\/\/tile\.openstreetmap\.org\/(\d+)\/(\d+)\/(\d+)\.png/.exec(s);
  if (map) return srcOf.set.call(img, tile(+map[1], +map[2], +map[3]));
  if (!local.startsWith("/")) return srcOf.set.call(img, v);
  picture(local).then((b) => want.get(img) === v && srcOf.set.call(img, b), () => want.get(img) === v && srcOf.set.call(img, "data:,"));
}
Object.defineProperty(HTMLImageElement.prototype, "src", { ...srcOf, set(v) { setSrc(this, v); } });
HTMLImageElement.prototype.setAttribute = function (k, v) { return k === "src" ? setSrc(this, v) : setAttr.call(this, k, v); };

// Pictures written as HTML text (the map's pins) skip both of the above.
new MutationObserver((list) => {
  for (const m of list) for (const n of m.addedNodes) if (n.querySelectorAll) for (const i of n.matches("img") ? [n] : n.querySelectorAll("img")) { const v = i.getAttribute("src"); if (v?.startsWith("/")) setSrc(i, v); }
}).observe(document, { childList: true, subtree: true });

// ---------- pages: run the server components here, then hand the result to React ----------
const isElement = (n) => isValidElement(n);
async function resolve(n) {
  if (n == null || typeof n !== "object") return n;
  if (typeof n.then === "function") return resolve(await n);
  if (Array.isArray(n)) return Promise.all(n.map(resolve));
  if (!isElement(n)) {
    if (Object.getPrototypeOf(n) !== Object.prototype) return n;
    return Object.fromEntries(await Promise.all(Object.entries(n).map(async ([k, v]) => [k, await resolve(v)])));
  }
  const { type, props, key } = n;
  if (typeof type === "function" && !type.$$client) return keyed(await resolve(await type(props)), key);
  const next = await resolve(props);
  if (type === "html") { document.documentElement.lang = props.lang; return next.children; }
  if (type === "body") return createElement("div", { className: props.className, id: "site-body" }, next.children);
  // Children given one by one keep no keys, so pass them as arguments again.
  const { children, ...rest } = next;
  if (key != null) rest.key = key;
  return Array.isArray(props.children) ? createElement(type, rest, ...children) : createElement(type, children === undefined ? rest : { ...rest, children });
}
const keyed = (n, key) => (key == null ? n : createElement(Fragment, { key }, n));

let here = "", going = "", root, turn = 0; // going: where the last click leads, before it has opened
const trail = [];
async function page(path) {
  const u = new URL(path, ORIGIN);
  let hit = match(PAGES, u.pathname.replace(/(.)\/$/, "$1"));
  if (!hit) return page(`/${jar.get("mb_lang")?.value ?? "en"}${u.pathname === "/" ? "" : u.pathname}${u.search}`);
  const { lang } = hit.params, searchParams = {};
  jar.set("mb_lang", lang);
  for (const k of new Set(u.searchParams.keys())) { const all = u.searchParams.getAll(k); searchParams[k] = all.length > 1 ? all : all[0]; }
  const props = { params: Promise.resolve(hit.params), searchParams: Promise.resolve(searchParams) };
  let body;
  try { body = await resolve(createElement(hit.mod.default, props)); } catch (e) { if (!(e instanceof NotFound)) throw e; body = createElement(Missing); }
  const tree = await resolve(await Layout({ params: props.params, children: createElement(Fragment, { key: u.pathname }, body) }));
  return { tree, route: { pathname: u.pathname, search: u.search.slice(1), params: hit.params }, u };
}
async function show(path, { keepScroll } = {}) {
  const mine = ++turn;
  going = path;
  bar.busy(true);
  try {
    for (let i = 0; i < 8; i++) {
      try {
        const { tree, route, u } = await page(path);
        if (mine !== turn) return;
        here = going = u.pathname + u.search + u.hash;
        flushSync(() => root.render(createElement(RouteContext.Provider, { value: route }, tree)));
        if (!keepScroll) { const el = u.hash && document.getElementById(decodeURIComponent(u.hash.slice(1))); if (el) el.scrollIntoView(); else window.scrollTo(0, 0); }
        bar.update();
        return;
      } catch (e) { if (!(e instanceof Redirect)) throw e; path = strip(e.to) ?? here; }
    }
  } catch (e) { console.error(e); bar.say("That page could not open in the test version."); } finally { if (mine === turn) bar.busy(false); }
}
async function navigate(url, { replace, scroll } = {}) {
  const path = strip(url);
  if (path === null) return bar.say("This opens another website, which the test version does not do.");
  if (path.startsWith("/api/")) return bar.say("Files are not downloaded in the test version.");
  const [now, to] = [here.split("#")[0], path.split("#")];
  if (to[1] && to[0] === now) { here = going = path; document.getElementById(to[1])?.scrollIntoView({ behavior: "smooth" }); return; }
  if (!replace && here) { trail.push(here); try { history.pushState({ mb: trail.length }, ""); } catch { /* the bar's Back still works */ } }
  await show(path, { keepScroll: scroll === false });
  save();
}
const back = () => { const p = trail.pop(); if (p) void show(p); };
addEventListener("popstate", () => back());
globalThis.__site = { jar, navigate, back, refresh: () => show(going || here, { keepScroll: !going || going === here }) };
// The site's own code reads the address bar and cookies through these two (build.mjs points it here).
globalThis.__doc = cookieDoc;
globalThis.__loc = {
  get href() { return ORIGIN + here; }, set href(u) { void navigate(u); }, get origin() { return ORIGIN; }, get host() { return new URL(ORIGIN).host; },
  get pathname() { return new URL(here, ORIGIN).pathname; }, get search() { return new URL(here, ORIGIN).search; }, get hash() { return new URL(here, ORIGIN).hash; },
  assign: (u) => void navigate(u), replace: (u) => void navigate(u, { replace: true }), reload: () => void globalThis.__site.refresh(),
};
document.addEventListener("click", (e) => {
  const a = e.target.closest?.("a[href]"), h = a?.getAttribute("href");
  if (!a || e.defaultPrevented) return;
  if (h.startsWith("/") || h.startsWith(ORIGIN)) { e.preventDefault(); void navigate(h); }
  else if (h.startsWith("#")) { e.preventDefault(); document.getElementById(decodeURIComponent(h.slice(1)))?.scrollIntoView({ behavior: "smooth" }); }
});
// Following a brand happens in the site's Telegram bot, which can't run here: count the follower and say so.
document.addEventListener("click", (e) => {
  const h = e.target.closest?.("a[href]")?.getAttribute("href"), bot = `https://t.me/${process.env.TELEGRAM_BOT_NAME}`;
  if (!h?.startsWith(bot)) return;
  e.preventDefault();
  void followMessage(`/start ${new URL(h).searchParams.get("start")}`, "test-visitor", lang(), ORIGIN).then(save);
  bar.say("On the live site this opens our Telegram bot. The bot isn't in the test version, so no messages are sent. You now count as a follower in the shop owner's numbers.", 12000);
}, true);
document.addEventListener("submit", (e) => {
  if (e.defaultPrevented) return;
  e.preventDefault();
  void navigate(`${e.target.getAttribute("action") || here.split("?")[0]}?${new URLSearchParams(new FormData(e.target, e.submitter))}`);
});

// ---------- the bar above the site ----------
const $ = (id) => document.getElementById(id);
let quiet;
const bar = {
  busy(on) { $("t-busy").hidden = !on; },
  say(text, ms = 5000) { $("t-note").textContent = text; $("t-note").hidden = false; clearTimeout(quiet); quiet = setTimeout(() => ($("t-note").hidden = true), ms); },
  update() {
    const who = { a: "admin", u: "owner" }[jar.get("mb_who")?.value] ?? "visitor";
    for (const b of document.querySelectorAll("[data-who]")) b.setAttribute("aria-pressed", String(b.dataset.who === who));
    $("t-back").disabled = !trail.length;
  },
};
const lang = () => /^\/(\w\w)(\/|$)/.exec(here)?.[1] ?? "en";
async function become(who) {
  await destroySession();
  const email = { owner: "demo@millionbrands.test", admin: "admin@millionbrands.test" }[who];
  if (email) await createSession(db().prepare("SELECT id FROM users WHERE email = ?").get(email).id);
  await navigate(`/${lang()}${{ owner: "/dashboard", admin: "/admin" }[who] ?? ""}`);
}
for (const b of document.querySelectorAll("[data-who]")) b.addEventListener("click", () => become(b.dataset.who));
$("t-back").addEventListener("click", back);
$("t-reset").addEventListener("click", async () => {
  if ($("t-reset").dataset.sure !== "1") { $("t-reset").dataset.sure = "1"; $("t-reset").textContent = "Erase my changes?"; setTimeout(() => { $("t-reset").dataset.sure = ""; $("t-reset").textContent = "Start over"; }, 4000); return; }
  await kept("readwrite", (s) => s.delete("state")).catch(() => {});
  location.reload();
});

// ---------- start ----------
async function start() {
  const SQL = await initSqlJs({ wasmBinary: wasm });
  for (const [k, v] of Object.entries(assets.fonts)) files.set(k, Buffer.from(v, "base64"));
  const old = await kept("readonly", (s) => s.get("state")).catch(() => null);
  let use = old;
  if (use) { for (const [k, v] of use.files) files.set(k, Buffer.from(v)); for (const [k, v] of use.jar) store.set(k, v); }
  initSqlite(SQL, use?.db);
  // An older copy of the data is brought up to date by the site's own migrations, as on the server.
  try { db(); } catch (e) { if (!use) throw e; console.warn(e); use = null; store.clear(); initSqlite(SQL); }
  if (!use) enrich(db());
  root = createRoot($("site"));
  await show("/en");
  $("t-load")?.remove();
}
start().catch((e) => { console.error(e); $("t-load").textContent = "The test version could not start in this browser. " + e.message; });
