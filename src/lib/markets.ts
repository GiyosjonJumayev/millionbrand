import type { Locale } from "@/i18n/config";
import { enabledProviders, type ProviderId } from "./payments";

/**
 * Countries Million Brands sells in (roadmap phase 7: Kazakhstan, Kyrgyzstan, Turkey after
 * Uzbekistan). A brand's market comes from its country. The market decides which payment
 * methods its checkout offers and which local currency prices are shown in next to dollars.
 *
 * Payme and Click take Uzbek cards only, so other markets pay by card through Stripe until
 * their local providers are connected (listed under `next`; each needs a merchant contract).
 * MARKETS limits which markets are open; brands elsewhere pay like the default market.
 */
export type MarketId = "UZ" | "KZ" | "KG" | "TR";

export type Market = {
  id: MarketId;
  currency: string;
  /** Local currency per US dollar: set the variable to today's rate; the number is a fallback. */
  rateEnv: string;
  fallbackRate: number;
  providers: ProviderId[];
  /** Local providers to connect next, shown to admins. */
  next: string[];
  languages: Locale[];
  /** Spellings of the country name people type, in any of our languages, lower case. */
  names: string[];
};

export const MARKETS: Record<MarketId, Market> = {
  UZ: {
    id: "UZ", currency: "UZS", rateEnv: "UZS_PER_USD", fallbackRate: 12700,
    providers: ["payme", "click", "stripe", "demo"], next: ["Uzum Bank"], languages: ["uz", "ru", "en"],
    names: ["uzbekistan", "o‘zbekiston", "o'zbekiston", "ozbekiston", "узбекистан", "ўзбекистон", "өзбекстан", "özbekistan", "uz"],
  },
  KZ: {
    id: "KZ", currency: "KZT", rateEnv: "KZT_PER_USD", fallbackRate: 520,
    providers: ["stripe", "demo"], next: ["Kaspi Pay", "Freedom Pay"], languages: ["kk", "ru", "en"],
    names: ["kazakhstan", "qozog‘iston", "qozog'iston", "казахстан", "қазақстан", "kazakistan", "kz"],
  },
  KG: {
    id: "KG", currency: "KGS", rateEnv: "KGS_PER_USD", fallbackRate: 87,
    providers: ["stripe", "demo"], next: ["Freedom Pay", "MBANK"], languages: ["ru", "en"],
    names: ["kyrgyzstan", "kyrgyz republic", "qirg‘iziston", "qirg'iziston", "киргизия", "кыргызстан", "қырғызстан", "kırgızistan", "kg"],
  },
  TR: {
    id: "TR", currency: "TRY", rateEnv: "TRY_PER_USD", fallbackRate: 43,
    providers: ["stripe", "demo"], next: ["iyzico", "PayTR"], languages: ["tr", "en"],
    names: ["turkey", "türkiye", "turkiye", "turkiya", "turkiya", "турция", "түркия", "tr"],
  },
};

/** Markets switched on with MARKETS (default: all four). Uzbekistan is always on. */
export function openMarkets(): MarketId[] {
  const raw = (process.env.MARKETS ?? "UZ,KZ,KG,TR").toUpperCase().split(",").map((s) => s.trim());
  return (Object.keys(MARKETS) as MarketId[]).filter((m) => m === "UZ" || raw.includes(m));
}

/** The market for a country as the owner typed it; Uzbekistan when unknown or not open. */
export function marketOf(country: string | null | undefined): Market {
  const c = (country ?? "").trim().toLowerCase();
  const open = openMarkets();
  const hit = (Object.values(MARKETS) as Market[]).find((m) => m.names.includes(c));
  return hit && open.includes(hit.id) ? hit : MARKETS.UZ;
}

export const rateOf = (m: Market) => Number(process.env[m.rateEnv]) || m.fallbackRate;

/** A dollar amount in the market's currency, rounded up to a whole unit. */
export const localAmount = (cents: number, m: Market) => Math.ceil((cents / 100) * rateOf(m));

/** Payment methods for a market: what the site has switched on and the market can take. */
export function providersFor(m: Market): ProviderId[] {
  return enabledProviders().filter((p) => m.providers.includes(p));
}
