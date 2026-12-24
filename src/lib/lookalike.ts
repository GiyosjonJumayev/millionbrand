import { cyrToLat } from "@/i18n/translit";

/**
 * Finds names made to look like another one: other letters that look the same (Сlick with a Cyrillic С), numbers for
 * letters (g00gle), spaces or doubled letters (Pay Me, Uzumm), the name in Cyrillic, and one wrong letter in longer
 * names. It only raises a hand: a person decides.
 */

/** Well-known names a small business is unlikely to own, each with other spellings people use for it. */
const FAMOUS: string[][] = [
  ["Coca-Cola", "koka kola"], ["Pepsi"], ["Apple"], ["Samsung"], ["Nike"], ["Adidas"], ["McDonald's", "mcdonald", "makdonald"], ["KFC"], ["Google", "gugl"], ["Microsoft"],
  ["Amazon"], ["Facebook"], ["Instagram"], ["Telegram"], ["WhatsApp"], ["YouTube"], ["TikTok"], ["Visa"], ["Mastercard"], ["Louis Vuitton"],
  ["Gucci"], ["Chanel"], ["Zara"], ["IKEA"], ["Toyota"], ["Chevrolet"], ["UzAuto"], ["Uzum"], ["Payme"], ["Click"], ["Uzcard"], ["Humo"], ["Paynet"],
  ["Beeline", "bilayn"], ["Ucell"], ["Mobiuz"], ["Uzmobile"], ["Artel"], ["Korzinka"], ["Makro"], ["Havas"], ["Yandex", "yandeks"], ["Wildberries", "vayldberriz"], ["Ozon"],
  ["AliExpress"], ["Texnomart"], ["Mediapark"], ["Uzbekistan Airways"], ["Kapitalbank"], ["Hamkorbank"], ["Ipoteka Bank"], ["Anorbank"], ["TBC Bank"],
];

// Cyrillic letters that look like Latin ones, used to disguise a Latin name.
const TWIN: Record<string, string> = { а: "a", в: "b", с: "c", е: "e", ё: "e", н: "h", і: "i", ј: "j", к: "k", м: "m", о: "o", р: "p", ѕ: "s", т: "t", у: "y", х: "x" };
const DIGIT: Record<string, string> = { "0": "o", "1": "l", "3": "e", "4": "a", "5": "s", "7": "t", $: "s", "@": "a" };

const latin = (s: string) => s.replace(/[^a-z0-9]/g, "");
/** The ways a word can be read: written out in Latin, by the look of its letters, and with numbers as letters. */
function readings(word: string): string[] {
  const w = word.normalize("NFKC").toLowerCase().replace(/['’‘ʼ`]/g, "");
  const bare = (s: string) => s.normalize("NFKD").replace(/\p{M}/gu, "");
  const out = new Set([bare(cyrToLat(w)), [...bare(w)].map((c) => TWIN[c] ?? c).join("")]);
  if (/\p{L}/u.test(w)) for (const r of [...out]) {
    const plain = [...r].map((c) => DIGIT[c] ?? c).join("");
    out.add(plain);
    out.add(r.replace(/1/g, "i").replace(/[03457$@]/g, (c) => DIGIT[c]));
  }
  return [...out].map(latin).filter(Boolean);
}

const single = (s: string) => s.replace(/(.)\1+/g, "$1");

/** Whether two words are at most one typing slip apart (a letter added, missing, changed, or two swapped). */
function oneSlip(a: string, b: string) {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  const rest = (x: string, y: string) => x === y;
  return rest(a.slice(i + 1), b.slice(i + 1)) || rest(a.slice(i), b.slice(i + 1)) || rest(a.slice(i + 1), b.slice(i))
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && rest(a.slice(i + 2), b.slice(i + 2)));
}

const alike = (a: string, b: string) => a === b || (b.length >= 4 && single(a) === single(b)) || (b.length >= 6 && oneSlip(a, b));

const split = (s: string) => s.split(/[^\p{L}\p{M}\p{N}$@'’‘ʼ`]+/u).filter(Boolean).slice(0, 20);

/** Every one, two and three words in a row, each in all its readings. */
function phrases(name: string): string[] {
  const w = split(name);
  const out = new Set<string>();
  for (let i = 0; i < w.length; i++) for (let n = 1; n <= 3 && i + n <= w.length; n++) for (const r of readings(w.slice(i, i + n).join(""))) out.add(r);
  return [...out];
}

const MARKS = FAMOUS.map(([name, ...other]) => ({ name, forms: [name, ...other].map((x) => latin(x.toLowerCase())) }));

/** Well-known names this one looks like. */
export function famousLike(name: string): string[] {
  const p = phrases(name);
  return MARKS.filter((m) => m.forms.some((f) => p.some((x) => alike(x, f) || (f.length >= 6 && x.startsWith(f))))).map((m) => m.name);
}

/** Whether two whole names look the same. */
export function sameLook(a: string, b: string): boolean {
  const x = readings(split(a).join("")), y = readings(split(b).join(""));
  return x.some((i) => y.some((j) => i.length >= 3 && alike(i, j)));
}

/** Sites where anyone can have a page, so the address itself says nothing about who owns it. */
const SHARED = ["instagram.com", "facebook.com", "t.me", "telegram.me", "youtube.com", "youtu.be", "linkedin.com", "x.com", "twitter.com", "tiktok.com", "wa.me", "whatsapp.com", "google.com", "uzum.uz", "olx.uz", "taplink.cc", "linktr.ee", "bit.ly"];
export const isShared = (host: string) => SHARED.some((s) => host === s || host.endsWith(`.${s}`));

/** The part of a web address its owner chose, as words: "https://www.uzum-shop.com/a" gives "uzum shop". */
export function siteWords(url: string): string {
  try {
    const host = new URL(url).hostname.replace(/^www\./, "");
    return isShared(host) ? "" : host.split(".").slice(0, -1).join(" ").replace(/-/g, " ");
  } catch { return ""; }
}
