import { ConsoleShell } from "@/components/ConsoleShell";
import { PublicFrame } from "@/components/PublicFrame";
import { currentUser, needsTwoFactorSetup } from "@/lib/auth";
import { logoUrl } from "@/lib/brands";
import { adminNav, ownerNav } from "@/lib/consoleNav";
import { managedBrands } from "@/lib/team";
import { hasRealEmail } from "@/lib/telegram";
import { getConsole } from "@/i18n/console";
import { langOf } from "@/i18n/server";

export default async function DashboardLayout(props: LayoutProps<"/[lang]/dashboard">) {
  const { lang, t } = await langOf(props.params);
  const user = await currentUser();
  if (!user) return <PublicFrame lang={lang} t={t}>{props.children}</PublicFrame>;
  const c = getConsole(lang);
  // An admin working on someone's page keeps the admin menu.
  if (user.role === "admin") return <ConsoleShell kind="admin" area={c.adminArea} who={user.email} words={c} groups={needsTwoFactorSetup(user) ? [] : adminNav(lang, t)}>{props.children}</ConsoleShell>;
  const brands = managedBrands(user.id);
  return (
    <ConsoleShell kind="owner" area={c.ownerArea} who={hasRealEmail(user.email) ? user.email : user.name} words={c}
      groups={ownerNav(lang, user.id, brands.length > 0)} brands={brands.map((b) => ({ id: b.id, name: b.name, logo: logoUrl(b) }))}>{props.children}</ConsoleShell>
  );
}
