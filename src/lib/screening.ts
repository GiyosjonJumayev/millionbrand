import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { db, UPLOAD_DIR } from "./db";
import { isUnclaimed, type Brand } from "./brands";
import { listingTwin } from "./listings";
import { famousLike, sameLook, siteWords } from "./lookalike";

/**
 * Automatic checks run before a person reviews a placement. They never reject on their
 * own: they put flags in front of the reviewer so a review takes under two minutes.
 */
export type Flag = { kind: "banned" | "trademark" | "lookalike" | "duplicate" | "blankLogo" | "noContact" | "listing"; detail: string };

// Words that mean the business is prohibited on the wall (gambling, drugs, adult, weapons,
// fake documents, pyramid schemes), in Uzbek (Latin and Cyrillic), Russian and English.
// Matched as word starts, so "casino" also catches "casinos".
const BANNED = [
  "casino", "kazino", "казино", "betting", "bukmeker", "букмекер", "1xbet", "melbet",
  "narkotik", "наркот", "cannabis", "marijuana", "марихуан", "гашиш", "спайс",
  "porn", "порно", "escort", "эскорт", "intim", "интим", "xxx",
  "weapon", "qurol", "оружи", "пистолет", "pistol",
  "diplom sotiladi", "купить диплом", "fake id", "soxta", "поддельн",
  "piramida", "пирамид", "forex signal", "obnal", "обнал",
];

const words = (s: string) => s.toLowerCase().normalize("NFKC");

function matchList(text: string, list: string[]) {
  const t = " " + words(text).replace(/[^\p{L}\p{N}\-]+/gu, " ") + " ";
  return list.filter((w) => t.includes(" " + w));
}

export const bannedWords = (text: string) => [...new Set(matchList(text, BANNED))];

/** A verified brand on this site that the name looks like, other than the person's own. */
export function verifiedLike(name: string, userId = 0, brandId = 0): string | null {
  const all = db().prepare("SELECT name FROM brands WHERE verified = 1 AND status = 'live' AND listing != 1 AND id != ? AND user_id != ?").all(brandId, userId) as { name: string }[];
  return all.find((b) => sameLook(name, b.name))?.name ?? null;
}

/** Returns the reasons a reviewer should look twice at this brand. */
export async function screenBrand(b: Brand): Promise<Flag[]> {
  const flags: Flag[] = [];
  const products = db().prepare("SELECT name, description FROM products_services WHERE brand_id = ?").all(b.id) as { name: string; description: string }[];
  const text = [b.name, b.tagline, b.description, b.website, b.i18n ?? "", ...products.flatMap((p) => [p.name, p.description])].join(" ");
  const banned = matchList(text, BANNED);
  if (banned.length) flags.push({ kind: "banned", detail: [...new Set(banned)].join(", ") });

  if (!b.verified) {
    const marks = [...new Set([...famousLike(b.name), ...famousLike(siteWords(b.website))])];
    if (marks.length) flags.push({ kind: "trademark", detail: marks.join(", ") });
    const twin = verifiedLike(b.name, b.user_id, b.id);
    if (twin) flags.push({ kind: "lookalike", detail: twin });
  }

  // Same name, or the same website address (host and path, so pages on shared hosts such
  // as instagram.com or t.me only match when they are the same page).
  const norm = (u: string) => { try { const x = new URL(u); return (x.hostname.replace(/^www\./, "") + x.pathname.replace(/\/+$/, "")).toLowerCase(); } catch { return ""; } };
  const mine = norm(b.website);
  const host = mine.split("/")[0];
  const same = db()
    .prepare(`SELECT name, website FROM brands WHERE id != ? AND status = 'live' AND listing != 1 AND (ulower(name) = ulower(?) OR (? != '' AND website LIKE ?)) LIMIT 50`)
    .all(b.id, b.name, host, `%${host}%`) as { name: string; website: string }[];
  const dup = same.find((o) => o.name.toLowerCase() === b.name.toLowerCase() || (mine && norm(o.website) === mine));
  if (dup) flags.push({ kind: "duplicate", detail: dup.name });

  // The same business may already have an unclaimed starter page: remove that one once this is approved.
  if (!isUnclaimed(b)) {
    const twin = listingTwin(b);
    if (twin) flags.push({ kind: "listing", detail: twin.name });
  }

  if (b.logo_file && !b.logo_file.endsWith(".svg")) {
    try {
      const st = await sharp(fs.readFileSync(path.join(UPLOAD_DIR, path.basename(b.logo_file)))).stats();
      const alpha = st.channels[3];
      const blank = st.entropy < 0.6 || (alpha && alpha.mean < 8);
      if (blank) flags.push({ kind: "blankLogo", detail: "" });
    } catch {
      flags.push({ kind: "blankLogo", detail: "" });
    }
  }

  if (!b.website && !b.email && !b.phone) flags.push({ kind: "noContact", detail: "" });
  return flags;
}
