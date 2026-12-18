import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { InboxList } from "@/components/InboxList";
import { langOf } from "@/i18n/server";
import { href } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/inbox">) {
  const { t } = await langOf(props.params);
  return { title: t.owner.inbox, robots: { index: false } };
}

export default async function Inbox(props: PageProps<"/[lang]/dashboard/inbox">) {
  const { lang, t } = await langOf(props.params);
  const user = await currentUser();
  if (!user) redirect(href(lang, `/login?next=${href(lang, "/dashboard/inbox")}`));
  const rows = db().prepare(
    `SELECT e.id, e.name, e.email, e.phone, e.message, e.created_at, e.read_at, b.name brand FROM enquiries e JOIN brands b ON b.id = e.brand_id
     WHERE b.user_id = ? OR b.id IN (SELECT brand_id FROM brand_members WHERE user_id = ?) ORDER BY e.id DESC LIMIT 200`
  ).all(user.id, user.id) as { id: number; brand: string; name: string; email: string; phone: string; message: string; created_at: string; read_at: string | null }[];
  return (
    <div className="wrap py-10">
      <Link href={href(lang, "/dashboard")} className="text-sm font-medium text-muted hover:underline">← {t.dashboard.title}</Link>
      <h1 className="mt-2 font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{t.owner.inboxTitle}</h1>
      <p className="mt-2 text-muted">{t.owner.inboxLead}</p>
      <InboxList initial={rows} />
    </div>
  );
}
