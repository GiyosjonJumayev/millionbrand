// Languages of Million Brands. Uzbek (Latin script) is the default.
export const LOCALES = ["uz", "ru", "en"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "uz";
export const LANG_COOKIE = "mb_lang";

export const LOCALE_NAMES: Record<Locale, string> = { uz: "O‘zbekcha", ru: "Русский", en: "English" };
export const LOCALE_SHORT: Record<Locale, string> = { uz: "UZ", ru: "RU", en: "EN" };
/** Locale tags for Intl number and date formatting. */
export const INTL: Record<Locale, string> = { uz: "uz-UZ", ru: "ru-RU", en: "en-US" };

export const isLocale = (s: unknown): s is Locale => typeof s === "string" && (LOCALES as readonly string[]).includes(s);

/** Prefixes an app path with the language: href("en", "/brands") -> "/en/brands". */
export const href = (lang: Locale, path = "/") => `/${lang}${path === "/" ? "" : path}`;

/** Fills {name} placeholders in a translated string. */
export const fill = (s: string, vars: Record<string, string | number>) =>
  s.replace(/\{(\w+)\}/g, (_, k) => (k in vars ? String(vars[k]) : `{${k}}`));

/** Picks the best supported language from an Accept-Language header. */
export function negotiate(header: string | null): Locale {
  if (!header) return DEFAULT_LOCALE;
  const prefs = header
    .split(",")
    .map((p) => {
      const [tag, q] = p.trim().split(";q=");
      return { lang: tag.toLowerCase().slice(0, 2), q: q ? Number(q) : 1 };
    })
    .sort((a, b) => b.q - a.q);
  for (const p of prefs) if (isLocale(p.lang)) return p.lang;
  return DEFAULT_LOCALE;
}

export const num = (n: number, lang: Locale) => n.toLocaleString(INTL[lang]);

/** Parses SQLite "YYYY-MM-DD HH:MM:SS" (UTC) and ISO timestamps. */
export const parseTime = (s: string) => new Date(s.includes("T") ? s : s.replace(" ", "T") + "Z").getTime();

/** "3 hours ago" in the page language. */
export function ago(s: string, lang: Locale, now = Date.now()) {
  const sec = Math.round((parseTime(s) - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(INTL[lang], { numeric: "auto" });
  const a = Math.abs(sec);
  if (a < 60) return rtf.format(sec, "second");
  if (a < 3600) return rtf.format(Math.round(sec / 60), "minute");
  if (a < 86400) return rtf.format(Math.round(sec / 3600), "hour");
  return rtf.format(Math.round(sec / 86400), "day");
}

/** A length of time such as "2 h 5 min", in the page language. */
export function duration(ms: number, lang: Locale) {
  const min = Math.max(0, Math.round(ms / 60000));
  const nf = (n: number, unit: "hour" | "minute" | "day") => new Intl.NumberFormat(INTL[lang], { style: "unit", unit, unitDisplay: "narrow" }).format(n);
  if (min < 60) return nf(min, "minute");
  if (min < 48 * 60) return `${nf(Math.floor(min / 60), "hour")} ${nf(min % 60, "minute")}`;
  return nf(Math.round(min / 1440), "day");
}
