import type { NavGroup } from "@/components/ConsoleShell";
import { agentOf } from "./agents";
import { newLeadCount } from "./leads";
import { waitingListings } from "./listings";
import { waitingForAdmin } from "./notices";
import { openCount } from "./problems";
import { getAlerts } from "@/i18n/alerts";
import { getConsole } from "@/i18n/console";
import type { Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dict";

/** What waits on the "To review" page. The other kinds have pages of their own. */
export const REVIEW_KINDS = ["logos", "changes", "documents", "reviews", "reports"] as const;

export function adminNav(lang: Locale, t: Dict): NavGroup[] {
  const c = getConsole(lang), w = waitingForAdmin() as Record<string, number>;
  return [
    { items: [
      { icon: "home", label: c.overview, path: "/admin" },
      { icon: "check", label: c.review, path: "/admin/review", badge: REVIEW_KINDS.reduce((n, k) => n + w[k], 0), testid: "review-waiting" },
      { icon: "chart", label: c.reports, path: "/admin/reports" },
    ] },
    { title: c.people, items: [
      { icon: "people", label: c.owners, path: "/admin/users" },
      { icon: "grid", label: c.adminBrands, path: "/admin/brands", also: ["/dashboard/brand"] },
      { icon: "wrench", label: t.setup.adminTab, path: "/admin/setups", badge: w.setups, testid: "setups-waiting" },
      { icon: "list", label: t.listings.tab, path: "/admin/listings", badge: waitingListings(), testid: "listings-waiting" },
      { icon: "gift", label: t.gifts.title, path: "/admin/gifts" },
      { icon: "globe", label: t.address.admin, path: "/admin/addresses", badge: w.addresses, testid: "addresses-waiting" },
    ] },
    { title: c.money, items: [
      { icon: "card", label: t.pay.payments, path: "/admin/payments", badge: w.refunds, testid: "refunds-waiting" },
      { icon: "chart", label: c.income, path: "/admin/revenue" },
      { icon: "list", label: t.bank.tab, path: "/admin/transfers", badge: w.transfers, testid: "transfers-waiting" },
      { icon: "horn", label: t.growth.adminTab, path: "/admin/growth" },
      { icon: "people", label: t.agents.tab, path: "/admin/agents" },
    ] },
    { title: c.tools, items: [
      { icon: "check", label: t.ops.tab, path: "/admin/launch" },
      { icon: "bell", label: getAlerts(lang).tab, path: "/admin/alerts", badge: openCount(), testid: "alerts-waiting" },
      { icon: "clock", label: t.trust.audit, path: "/admin/audit" },
      { icon: "lock", label: t.trust.security, path: "/admin/security" },
    ] },
  ];
}

export function ownerNav(lang: Locale, userId: number, hasBrand: boolean): NavGroup[] {
  const c = getConsole(lang);
  return [
    { items: [{ icon: "home", label: c.home, path: "/dashboard" }] },
    { title: c.myBrand, items: [
      ...(hasBrand ? [
      { icon: "edit", label: c.editPage, path: "/site", also: [""], brand: true },
      { icon: "chart", label: c.visits, path: "/stats", brand: true },
      { icon: "bag", label: c.products, path: "/catalog", brand: true },
      { icon: "horn", label: c.promote, path: "/promote", brand: true },
      ] satisfies NavGroup["items"] : []),
      { icon: "plus", label: c.addBrand, path: "/dashboard/new" },
    ] },
    { title: c.business, items: [
      { icon: "mail", label: c.customers, path: "/dashboard/inbox", badge: newLeadCount(userId), testid: "customers-waiting" },
      { icon: "card", label: c.payments, path: "/dashboard/payments" },
      { icon: "gift", label: c.invite, path: "/dashboard/invite" },
      { icon: "clock", label: c.weekly, path: "/dashboard/digest" },
      ...(agentOf(userId) ? [{ icon: "people", label: c.agent, path: "/dashboard/agent" } as const] : []),
    ] },
    { title: c.account, items: [
      { icon: "lock", label: c.security, path: "/dashboard/security" },
      { icon: "help", label: c.help, path: "/help" },
    ] },
  ];
}
