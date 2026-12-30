"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Suspense } from "react";
import { useI18n } from "@/i18n/client";
import { LangSwitch } from "./LangSwitch";

const readWho = () => /(?:^|;\s*)mb_who=([ua])/.exec(document.cookie)?.[1] ?? "";

/** The site menu on phones and tablets, where the header has no room for the links. */
export function MobileMenu() {
  const { t, href } = useI18n();
  const path = usePathname();
  const box = useRef<HTMLDetailsElement>(null);
  const [who, setWho] = useState("");
  useEffect(() => {
    setWho(readWho());
    if (box.current) box.current.open = false;
  }, [path]);
  useEffect(() => {
    const close = (e: KeyboardEvent) => { if (e.key === "Escape" && box.current) box.current.open = false; };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, []);
  const links: [string, string][] = [
    [t.nav.directory, "/brands"],
    [t.nav.map, "/map"],
    [t.nav.business, "/business"],
    [t.nav.pricing, "/#pricing"],
    [t.nav.how, "/#how"],
    [t.nav.help, "/help"],
    [t.nav.saved, "/saved"],
    ...(who ? ([[t.nav.dashboard, "/dashboard"]] as [string, string][]) : ([[t.nav.signIn, "/login"]] as [string, string][])),
    ...(who === "a" ? ([[t.nav.admin, "/admin"]] as [string, string][]) : []),
  ];
  return (
    <details ref={box} className="group xl:hidden" data-testid="mobile-menu">
      <summary className="grid h-10 w-10 cursor-pointer list-none place-items-center rounded-full text-ink hover:bg-paper [&::-webkit-details-marker]:hidden" aria-label={t.nav.menu}>
        <svg className="group-open:hidden" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16" /></svg>
        <svg className="hidden group-open:block" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" /></svg>
      </summary>
      <div className="absolute inset-x-0 top-16 hidden group-open:block border-b border-line bg-white shadow-lg">
        <div className="wrap py-4">
          <form action={href("/brands")} className="relative md:hidden">
            <label htmlFor="mq" className="sr-only">{t.nav.searchLabel}</label>
            <input id="mq" name="q" placeholder={t.nav.search} className="input !rounded-full !pl-10 !bg-paper" />
            <svg className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          </form>
          {/* The smallest phones have no room for the language switch in the header. */}
          <div className="mt-3 flex min-[380px]:hidden"><Suspense><LangSwitch /></Suspense></div>
          <nav className="mt-2 grid gap-1 sm:grid-cols-2" aria-label={t.nav.menu}>
            {links.map(([label, p]) => (
              <Link key={p} href={href(p)} className="rounded-xl px-3 py-3 text-[17px] font-semibold text-ink hover:bg-paper">{label}</Link>
            ))}
          </nav>
        </div>
      </div>
    </details>
  );
}
