import { redirect } from "next/navigation";
import QRCode from "qrcode";
import { currentUser } from "@/lib/auth";
import { agentOf, agentRules, agentTotals, commissionsOf, payoutsOf, shopsOf } from "@/lib/agents";
import { centsToUzs, money } from "@/lib/config";
import { siteUrl } from "@/lib/mail";
import { CommissionList, PayoutList, ShopList } from "@/components/AgentTables";
import { CopyField } from "@/components/CopyField";
import { langOf } from "@/i18n/server";
import { fill, href, INTL, num } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard/agent">) {
  const { t } = await langOf(props.params);
  return { title: t.agents.title, robots: { index: false } };
}

// What a sales agent opens in the shop: the code to show, then their sales and what they are owed.
export default async function AgentPage(props: PageProps<"/[lang]/dashboard/agent">) {
  const { lang, t } = await langOf(props.params);
  const g = t.agents;
  const user = await currentUser();
  if (!user) redirect(href(lang, `/login?next=${href(lang, "/dashboard/agent")}`));
  const a = agentOf(user.id);
  if (!a) redirect(href(lang, "/dashboard"));
  const m = (c: number) => money(c, INTL[lang]);
  const s = agentTotals(user.id);
  const rules = agentRules();
  const link = `${siteUrl()}/${lang}/register?ref=${a.code}`;
  const qr = await QRCode.toDataURL(link, { margin: 1, width: 480, errorCorrectionLevel: "M", color: { dark: "#0b1220", light: "#ffffff" } });

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="font-display text-4xl font-extrabold leading-[1.05]">{g.title}</h1>
      <p className="mt-2 text-lg text-muted">{fill(g.lead, { percent: a.percent ?? rules.percent, months: rules.months })}</p>

      {a.active ? (
        <section className="card mt-6 grid items-center gap-6 p-5 sm:grid-cols-[220px_1fr]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qr} alt={g.qrAlt} width={220} height={220} className="mx-auto w-full max-w-[260px] rounded-xl border border-line" />
          <div className="min-w-0">
            <p className="text-sm text-muted">{g.yourCode}</p>
            <p className="font-mono text-4xl font-bold tracking-widest" data-testid="agent-code">{a.code}</p>
            <p className="mb-3 mt-2 text-[15px]">{g.howTo}</p>
            <CopyField id="agent-link" value={link} label={g.yourLink} />
          </div>
        </section>
      ) : <p role="status" className="mt-6 rounded-2xl bg-sun/20 p-5">{g.stoppedText}</p>}

      <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([["owed", g.owed, m(s.owed), s.owed > 0 ? fill(g.about, { uzs: num(centsToUzs(s.owed), lang) }) : ""], ["waiting", g.waiting, m(s.waiting), g.waitingHint], ["paid", g.paidOut, m(s.paid), ""], ["shops", g.shops, num(s.shops, lang), fill(g.payingN, { n: num(s.paying, lang) })]] as const).map(([k, l, v, hint]) => (
          <div key={k} className="card p-4"><dt className="text-sm text-muted">{l}</dt><dd className="font-display text-2xl font-bold tabular-nums" data-testid={`agent-${k}`}>{v}</dd>{hint && <dd className="text-sm text-muted">{hint}</dd>}</div>
        ))}
      </dl>
      {s.owed < 0 && <p className="mt-3 text-[15px] text-muted">{g.negative}</p>}

      <ShopList shops={shopsOf(user.id)} lang={lang} t={t} />
      <CommissionList rows={commissionsOf(user.id)} lang={lang} t={t} />
      <PayoutList rows={payoutsOf(user.id)} lang={lang} t={t} />
    </div>
  );
}
