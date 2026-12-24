import type { Brand } from "./brands";
import type { Block, Design } from "./design";
import { isShared } from "./lookalike";

/**
 * Which links on a brand's page visitors may see. A page is checked by a person when it goes live. From the first
 * edit after that, `ok_links` holds the links that were there, and any new address waits until an admin agrees.
 */

/** Two addresses are the same link whatever their "www", http or closing slash. */
export function linkKey(url: string): string {
  try { const u = new URL(url); return u.host.replace(/^www\./, "") + u.pathname.replace(/\/+$/, "") + u.search + u.hash; } catch { return ""; }
}

const OPENS = new Set(["telegram", "website", "link"]);

/** The outside addresses in a page's design. YouTube videos play on the page itself and are left out. */
export function pageLinks(design: Design, blocks: Block[]): string[] {
  const all = [...design.buttons.filter((b) => OPENS.has(b.kind)).map((b) => b.value), design.notice.url, ...blocks.filter((b) => b.kind !== "video").map((b) => b.data.url ?? "")];
  return [...new Set(all.filter(Boolean))];
}

/** The same page without the links that don't pass. */
export function onlyLinks(design: Design, blocks: Block[], pass: (url: string) => boolean): { design: Design; blocks: Block[] } {
  const keep = (url: string) => (!url || pass(url) ? url : "");
  return {
    design: { ...design, buttons: design.buttons.map((b) => (OPENS.has(b.kind) ? { ...b, value: keep(b.value) } : b)), notice: { ...design.notice, url: keep(design.notice.url) } },
    blocks: blocks.map((b) => (b.kind !== "video" && b.data.url ? { ...b, data: { ...b.data, url: keep(b.data.url) } } : b)),
  };
}

const list = (s: string | null | undefined): string[] | null => { try { const v = JSON.parse(s ?? "null"); return Array.isArray(v) ? v : null; } catch { return null; } };

type Checked = Pick<Brand, "status" | "website" | "socials" | "ok_links">;

/** The page's checked addresses: its website, its social links and what `ok_links` holds. */
export const checkedLinks = (b: Checked): string[] =>
  [...new Set([b.website, ...Object.values(JSON.parse(b.socials || "{}") as Record<string, string>)].map(linkKey).concat(list(b.ok_links) ?? []).filter(Boolean))];

/** Tells whether visitors may see a link on this brand's page: a checked one, or any page of a website whose front page was checked. */
export function linkCheck(b: Checked): (url: string) => boolean {
  if (b.status === "draft" || !list(b.ok_links)) return () => true;
  const known = new Set(checkedLinks(b));
  return (url) => {
    if (known.has(linkKey(url))) return true;
    try { const host = new URL(url).host.replace(/^www\./, ""); return known.has(host) && !isShared(host); } catch { return false; }
  };
}
