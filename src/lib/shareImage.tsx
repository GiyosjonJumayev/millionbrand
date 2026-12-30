import fs from "node:fs";
import path from "node:path";
import { ImageResponse } from "next/og";
import { UPLOAD_DIR } from "./db";
import type { Brand } from "./brands";
import { initials } from "./logo";
import { HEX, mix } from "./design";
import type { ShareFormat } from "./shareFormats";
import { SHARE_SIZES } from "./shareFormats";
import type { Dict } from "@/i18n/dict/en";

/*
 * Ready-made pictures an owner posts on Telegram and Instagram: their logo as a tile lifted out of the wall.
 * Drawn on the server from our own font files, so they look the same on a host with no fonts installed.
 */

const NAVY = "#0d1d5c", DEEP = "#081440", SUN = "#ffc21a";

type Font = { name: string; data: Buffer; weight: 500 | 800; style: "normal" };
let loaded: Font[] | undefined;
const SUBSETS = ["latin", "latin-ext", "cyrillic", "cyrillic-ext"];
/**
 * Inter, also for headings: the renderer draws the kerning of Outfit (the site's heading font) without counting it,
 * which leaves holes after words such as "We’re". Each alphabet is its own file; listing their names in the font
 * stack lets the renderer pick per letter.
 */
function fonts(): Font[] {
  if (loaded) return loaded;
  const dir = path.join(process.cwd(), "src", "assets", "fonts");
  const read = (subset: string, weight: 500 | 800): Font =>
    ({ name: `inter-${subset}`, data: fs.readFileSync(path.join(dir, `inter-${subset}-${weight}-normal.woff`)), weight, style: "normal" });
  return (loaded = SUBSETS.flatMap((s) => [read(s, 500), read(s, 800)]));
}
const FAMILY = SUBSETS.map((s) => `inter-${s}`).join(", ");

/** Only letters our fonts have: anything else (emoji, other scripts) would come out as empty boxes. */
export const drawable = (s: string) =>
  s.replace(/[^\u0020-\u007e\u00a0-\u024f\u02bb\u02bc\u0400-\u052f\u1e00-\u1eff\u2010-\u2014\u2018-\u201e\u2022\u2026\u20ac\u2116\u2122]/g, "").replace(/\s+/g, " ").trim();
const clip = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

export async function logoPng(b: Brand): Promise<Buffer | null> {
  if (!b.logo_file) return null;
  const file = path.join(UPLOAD_DIR, path.basename(b.logo_file));
  if (!fs.existsSync(file)) return null;
  const sharp = (await import("sharp")).default;
  return sharp(file, { density: 200 }).resize(720, 720, { fit: "contain", background: "#ffffff" }).flatten({ background: "#ffffff" }).png().toBuffer();
}

/** Steady per tile, so the same wall comes out every time. */
const noise = (c: number, r: number) => { const v = Math.sin(c * 127.1 + r * 311.7) * 43758.5453; return v - Math.floor(v); };

export async function shareImage(b: Brand, format: ShareFormat, onWall: boolean, address: string, t: Dict) {
  const { w, h } = SHARE_SIZES[format];
  const story = format === "story";
  const cell = 90, gap = 8;
  // Stories keep clear of the strips at the top and bottom that Instagram and Telegram cover with their own buttons.
  const tile = story ? { c: 2, r: 4, n: 8 } : { c: 1, r: 1, n: 5 };
  const rows = story ? 12 : 7;
  const tint = HEX.test(b.color.toLowerCase()) ? b.color.toLowerCase() : "#2f5bea";
  const png = await logoPng(b);
  const logo = png && `data:image/png;base64,${png.toString("base64")}`;
  const name = clip(drawable(b.name), 60);
  const headline = onWall ? t.posts.headlineWall : t.posts.headlinePage;
  /** Full size up to `fits` letters, then smaller, but never under `least`: longer text wraps instead. */
  const size = (s: string, big: number, fits: number, least: number) => Math.round(Math.max(least, Math.min(big, (big * fits) / Math.max(1, s.length))));
  const side = tile.n * cell - gap;

  const wall = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < w / cell; c++) {
    const n = noise(c, r);
    // Tiles thin out toward the words, and a few carry the brand's own colour.
    const fade = 1 - Math.max(0, r - rows * 0.6) / (rows * 0.45);
    const color = n > 0.86 ? mix(tint, NAVY, 0.25) : mix("#2f5bea", NAVY, 0.45 + n * 0.5);
    wall.push(<div key={`${r}-${c}`} style={{ position: "absolute", left: c * cell + gap / 2, top: r * cell + gap / 2, width: cell - gap, height: cell - gap, borderRadius: 12, background: color, opacity: Math.max(0, fade) }} />);
  }

  return new ImageResponse(
    (
      <div style={{ width: w, height: h, display: "flex", position: "relative", background: `linear-gradient(180deg, ${NAVY}, ${DEEP})`, color: "#ffffff", fontFamily: FAMILY, fontWeight: 500 }}>
        {wall}
        <div style={{ position: "absolute", left: tile.c * cell + gap / 2, top: tile.r * cell + gap / 2, width: side, height: side, display: "flex", alignItems: "center", justifyContent: "center", background: logo ? "#ffffff" : tint, borderRadius: 36, border: `12px solid ${SUN}`, boxShadow: "0 24px 60px rgba(0,0,0,0.45)", overflow: "hidden" }}>
          {logo
            // eslint-disable-next-line @next/next/no-img-element, jsx-a11y/alt-text
            ? <img src={logo} width={side - 64} height={side - 64} />
            : <div style={{ fontWeight: 800, fontSize: side * 0.42 }}>{drawable(initials(b.name))}</div>}
        </div>
        <div style={{ position: "absolute", left: 90, right: 90, ...(story ? { top: 1160 } : { bottom: 78 }), display: "flex", flexDirection: "column" }}>
          <div style={{ fontWeight: 800, fontSize: story ? 108 : 92, lineHeight: 1.05, letterSpacing: "-0.03em" }}>{headline}</div>
          {name && <div style={{ marginTop: story ? 28 : 20, fontWeight: 800, color: SUN, fontSize: size(name, story ? 68 : 56, 25, story ? 52 : 44), lineHeight: 1.15 }}>{name}</div>}
          <div style={{ marginTop: story ? 32 : 22, fontSize: size(address, story ? 40 : 36, 44, 28), lineHeight: 1.25, color: "#dbe5ff" }}>{address}</div>
        </div>
      </div>
    ),
    { width: w, height: h, fonts: fonts() }
  );
}
