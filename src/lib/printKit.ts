import fs from "node:fs";
import path from "node:path";
import * as fontkit from "fontkit";
import PDFDocument from "pdfkit";
import QRCode from "qrcode";
import type { Brand } from "./brands";
import { publicCatalog } from "./catalog";
import { contrast, HEX, mix } from "./design";
import { initials } from "./logo";
import { publicPage } from "./pages";
import { PRINT_SAYS, PRINT_SIZES, type PrintFormat, type PrintSay } from "./printFormats";
import { drawable, logoPng } from "./shareImage";
import type { Dict } from "@/i18n/dict/en";
import type { Locale } from "@/i18n/config";

/*
 * Posters, table cards and stickers with the brand's QR code, as A4 PDFs an owner prints at home or takes to a print
 * shop. Everything is drawn once as shapes in millimetres, letters included, so the preview (SVG) and the print (PDF)
 * are the same drawing, it stays sharp at any size, and no printer needs our fonts.
 */

const A4 = { w: 210, h: 297 };
const INK = "#0b1220", MUTED = "#5b6478", LINE = "#c9cfdb", SUN = "#ffc21a", BLUE = "#1f47d6";

type Matrix = [number, number, number, number, number, number];
type Shape =
  | { t: "path"; d: string; fill: string }
  | { t: "dash"; x1: number; y1: number; x2: number; y2: number }
  | { t: "img"; png: Buffer; x: number; y: number; w: number }
  | { t: "group"; m: Matrix; kids: Shape[] };

// ---------- Letters ----------

type Weight = 500 | 800;
const SUBSETS = ["latin", "latin-ext", "cyrillic", "cyrillic-ext"];
const loaded = new Map<Weight, fontkit.Font[]>();
/** Inter, one file per alphabet. */
function fonts(weight: Weight) {
  let list = loaded.get(weight);
  if (!list) {
    const dir = path.join(process.cwd(), "src", "assets", "fonts");
    list = SUBSETS.map((s) => fontkit.create(fs.readFileSync(path.join(dir, `inter-${s}-${weight}-normal.woff`))) as fontkit.Font);
    loaded.set(weight, list);
  }
  return list;
}

/** The text split into stretches that one font file can draw. Spaces stay with the letters before them. */
function runs(s: string, weight: Weight) {
  const out: { font: fontkit.Font; text: string }[] = [];
  for (const ch of s) {
    const last = out.at(-1);
    const font = last && ch === " " ? last.font : fonts(weight).find((f) => f.hasGlyphForCodePoint(ch.codePointAt(0)!));
    if (!font) continue;
    if (last?.font === font) last.text += ch; else out.push({ font, text: ch });
  }
  return out;
}

/** Big letters sit closer together. */
const tracking = (weight: Weight) => (weight === 800 ? -0.02 : 0);

function setLine(s: string, size: number, weight: Weight) {
  let x = 0;
  const glyphs: { glyph: fontkit.Glyph; x: number; k: number }[] = [];
  for (const { font, text } of runs(s, weight)) {
    const k = size / font.unitsPerEm;
    const run = font.layout(text);
    run.glyphs.forEach((glyph, i) => {
      glyphs.push({ glyph, x: x + run.positions[i].xOffset * k, k });
      x += run.positions[i].xAdvance * k + tracking(weight) * size;
    });
  }
  return { width: x, glyphs };
}
const widthOf = (s: string, size: number, weight: Weight) => setLine(s, size, weight).width;

/** One line of text; `y` is the line the letters stand on. */
function text(s: string, x: number, y: number, size: number, weight: Weight, fill: string, align: "left" | "center" | "right" = "left"): Shape {
  const { width, glyphs } = setLine(s, size, weight);
  const x0 = align === "center" ? x - width / 2 : align === "right" ? x - width : x;
  return { t: "path", fill, d: glyphs.map((g) => g.glyph.path.scale(g.k, -g.k).translate(x0 + g.x, y).toSVG()).join("") };
}

function wrap(s: string, size: number, weight: Weight, width: number) {
  const lines: string[] = [];
  for (const word of s.split(" ")) {
    const joined = lines.length ? `${lines.at(-1)} ${word}` : word;
    if (lines.length && widthOf(joined, size, weight) <= width) lines[lines.length - 1] = joined;
    else lines.push(word);
  }
  return lines;
}

