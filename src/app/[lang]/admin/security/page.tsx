import { TwoFactorSetup } from "@/components/AdminTrust";
import { ChangePassword, SessionList } from "@/components/AccountSecurity";
import { currentSessionHash, sessionsOf, twoFactorRequired } from "@/lib/auth";
import { deviceName } from "@/lib/security";
import { ago } from "@/i18n/config";
import { getConsole } from "@/i18n/console";
import { langOf } from "@/i18n/server";
import { adminPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/security">) {
  const { t } = await langOf(props.params);
  return { title: t.trust.security, robots: { index: false } };
}

export default async function Security(props: PageProps<"/[lang]/admin/security">) {
  const { lang, t, user } = await adminPage(props.params, { allowWithout2fa: true });
  const tr = t.trust;
  const mustSetUp = !user.totp_enabled && twoFactorRequired();
  const mine = await currentSessionHash();
  const sessions = sessionsOf(user.id).map((s) => ({
    id: s.token_hash.slice(0, 16), device: deviceName(s.ua), ip: s.ip, seen: ago(s.last_seen || s.created_at, lang), current: s.token_hash === mine,
  }));
  return (
    <div className="wrap py-10">
      <div className="mx-auto max-w-2xl">
        <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{tr.mfaTitle}</h1>
        <p className="mt-2 text-muted">{tr.mfaLead}</p>
        {mustSetUp && <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-4 text-amber-900">{tr.mfaRequired}</p>}
        <div className="mt-6"><TwoFactorSetup enabled={!!user.totp_enabled} /></div>
        {!mustSetUp && (
          <section className="mt-10 space-y-6">
            <h2 className="font-display text-2xl font-bold">{getConsole(lang).password}</h2>
            <ChangePassword telegramOnly={false} />
            <SessionList sessions={sessions} />
          </section>
        )}
      </div>
    </div>
  );
}
