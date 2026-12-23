import Link from "next/link";
import { href, type Locale } from "@/i18n/config";
import type { Dict } from "@/i18n/dict/en";

export function AdminNav({ lang, t, active }: { lang: Locale; t: Dict; active: "home" | "gifts" | "users" | "payments" | "revenue" | "growth" | "audit" | "security" | "launch" }) {
  const tabs = [
    ["home", t.admin.title, ""],
    ["launch", t.ops.tab, "/launch"],
    ["gifts", t.gifts.title, "/gifts"],
    ["users", t.trust.users, "/users"],
    ["revenue", t.revenue.adminTab, "/revenue"],
    ["payments", t.pay.payments, "/payments"],
    ["growth", t.growth.adminTab, "/growth"],
    ["audit", t.trust.audit, "/audit"],
    ["security", t.trust.security, "/security"],
  ] as const;
  return (
    <nav className="flex gap-1 overflow-x-auto" aria-label={t.admin.title}>
      {tabs.map(([k, label, path]) => (
        <Link key={k} href={href(lang, `/admin${path}`)} aria-current={active === k ? "page" : undefined}
          className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold ${active === k ? "bg-ink text-white" : "text-ink hover:bg-paper"}`}>{label}</Link>
      ))}
    </nav>
  );
}
