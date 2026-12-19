// Reads every live block on the wall the way the browser does: the summary, each tile, and
// the fine tiles of any tile that has small blocks.
const KEYS = ["id", "x", "y", "w", "h", "brandId", "slug", "name", "color", "v", "category", "city"];
const FINE = 25;
export async function wallLive(req, base = "") {
  const s = await (await req.get(base + "/api/wall")).json();
  const per = s.grid / s.tile, finePer = s.grid / FINE, k = s.tile / FINE;
  const seen = new Map();
  const add = (p) => { for (const r of p.items) seen.set(r[0], Object.fromEntries(KEYS.map((key, j) => [key, r[j]]))); };
  const fines = [];
  const n = per * per;
  for (let i = 0; i < n; i += 20) {
    const pages = await Promise.all(Array.from({ length: Math.min(20, n - i) }, (_, j) => req.get(`${base}/api/wall/tile/${i + j}?v=${s.version}`).then((r) => r.json())));
    pages.forEach((p, j) => {
      add(p);
      if (p.small > 0) {
        const t = i + j, tx = t % per, ty = Math.floor(t / per);
        for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) fines.push((ty * k + dy) * finePer + tx * k + dx);
      }
    });
  }
  for (let i = 0; i < fines.length; i += 20) {
    const pages = await Promise.all(fines.slice(i, i + 20).map((f) => req.get(`${base}/api/wall/fine/${f}?v=${s.version}`).then((r) => r.json())));
    pages.forEach(add);
  }
  return [...seen.values()];
}
