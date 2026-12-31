import { notFound } from "next/navigation";
import { getDict } from "./dict";
import { isLocale, LOCALES, href, type Locale } from "./config";

/** Reads and validates the [lang] segment; unknown languages 404. */
export async function langOf(params: Promise<{ lang: string }>): Promise<{ lang: Locale; t: ReturnType<typeof getDict> }> {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();
  return { lang, t: getDict(lang) };
}

/** The same for a page on its owner's own web address, where each language is one path. */
export const ownAlternates = (url: string, lang: Locale) => ({
  canonical: `${url}/${lang}`,
  languages: Object.fromEntries([...LOCALES.map((l) => [l, `${url}/${l}`]), ["x-default", `${url}/`]]),
});

/** hreflang alternates for a page path, for search engines. */
export const alternates = (lang: Locale, path: string) => ({
  canonical: href(lang, path),
  languages: Object.fromEntries([...LOCALES.map((l) => [l, href(l, path)]), ["x-default", href("uz", path)]]),
});
