// Shared constants used by both server and client code.

/** The wall is a square grid of GRID x GRID advertising units (1,000,000 units). */
export const GRID = 1000;
export const TOTAL_UNITS = GRID * GRID;

/** Base price of one unit, in US cents. */
export const UNIT_PRICE_CENTS = 100;

/** How long a reservation holds inventory before it is released. */
export const RESERVATION_MINUTES = 15;

export type Package = {
  id: string;
  name: string;
  w: number;
  h: number;
  blurb: string;
};

/** Launch packages from the concept document. Every package is a rectangle on the wall. */
export const PACKAGES: Package[] = [
  { id: "starter", name: "Starter", w: 1, h: 1, blurb: "A single pixel of fame. Great for testing." },
  { id: "small", name: "Small", w: 2, h: 2, blurb: "Visible when visitors zoom in." },
  { id: "medium", name: "Medium", w: 5, h: 5, blurb: "A clear logo at normal zoom." },
  { id: "business", name: "Business", w: 10, h: 10, blurb: "A good size for local shops and services." },
  { id: "premium", name: "Premium", w: 20, h: 20, blurb: "Readable from across the wall." },
  { id: "enterprise", name: "Enterprise", w: 40, h: 25, blurb: "A wide banner block for national brands." },
  { id: "landmark", name: "Landmark", w: 100, h: 100, blurb: "10,000 units. A landmark you can see from the whole wall." },
];

export const units = (w: number, h: number) => w * h;
export const priceCents = (w: number, h: number) => units(w, h) * UNIT_PRICE_CENTS;

/**
 * So'm per US dollar for local payments (Payme, Click). Set UZS_PER_USD to the rate you
 * want to charge; each order locks the so'm amount when the spot is held.
 * The fallback is only a placeholder for development.
 */
export const uzsPerUsd = () => Number(process.env.UZS_PER_USD) || 12700;
/** Whole so'm for a price in US cents, rounded up to the next 100 so'm. */
export const centsToUzs = (cents: number, rate = uzsPerUsd()) => Math.ceil(((cents / 100) * rate) / 100) * 100;

export const money = (cents: number, locale = "en-US") =>
  "$" + (cents / 100).toLocaleString(locale, { minimumFractionDigits: cents % 100 ? 2 : 0 });

/** Category slugs. Their names in each language live in the dictionaries (t.categories). */
export const CATEGORIES = [
  "technology", "food-drink", "fashion", "travel", "health", "finance",
  "education", "home", "auto", "services", "retail", "media",
].map((slug) => ({ slug }));
