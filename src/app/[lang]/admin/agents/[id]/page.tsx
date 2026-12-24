import Link from "next/link";
import { notFound } from "next/navigation";
import { AdminNav } from "@/components/AdminNav";
import { AdminButton, AdminForm } from "@/components/AdminGrowth";
import { CommissionList, PayoutList, ShopList } from "@/components/AgentTables";
import { agentOf, agentRules, agentTotals, commissionsOf, payoutsOf, shopsOf } from "@/lib/agents";
import { centsToUzs, money } from "@/lib/config";
import { hasRealEmail } from "@/lib/telegram";
import { fill, href, INTL, num } from "@/i18n/config";
import { langOf } from "@/i18n/server";
import { adminPage } from "../../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/agents/[id]">) {
  const { t } = await langOf(props.params);
  return { title: t.agents.tab, robots: { index: false } };
}

export default async function AgentDetail(props: PageProps<"/[lang]/admin/agents/[id]">) {
  const { lang, t } = await adminPage(props.params);
  const g = t.agents;
  const a = agentOf(Number((await props.params).id));
  if (!a) notFound();
  const id = a.user_id;
  const m = (c: number) => money(c, INTL[lang]);
  const s = agentTotals(id), rules = agentRules();
  const contact = [hasRealEmail(a.email) && a.email, a.telegram && `@${a.telegram}`].filter(Boolean).join(" · ");

  return (
    <div className="wrap py-10">
      <AdminNav lang={lang} t={t} active="agents" />
      <Link href={href(lang, "/admin/agents")} className="mt-6 inline-block text-[15px] font-semibold text-brand-600 hover:underline">← {g.tab}</Link>
      <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{a.name}</h1>
          <p className="mt-1 text-muted"><span className="font-mono font-bold text-ink">{a.code}</span>{contact && ` · ${contact}`}{!a.active && ` · ${g.stopped}`}</p>
        </div>
        <AdminButton url="/api/admin/agents" body={{ action: a.active ? "stop" : "start", id }} label={a.active ? g.stop : g.start} danger={!!a.active} />
      </div>
      {!a.active && <p className="mt-3 rounded-xl bg-sun/20 p-4 text-[15px]">{g.stoppedAdmin}</p>}

      <dl className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        {[[g.salesTotal, m(s.sales)], [g.owedNow, m(s.owed)], [g.waiting, m(s.waiting)], [g.paidOut, m(s.paid)]].map(([l, v]) => (
          <div key={l} className="card p-4"><dt className="text-sm text-muted">{l}</dt><dd className="font-display text-2xl font-bold tabular-nums">{v}</dd></div>
        ))}
      </dl>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <section className="card p-5">
          <h2 className="font-display text-xl font-bold">{g.payTitle}</h2>
          {s.owed > 0 ? (
            <>
              <p className="mt-1 text-[15px] text-muted">{fill(g.payText, { amount: m(s.owed), uzs: num(centsToUzs(s.owed), lang) })}</p>
              <AdminForm key={s.owed} url="/api/admin/agents" extra={{ action: "pay", id }} submit={g.payBtn} className="mt-3 grid gap-3">
                <div><label className="label" htmlFor="pay-amount">{g.payAmount}</label><input id="pay-amount" name="amount" type="number" step="0.01" min="0.01" max={s.owed / 100} required defaultValue={(s.owed / 100).toFixed(2)} className="input" /></div>
                <div><label className="label" htmlFor="pay-note">{g.payNote}</label><input id="pay-note" name="note" maxLength={200} className="input" /></div>
              </AdminForm>
            </>
          ) : <p className="mt-1 text-[15px] text-muted">{s.owed < 0 ? g.negative : g.nothingOwed}</p>}
        </section>
        <section className="card p-5">
          <h2 className="font-display text-xl font-bold">{g.rate}</h2>
          <p className="mt-1 text-[15px] text-muted">{fill(g.rateText, { percent: rules.percent })}</p>
          <AdminForm key={String(a.percent)} url="/api/admin/agents" extra={{ action: "percent", id }} submit={g.save} className="mt-3 grid gap-3">
            <div><label className="label" htmlFor="own-percent">{g.ownRate}</label><input id="own-percent" name="percent" type="number" min={1} max={50} defaultValue={a.percent ?? ""} placeholder={String(rules.percent)} className="input" /></div>
          </AdminForm>
        </section>
        <section className="card p-5">
          <h2 className="font-display text-xl font-bold">{g.shopTitle}</h2>
          <p className="mt-1 text-[15px] text-muted">{g.shopText}</p>
          <AdminForm url="/api/admin/agents" extra={{ action: "shop", id }} submit={g.shopBtn} className="mt-3 grid gap-3">
            <div><label className="label" htmlFor="shop-account">{g.account}</label><input id="shop-account" name="account" required className="input" /></div>
          </AdminForm>
        </section>
      </div>

      <ShopList shops={shopsOf(id)} lang={lang} t={t} />
      <CommissionList rows={commissionsOf(id)} lang={lang} t={t} />
      <PayoutList rows={payoutsOf(id)} lang={lang} t={t} undoFor={id} />
    </div>
  );
}
