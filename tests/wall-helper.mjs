// Reads every live block on the wall the way the browser does: the summary, then each tile.
const KEYS = ["id", "x", "y", "w", "h", "brandId", "slug", "name", "color", "v", "category", "city"];
export async function wallLive(req, base = "") {
  const s = await (await req.get(base + "/api/wall")).json();
  const n = (s.grid / s.tile) ** 2;
  const seen = new Map();
  for (let i = 0; i < n; i += 20) {
    const pages = await Promise.all(Array.from({ length: Math.min(20, n - i) }, (_, k) => req.get(`${base}/api/wall/tile/${i + k}?v=${s.version}`).then((r) => r.json())));
    for (const p of pages) for (const r of p.items) seen.set(r[0], Object.fromEntries(KEYS.map((k, j) => [k, r[j]])));
  }
  return [...seen.values()];
}
