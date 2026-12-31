import type { Viewport } from "next";
import "../../../globals.css";
import { I18nProvider } from "@/i18n/client";
import { langOf } from "@/i18n/server";
import { siteUrl } from "@/lib/mail";
import { inter, outfit } from "../../../fonts";

export const viewport: Viewport = { themeColor: "#ffffff" };

/** A page on its owner's own web address (src/proxy.ts leads here): no menu, no footer and no other brands. */
export default async function OwnAddressLayout(props: LayoutProps<"/site/[lang]/[slug]">) {
  const { lang, t } = await langOf(props.params);
  return (
    <html lang={lang} className={`${inter.variable} ${outfit.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col font-sans">
        <I18nProvider lang={lang} t={t} base={siteUrl()}>
          <a href="#main" className="sr-only z-50 rounded-lg bg-ink px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3">{t.a11y.skip}</a>
          {props.children}
        </I18nProvider>
      </body>
    </html>
  );
}
