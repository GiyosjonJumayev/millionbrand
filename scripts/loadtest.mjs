// Load test: a completely full million-unit wall and thousands of visitors at once.
//
//   npm run build
//   npm run loadtest                         # realistic mix of block sizes, 10,000 visitors
//   npm run loadtest -- --worst              # a million 1 × 1 blocks, the hardest case
//   npm run loadtest -- --visitors 2000 --concurrency 100
//
// It starts its own server on a throwaway database (port 3100), fills every unit of the
// wall, then sends each visitor through what the home page loads: the page, the wall
// summary, the overview image and the tiles on screen. Prints timings and payload sizes.
import Database from "better-sqlite3";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? process.argv[i + 1] : def; };
const WORST = process.argv.includes("--worst");
const VISITORS = Number(arg("visitors", 10000));
const CONCURRENCY = Number(arg("concurrency", 200));
const PORT = Number(arg("port", 3100));
const B = `http://localhost:${PORT}`;
const GRID = 1000;

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "mb-load-"));
const env = { ...process.env, DATA_DIR: dir, PORT: String(PORT), SEED: "empty", DEMO_MODE: "true", RATE_LIMITS: "off", NODE_ENV: "production" };
const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PORT)], { env, stdio: ["ignore", "pipe", "inherit"] });
const stop = () => { server.kill(); fs.rmSync(dir, { recursive: true, force: true }); };
process.on("exit", stop);

async function waitUp() {
  for (let i = 0; i < 120; i++) {
    try { if ((await fetch(B + "/api/stats")).ok) return; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("server did not start");
}

// ---- 1. Fill the wall --------------------------------------------------------------
// Split the board into blocks like real buyers would: mostly small, a few large.
function* blocks() {
  if (WORST) { for (let y = 0; y < GRID; y++) for (let x = 0; x < GRID; x++) yield [x, y, 1, 1]; return; }
  const sizes = [[1, 1, 30], [2, 2, 30], [5, 5, 20], [10, 10, 12], [20, 20, 5], [40, 25, 2], [100, 100, 1]];
  const total = sizes.reduce((s, z) => s + z[2], 0);
  const pick = () => { let r = Math.random() * total; for (const z of sizes) if ((r -= z[2]) < 0) return z; return sizes[0]; };
  // Work in 100 × 100 tiles: either one landmark, or rows of a chosen size, cut to fit.
  for (let ty = 0; ty < GRID; ty += 100)
    for (let tx = 0; tx < GRID; tx += 100) {
      const [w0, h0] = pick();
      if (w0 === 100) { yield [tx, ty, 100, 100]; continue; }
      for (let y = ty; y < ty + 100; ) {
        const [, rh] = pick();
        const h = Math.min(rh === 100 ? 20 : rh, ty + 100 - y);
        for (let x = tx; x < tx + 100; ) {
          const [rw] = pick();
          const w = Math.min(rw === 100 ? 20 : rw, tx + 100 - x);
          yield [x, y, w, h];
          x += w;
        }
        y += h;
      }
    }
}

function fill() {
  const db = new Database(path.join(dir, "millionbrands.db"));
  db.pragma("journal_mode = WAL");
  db.pragma("synchronous = OFF");
  const owner = db.prepare("INSERT INTO users (email, name, password_hash) VALUES ('load@example.com','Load test','x')").run().lastInsertRowid;
  const cats = db.prepare("SELECT slug FROM categories").all().map((r) => r.slug);
  const cities = ["Tashkent", "Samarkand", "Bukhara", "Almaty", "Astana", "Bishkek", "Istanbul", "Ankara"];
  const brand = db.prepare("INSERT INTO brands (user_id, slug, name, category, city, color, status, rights_confirmed) VALUES (?,?,?,?,?,?, 'live', 1)");
  const place = db.prepare("INSERT INTO placements (brand_id, x, y, w, h, status, published_at) VALUES (?,?,?,?,?, 'live', datetime('now'))");
  const unit = db.prepare("INSERT INTO ad_units (unit, placement_id) VALUES (?,?)");
  let n = 0, units = 0;
  const t0 = Date.now();
  // Triggers would bump the wall version once per row; turn them into one bump at the end.
  const triggers = db.prepare("SELECT name, sql FROM sqlite_master WHERE type = 'trigger' AND name LIKE 'wall_%'").all();
  for (const t of triggers) db.exec(`DROP TRIGGER ${t.name}`);
  db.transaction(() => {
    for (const [x, y, w, h] of blocks()) {
      n++;
      const color = "#" + Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0");
      const b = brand.run(owner, `load-${n}`, `Brand ${n}`, cats[n % cats.length], cities[n % cities.length], color).lastInsertRowid;
      const p = place.run(b, x, y, w, h).lastInsertRowid;
      for (let yy = y; yy < y + h; yy++) for (let xx = x; xx < x + w; xx++) { unit.run(yy * GRID + xx, p); units++; }
    }
  })();
  for (const t of triggers) db.exec(t.sql);
  db.prepare("UPDATE counters SET value = value + 1 WHERE key = 'wall'").run();
  db.close();
  return { blocks: n, units, ms: Date.now() - t0 };
}

// ---- 2. Visitors ---------------------------------------------------------------------
const stats = new Map(); // name -> { times: [], bytes, errors }
async function timed(name, url) {
  const s = stats.get(name) ?? stats.set(name, { times: [], bytes: 0, errors: 0 }).get(name);
  const t0 = performance.now();
  try {
    const r = await fetch(url, { headers: { "accept-encoding": "gzip, br" } });
    const buf = await r.arrayBuffer();
    s.times.push(performance.now() - t0);
    s.bytes += Number(r.headers.get("content-length")) || buf.byteLength;
    if (!r.ok) s.errors++;
    return { r, buf };
  } catch {
    s.errors++;
    return null;
  }
}

async function visitor(i) {
  await timed("home page", `${B}/${["uz", "ru", "en"][i % 3]}`);
  const sum = await timed("wall summary", `${B}/api/wall`);
  if (!sum) return;
  const { version } = JSON.parse(Buffer.from(sum.buf).toString());
  await timed("overview image", `${B}/api/wall/overview?v=${version}`);
  // The first screen at the default zoom shows about 3 × 3 tiles around the centre.
  const c = 4 + Math.floor(Math.random() * 2);
  const tiles = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) tiles.push((c + dy) * 10 + (c + dx));
  await Promise.all(tiles.map((t) => timed("tile", `${B}/api/wall/tile/${t}?v=${version}`)));
  // One visitor in three zooms in close, which loads about 3 × 3 fine tiles of small blocks.
  if (Math.random() < 1 / 3) {
    const f = (c * 4 + 1) * 40 + c * 4 + 1;
    const fines = [];
    for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) fines.push(f + dy * 40 + dx);
    await Promise.all(fines.map((n) => timed("fine", `${B}/api/wall/fine/${n}?v=${version}`)));
  }
}

