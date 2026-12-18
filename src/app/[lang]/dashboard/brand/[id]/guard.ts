import { notFound, redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { brandById } from "@/lib/brands";
import { canManage } from "@/lib/team";
import { langOf } from "@/i18n/server";
import { href } from "@/i18n/config";

/** For brand management pages: signed in, and owner, team member or admin of this brand. */
export async function brandPage(params: Promise<{ lang: string; id: string }>, sub = "") {
  const { lang, t } = await langOf(params);
  const id = Number((await params).id);
  const user = await currentUser();
  if (!user) redirect(href(lang, `/login?next=${href(lang, `/dashboard/brand/${id}${sub}`)}`));
  const brand = brandById(id);
  if (!brand || !canManage(user, brand)) notFound();
  return { lang, t, user, brand, isOwner: brand.user_id === user.id || user.role === "admin" };
}
