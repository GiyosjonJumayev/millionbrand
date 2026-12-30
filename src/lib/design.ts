/**
 * The page engine's rules, shared by the public page, the editor and the API: page types, looks, sections, buttons,
 * and which page plan each of them belongs to. No database here, so the editor's live preview runs the same code.
 *
 * An owner may try anything in the editor. What their plan doesn't include is kept but not shown to visitors:
 * `effective` and `publicBlocks` decide what visitors see, `needs` tells the owner what is missing.
 */

export type Plan = "free" | "plus" | "pro";
export const RANK: Record<Plan, number> = { free: 0, plus: 1, pro: 2 };
const covers = (plan: Plan, needed: Plan | undefined) => RANK[plan] >= RANK[needed ?? "free"];

export const PAGE_TYPES = ["company", "shop", "menu", "services", "portfolio", "event", "links", "showcase", "landing"] as const;
export type PageType = (typeof PAGE_TYPES)[number];
export const HEROES = ["banner", "center", "poster", "split"] as const;
export type Hero = (typeof HEROES)[number];
export const LAYOUTS = ["side", "wide", "narrow"] as const;
export type Layout = (typeof LAYOUTS)[number];
export const CATALOG_VIEWS = ["cards", "grid", "menu"] as const;
export type CatalogView = (typeof CATALOG_VIEWS)[number];
export const PHOTO_VIEWS = ["grid", "large"] as const;
export type PhotoView = (typeof PHOTO_VIEWS)[number];
export const FILLS = ["solid", "gradient", "dots", "lines"] as const;
export type Fill = (typeof FILLS)[number];
export const FONTS = ["modern", "classic", "simple"] as const;
export type Font = (typeof FONTS)[number];
export const CORNERS = ["round", "soft", "square"] as const;
export type Corners = (typeof CORNERS)[number];

/** Sections every page can have, filled from the brand's own data. */
export const BUILTIN = ["offers", "about", "photos", "catalog", "booking", "reviews", "contact"] as const;
/** Sections the owner adds and writes, as many as the plan holds. */
export const CUSTOM = ["text", "cards", "steps", "faq", "numbers", "team", "banner", "video", "event", "form"] as const;
export type BuiltinKind = (typeof BUILTIN)[number];
export type CustomKind = (typeof CUSTOM)[number];
export type BlockKind = BuiltinKind | CustomKind;
export const isBuiltin = (k: string): k is BuiltinKind => (BUILTIN as readonly string[]).includes(k);
export const isCustom = (k: string): k is CustomKind => (CUSTOM as readonly string[]).includes(k);

export type BlockItem = { title: string; text: string; photo?: string };
export type BlockData = { photo?: string; items?: BlockItem[]; url?: string; label?: string; at?: string; place?: string };
export type Block = { id: string; kind: BlockKind; on: boolean; title: string; body: string; data: BlockData };

export const BUTTONS = ["message", "call", "whatsapp", "telegram", "website", "map", "order", "book", "email", "vcard", "link"] as const;
export type ButtonKind = (typeof BUTTONS)[number];
export type PageButton = { id: string; kind: ButtonKind; label: string; value: string };
export const MAX_BUTTONS = 8;

export type Notice = { on: boolean; text: string; url: string; label: string; until: string };
export type Design = {
  type: PageType; hero: Hero; layout: Layout; catalog: CatalogView; photos: PhotoView;
  bg: string; bg2: string; fill: Fill;
  /** Empty: the brand's own colour, taken from its logo. */
  accent: string;
  font: Font; corners: Corners;
  buttons: PageButton[];
  /** Keep the first buttons at the bottom of the screen on phones. */
  bar: boolean;
  notice: Notice;
};

// ---------- What each plan includes ----------

