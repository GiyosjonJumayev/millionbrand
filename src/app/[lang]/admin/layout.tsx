import { ConsoleShell, type NavGroup } from "@/components/ConsoleShell";
import { PublicFrame } from "@/components/PublicFrame";
import { currentUser, needsTwoFactorSetup } from "@/lib/auth";
import { adminNav } from "@/lib/consoleNav";
import { getConsole } from "@/i18n/console";
import { langOf } from "@/i18n/server";

export default async function AdminLayout(props: LayoutProps<"/[lang]/admin">) {
  const { lang, t } = await langOf(props.params);
  const user = await currentUser();
  if (user?.role !== "admin") return <PublicFrame lang={lang} t={t}>{props.children}</PublicFrame>;
  const c = getConsole(lang);
  // Until two-step sign-in is on (when it must be), only the security page opens.
  const locked: NavGroup[] = [{ items: [{ icon: "lock", label: t.trust.security, path: "/admin/security" }] }];
  return <ConsoleShell kind="admin" area={c.adminArea} who={user.email} words={c} groups={needsTwoFactorSetup(user) ? locked : adminNav(lang, t)}>{props.children}</ConsoleShell>;
}
