import type { Locale } from "@/i18n/config";

/** Whole units for local currencies, cents for dollars and euros. */
export const decimalsOf = (c: string) => (c === "USD" || c === "EUR" ? 2 : 0);

const SIGN: Record<string, { uz: string; ru: string; en: string; before?: boolean }> = {
  UZS: { uz: "soʻm", ru: "сум", en: "soʻm" },
  USD: { uz: "$", ru: "$", en: "$", before: true },
  EUR: { uz: "€", ru: "€", en: "€", before: true },
  RUB: { uz: "₽", ru: "₽", en: "₽" },
  KZT: { uz: "₸", ru: "₸", en: "₸" },
  KGS: { uz: "som", ru: "сом", en: "som" },
  TRY: { uz: "₺", ru: "₺", en: "₺", before: true },
};

/**
 * A catalog price in the visitor's language: "45 000 soʻm", "45 000 сум", "45,000 soʻm", "$12.50".
 * Written out by hand rather than with Intl, so the server and every browser print exactly the same text.
 */
export function formatPrice(amount: number, currency: string, lang: Locale | string) {
  const en = lang === "en";
  const d = amount % 1 ? decimalsOf(currency) : 0;
  const [whole, frac] = Math.abs(amount).toFixed(d).split(".");
  const n = `${amount < 0 ? "-" : ""}${whole.replace(/\B(?=(\d{3})+(?!\d))/g, en ? "," : " ")}${frac ? (en ? "." : ",") + frac : ""}`;
  const s = SIGN[currency];
  if (!s) return `${n} ${currency}`;
  const sign = s[lang === "ru" ? "ru" : en ? "en" : "uz"];
  return s.before && en ? `${sign}${n}` : `${n} ${sign}`;
}
