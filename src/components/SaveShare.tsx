"use client";

import Link from "next/link";
import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { useSaved } from "./useSaved";

/** Save (on this device), share and "show on the wall" for a brand page. */
export function SaveShare({ slug, name, onWall, tone = "dark" }: { slug: string; name: string; onWall: boolean; tone?: "dark" | "light" }) {
  const { t, href, base } = useI18n();
  const { has, toggle } = useSaved();
  const [copied, setCopied] = useState(false);
  const saved = has(slug);

  async function share() {
    const url = window.location.href.split("#")[0];
    if (navigator.share) {
      try { await navigator.share({ title: name, url }); } catch { /* closed by the user */ }
      return;
    }
    await navigator.clipboard?.writeText(url);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  const cls = `btn !min-h-10 !px-3.5 ${tone === "dark" ? "bg-white/15 text-white ring-1 ring-white/30 hover:bg-white/25" : "text-ink ring-1 ring-line hover:bg-paper"}`;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {/* Saved brands are kept in the browser for the main site, so an owner's own web address has no list to save to. */}
      {!base && <button type="button" className={cls} aria-pressed={saved} onClick={() => toggle(slug)}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill={saved ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <path d="M12 21s-7.5-4.6-9.5-9.2C1 8.3 3.4 4.5 7 4.5c2.1 0 3.6 1.1 5 3 1.4-1.9 2.9-3 5-3 3.6 0 6 3.8 4.5 7.3C19.5 16.4 12 21 12 21z" />
        </svg>
        {saved ? t.brand.saved : t.brand.save}
      </button>}
      <button type="button" className={cls} onClick={share}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M12 3v13M7 8l5-5 5 5" /></svg>
        {t.brand.share}
      </button>
      {onWall && <Link href={href(`/?at=${slug}#wall`)} className={cls}>{t.brand.showOnWall}</Link>}
      <span role="status" className="text-sm opacity-90">{copied ? t.brand.copied : ""}</span>
    </div>
  );
}
