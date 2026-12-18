import Link from "next/link";
import { Suspense } from "react";
import { currentUser } from "@/lib/auth";
import { href, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dict";
import { Mark } from "./Mark";
import { SignOut } from "./SignOut";
import { LangSwitch } from "./LangSwitch";

export async function Header({ lang, t }: { lang: Locale; t: Dict }) {
  const user = await currentUser();
  const h = (p: string) => href(lang, p);
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-white/95 backdrop-blur">
      <div className="wrap flex h-16 items-center gap-3 sm:gap-5">
        <Link href={h("/")} className="flex shrink-0 items-center gap-2 font-display text-[19px] font-extrabold tracking-tight text-ink">
          <Mark /> <span className="hidden sm:inline">Million <span className="text-brand-600">Brands</span></span>
        </Link>
        <form action={h("/brands")} className="relative hidden min-w-0 max-w-sm flex-1 md:block">
          <label htmlFor="hq" className="sr-only">{t.nav.searchLabel}</label>
          <input id="hq" name="q" placeholder={t.nav.search} className="input !min-h-10 !rounded-full !pl-10 !bg-paper" />
          <svg className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
        </form>
        <nav className="ml-auto hidden items-center gap-5 text-[15px] font-medium text-muted xl:flex">
          <Link href={h("/brands")} className="hover:text-ink">{t.nav.directory}</Link>
          <Link href={h("/#pricing")} className="hover:text-ink">{t.nav.pricing}</Link>
          <Link href={h("/#how")} className="hover:text-ink">{t.nav.how}</Link>
        </nav>
        <div className="ml-auto flex shrink-0 items-center gap-2 xl:ml-0">
          <Link href={h("/saved")} aria-label={t.nav.saved} title={t.nav.saved} className="hidden h-10 w-10 place-items-center rounded-full text-muted hover:bg-paper hover:text-ink sm:grid">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 21s-7.5-4.6-9.5-9.2C1 8.3 3.4 4.5 7 4.5c2.1 0 3.6 1.1 5 3 1.4-1.9 2.9-3 5-3 3.6 0 6 3.8 4.5 7.3C19.5 16.4 12 21 12 21z" /></svg>
          </Link>
          <Suspense><LangSwitch /></Suspense>
          {user ? (
            <>
              {user.role === "admin" && <Link href={h("/admin")} className="btn btn-ghost hidden lg:inline-flex">{t.nav.admin}</Link>}
              <Link href={h("/dashboard")} className="btn btn-ghost hidden sm:inline-flex">{t.nav.dashboard}</Link>
              <SignOut />
            </>
          ) : (
            <Link href={h("/login")} className="btn btn-ghost hidden sm:inline-flex">{t.nav.signIn}</Link>
          )}
          <Link href={h("/advertise")} className="btn btn-primary">{t.nav.getSpot}</Link>
        </div>
      </div>
    </header>
  );
}
