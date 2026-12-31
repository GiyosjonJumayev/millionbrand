import type { Brand } from "./brands";
import type { Block, Design, PageButton } from "./design";
import { isShared } from "./lookalike";

/**
 * Which links on a brand's page visitors may see. A page is checked by a person when it goes live. From the first
 * edit after that, `ok_links` holds the links that were there, and any new address waits until an admin agrees.
 */

/** A phone or WhatsApp number as a link, so numbers are checked the way links are. */
export const telLink = (number: string | null | undefined) => (number?.trim() ? `tel:${number.trim()}` : "");
export const isTel = (url: string) => url.startsWith("tel:");

/**
 * Two addresses are the same link whatever their "www", http or closing slash, and two numbers are the same whatever
 * their spaces or a missing Uzbek country code. Words beside a number count, so nothing can be slipped in there.
 */
export function linkKey(url: string): string {
  if (isTel(url)) {
    const text = url.slice(4), digits = text.replace(/\D/g, "").replace(/^998(?=\d{9}$)/, "");
    return `tel:${digits}${/[^\d\s()+.-]/.test(text) ? ` ${text.toLowerCase().replace(/[\d\s()+.-]/g, "")}` : ""}`;
  }
  try { const u = new URL(url); return u.host.replace(/^www\./, "") + u.pathname.replace(/\/+$/, "") + u.search + u.hash; } catch { return ""; }
}

const OPENS = new Set(["telegram", "website", "link"]);
const DIALS = new Set(["call", "whatsapp"]);
const target = (b: PageButton) => (OPENS.has(b.kind) ? b.value : DIALS.has(b.kind) ? telLink(b.value) : "");

/** The outside addresses and numbers in a page's design. YouTube videos play on the page itself and are left out. */
export function pageLinks(design: Design, blocks: Block[]): string[] {
  const all = [...design.buttons.map(target), design.notice.url, ...blocks.filter((b) => b.kind !== "video").map((b) => b.data.url ?? "")];
  return [...new Set(all.filter(Boolean))];
}

/** The same page without the links that don't pass. */
export function onlyLinks(design: Design, blocks: Block[], pass: (url: string) => boolean): { design: Design; blocks: Block[] } {
  const keep = (url: string) => (!url || pass(url) ? url : "");
  return {
    design: { ...design, buttons: design.buttons.map((b) => (target(b) && !pass(target(b)) ? { ...b, value: "" } : b)), notice: { ...design.notice, url: keep(design.notice.url) } },
    blocks: blocks.map((b) => (b.kind !== "video" && b.data.url ? { ...b, data: { ...b.data, url: keep(b.data.url) } } : b)),
  };
}

const list = (s: string | null | undefined): string[] | null => { try { const v = JSON.parse(s ?? "null"); return Array.isArray(v) ? v : null; } catch { return null; } };

type Checked = Pick<Brand, "status" | "website" | "socials" | "phone" | "whatsapp" | "ok_links">;

/** The page's checked addresses: its website, social links and numbers, and what `ok_links` holds. */
export const checkedLinks = (b: Checked): string[] =>
  [...new Set([b.website, telLink(b.phone), telLink(b.whatsapp), ...Object.values(JSON.parse(b.socials || "{}") as Record<string, string>)].map(linkKey).concat(list(b.ok_links) ?? []).filter(Boolean))];

/** Tells whether visitors may see a link on this brand's page: a checked one, or any page of a website whose front page was checked. */
export function linkCheck(b: Checked): (url: string) => boolean {
  if (b.status === "draft" || !list(b.ok_links)) return () => true;
  const known = new Set(checkedLinks(b));
  return (url) => {
    if (known.has(linkKey(url))) return true;
    try { const host = new URL(url).host.replace(/^www\./, ""); return known.has(host) && !isShared(host); } catch { return false; }
  };
}

// ---------- Contacts inside a text ----------

const LINKY = /https?:|www\.|t\.me|\w\.(?:com|uz|ru|net|org|info|xyz|me|io|kz|kg|tr)\b|(?:^|\s)@\w{4,}/i;
/** Phone and card numbers, told apart from prices such as "1 500 000" and from dates. */
function hasNumber(s: string) {
  const runs = s.replace(/\b\d{1,2}\.\d{1,2}\.\d{2,4}\b/g, " ").match(/\+?\d(?:[ \t().\-–]{0,2}\d){8,}/g) ?? [];
  return runs.some((r) => r.startsWith("+") || r.split(/[-–]/).some((x) => !/^\s*\d{1,3}(?:[ .]\d{3}){0,3}\s*$/.test(x) || x.replace(/\D/g, "").length > 10));
}
/** Whether a text holds a link, an @name, or a phone or card number. Those need an admin's check before many people see them. */
export const hasContact = (s: string) => LINKY.test(s) || hasNumber(s);
