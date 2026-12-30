/** Things owners print. Sizes in millimetres of one piece; `sheet` is how many come on an A4 page. */
export const PRINT_FORMATS = ["poster", "card", "sticker"] as const;
export type PrintFormat = (typeof PRINT_FORMATS)[number];
export const PRINT_SIZES: Record<PrintFormat, { w: number; h: number; sheet: number }> = {
  poster: { w: 210, h: 297, sheet: 1 },
  card: { w: 105, h: 148.5, sheet: 2 },
  sticker: { w: 85, h: 85, sheet: 6 },
};
export const isPrintFormat = (s: unknown): s is PrintFormat => (PRINT_FORMATS as readonly unknown[]).includes(s);

/** What the headline invites people to do, and the part of the page the code opens. */
export const PRINT_SAYS = { page: "", menu: "#catalog", items: "#catalog", review: "#reviews" } as const;
export type PrintSay = keyof typeof PRINT_SAYS;
