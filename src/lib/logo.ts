import fs from "node:fs";
import path from "node:path";
import { UPLOAD_DIR } from "./db";
import { HttpError } from "./auth";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Builds a simple geometric logo for sample brands (never used for real advertisers). */
export function sampleLogoSvg(name: string, color: string, style: number): string {
  const initials = name
    .split(/\s+/)
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const marks = [
    `<circle cx="128" cy="128" r="84" fill="#fff" opacity=".18"/><text x="128" y="152" font-size="76" text-anchor="middle" fill="#fff" font-family="Arial, Helvetica, sans-serif" font-weight="800">${esc(initials)}</text>`,
    `<rect x="52" y="52" width="152" height="152" rx="36" fill="none" stroke="#fff" stroke-width="14"/><text x="128" y="150" font-size="64" text-anchor="middle" fill="#fff" font-family="Arial, Helvetica, sans-serif" font-weight="800">${esc(initials)}</text>`,
    `<path d="M128 36 L220 128 L128 220 L36 128 Z" fill="#fff"/><text x="128" y="150" font-size="60" text-anchor="middle" fill="${color}" font-family="Arial, Helvetica, sans-serif" font-weight="800">${esc(initials[0])}</text>`,
    `<rect x="0" y="168" width="256" height="88" fill="#000" opacity=".18"/><text x="128" y="132" font-size="96" text-anchor="middle" fill="#fff" font-family="Georgia, serif" font-weight="700" font-style="italic">${esc(initials[0])}</text><text x="128" y="222" font-size="26" text-anchor="middle" fill="#fff" font-family="Arial, Helvetica, sans-serif" font-weight="700" letter-spacing="2">${esc(name.split(" ")[0].slice(0, 10).toUpperCase())}</text>`,
    `<circle cx="96" cy="110" r="46" fill="#fff"/><circle cx="160" cy="110" r="46" fill="#fff" opacity=".6"/><text x="128" y="214" font-size="34" text-anchor="middle" fill="#fff" font-family="Arial, Helvetica, sans-serif" font-weight="800">${esc(name.split(" ")[0].slice(0, 9))}</text>`,
  ];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256"><rect width="256" height="256" fill="${color}"/>${marks[style % marks.length]}</svg>`;
}

/** One or two letters for a business without a logo. */
export function initials(name: string) {
  const w = name.replace(/["'«»“”‘’`]/g, "").split(/[\s\-]+/).filter((x) => /[\p{L}\p{N}]/u.test(x));
  return (w.length > 1 ? w[0][0] + w[1][0] : (w[0] ?? "?").slice(0, 1)).toUpperCase();
}

/** Stands in for a logo until the owner uploads one: the business's initials on a plain colour, never its real mark. */
export function initialsSvg(name: string, color: string) {
  const text = initials(name);
  const fill = /^#[0-9a-f]{6}$/i.test(color) ? color : "#475569";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256"><rect width="256" height="256" fill="${fill}"/><text x="128" y="164" font-size="${text.length > 1 ? 100 : 124}" text-anchor="middle" fill="#fff" font-family="Arial, Helvetica, sans-serif" font-weight="700">${esc(text)}</text></svg>`;
}

export function saveSampleLogo(brandId: number, svg: string): string {
  const file = `brand-${brandId}-sample.svg`;
  fs.writeFileSync(path.join(UPLOAD_DIR, file), svg);
  return file;
}

const ACCEPTED = new Set(["image/png", "image/jpeg", "image/webp", "image/gif"]);
const MAX_BYTES = 3 * 1024 * 1024;

/**
 * Validates an uploaded logo and stores an optimized 512px WebP. Re-encoding strips
 * metadata and any payload hidden in the original file. SVG is refused because it can carry script.
 */
export async function processLogoUpload(brandId: number, file: File): Promise<{ file: string; color: string }> {
  if (!ACCEPTED.has(file.type)) throw new HttpError(400, "Logo must be a PNG, JPG, WebP or GIF image.");
  if (file.size > MAX_BYTES) throw new HttpError(400, "Logo must be 3 MB or smaller.");
  const sharp = (await import("sharp")).default;
  const input = Buffer.from(await file.arrayBuffer());
  let meta;
  try {
    meta = await sharp(input).metadata();
  } catch {
    throw new HttpError(400, "That file is not a readable image.");
  }
  if (!meta.width || !meta.height || meta.width < 64 || meta.height < 64)
    throw new HttpError(400, "Logo must be at least 64 x 64 pixels.");
  const out = await sharp(input)
    .resize(512, 512, { fit: "contain", background: { r: 255, g: 255, b: 255, alpha: 1 } })
    .flatten({ background: "#ffffff" })
    .webp({ quality: 88 })
    .toBuffer();
  const { dominant } = await sharp(input).stats();
  const color = "#" + [dominant.r, dominant.g, dominant.b].map((v) => v.toString(16).padStart(2, "0")).join("");
  const name = `brand-${brandId}-${Date.now()}.webp`;
  fs.writeFileSync(path.join(UPLOAD_DIR, name), out);
  return { file: name, color };
}