export const TYPE_PLAN: Record<PageType, Plan> = {
  company: "free", links: "free", showcase: "free", shop: "plus", menu: "plus", services: "plus", portfolio: "plus", event: "plus", landing: "pro",
};
export const BLOCK_PLAN: Partial<Record<BlockKind, Plan>> = { numbers: "plus", team: "plus", banner: "plus", video: "plus", event: "plus", form: "plus", booking: "plus" };
export const BUTTON_PLAN: Partial<Record<ButtonKind, Plan>> = { book: "plus", link: "plus" };
export const LOOK_PLAN: Record<string, Plan> = {
  "hero.split": "plus", "catalog.grid": "plus", "catalog.menu": "plus", "photos.large": "plus",
  "font.classic": "plus", "font.simple": "plus", "corners.soft": "plus", "corners.square": "plus",
  "fill.gradient": "pro", "fill.dots": "pro", "fill.lines": "pro",
};
/** Colours on the free page; any other colour comes with Page Plus. */
export const BG_PRESETS = ["#ffffff", "#f6f8fc", "#fff7e8", "#eef7f0", "#fdf0f3", "#eef3ff", "#111827", "#231815"];
export const ACCENT_PRESETS = ["#1f47d6", "#0f766e", "#15803d", "#b91c1c", "#c2410c", "#a21caf", "#334155", "#ffc21a"];

// ---------- Page types ----------

type Preset = { hero: Hero; layout: Layout; catalog: CatalogView; photos: PhotoView; order: BlockKind[]; buttons: ButtonKind[] };
/** Built-in sections missing from `order` are switched off for that type. */
export const PRESETS: Record<PageType, Preset> = {
  company: { hero: "banner", layout: "side", catalog: "cards", photos: "grid", order: ["offers", "about", "photos", "catalog", "booking", "reviews", "contact"], buttons: ["website", "message", "call", "whatsapp", "map"] },
  shop: { hero: "banner", layout: "wide", catalog: "grid", photos: "grid", order: ["offers", "catalog", "booking", "steps", "about", "photos", "reviews", "contact"], buttons: ["order", "telegram", "call", "message", "map"] },
  menu: { hero: "banner", layout: "wide", catalog: "menu", photos: "grid", order: ["offers", "catalog", "photos", "about", "booking", "form", "reviews", "contact"], buttons: ["order", "call", "book", "map", "whatsapp"] },
  services: { hero: "split", layout: "wide", catalog: "cards", photos: "grid", order: ["about", "catalog", "booking", "steps", "offers", "form", "photos", "reviews", "faq", "contact"], buttons: ["book", "call", "whatsapp", "message"] },
  portfolio: { hero: "center", layout: "wide", catalog: "cards", photos: "large", order: ["photos", "about", "catalog", "booking", "reviews", "contact"], buttons: ["message", "telegram", "whatsapp", "call"] },
  event: { hero: "poster", layout: "wide", catalog: "cards", photos: "grid", order: ["event", "about", "steps", "offers", "photos", "booking", "form", "faq", "contact"], buttons: ["book", "map", "call", "telegram"] },
  links: { hero: "center", layout: "narrow", catalog: "cards", photos: "grid", order: ["about", "booking"], buttons: ["whatsapp", "telegram", "call", "website", "map", "vcard"] },
  showcase: { hero: "poster", layout: "wide", catalog: "cards", photos: "large", order: ["about", "photos"], buttons: ["website"] },
  landing: { hero: "split", layout: "wide", catalog: "grid", photos: "grid", order: ["event", "offers", "cards", "catalog", "booking", "form", "reviews", "faq", "contact"], buttons: ["book", "call", "whatsapp"] },
};

/** The page type that usually suits a kind of business, offered first in the editor. */
export const TYPE_FOR: Record<string, PageType> = {
  "food-drink": "menu", retail: "shop", fashion: "shop", home: "shop", services: "services", health: "services", education: "services",
  auto: "services", travel: "services", finance: "company", technology: "company", media: "portfolio",
};

export const button = (kind: ButtonKind): PageButton => ({ id: kind, kind, label: "", value: "" });
export const defaultDesign = (): Design => ({
  type: "company", hero: "banner", layout: "side", catalog: "cards", photos: "grid",
  bg: "#ffffff", bg2: "#dbe5ff", fill: "solid", accent: "", font: "modern", corners: "round",
  buttons: PRESETS.company.buttons.map(button), bar: true,
  notice: { on: false, text: "", url: "", label: "", until: "" },
});
export const builtin = (kind: BuiltinKind, on = true): Block => ({ id: kind, kind, on, title: "", body: "", data: {} });
export const emptyBlock = (kind: CustomKind, id: string): Block => ({ id, kind, on: true, title: "", body: "", data: {} });
const newId = () => `n${Math.random().toString(36).slice(2, 9)}`;

