import { notFound, redirect } from "next/navigation";
import { currentUser, needsTwoFactorSetup } from "@/lib/auth";
import { langOf } from "@/i18n/server";
import { href } from "@/i18n/config";

/** For admin pages: signed-out visitors sign in first, owners find nothing here, and admins are sent to the security page until two-step sign-in is on (when required). */
export async function adminPage(params: Promise<{ lang: string }>, { allowWithout2fa = false } = {}) {
  const { lang, t } = await langOf(params);
  const user = await currentUser();
  if (!user) redirect(href(lang, `/login?next=${href(lang, "/admin")}`));
  if (user.role !== "admin") notFound();
  if (!allowWithout2fa && needsTwoFactorSetup(user)) redirect(href(lang, "/admin/security"));
  return { lang, t, user };
}
