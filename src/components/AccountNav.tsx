"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { useI18n } from "@/i18n/client";
import { SignOut } from "./SignOut";

const readWho = () => /(?:^|;\s*)mb_who=([ua])/.exec(document.cookie)?.[1] ?? "";

/**
 * Account links in the header. They come from a readable hint cookie set at sign-in, not
 * from the server, so public pages can be cached and served to every visitor alike.
 */
export function AccountNav() {
  const { t, href } = useI18n();
  const path = usePathname();
  const [who, setWho] = useState<string | null>(null);
  useEffect(() => { setWho(readWho()); }, [path]);
  if (who === null) return <span className="hidden w-24 sm:inline-block" aria-hidden="true" />;
  return who ? (
    <>
      {who === "a" && <Link href={href("/admin")} className="btn btn-ghost hidden lg:inline-flex">{t.nav.admin}</Link>}
      <Link href={href("/dashboard")} className="btn btn-ghost hidden sm:inline-flex">{t.nav.dashboard}</Link>
      <SignOut />
    </>
  ) : (
    <Link href={href("/login")} className="btn btn-ghost hidden sm:inline-flex">{t.nav.signIn}</Link>
  );
}
