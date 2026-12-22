"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { LANG_COOKIE, LOCALES, LOCALE_NAMES, LOCALE_SHORT } from "@/i18n/config";
import { useI18n } from "@/i18n/client";

/** Links to the same page in each language. Clicking one remembers the choice in a cookie. */
export function LangSwitch({ dark }: { dark?: boolean }) {
  const { lang, t } = useI18n();
  const path = usePathname() ?? `/${lang}`;
  const qs = useSearchParams()?.toString();
  const rest = path.replace(new RegExp(`^/(${LOCALES.join("|")})(?=/|$)`), "");
  return (
    <nav aria-label={t.nav.language} className={`flex items-center rounded-full p-0.5 text-sm font-semibold ${dark ? "bg-white/10" : "bg-paper"}`}>
      {LOCALES.map((l) => (
        <Link key={l} prefetch={false} onClick={() => { document.cookie = `${LANG_COOKIE}=${l}; path=/; max-age=31536000; samesite=lax`; }} href={`/${l}${rest}${qs ? `?${qs}` : ""}`} hrefLang={l} lang={l} title={LOCALE_NAMES[l]} aria-current={l === lang ? "true" : undefined}
          className={`grid min-h-9 min-w-10 place-items-center rounded-full px-2 max-[350px]:min-w-8 max-[350px]:px-1 ${l === lang ? (dark ? "bg-white text-ink" : "bg-white text-ink shadow-sm") : dark ? "text-white/70 hover:text-white" : "text-muted hover:text-ink"}`}>
          {LOCALE_SHORT[l]}
        </Link>
      ))}
    </nav>
  );
}