/** Puts built-in sections that a saved page doesn't mention where the standard page has them. */
export function withBuiltins(rows: Block[]): Block[] {
  if (!rows.some((r) => isBuiltin(r.kind))) {
    const own = rows.filter((r) => isCustom(r.kind));
    return [builtin("offers"), builtin("about"), builtin("photos"), ...own, builtin("catalog"), builtin("booking"), builtin("reviews"), builtin("contact")];
  }
  const out = [...rows, ...BUILTIN.filter((k) => k !== "booking" && !rows.some((r) => r.kind === k)).map((k) => builtin(k))];
  // Pages saved before booking existed get it above the request form, else above the reviews or contacts.
  if (!out.some((r) => r.kind === "booking")) {
    const at = ["form", "reviews", "contact"].map((k) => out.findIndex((r) => r.kind === k)).find((i) => i >= 0);
    out.splice(at ?? out.length, 0, builtin("booking"));
  }
  return out;
}

/** YouTube links in any of their forms give the 11-character video id. */
export const youtubeId = (url: string | undefined) =>
  /^https?:\/\/(?:www\.|m\.)?(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|shorts\/|embed\/|live\/))([\w-]{11})(?:[?&#/]|$)/.exec(url ?? "")?.[1] ?? null;

/** A request form nobody has written anything in. Once customers can book a time, it only repeats that, so it is not shown. */
export const plainForm = (b: Block) => b.kind === "form" && !b.title && !b.body && !b.data.label && !b.data.items?.length;

/** A section the owner has not filled in yet: visitors never see it. */
export function isEmpty(b: Block): boolean {
  const items = (b.data.items ?? []).filter((i) => i.title.trim());
  switch (b.kind) {
    case "text": return !b.body.trim();
    case "cards": case "steps": case "faq": case "numbers": case "team": return !items.length;
    case "banner": return !b.title.trim();
    case "video": return !youtubeId(b.data.url);
    case "event": return !b.title.trim() || !b.data.at;
    default: return false;
  }
}

/**
 * Rearranges a page for another type. Everything the owner wrote stays; sections the type suggests are added empty,
 * and suggestions left empty from the type before are taken away.
 */
export function applyType(design: Design, blocks: Block[], type: PageType): { design: Design; blocks: Block[] } {
  const p = PRESETS[type];
  const kept = blocks.filter((b) => isBuiltin(b.kind) || b.kind === "form" || !isEmpty(b));
  const pool = kept.filter((b) => b.kind !== "form" || p.order.includes("form") || !!b.title || !!b.body);
  const next: Block[] = [];
  const take = (b: Block) => { pool.splice(pool.indexOf(b), 1); return b; };
  for (const k of p.order) {
    const have = pool.find((b) => b.kind === k);
    if (have) next.push({ ...take(have), on: true });
    else if (isCustom(k)) next.push(emptyBlock(k, newId()));
    else next.push(builtin(k));
  }
  const own = pool.filter((b) => isCustom(b.kind));
  const contact = next.findIndex((b) => b.kind === "contact");
  next.splice(contact < 0 ? next.length : contact, 0, ...own);
  for (const k of BUILTIN) if (!next.some((b) => b.kind === k)) next.push(builtin(k, false));
  const edited = design.buttons.filter((b) => b.label || b.value);
  const buttons = [
    ...p.buttons.map((k) => edited.find((b) => b.kind === k) ?? button(k)),
    ...edited.filter((b) => b.kind === "link" || !p.buttons.includes(b.kind)),
  ].slice(0, MAX_BUTTONS);
  return { design: { ...design, type, hero: p.hero, layout: p.layout, catalog: p.catalog, photos: p.photos, buttons }, blocks: next };
}

// ---------- What visitors see on a plan ----------

const noticeLive = (n: Notice, today: string) => n.on && !!n.text.trim() && (!n.until || n.until >= today);

/** The design with everything above the plan put back to its free setting. */
export function effective(d: Design, plan: Plan, today = new Date().toISOString().slice(0, 10)): Design {
  const base = defaultDesign();
  const pick = <K extends "hero" | "catalog" | "photos" | "font" | "corners" | "fill">(k: K): Design[K] =>
    covers(plan, LOOK_PLAN[`${k}.${d[k]}`]) ? d[k] : base[k];
  const typed = covers(plan, TYPE_PLAN[d.type]);
  const anyColour = covers(plan, "plus");
  return {
    ...d,
    type: typed ? d.type : "company",
    layout: d.layout,
    hero: pick("hero"), catalog: pick("catalog"), photos: pick("photos"), font: pick("font"), corners: pick("corners"), fill: pick("fill"),
    bg: anyColour || BG_PRESETS.includes(d.bg) ? d.bg : base.bg,
    accent: !d.accent || anyColour || ACCENT_PRESETS.includes(d.accent) ? d.accent : "",
    buttons: d.buttons.filter((b) => covers(plan, BUTTON_PLAN[b.kind])),
    notice: covers(plan, "pro") && noticeLive(d.notice, today) ? d.notice : { ...d.notice, on: false },
  };
}

/** The sections visitors see: switched on, filled in, in the plan, and within its number of own sections. */
export function publicBlocks(blocks: Block[], plan: Plan, maxOwn: number): Block[] {
  let own = 0;
  return blocks.filter((b) => {
    if (!b.on || isEmpty(b) || !covers(plan, BLOCK_PLAN[b.kind])) return false;
    return !isCustom(b.kind) || ++own <= maxOwn;
  });
}

export type Need = { what: "type" | "look" | "colour" | "fill" | "notice" | "button" | "block" | "count"; kind?: string; plan: Plan };
/** Everything on the page that visitors can't see on this plan, and the plan that shows it. */
export function needs(d: Design, blocks: Block[], plan: Plan, limits: Record<Plan, { sections: number }>): Need[] {
  const out: Need[] = [];
  const add = (n: Need) => { if (!covers(plan, n.plan) && !out.some((o) => o.what === n.what && o.kind === n.kind)) out.push(n); };
  add({ what: "type", kind: d.type, plan: TYPE_PLAN[d.type] });
  for (const k of ["hero", "catalog", "photos", "font", "corners"] as const) add({ what: "look", plan: LOOK_PLAN[`${k}.${d[k]}`] ?? "free" });
  add({ what: "fill", plan: LOOK_PLAN[`fill.${d.fill}`] ?? "free" });
  if (!BG_PRESETS.includes(d.bg) || (d.accent && !ACCENT_PRESETS.includes(d.accent))) add({ what: "colour", plan: "plus" });
  for (const b of d.buttons) add({ what: "button", kind: b.kind, plan: BUTTON_PLAN[b.kind] ?? "free" });
  if (d.notice.on && d.notice.text.trim()) add({ what: "notice", plan: "pro" });
  const filled = blocks.filter((b) => b.on && !isEmpty(b));
  for (const b of filled) add({ what: "block", kind: b.kind, plan: BLOCK_PLAN[b.kind] ?? "free" });
  const own = filled.filter((b) => isCustom(b.kind)).length;
  if (own > limits[plan].sections) add({ what: "count", plan: own > limits.plus.sections ? "pro" : "plus" });
  return out;
}

// ---------- Colours ----------

export const HEX = /^#[0-9a-f]{6}$/;
const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const hex = (c: number[]) => "#" + c.map((x) => Math.round(Math.min(255, Math.max(0, x))).toString(16).padStart(2, "0")).join("");
/** `a` with `t` (0 to 1) of `b` mixed in. */
export const mix = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t)); };
const lum = (h: string) => { const [r, g, b] = rgb(h).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a: string, b: string) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const INK = "#0b1220";
const readableOn = (bg: string) => (contrast("#ffffff", bg) >= contrast(INK, bg) ? "#ffffff" : INK);
/** `c` moved toward black or white until text in it can be read on every one of `on` (WCAG AA). */
function readable(c: string, on: string[]) {
  const to = readableOn(on[0]);
  for (let t = 0; t <= 1; t += 0.05) { const m = mix(c, to, t); if (on.every((b) => contrast(m, b) >= 4.5)) return m; }
  return to;
}

