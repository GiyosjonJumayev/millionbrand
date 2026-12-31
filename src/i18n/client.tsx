"use client";

import { createContext, useContext } from "react";
import type { Dict } from "./dict/en";
import { href as h, type Locale } from "./config";

/** `base`: the main site, on a page that is shown on its owner's own web address. */
type Ctx = { lang: Locale; t: Dict; base?: string };
const I18n = createContext<Ctx | null>(null);

export function I18nProvider({ lang, t, base, children }: Ctx & { children: React.ReactNode }) {
  return <I18n.Provider value={{ lang, t, base }}>{children}</I18n.Provider>;
}

/** The current language, its dictionary, and a helper that prefixes paths with it. */
export function useI18n() {
  const c = useContext(I18n);
  if (!c) throw new Error("useI18n outside I18nProvider");
  return { ...c, href: (path: string) => (c.base ?? "") + h(c.lang, path) };
}
