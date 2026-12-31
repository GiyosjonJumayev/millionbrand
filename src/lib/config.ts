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

/**
 * Price steps: the unit price rises as the wall fills, and the page says so honestly
 * ("$1 per unit until 100,000 units are sold"). `until` counts units sold.
 */
export const PRICE_STEPS = [
  { until: 100_000, cents: UNIT_PRICE_CENTS },
  { until: 300_000, cents: 150 },
  { until: 600_000, cents: 200 },
  { until: TOTAL_UNITS, cents: 300 },
];
export function priceStep(sold: number) {
  const i = PRICE_STEPS.findIndex((s) => sold < s.until);
  const step = PRICE_STEPS[i === -1 ? PRICE_STEPS.length - 1 : i];
  return { unitCents: step.cents, until: step.until, left: Math.max(0, step.until - sold), next: PRICE_STEPS[i + 1]?.cents ?? null };
}

/** The centre zone: the most-seen 200 x 200 block in the middle of the wall, at twice the unit price. */
export const CENTRE = { x: 400, y: 400, w: 200, h: 200, multiplier: 2 };
export const centreOverlap = (r: { x: number; y: number; w: number; h: number }) =>
  Math.max(0, Math.min(r.x + r.w, CENTRE.x + CENTRE.w) - Math.max(r.x, CENTRE.x)) *
  Math.max(0, Math.min(r.y + r.h, CENTRE.y + CENTRE.h) - Math.max(r.y, CENTRE.y));

/** Price of a block at the given unit price, counting centre-zone units at the higher rate. */
export function quoteCents(r: { x: number; y: number; w: number; h: number }, unitCents = UNIT_PRICE_CENTS) {
  const inCentre = centreOverlap(r);
  return (units(r.w, r.h) - inCentre) * unitCents + inCentre * unitCents * CENTRE.multiplier;
}

/** Price of a package placed outside the centre zone. */
export const priceCents = (w: number, h: number, unitCents = UNIT_PRICE_CENTS) => units(w, h) * unitCents;

/** The biggest side of a spot an admin can give away: 10 x 10 units, one per business. */
export const FREE_SPOT_MAX_SIDE = 10;

/** Upgrades for brands already on the wall, per week. */
export const FEATURED_WEEK_CENTS = 4900;
export const SPONSOR_WEEK_CENTS = 9900;
/** Paid ad slots at the top of the directory: a few places per search word or business type, by the week. */
export const AD_SLOTS = 3;
export const SEARCH_AD_WEEK_CENTS = 1500;
export const CATEGORY_AD_WEEK_CENTS = 2900;
/** A featured week added at checkout, starting when the logo goes live: cheaper than buying it later. */
export const LAUNCH_BOOST_CENTS = 2900;
/** One day as "Brand of the day" on the home page, booked by date. */
export const SPOTLIGHT_DAY_CENTS = 1900;
/** Page Plus: a year of the bigger brand page (more photos and sections, cover on directory cards). */
export const PAGE_PLUS_YEAR_CENTS = 2400;
/**
 * The brand page is its own product beside the wall space. A simple page is free; the two plans are paid once for a
 * month or a year (Payme and Click have no simple recurring billing). lib/design.ts says what each plan includes.
 */
export const PAGE_PLANS = {
  plus: { month: 400, year: PAGE_PLUS_YEAR_CENTS },
  pro: { month: 900, year: 7900 },
} as const;
/** A page's own web address, such as www.mybrand.uz, for a year. The owner buys the address itself elsewhere. */
export const ADDRESS_YEAR_CENTS = 1900;
export const PLAN_DAYS = { month: 30, year: 365 } as const;
export type PaidPlan = keyof typeof PAGE_PLANS;
export type PlanPeriod = keyof typeof PLAN_DAYS;
export const PAGE_LIMITS = { free: { photos: 4, sections: 2 }, plus: { photos: 24, sections: 12 }, pro: { photos: 60, sections: 30 } } as const;
/** Products and services a brand can list on each page plan. */
export const CATALOG_LIMITS = { free: 12, plus: 120, pro: 500 } as const;
/** Import from screenshots and price lists: how much is read at once, and how often one person may ask in a day. */
export const IMPORT_MAX_FILES = 12;
export const IMPORT_MAX_TEXT = 20_000;
export const IMPORTS_A_DAY = 10;
/** The AI assistant on Page Pro pages: answers a month for each page, and the longest question, chat and owner's notes. */
export const assistantAllowance = () => Number(process.env.ASSISTANT_ANSWERS ?? 200) || 0;
export const ASSISTANT_QUESTION_MAX = 500;
export const ASSISTANT_CHAT_MAX = 20;
export const ASSISTANT_NOTES_MAX = 4000;
export const ASSISTANT_TRIES_A_DAY = 20;
/** Setting up a page for its owner: the starting price and the working days we promise. Admins change both in Admin → Page set-up. */
export const SETUP_CENTS = 1900;
export const SETUP_DAYS = 3;
/** Currencies an owner can price in. */
export const CURRENCIES = ["UZS", "USD", "EUR", "RUB", "KZT", "KGS", "TRY"] as const;
/** How far ahead a Brand of the day can be booked. */
export const SPOTLIGHT_MAX_DAYS = 60;
/** Discount in the one-time "your spot is waiting" email after an unpaid checkout. */
export const RECOVERY_PERCENT = Number(process.env.RECOVERY_PERCENT) || 10;
/** Credit each side gets when an invited business makes its first payment. */
export const REFERRAL_CREDIT_CENTS = 1000;
/**
 * The invited business must pay at least this much in real money, in one order. Both sides together get
 * $20 of credit, so a lower limit would let anyone invite themselves and earn more than they pay.
 */
export const REFERRAL_MIN_CENTS = 2000;

/**
 * So'm per US dollar for local payments (Payme, Click). Set UZS_PER_USD to the rate you
 * want to charge; each order locks the so'm amount when the spot is held.
 * The fallback is only a placeholder for development.
 */
export const uzsPerUsd = () => Number(process.env.UZS_PER_USD) || 12700;
/** Whole so'm for a price in US cents, rounded up to the next 100 so'm. */
export const centsToUzs = (cents: number, rate = uzsPerUsd()) => Math.ceil(((cents / 100) * rate) / 100) * 100;

/**
 * Locale for digits. Some browsers ship without Uzbek or Kazakh number data and fall back to "1,234.5" while the
 * server writes "1 234,5", which breaks hydration. Both write numbers the Russian way, which every browser has.
 */
export const numLocale = (locale: string) => (/^(uz|kk)/.test(locale) ? "ru-RU" : locale);

export const money = (cents: number, locale = "en-US") =>
  "$" + (cents / 100).toLocaleString(numLocale(locale), { minimumFractionDigits: cents % 100 ? 2 : 0 });

/** Category slugs. Their names in each language live in the dictionaries (t.categories). */
export const CATEGORIES = [
  "technology", "food-drink", "fashion", "travel", "health", "finance",
  "education", "home", "auto", "services", "retail", "media",
].map((slug) => ({ slug }));
