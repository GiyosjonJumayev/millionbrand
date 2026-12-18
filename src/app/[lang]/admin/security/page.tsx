import { AdminNav } from "@/components/AdminNav";
import { TwoFactorSetup } from "@/components/AdminTrust";
import { twoFactorRequired } from "@/lib/auth";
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
  return (
    <div className="wrap py-10">
      {!mustSetUp && <AdminNav lang={lang} t={t} active="security" />}
      <div className="mx-auto mt-6 max-w-2xl">
        <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{tr.mfaTitle}</h1>
        <p className="mt-2 text-muted">{tr.mfaLead}</p>
        {mustSetUp && <p role="alert" className="mt-4 rounded-xl bg-amber-50 p-4 text-amber-900">{tr.mfaRequired}</p>}
        <div className="mt-6"><TwoFactorSetup enabled={!!user.totp_enabled} /></div>
      </div>
    </div>
  );
}
