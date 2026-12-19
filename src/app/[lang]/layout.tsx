import type { Metadata, Viewport } from "next";
import { Inter, Outfit } from "next/font/google";
import "../globals.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { RefCapture } from "@/components/RefCapture";
import { I18nProvider } from "@/i18n/client";
import { LOCALES } from "@/i18n/config";
import { langOf, alternates } from "@/i18n/server";

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "cyrillic"] });
const outfit = Outfit({ variable: "--font-outfit", subsets: ["latin"], weight: ["500", "700", "800"] });

export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export const viewport: Viewport = { themeColor: "#0d1d5c" };

export async function generateMetadata(props: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang, t } = await langOf(props.params);
  return {
    metadataBase: new URL(process.env.SITE_URL ?? "http://localhost:3000"),
    title: { default: t.meta.title, template: "%s · Million Brands" },
    description: t.meta.description,
    openGraph: { title: "Million Brands", description: t.meta.tagline, type: "website", locale: lang },
    alternates: alternates(lang, "/"),
    applicationName: "Million Brands",
    appleWebApp: { capable: true, title: "Million Brands", statusBarStyle: "default" },
    icons: { apple: "/icons/apple-touch-icon.png" },
  };
}

export default async function RootLayout(props: LayoutProps<"/[lang]">) {
  const { lang, t } = await langOf(props.params);
  return (
    <html lang={lang} className={`${inter.variable} ${outfit.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans">
        <I18nProvider lang={lang} t={t}>
          <a href="#main" className="sr-only z-50 rounded-lg bg-ink px-4 py-2 text-white focus:not-sr-only focus:fixed focus:left-3 focus:top-3">{t.a11y.skip}</a>
          <Header lang={lang} t={t} />
          <main id="main" tabIndex={-1} className="flex-1 outline-none">{props.children}</main>
          <Footer lang={lang} t={t} />
          <RefCapture />
        </I18nProvider>
      </body>
    </html>
  );
}
