import type { Crop } from "@/lib/importer";

/**
 * Works on the owner's pictures in the browser: makes them small enough to send over a phone connection, and later cuts
 * the product photos out of the originals, so the originals never have to be stored on our server.
 */

/** One picture or PDF as it is sent. A very long screenshot becomes several, each a part of the same file. */
export type Shot = { id: number; file: File; name: string; pdf: boolean; send: Blob; url: string; top: number; w: number; h: number };

let next = 0;
const jpeg = (c: HTMLCanvasElement, q: number) => new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error("canvas"))), "image/jpeg", q));

function draw(img: ImageBitmap, x: number, y: number, w: number, h: number, outW: number, outH: number) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(outW));
  c.height = Math.max(1, Math.round(outH));
  const g = c.getContext("2d")!;
  g.fillStyle = "#fff";
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = "high";
  g.drawImage(img, x, y, w, h, 0, 0, c.width, c.height);
  return c;
}

/** Gets a chosen file ready to send. Throws when the browser can't open it as a picture. */
export async function prepare(file: File): Promise<Shot[]> {
  if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) return [{ id: ++next, file, name: file.name, pdf: true, send: file, url: "", top: 0, w: 0, h: 0 }];
  const img = await createImageBitmap(file);
  try {
    const { width: w, height: h } = img;
    // A long scrolling screenshot would be shrunk until nobody can read it, so it is cut into screen-sized parts that overlap a little.
    const part = h > w * 2.8 ? Math.round(w * 2.2) : h, step = part === h ? h : Math.round(part * 0.92);
    const out: Shot[] = [];
    for (let top = 0; ; top += step) {
      const height = Math.min(part, h - top), k = Math.min(1, 2576 / Math.max(w, height));
      const send = await jpeg(draw(img, 0, top, w, height, w * k, height * k), 0.86);
      out.push({ id: ++next, file, name: file.name, pdf: false, send, url: URL.createObjectURL(send), top, w, h: height });
      if (top + height >= h) return out;
    }
  } finally { img.close(); }
}

export type Cut = { blob: Blob; url: string };
/** The smallest photo our server takes: products, then gallery. */
const MIN = { item: [200, 200], photo: [300, 200] } as const, MAX = { item: 800, photo: 1600 } as const;

/** Cuts photos out of the originals. Gives null for one too small to look good. */
export async function cutAll(shots: Shot[], wanted: { crop: Crop | null; as: "item" | "photo" }[]): Promise<(Cut | null)[]> {
  const out: (Cut | null)[] = wanted.map(() => null);
  for (const file of new Set(shots.filter((s) => !s.pdf).map((s) => s.file))) {
    const mine = wanted.flatMap((w, i) => (w.crop && shots[w.crop.file]?.file === file ? [{ ...w, crop: w.crop, i }] : []));
    if (!mine.length) continue;
    const img = await createImageBitmap(file); // One open at a time: a phone has little memory.
    for (const { crop, as, i } of mine) {
      const s = shots[crop.file], w = crop.w * s.w, h = crop.h * s.h;
      const need = Math.max(MIN[as][0] / w, MIN[as][1] / h);
      if (need > 1.6) continue;
      const k = Math.max(need, Math.min(1, MAX[as] / Math.max(w, h)));
      const blob = await jpeg(draw(img, crop.x * s.w, s.top + crop.y * s.h, w, h, Math.ceil(w * k), Math.ceil(h * k)), 0.9);
      out[i] = { blob, url: URL.createObjectURL(blob) };
    }
    img.close();
  }
  return out;
}
