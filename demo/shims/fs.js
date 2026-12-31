// Files live in memory; runtime.js saves them with the database in the visitor's browser.
export const files = new Map(), dirs = new Set();
const S = (p) => String(p).replace(/\/+/g, "/");
const missing = (p) => Object.assign(new Error(`ENOENT: no such file, open '${p}'`), { code: "ENOENT" });
export const existsSync = (p) => files.has(S(p)) || dirs.has(S(p));
export const mkdirSync = (p) => void dirs.add(S(p));
export const writeFileSync = (p, d) => void files.set(S(p), typeof d === "string" ? Buffer.from(d) : Buffer.from(d));
export const readFileSync = (p, o) => { const f = files.get(S(p)); if (!f) throw missing(p); const enc = typeof o === "string" ? o : o?.encoding; return enc ? Buffer.from(f).toString(enc) : Buffer.from(f); };
export const rmSync = (p, o) => { if (!files.delete(S(p)) && !o?.force) throw missing(p); };
export const unlinkSync = rmSync;
export const readdirSync = (p) => [...files.keys()].filter((f) => f.startsWith(S(p) + "/")).map((f) => f.slice(S(p).length + 1)).filter((f) => !f.includes("/"));
export const statSync = (p) => { const f = files.get(S(p)); if (!f) throw missing(p); return { size: f.length, mtimeMs: Date.now(), mtime: new Date(), isFile: () => true, isDirectory: () => false }; };
export const statfsSync = () => ({ bsize: 4096, blocks: 1e7, bavail: 9e6, bfree: 9e6 });
export const promises = {};
export default { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync, unlinkSync, readdirSync, statSync, statfsSync, promises };
