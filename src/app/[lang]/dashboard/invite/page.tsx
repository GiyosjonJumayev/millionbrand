import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { refCode, referralStats } from "@/lib/growth";
import { REFERRAL_CREDIT_CENTS, REFERRAL_MIN_CENTS, money } from "@/lib/config";
import { CopyField } from "@/components/CopyField";
import { langOf } from "@/i18n/server";
import { fill, href, INTL } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/invite">) {
  const { t } = await langOf(props.params);
  return { title: t.growth.inviteTitle, robots: { index: false } };
}

export default async function Invite(props: PageProps<"/[lang]/dashboard/invite">) {
  const { lang, t } = await langOf(props.params);
  const g = t.growth;
  const user = await currentUser();
  if (!user) redirect(href(lang, `/login?next=${href(lang, "/dashboard/invite")}`));
  const m = (c: number) => money(c, INTL[lang]);
  const code = refCode(user.id);
  const st = referralStats(user.id);
  const link = `${process.env.SITE_URL ?? "http://localhost:3000"}/${lang}?ref=${code}`;
  const reasons = g.creditReasons as Record<string, string>;
  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{g.inviteTitle}</h1>
      <p className="mt-2 text-lg text-muted">{fill(g.inviteLead, { amount: m(REFERRAL_CREDIT_CENTS), min: m(REFERRAL_MIN_CENTS) })}</p>
      <dl className="mt-6 grid grid-cols-3 gap-3">
        {[[g.balance, m(Math.max(0, st.balance))], [g.invited, String(st.invited)], [g.rewarded, String(st.rewarded)]].map(([l, v]) => (
          <div key={l} className="card p-4"><dt className="text-sm text-muted">{l}</dt><dd className="font-display text-2xl font-bold" data-testid={l === g.balance ? "credit-balance" : undefined}>{v}</dd></div>
        ))}
      </dl>
      <section className="card mt-6 p-5">
        <h2 className="font-display text-xl font-bold">{g.yourLink}</h2>
        <p className="mb-3 mt-1 text-[15px] text-muted">{g.yourLinkText}</p>
        <CopyField id="ref-link" value={link} label={g.yourLink} />
        <p className="mt-3 text-sm text-muted">{fill(g.yourCode, { code })}</p>
      </section>
      <ol className="mt-6 grid gap-3 sm:grid-cols-3">
        {g.inviteSteps.map((s, i) => <li key={s} className="rounded-xl bg-paper p-4 text-[15px]"><span className="mr-2 font-bold text-brand-600">{i + 1}</span>{fill(s, { min: m(REFERRAL_MIN_CENTS) })}</li>)}
      </ol>
      {st.history.length > 0 && (
        <section className="mt-8">
          <h2 className="font-display text-xl font-bold">{g.creditHistory}</h2>
          <ul className="mt-3 divide-y divide-line text-[15px]">
            {st.history.map((h, i) => (
              <li key={i} className="flex justify-between py-2"><span>{reasons[h.reason] ?? h.reason}{h.order_id ? ` · #${h.order_id}` : ""} <span className="text-sm text-muted">{h.created_at.slice(0, 10)}</span></span><span className={h.amount_cents > 0 ? "text-emerald-700" : ""}>{h.amount_cents > 0 ? "+" : "−"}{m(Math.abs(h.amount_cents))}</span></li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