/** The gradient's second colour, held close enough to the first that one text colour reads on both. */
function gradientEnd(d: Design, bg: string) {
  if (d.fill !== "gradient" || !HEX.test(d.bg2)) return bg;
  for (let t = 0; t < 1; t += 0.1) {
    const end = mix(d.bg2, bg, t);
    if ([INK, "#ffffff"].some((c) => contrast(c, bg) >= 4.5 && contrast(c, end) >= 4.5)) return end;
  }
  return bg;
}

const FONT_STACK: Record<Font, string | null> = {
  modern: null,
  classic: "Georgia, 'Times New Roman', 'Noto Serif', serif",
  simple: "var(--font-inter), ui-sans-serif, system-ui, sans-serif",
};
const RADIUS: Record<Corners, [btn: string, card: string]> = { round: [".75rem", "1rem"], soft: [".4rem", ".5rem"], square: ["0", "0"] };

/**
 * CSS variables that recolour everything inside a brand page. Text, lines and cards are worked out from the
 * background, and the button colour is adjusted where it is used as text, so any choice stays readable.
 */
export function themeVars(d: Design, brandColor: string): Record<string, string> {
  const bg = HEX.test(d.bg) ? d.bg : "#ffffff";
  const accent = HEX.test(d.accent) ? d.accent : HEX.test(brandColor.toLowerCase()) ? brandColor.toLowerCase() : "#1f47d6";
  const far = gradientEnd(d, bg);
  const ink = Math.min(contrast(INK, bg), contrast(INK, far)) >= Math.min(contrast("#ffffff", bg), contrast("#ffffff", far)) ? INK : "#ffffff";
  const dark = ink === "#ffffff";
  const surface = dark ? mix(bg, "#ffffff", 0.08) : "#ffffff";
  const text = readable(accent, [surface, bg, far]);
  const on = readableOn(accent);
  const v: Record<string, string> = {
    "--color-ink": ink, "--on-ink": dark ? INK : "#ffffff",
    "--color-muted": readable(mix(ink, bg, 0.35), [bg, surface, far]),
    "--color-line": mix(ink, bg, 0.86), "--color-paper": mix(ink, bg, dark ? 0.9 : 0.95),
    "--surface": surface, "--accent": accent, "--accent-hover": mix(accent, on === "#ffffff" ? "#000000" : "#ffffff", 0.15), "--on-accent": on,
    "--color-brand-50": mix(surface, accent, 0.07), "--color-brand-100": mix(surface, accent, 0.15), "--color-brand-200": mix(surface, accent, 0.35),
    "--color-brand-500": text, "--color-brand-600": text, "--color-brand-700": text,
    "--r-btn": RADIUS[d.corners][0], "--r-card": RADIUS[d.corners][1],
  };
  if (dark) Object.assign(v, { "--color-emerald-700": "#6ee7b7", "--color-red-700": "#fca5a5" });
  const f = FONT_STACK[d.font];
  if (f) v["--font-display"] = f;
  if (d.font === "classic") v["--font-sans"] = f!;
  return v;
}

/** The page background itself. */
export function background(d: Design): Record<string, string> {
  const bg = HEX.test(d.bg) ? d.bg : "#ffffff";
  const line = mix(bg, readableOn(bg) === "#ffffff" ? "#ffffff" : "#000000", 0.09);
  if (d.fill === "gradient") return { background: `linear-gradient(170deg, ${bg}, ${gradientEnd(d, bg)})` };
  if (d.fill === "dots") return { background: `radial-gradient(${line} 1.5px, transparent 1.5px) 0 0 / 22px 22px, ${bg}` };
  if (d.fill === "lines") return { background: `linear-gradient(${line} 1px, transparent 1px) 0 0 / 32px 32px, linear-gradient(90deg, ${line} 1px, transparent 1px) 0 0 / 32px 32px, ${bg}` };
  return { background: bg };
}
