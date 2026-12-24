import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { leadsFor, leadSummary } from "@/lib/leads";
import { telegramEnabled } from "@/lib/telegram";
import { LeadInbox } from "@/components/LeadInbox";
import { TelegramConnect } from "@/components/TelegramConnect";
import { langOf } from "@/i18n/server";
import { href } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/inbox">) {
  const { t } = await langOf(props.params);
  return { title: t.leads.title, robots: { index: false } };
}

export default async function Inbox(props: PageProps<"/[lang]/dashboard/inbox">) {
  const { lang, t } = await langOf(props.params);
  const user = await currentUser();
  if (!user) redirect(href(lang, `/login?next=${href(lang, "/dashboard/inbox")}`));
  const me = db().prepare("SELECT telegram_chat_id, lead_alerts FROM users WHERE id = ?").get(user.id) as { telegram_chat_id: string | null; lead_alerts: string };
  const brands = db().prepare("SELECT id, name FROM brands WHERE user_id = ? OR id IN (SELECT brand_id FROM brand_members WHERE user_id = ?) ORDER BY name").all(user.id, user.id) as { id: number; name: string }[];
  return (
    <div className="wrap py-10">
      <Link href={href(lang, "/dashboard")} className="text-sm font-medium text-muted hover:underline">← {t.dashboard.title}</Link>
      <h1 className="mt-2 font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{t.leads.title}</h1>
      <p className="mt-2 max-w-2xl text-muted">{t.leads.lead}</p>
      <LeadInbox initial={leadsFor(user.id)} summary={leadSummary(user.id)} brands={brands}
        alerts={me.telegram_chat_id ? (me.lead_alerts as "all" | "messages" | "off") : null} />
      {!me.telegram_chat_id && brands.length > 0 && telegramEnabled() && <div className="mt-6"><TelegramConnect enabled connected={false} /></div>}
    </div>
  );
}