/** The largest size, from `big` down to `least`, at which the text fits; past that it is cut short. */
function fitText(s: string, big: number, least: number, weight: Weight, width: number, maxLines: number, height = Infinity) {
  for (let size = big; size >= least; size *= 0.96) {
    const lines = wrap(s, size, weight, width);
    if (lines.length <= maxLines && lines.length * size * 1.12 <= height && lines.every((l) => widthOf(l, size, weight) <= width)) return { size, lines };
  }
  const lines = wrap(s, least, weight, width);
  const kept = lines.slice(0, maxLines);
  if (lines.length > maxLines) kept[maxLines - 1] += "…";
  return {
    size: least,
    lines: kept.map((l) => { while (widthOf(l, least, weight) > width) l = l.replace(/.…?$/u, "") + "…"; return l; }),
  };
}

/** Lines of text centred on the height `mid`. */
function block(s: string, x: number, mid: number, f: { big: number; least: number; width: number; lines: number; height?: number }, weight: Weight, fill: string, align: "left" | "center"): Shape[] {
  if (!s) return [];
  const { size, lines } = fitText(s, f.big, f.least, weight, f.width, f.lines, f.height);
  const step = size * 1.12;
  // Capitals are about 0.73 of the size tall, so this centres what the eye sees.
  const first = mid - ((lines.length - 1) * step) / 2 + size * 0.365;
  return lines.map((l, i) => text(l, x, first + i * step, size, weight, fill, align));
}

// ---------- Shapes ----------

const n = (v: number) => +v.toFixed(3);
const box = (x: number, y: number, w: number, h: number, r: number, fill: string): Shape => ({
  t: "path", fill,
  d: `M${n(x + r)} ${n(y)}h${n(w - 2 * r)}a${r} ${r} 0 0 1 ${r} ${r}v${n(h - 2 * r)}a${r} ${r} 0 0 1 ${-r} ${r}h${n(2 * r - w)}a${r} ${r} 0 0 1 ${-r} ${-r}v${n(2 * r - h)}a${r} ${r} 0 0 1 ${r} ${-r}z`,
});

/** The code as one shape, with the empty margin of 4 squares that phones need inside `size`. */
function qr(url: string, x: number, y: number, size: number): Shape {
  // Level Q still reads with a quarter of the code dirty or torn, which happens to stickers.
  const { size: count, data } = QRCode.create(url, { errorCorrectionLevel: "Q" }).modules;
  const k = size / (count + 8);
  let d = "";
  for (let r = 0; r < count; r++) for (let c = 0; c < count; c++) {
    if (!data[r * count + c]) continue;
    let len = 1;
    while (c + len < count && data[r * count + c + len]) len++;
    d += `M${n(x + (c + 4) * k)} ${n(y + (r + 4) * k)}h${n(len * k)}v${n(k)}h${n(-len * k)}z`;
    c += len;
  }
  return { t: "path", d, fill: INK };
}

/** Our mark: a tile of the wall with one tile lifted out (the same drawing as components/Mark.tsx). */
function mark(x: number, y: number, size: number): Shape {
  const kids: Shape[] = [box(0, 0, 32, 32, 8, BLUE)];
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
    if (r !== 0 || c !== 2) kids.push(box(6 + c * 7, 6 + r * 7, 6, 6, 1.5, mix(BLUE, "#ffffff", 0.55 + 0.15 * ((r + c) % 3))));
  }
  kids.push(box(21, 3, 8, 8, 2, SUN));
  return { t: "group", m: [size / 32, 0, 0, size / 32, x, y], kids };
}

// ---------- The three pieces ----------

type Art = { name: string; first: string; logo: Buffer | null; tint: string; on: string; edge: string; url: string; address: string; headline: string; hint: string };

/** Steady per tile, so the same poster comes out every time. */
const noise = (c: number, r: number) => { const v = Math.sin(c * 127.1 + r * 311.7) * 43758.5453; return v - Math.floor(v); };

function wallTiles(a: Art, x: number, y: number, cell: number, cols: number, rows: number, skip: (c: number, r: number) => boolean, fade: (r: number) => number): Shape[] {
  const out: Shape[] = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const strength = fade(r);
    if (skip(c, r) || strength <= 0) continue;
    const v = noise(c, r);
    const fill = mix(a.tint, v > 0.5 ? "#ffffff" : "#000000", (0.05 + 0.16 * Math.abs(v - 0.5) * 2) * strength);
    out.push(box(x + (c + 0.05) * cell, y + (r + 0.05) * cell, cell * 0.9, cell * 0.9, cell * 0.14, fill));
  }
  return out;
}

