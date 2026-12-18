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
