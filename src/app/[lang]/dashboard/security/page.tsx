import { redirect } from "next/navigation";
import Link from "next/link";
import { currentSessionHash, currentUser, sessionsOf } from "@/lib/auth";
import { deviceName } from "@/lib/security";
import { AccountData, ChangePassword, SessionList } from "@/components/AccountSecurity";
import { TwoFactorSetup } from "@/components/AdminTrust";
import { langOf } from "@/i18n/server";
import { ago, fill, href } from "@/i18n/config";
import { db } from "@/lib/db";
import { hasRealEmail } from "@/lib/telegram";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/security">) {
  const { t } = await langOf(props.params);
  return { title: t.security.title, robots: { index: false } };
}

export default async function AccountSecurityPage(props: PageProps<"/[lang]/dashboard/security">) {
  const { lang, t } = await langOf(props.params);
  const user = await currentUser();
  if (!user) redirect(href(lang, `/login?next=${href(lang, "/dashboard/security")}`));
  const mine = await currentSessionHash();
  const sessions = sessionsOf(user.id).map((s) => ({
    id: s.token_hash.slice(0, 16), device: deviceName(s.ua), ip: s.ip, seen: ago(s.last_seen || s.created_at, lang), current: s.token_hash === mine,
  }));
  const s = t.security;
  const tg = db().prepare("SELECT telegram_id, telegram_username FROM users WHERE id = ?").get(user.id) as { telegram_id: string | null; telegram_username: string | null };
  return (
    <div className="wrap py-10">
      <div className="mx-auto max-w-2xl">
        <Link href={href(lang, "/dashboard")} className="text-sm font-semibold text-brand-700 hover:underline">← {t.dashboard.title}</Link>
        <h1 className="mt-3 font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{s.title}</h1>
        <p className="mt-2 text-muted">{s.lead}</p>
        <div className="mt-8 space-y-6">
          {tg.telegram_id && (
            <p className="card flex items-center gap-3 p-4 text-[15px]" data-testid="tg-linked">
              <span aria-hidden="true" className="grid h-9 w-9 place-items-center rounded-full bg-[#229ED9] text-white">✈</span>
              {fill(t.tgAuth.linkedAs, { name: tg.telegram_username ? `@${tg.telegram_username}` : user.name })}
            </p>
          )}
          <ChangePassword telegramOnly={!hasRealEmail(user.email)} />
          <SessionList sessions={sessions} />
          {/* Two-step sign-in needs a password to pair with, so Telegram-only accounts add one first. */}
          {hasRealEmail(user.email) && <section className="space-y-3">
            <h2 className="font-display text-xl font-bold">{s.mfaTitle}</h2>
            <p className="text-[15px] text-muted">{s.mfaLead}</p>
            <TwoFactorSetup enabled={!!user.totp_enabled} />
          </section>}
          {user.role !== "admin" && <AccountData telegramOnly={!hasRealEmail(user.email)} />}
        </div>
      </div>
    </div>
  );
}