const pct = (a, p) => a[Math.min(a.length - 1, Math.floor((a.length * p) / 100))];
const ms = (x) => `${Math.round(x)} ms`;
const kb = (x) => `${(x / 1024).toFixed(1)} KB`;

await waitUp();
console.log(`Filling the wall (${WORST ? "a million 1 × 1 blocks" : "realistic mix"})…`);
const f = fill();
console.log(`  ${f.blocks.toLocaleString("en")} blocks, ${f.units.toLocaleString("en")} units, in ${(f.ms / 1000).toFixed(1)} s`);

// Cold timings: the first request after the wall changed builds each cache once.
for (const [name, url] of [["summary (cold)", "/api/wall"], ["overview (cold)", "/api/wall/overview"], ["tile (cold)", "/api/wall/tile/44"], ["fine tile (cold)", "/api/wall/fine/700"]]) {
  const t0 = performance.now();
  const r = await fetch(B + url);
  const buf = await r.arrayBuffer();
  console.log(`  ${name}: ${ms(performance.now() - t0)}, ${kb(buf.byteLength)} uncompressed`);
}
stats.clear();

console.log(`\n${VISITORS.toLocaleString("en")} visitors, ${CONCURRENCY} at a time…`);
const t0 = performance.now();
let next = 0;
await Promise.all(Array.from({ length: CONCURRENCY }, async () => { while (next < VISITORS) await visitor(next++); }));
const secs = (performance.now() - t0) / 1000;
let requests = 0, errors = 0;
console.log("\n  request          count     p50      p95      p99   avg size  errors");
for (const [name, s] of stats) {
  const t = s.times.sort((a, b) => a - b);
  requests += t.length + s.errors; errors += s.errors;
  console.log(`  ${name.padEnd(15)} ${String(t.length).padStart(6)} ${ms(pct(t, 50)).padStart(8)} ${ms(pct(t, 95)).padStart(8)} ${ms(pct(t, 99)).padStart(8)} ${kb(s.bytes / Math.max(1, t.length)).padStart(10)} ${String(s.errors).padStart(7)}`);
}
console.log(`\n  ${requests.toLocaleString("en")} requests in ${secs.toFixed(1)} s = ${Math.round(requests / secs).toLocaleString("en")} requests/s, ${Math.round(VISITORS / secs).toLocaleString("en")} visitors/s, ${errors} errors`);
stop();
process.exit(errors ? 1 : 0);
