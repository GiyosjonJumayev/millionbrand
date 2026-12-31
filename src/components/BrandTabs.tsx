import Link from "next/link";
import { href, type Locale } from "@/i18n/config";
import { addressOf, addressPlaces } from "@/lib/domains";
import { aiOn } from "@/lib/translate";
import { SetupBar } from "./SetupBar";
import { ShowActiveTab } from "./ShowActiveTab";
import type { Dict } from "@/i18n/dict/en";

/** Tabs across the brand management pages. */
export function BrandTabs({ lang, t, id, active }: { lang: Locale; t: Dict; id: number; active: "edit" | "site" | "setup" | "import" | "catalog" | "booking" | "assistant" | "stats" | "promote" | "address" | "offers" | "team" | "verify" }) {
  const tabs = [
    ["edit", t.dashboard.edit, ""],
    ["site", t.page.tab, "/site"],
    ["setup", t.setup.tab, "/setup"],
    ...(aiOn() ? ([["import", t.imports.tab, "/import"]] as const) : []),
    ["catalog", t.catalog.tab, "/catalog"],
    ["booking", t.booking.tab, "/booking"],
    ...(aiOn() ? ([["assistant", t.assistant.tab, "/assistant"]] as const) : []),
    ["stats", t.owner.stats, "/stats"],
    ["promote", t.owner.promote, "/promote"],
    ...(addressPlaces() > 0 || addressOf(id) || active === "address" ? ([["address", t.address.tab, "/address"]] as const) : []),
    ["offers", t.growth.offersTab, "/offers"],
    ["team", t.owner.team, "/team"],
    ["verify", t.trust.verifyTab, "/verify"],
  ] as const;
  return (
    <>
    {active !== "setup" && <SetupBar lang={lang} t={t} id={id} />}
    <nav className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-4 pt-6" aria-label={t.dashboard.title}>
      <Link href={href(lang, "/dashboard")} className="mr-2 shrink-0 rounded-full px-3 py-2 text-sm font-medium text-muted hover:bg-paper">← {t.dashboard.title}</Link>
      {tabs.map(([k, label, path]) => (
        <Link key={k} href={href(lang, `/dashboard/brand/${id}${path}`)} aria-current={active === k ? "page" : undefined}
          className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${active === k ? "bg-ink text-white" : "text-ink hover:bg-paper"}`}>{label}</Link>
      ))}
      <ShowActiveTab active={active} />
    </nav>
    </>
  );
}
