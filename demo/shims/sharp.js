// The parts of sharp the site uses, drawn on a canvas.
const canvasOf = (w, h) => { const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
async function decode(input, opt) {
  if (opt?.raw) { const { width, height } = opt.raw, c = canvasOf(width, height); c.getContext("2d").putImageData(new ImageData(new Uint8ClampedArray(input), width, height), 0, 0); return c; }
  if (typeof input === "string") input = (await import("./fs.js")).readFileSync(input);
  const svg = /^\s*<(\?xml|svg)/.test(Buffer.from(input.slice(0, 100)).toString());
  const url = URL.createObjectURL(new Blob([input], svg ? { type: "image/svg+xml" } : {}));
  try {
    const img = new Image();
    await new Promise((ok, no) => { img.onload = ok; img.onerror = () => no(new Error("unreadable image")); img.src = url; });
    const c = canvasOf(img.naturalWidth || 256, img.naturalHeight || 256);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c;
  } finally { URL.revokeObjectURL(url); }
}
class Sharp {
  constructor(input, opt) { this.src = decode(input, opt); this.src.catch(() => {}); this.ops = []; this.type = "image/png"; }
  rotate() { return this; } trim() { return this; }
  flatten(o = {}) { this.ops.push(async (c) => { const d = canvasOf(c.width, c.height), x = d.getContext("2d"); x.fillStyle = typeof o.background === "string" ? o.background : "#fff"; x.fillRect(0, 0, d.width, d.height); x.drawImage(c, 0, 0); return d; }); return this; }
  resize(w, h, o = {}) {
    if (typeof w === "object") { o = w; h = o.height; w = o.width; }
    this.ops.push(async (c) => {
      let W = w ?? (c.width * h) / c.height, H = h ?? (c.height * w) / c.width;
      const fit = o.fit ?? "cover", k = (fit === "cover" ? Math.max : Math.min)(W / c.width, H / c.height);
      if (fit === "inside") { const s = o.withoutEnlargement ? Math.min(1, k) : k; W = c.width * s; H = c.height * s; }
      const d = canvasOf(W, H), x = d.getContext("2d");
      x.imageSmoothingQuality = "high";
      if (fit === "contain" && o.background) { x.fillStyle = "#fff"; x.fillRect(0, 0, d.width, d.height); }
      if (fit === "fill" || fit === "inside") x.drawImage(c, 0, 0, d.width, d.height);
      else x.drawImage(c, (d.width - c.width * k) / 2, (d.height - c.height * k) / 2, c.width * k, c.height * k);
      return d;
    });
    return this;
  }
  webp(o) { this.type = "image/webp"; this.q = (o?.quality ?? 80) / 100; return this; }
  jpeg(o) { this.type = "image/jpeg"; this.q = (o?.quality ?? 80) / 100; return this; }
  png() { this.type = "image/png"; return this; }
  async draw() { let c = await this.src; for (const f of this.ops) c = await f(c); return c; }
  async metadata() { const c = await this.src; return { width: c.width, height: c.height, format: "png", hasAlpha: true }; }
  async toBuffer(o) {
    const c = await this.draw(), blob = await new Promise((ok) => c.toBlob(ok, this.type, this.q)), data = Buffer.from(await blob.arrayBuffer());
    return o?.resolveWithObject ? { data, info: { width: c.width, height: c.height, size: data.length } } : data;
  }
  async stats() {
    const c = await this.draw(), px = c.getContext("2d").getImageData(0, 0, c.width, c.height).data, n = px.length / 4;
    const sum = [0, 0, 0, 0], grey = new Map(), hist = new Map();
    for (let i = 0; i < px.length; i += 4) {
      for (let k = 0; k < 4; k++) sum[k] += px[i + k];
      const g = Math.round(px[i] * 0.299 + px[i + 1] * 0.587 + px[i + 2] * 0.114), b = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4);
      grey.set(g, (grey.get(g) ?? 0) + 1); hist.set(b, (hist.get(b) ?? 0) + 1);
    }
    let entropy = 0, top = 0, best = -1;
    for (const v of grey.values()) entropy -= (v / n) * Math.log2(v / n);
    for (const [b, v] of hist) if (v > best) { best = v; top = b; }
    return { entropy, channels: sum.map((s) => ({ mean: s / n })), dominant: { r: (top >> 8) * 16 + 8, g: ((top >> 4) & 15) * 16 + 8, b: (top & 15) * 16 + 8 } };
  }
}
export default (input, opt) => new Sharp(input, opt);
