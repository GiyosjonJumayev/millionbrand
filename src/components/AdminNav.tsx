import Link from "next/link";
import { href, type Locale } from "@/i18n/config";
import { ShowActiveTab } from "./ShowActiveTab";
import type { Dict } from "@/i18n/dict/en";
import { waitingListings } from "@/lib/listings";
import { addressesWaiting } from "@/lib/domains";
import { setupsWaiting } from "@/lib/setups";
import { openCount } from "@/lib/problems";
import { getAlerts } from "@/i18n/alerts";
import { transfersWaiting } from "@/lib/bank";

export function AdminNav({ lang, t, active }: { lang: Locale; t: Dict; active: "home" | "setups" | "listings" | "gifts" | "users" | "payments" | "transfers" | "addresses" | "revenue" | "growth" | "agents" | "audit" | "security" | "launch" | "alerts" }) {
  const waiting: Record<string, number> = { listings: waitingListings(), setups: setupsWaiting(), transfers: transfersWaiting(), addresses: addressesWaiting(), alerts: openCount() };
  const tabs = [
    ["home", t.admin.title, ""],
    ["launch", t.ops.tab, "/launch"],
    ["alerts", getAlerts(lang).tab, "/alerts"],
    ["setups", t.setup.adminTab, "/setups"],
    ["listings", t.listings.tab, "/listings"],
    ["gifts", t.gifts.title, "/gifts"],
    ["users", t.trust.users, "/users"],
    ["revenue", t.revenue.adminTab, "/revenue"],
    ["payments", t.pay.payments, "/payments"],
    ["transfers", t.bank.tab, "/transfers"],
    ["addresses", t.address.admin, "/addresses"],
    ["growth", t.growth.adminTab, "/growth"],
    ["agents", t.agents.tab, "/agents"],
    ["audit", t.trust.audit, "/audit"],
    ["security", t.trust.security, "/security"],
  ] as const;
  return (
    <nav className="flex gap-1 overflow-x-auto" aria-label={t.admin.title}>
      {tabs.map(([k, label, path]) => (
        <Link key={k} href={href(lang, `/admin${path}`)} aria-current={active === k ? "page" : undefined}
          className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${active === k ? "bg-ink text-white" : "text-ink hover:bg-paper"}`}>{label}{waiting[k] > 0 && <span className="ml-1.5 rounded-full bg-sun px-2 py-0.5 text-xs font-bold text-ink" data-testid={`${k}-waiting`}>{waiting[k]}</span>}</Link>
      ))}
      <ShowActiveTab active={active} />
    </nav>
  );
}
