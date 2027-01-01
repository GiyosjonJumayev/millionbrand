"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/client";

export const readWho = () => /(?:^|;\s*)mb_who=([ua])/.exec(document.cookie)?.[1] ?? "";

/** Where someone's own dashboard is: admins have theirs, everyone else the business owner's. */
export const homeOf = (who: string) => (who === "a" ? "/admin" : who ? "/dashboard" : "/login");

/**
 * Who is signed in, from a readable hint cookie set at sign-in and not from the server, so public pages
 * can be cached and served to every visitor alike. Null until the browser has read it.
 */
export function useWho() {
  const path = usePathname();
  const [who, setWho] = useState<string | null>(null);
  useEffect(() => { setWho(readWho()); }, [path]);
  return who;
}

/** One account link in the header, the same for everyone: "Sign in", or "My account" once signed in. */
export function AccountNav() {
  const { t, href } = useI18n();
  const who = useWho();
  if (who === null) return <span className="hidden w-24 sm:inline-block" aria-hidden="true" />;
  return <Link href={href(homeOf(who))} className="btn btn-ghost hidden sm:inline-flex" data-testid="account-link">{who ? t.nav.account : t.nav.signIn}</Link>;
}
