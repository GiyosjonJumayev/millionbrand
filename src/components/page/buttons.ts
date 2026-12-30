import type { Dict } from "@/i18n/dict/en";
import { fill } from "@/i18n/config";
import { isEmpty, type Block, type ButtonKind, type Design, type PageButton } from "@/lib/design";
import type { PageData, ReadyButton } from "./types";

/** Where a button leads: its own value, or the brand's contact details. `null` when there is nothing to open yet. */
export function targetOf(b: PageButton, p: PageData, blocks: Block[]): string | null {
  const telegram = p.socials.find(([k]) => k === "telegram")?.[1] ?? "";
  switch (b.kind) {
    case "message": return p.unclaimed ? null : "";
    case "call": { const n = b.value || p.phone; return n ? `tel:${n.replace(/[^\d+]/g, "")}` : null; }
    case "whatsapp": { const n = (b.value || p.whatsapp).replace(/\D/g, ""); return n ? `https://wa.me/${n}` : null; }
    case "telegram": { const n = b.value || telegram; return n ? (/^https?:/.test(n) ? n : `https://t.me/${n.replace(/^@/, "")}`) : null; }
    case "email": { const n = b.value || (p.unclaimed ? "" : p.email); return n ? `mailto:${n}` : null; }
    case "website": return b.value || p.website || null;
    case "map": return p.address || p.city ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(p.place)}` : null;
    case "order": return p.items.length && blocks.some((x) => x.kind === "catalog" && x.on) ? "#catalog" : null;
    case "book":
      if (p.booking && blocks.some((x) => x.kind === "booking" && x.on)) return "#book";
      return blocks.some((x) => x.kind === "form" && x.on && !isEmpty(x)) ? "#request" : null;
    case "vcard": return p.phone || p.email || p.website ? "" : null;
    case "link": return b.value && b.label ? b.value : null;
  }
}

/** The words on a button when the owner hasn't chosen their own. */
export const buttonName = (kind: ButtonKind, t: Dict) => (t.builder.buttonNames as Record<ButtonKind, string>)[kind];

export function readyButtons(design: Design, p: PageData, blocks: Block[], t: Dict): ReadyButton[] {
  const long: Partial<Record<ButtonKind, string>> = {
    website: t.brand.visit, message: t.brand.contact, call: fill(t.brand.callBtn, { phone: p.phone }), whatsapp: t.page.whatsappBtn, map: t.page.map,
  };
  return design.buttons.flatMap((b) => {
    const href = targetOf(b, p, blocks);
    if (href === null) return [];
    const label = b.label || buttonName(b.kind, t);
    const full = b.kind === "call" && b.value ? fill(t.brand.callBtn, { phone: b.value }) : long[b.kind];
    return [{ id: b.id, kind: b.kind, label, long: b.label || full || label, href }];
  });
}
