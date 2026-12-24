import Link from "next/link";
import { href, type Locale } from "@/i18n/config";
import { ShowActiveTab } from "./ShowActiveTab";
import type { Dict } from "@/i18n/dict/en";

/** Tabs across the brand management pages. */
export function BrandTabs({ lang, t, id, active }: { lang: Locale; t: Dict; id: number; active: "edit" | "site" | "catalog" | "stats" | "promote" | "offers" | "team" | "verify" }) {
  const tabs = [
    ["edit", t.dashboard.edit, ""],
    ["site", t.page.tab, "/site"],
    ["catalog", t.catalog.tab, "/catalog"],
    ["stats", t.owner.stats, "/stats"],
    ["promote", t.owner.promote, "/promote"],
    ["offers", t.growth.offersTab, "/offers"],
    ["team", t.owner.team, "/team"],
    ["verify", t.trust.verifyTab, "/verify"],
  ] as const;
  return (
    <nav className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-4 pt-6" aria-label={t.dashboard.title}>
      <Link href={href(lang, "/dashboard")} className="mr-2 shrink-0 rounded-full px-3 py-2 text-sm font-medium text-muted hover:bg-paper">← {t.dashboard.title}</Link>
      {tabs.map(([k, label, path]) => (
        <Link key={k} href={href(lang, `/dashboard/brand/${id}${path}`)} aria-current={active === k ? "page" : undefined}
          className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${active === k ? "bg-ink text-white" : "text-ink hover:bg-paper"}`}>{label}</Link>
      ))}
      <ShowActiveTab active={active} />
    </nav>
  );
}
