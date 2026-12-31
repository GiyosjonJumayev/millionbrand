const norm = (p) => { const abs = p.startsWith("/"), out = []; for (const s of p.split("/")) { if (!s || s === ".") continue; if (s === "..") out.pop(); else out.push(s); } return (abs ? "/" : "") + out.join("/"); };
export const join = (...a) => norm(a.filter(Boolean).join("/"));
export const resolve = (...a) => { let r = ""; for (const p of a) r = p.startsWith("/") ? p : r + "/" + p; return norm(r); };
export const basename = (p, e) => { const b = String(p).split("/").pop(); return e && b.endsWith(e) ? b.slice(0, -e.length) : b; };
export const dirname = (p) => p.split("/").slice(0, -1).join("/") || "/";
export const extname = (p) => /\.[^./]*$/.exec(p)?.[0] ?? "";
export const sep = "/";
export default { join, resolve, basename, dirname, extname, sep };
