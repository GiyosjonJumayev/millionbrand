// Builds the test version into demo/out: index.html, app.js and app.css. Run `npm run build` first: the styles come from there.
import { build } from "esbuild";
import fs from "node:fs";
import path from "node:path";
const root = path.resolve(import.meta.dirname, ".."), demo = path.join(root, "demo"), out = path.join(demo, "out"), app = path.join(root, "src/app");
const S = (f) => path.join(demo, "shims", f);
fs.mkdirSync(out, { recursive: true });

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const all = walk(app), addr = (f) => "/" + path.relative(app, path.dirname(f)).split(path.sep).join("/");
const pages = all.filter((f) => f.endsWith("page.tsx") && addr(f).startsWith("/[lang]")), layouts = all.filter((f) => f.endsWith("layout.tsx") && addr(f).startsWith("/[lang]/")), apis = all.filter((f) => f.endsWith("route.ts") && addr(f).startsWith("/api/"));
const b64 = (f) => fs.readFileSync(f).toString("base64");
const pub = path.join(root, "public"), fonts = path.join(root, "src/assets/fonts");
const MIME = { ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp" };

const virtual = {
  "demo:routes": () => [
    ...pages.map((f, i) => `import * as p${i} from ${JSON.stringify(f)};`), ...layouts.map((f, i) => `import * as l${i} from ${JSON.stringify(f)};`), ...apis.map((f, i) => `import * as a${i} from ${JSON.stringify(f)};`),
    `export { default as Layout } from ${JSON.stringify(path.join(app, "[lang]/layout.tsx"))}; export { default as Missing } from ${JSON.stringify(path.join(app, "[lang]/not-found.tsx"))};`,
    `export const layouts = [${layouts.map((f, i) => `[${JSON.stringify(addr(f))}, l${i}]`)}]; export const pages = [${pages.map((f, i) => `[${JSON.stringify(addr(f))}, p${i}]`)}]; export const apis = [${apis.map((f, i) => `[${JSON.stringify(addr(f))}, a${i}]`)}];`,
  ].join("\n"),
  "demo:assets": () => `export default ${JSON.stringify({
    public: Object.fromEntries(walk(pub).filter((f) => MIME[path.extname(f)]).map((f) => ["/" + path.relative(pub, f), `data:${MIME[path.extname(f)]};base64,${b64(f)}`])),
    fonts: Object.fromEntries(walk(fonts).filter((f) => f.endsWith(".woff")).map((f) => [`/app/src/assets/fonts/${path.basename(f)}`, b64(f)])),
  })}`,
};
const alias = {
  "next/link": "next.jsx", "next/navigation": "next.jsx", "next/headers": "next.jsx", "next/cache": "next.jsx", "next/server": "next.jsx", "next/og": "next.jsx", "next/font/google": "fonts.js",
  "better-sqlite3": "sqlite.js", sharp: "sharp.js", "node:fs": "fs.js", "node:path": "path.js", "node:crypto": "crypto.js",
  "node:http": "none.js", "node:https": "none.js", "node:dns": "none.js", "node:net": "none.js", "node:url": "none.js", nodemailer: "none.js",
};
const plugin = { name: "demo", setup(b) {
  b.onResolve({ filter: /^demo:/ }, (a) => ({ path: a.path, namespace: "demo" }));
  b.onLoad({ filter: /.*/, namespace: "demo" }, (a) => ({ contents: virtual[a.path](), loader: "js", resolveDir: root }));
  b.onResolve({ filter: /.*/ }, (a) => (alias[a.path] && !a.importer.includes("node_modules") ? { path: S(alias[a.path]) } : a.path.startsWith("@/") ? b.resolve("./" + a.path.slice(2), { resolveDir: path.join(root, "src"), kind: a.kind }) : undefined));
  b.onResolve({ filter: /^pdfkit$/ }, () => ({ path: path.join(root, "node_modules/pdfkit/js/pdfkit.standalone.js") }));
  b.onResolve({ filter: /^read-excel-file\/node$/ }, (a) => b.resolve("read-excel-file/browser", { resolveDir: root, kind: a.kind }));
  // The SDK's helpers for running on a server are never reached here: there is no key.
  b.onResolve({ filter: /^(node:|fs$|path$|stream$|child_process$|os$|util$|zlib$|assert$|events$|crypto$|url$|https?$)/ }, (a) => (a.importer.includes("node_modules") ? { path: a.path, namespace: "empty" } : undefined));
  b.onLoad({ filter: /.*/, namespace: "empty" }, () => ({ contents: "module.exports = {}", loader: "js" }));
  b.onLoad({ filter: /src\/.*\.tsx?$/ }, (a) => {
    if (a.path.includes("node_modules")) return;
    let s = fs.readFileSync(a.path, "utf8");
    if (/^\s*["']use client["']/.test(s)) {
      // Next.js runs these in the browser only; the page runner must not call them itself.
      const names = [...s.matchAll(/^export (?:default )?(?:async )?(?:function|const) ([A-Z]\w*)/gm)].map((m) => m[1]);
      s += `\nfor (const f of [${names}] as any[]) if (typeof f === "function") f.$$client = true;\n`;
      s = s.replace(/(?<![\w.$])(?:window\.)?location\.(?=(?:href|assign|replace|reload|origin|pathname|search|hash|host)\b)/g, "(globalThis as any).__loc.").replace(/(?<![\w.$])document\.cookie/g, "(globalThis as any).__doc.cookie");
    }
    // The follow button shows although there is no bot; runtime.js explains a press. Other Telegram features stay off.
    if (a.path.endsWith("src/lib/followers.ts")) s = s.replace("=> telegramEnabled() &&", "=> true &&");
    return { contents: s, loader: a.path.endsWith("x") ? "tsx" : "ts" };
  });
} };

const r = await build({
  entryPoints: [path.join(demo, "runtime.jsx")], outfile: path.join(out, "app.js"), bundle: true, format: "iife", platform: "browser", target: "es2022", jsx: "automatic", charset: "utf8",
  minifySyntax: true, minifyWhitespace: true, legalComments: "none", loader: { ".wasm": "binary", ".css": "empty", ".svg": "dataurl" }, inject: [S("globals.js")], plugins: [plugin], metafile: true, logLevel: "warning", logLimit: 30,
  define: { "process.env.NODE_ENV": '"production"', global: "globalThis" }, conditions: ["browser", "import"], mainFields: ["browser", "module", "main"],
});
// The site's compiled styles, with its fonts inside.
const chunks = path.join(root, ".next/static/chunks");
let css = fs.readdirSync(chunks).filter((f) => f.endsWith(".css")).map((f) => fs.readFileSync(path.join(chunks, f), "utf8")).join("\n");
css = css.replace(/url\(["']?([^"')]+\.(?:woff2?|png))["']?\)/g, (m, u) => { const f = path.resolve(chunks, u.replace(/^\/_next\/static\/chunks\//, "")); return fs.existsSync(f) ? `url(data:${f.endsWith("png") ? "image/png" : "font/" + f.split(".").pop()};base64,${b64(f)})` : m; });
const family = (v) => new RegExp(`--font-${v}:([^;}]+)`).exec(css)?.[1] ?? "sans-serif";
css += `\n.demo-inter{--font-inter:${family("inter")}}.demo-outfit{--font-outfit:${family("outfit")}}`;
fs.writeFileSync(path.join(out, "app.css"), css);
fs.copyFileSync(path.join(demo, "index.html"), path.join(out, "index.html"));
const big = Object.entries(Object.values(r.metafile.outputs)[0].inputs).map(([k, v]) => [v.bytesInOutput, k]).sort((a, b) => b[0] - a[0]).slice(0, 12);
console.log(big.map((x) => x.join(" ")).join("\n"));
for (const f of fs.readdirSync(out)) console.log(f, (fs.statSync(path.join(out, f)).size / 1e6).toFixed(2), "MB");