function logoTile(a: Art, x: number, y: number, size: number, outlined: boolean): Shape[] {
  const r = size * 0.14;
  if (!a.logo) return [box(x, y, size, size, r, outlined ? a.tint : "#ffffff"), ...block(a.first, x + size / 2, y + size / 2, { big: size * 0.44, least: 2, width: size * 0.8, lines: 1 }, 800, outlined ? a.on : INK, "center")];
  const line = size * 0.012, pad = size * 0.08;
  return [
    ...(outlined ? [box(x, y, size, size, r, LINE), box(x + line, y + line, size - 2 * line, size - 2 * line, r - line, "#ffffff")] : [box(x, y, size, size, r, "#ffffff")]),
    { t: "img", png: a.logo, x: x + pad, y: y + pad, w: size - 2 * pad },
  ];
}

/** The A4 poster. The table card is the same drawing at half size, with its small letters made larger by `small`. */
function poster(a: Art, small: number): Shape[] {
  const cell = 10, px = 10, py = 54, cols = 19, rows = 20;
  const q = { c: 3, r: 6, n: 13 };
  const qx = px + q.c * cell, qy = py + q.r * cell, qs = q.n * cell;
  const footer = 276;
  const brandSize = 6.4 * small, markSize = 13 * small;
  const brandWidth = widthOf("Million Brands", brandSize, 800);
  const left = 190 - brandWidth - markSize - 3 * small - 8;
  const address = fitText(a.address, 6.4 * small, 3.6 * small, 800, left, 1);
  const hint = fitText(a.hint, 4.9 * small, 3.8 * small, 500, left, 1);
  return [
    ...logoTile(a, 10, 10, 36, true),
    ...block(a.name, 53, 28, { big: 19, least: 9, width: 147, lines: 3, height: 43 }, 800, INK, "left"),
    box(px, py, cols * cell, rows * cell, 8, a.tint),
    ...wallTiles(a, px, py, cell, cols, rows,
      (c, r) => (c >= q.c && c < q.c + q.n && r >= q.r && r < q.r + q.n) || ((c === 0 || c === cols - 1) && (r === 0 || r === rows - 1)),
      (r) => Math.min(1, Math.max(0, (r - 5) / 5))),
    ...block(a.headline, 105, py + 29, { big: 23, least: 10, width: 168, lines: 2 }, 800, a.on, "center"),
    box(qx, qy, qs, qs, 7, a.edge),
    box(qx + 3, qy + 3, qs - 6, qs - 6, 4.5, "#ffffff"),
    qr(a.url, qx + 3, qy + 3, qs - 6),
    text(address.lines[0], 10, footer - 1 * small, address.size, 800, INK),
    text(hint.lines[0], 10, footer + 6.6 * small, hint.size, 500, MUTED),
    text("Million Brands", 200, footer + brandSize * 0.365, brandSize, 800, INK, "right"),
    mark(200 - brandWidth - 3 * small - markSize, footer - markSize / 2, markSize),
  ];
}

function sticker(a: Art): Shape[] {
  const s = PRINT_SIZES.sticker.w, cell = s / 17;
  const q = 51, qx = (s - q) / 2, qy = 24;
  return [
    box(0, 0, s, s, 6, a.tint),
    ...wallTiles(a, 0, 0, cell, 17, 17, (c, r) => c > 2 && c < 14 && r > 3, (r) => (r > 14 ? 0 : Math.min(1, Math.max(0, (r - 4) / 4)))),
    ...logoTile(a, 6, 5, 16, false),
    ...block(a.headline, 25.5, 13, { big: 8.4, least: 4, width: 54, lines: 2 }, 800, a.on, "left"),
    box(qx, qy, q, q, 3.4, a.edge),
    box(qx + 1.3, qy + 1.3, q - 2.6, q - 2.6, 2.1, "#ffffff"),
    qr(a.url, qx + 1.3, qy + 1.3, q - 2.6),
    ...block(a.address, s / 2, 80, { big: 3.6, least: 2.4, width: 73, lines: 1 }, 800, a.on, "center"),
  ];
}

const move = (x: number, y: number, kids: Shape[], k = 1): Shape => ({ t: "group", m: [k, 0, 0, k, x, y], kids });

function sheet(format: PrintFormat, piece: Shape[]): Shape[] {
  if (format === "poster") return piece;
  if (format === "card") {
    // Two cards side by side. The upper half is upside down, so a card folded in the middle reads from both sides.
    const { w, h } = PRINT_SIZES.card;
    const back: Shape = { t: "group", m: [-1, 0, 0, -1, w, h], kids: piece };
    return [
      ...[0, w].flatMap((x) => [move(x, 0, [back]), move(x, h, piece)]),
      { t: "dash", x1: w, y1: 0, x2: w, y2: A4.h },
      { t: "dash", x1: 0, y1: h, x2: A4.w, y2: h },
    ];
  }
  const { w, h } = PRINT_SIZES.sticker, gap = 8;
  const x0 = (A4.w - 2 * w - gap) / 2, y0 = (A4.h - 3 * h - 2 * gap) / 2;
  return [0, 1, 2].flatMap((r) => [0, 1].map((c) => move(x0 + c * (w + gap), y0 + r * (h + gap), piece)));
}

