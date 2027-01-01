import { Footer } from "./Footer";
import { Header } from "./Header";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dict";

/** For a dashboard address opened by someone it isn't for: the page (not found, for example) inside the public site. */
export const PublicFrame = ({ lang, t, children }: { lang: Locale; t: Dict; children: React.ReactNode }) => (
  <div className="flex min-h-dvh flex-col"><Header lang={lang} t={t} /><div className="flex-1">{children}</div><Footer lang={lang} t={t} /></div>
);
