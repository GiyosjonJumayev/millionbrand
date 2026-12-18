import type { Metadata } from "next";
import { Inter, Outfit } from "next/font/google";
import "../globals.css";
import { Header } from "@/components/Header";
import { Footer } from "@/components/Footer";
import { I18nProvider } from "@/i18n/client";
import { LOCALES } from "@/i18n/config";
import { langOf, alternates } from "@/i18n/server";

const inter = Inter({ variable: "--font-inter", subsets: ["latin", "cyrillic"] });
const outfit = Outfit({ variable: "--font-outfit", subsets: ["latin"], weight: ["500", "700", "800"] });

export function generateStaticParams() {
  return LOCALES.map((lang) => ({ lang }));
}

export async function generateMetadata(props: LayoutProps<"/[lang]">): Promise<Metadata> {
  const { lang, t } = await langOf(props.params);
  return {
    metadataBase: new URL(process.env.SITE_URL ?? "http://localhost:3000"),
    title: { default: t.meta.title, template: "%s · Million Brands" },
    description: t.meta.description,
    openGraph: { title: "Million Brands", description: t.meta.tagline, type: "website", locale: lang },
    alternates: alternates(lang, "/"),
  };
}

export default async function RootLayout(props: LayoutProps<"/[lang]">) {
  const { lang, t } = await langOf(props.params);
  return (
    <html lang={lang} className={`${inter.variable} ${outfit.variable} h-full antialiased`}>
      <body className="min-h-full flex flex-col font-sans">
        <I18nProvider lang={lang} t={t}>
          <Header lang={lang} t={t} />
          <main className="flex-1">{props.children}</main>
          <Footer lang={lang} t={t} />
        </I18nProvider>
      </body>
    </html>
  );
}