// ---------- Output ----------

function svg(shapes: Shape[]): string {
  return shapes.map((s) => {
    switch (s.t) {
      case "path": return `<path fill="${s.fill}" d="${s.d}"/>`;
      case "dash": return `<path stroke="${LINE}" stroke-width=".25" stroke-dasharray="2 2" d="M${s.x1} ${s.y1}L${s.x2} ${s.y2}"/>`;
      case "img": return `<image x="${s.x}" y="${s.y}" width="${s.w}" height="${s.w}" href="data:image/png;base64,${s.png.toString("base64")}"/>`;
      case "group": return `<g transform="matrix(${s.m.join(" ")})">${svg(s.kids)}</g>`;
    }
  }).join("");
}

type Pdf = InstanceType<typeof PDFDocument>;
function paint(doc: Pdf, shapes: Shape[]) {
  for (const s of shapes) {
    if (s.t === "path") { if (s.d) doc.path(s.d).fill(s.fill); }
    else if (s.t === "dash") doc.moveTo(s.x1, s.y1).lineTo(s.x2, s.y2).lineWidth(0.25).dash(2, { space: 2 }).stroke(LINE);
    else if (s.t === "img") doc.image(s.png, s.x, s.y, { width: s.w, height: s.w });
    else { doc.save(); doc.transform(...s.m); paint(doc, s.kids); doc.restore(); }
  }
}

function pdf(shapes: Shape[], title: string): Promise<Buffer> {
  return new Promise((done, fail) => {
    const doc = new PDFDocument({ size: "A4", margin: 0, info: { Title: title, Creator: "Million Brands" } });
    const parts: Buffer[] = [];
    doc.on("data", (p: Buffer) => parts.push(p)).on("end", () => done(Buffer.concat(parts))).on("error", fail);
    doc.scale(72 / 25.4);
    paint(doc, shapes);
    doc.end();
  });
}

/** What this brand's prints can invite people to do. The first one is the best fit. */
export function printSays(b: Brand, lang: Locale): PrintSay[] {
  const { design, blocks } = publicPage(b, lang);
  const shown = (kind: string) => blocks.some((x) => x.kind === kind);
  const items: PrintSay[] = shown("catalog") && publicCatalog(b, lang).length ? [design.type === "menu" ? "menu" : "items"] : [];
  return [...items, "page", ...(shown("reviews") ? ["review" as const] : [])];
}

/** `site` has no slash at its end. As "pdf": the whole A4 sheet. As "svg": one piece, for the preview. */
export async function printKit(b: Brand, format: PrintFormat, say: PrintSay, lang: Locale, site: string, t: Dict, as: "pdf" | "svg"): Promise<string | Buffer> {
  const own = b.color.toLowerCase();
  // White paper with a white panel would be no poster at all, so nearly white brand colours give way to dark ink.
  const tint = !HEX.test(own) ? BLUE : contrast(own, "#ffffff") < 1.2 ? INK : own;
  const on = contrast("#ffffff", tint) >= 3 || contrast("#ffffff", tint) >= contrast(INK, tint) ? "#ffffff" : INK;
  // A name in letters we can't draw gives way to the page's address.
  const name = drawable(b.name) || b.slug;
  const art: Art = {
    name, first: drawable(initials(name)), logo: await logoPng(b),
    tint, on, edge: contrast(tint, SUN) < 1.6 ? INK : SUN,
    url: `${site}/${lang}/b/${b.slug}${PRINT_SAYS[say]}`, address: `${new URL(site).host}/b/${b.slug}`,
    headline: t.print.says[say], hint: t.print.hint,
  };
  const piece = format === "poster" ? poster(art, 1) : format === "card" ? [move(0, 0, poster(art, 1.3), 0.5)] : sticker(art);
  if (as === "pdf") return pdf(sheet(format, piece), `${b.name} – ${t.print.formats[format]}`);
  const { w, h } = PRINT_SIZES[format];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 4}" height="${h * 4}">${format === "sticker" ? "" : `<path fill="#fff" d="M0 0h${w}v${h}H0z"/>`}${svg(piece)}</svg>`;
}
