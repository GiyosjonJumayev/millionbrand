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

export const money = (cents: number) =>
  "$" + (cents / 100).toLocaleString("en-US", { minimumFractionDigits: cents % 100 ? 2 : 0 });

export const CATEGORIES = [
  { slug: "technology", name: "Technology" },
  { slug: "food-drink", name: "Food & drink" },
  { slug: "fashion", name: "Fashion" },
  { slug: "travel", name: "Travel & hospitality" },
  { slug: "health", name: "Health & beauty" },
  { slug: "finance", name: "Finance" },
  { slug: "education", name: "Education" },
  { slug: "home", name: "Home & construction" },
  { slug: "auto", name: "Automotive" },
  { slug: "services", name: "Business services" },
  { slug: "retail", name: "Retail" },
  { slug: "media", name: "Media & entertainment" },
];

export const categoryName = (slug: string) => CATEGORIES.find((c) => c.slug === slug)?.name ?? slug;
