import Link from "next/link";
import { AdminNav } from "@/components/AdminNav";
import { AdminForm } from "@/components/AdminGrowth";
import { agentList, agentRules } from "@/lib/agents";
import { money } from "@/lib/config";
import { langOf } from "@/i18n/server";
import { fill, href, INTL, num } from "@/i18n/config";
import { adminPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/agents">) {
  const { t } = await langOf(props.params);
  return { title: t.agents.tab, robots: { index: false } };
}

export default async function Agents(props: PageProps<"/[lang]/admin/agents">) {
  const { lang, t } = await adminPage(props.params);
  const g = t.agents;
  const m = (c: number) => money(c, INTL[lang]);
  const agents = agentList(), rules = agentRules();
  const sum = (k: "sales" | "waiting" | "paid") => agents.reduce((n, a) => n + a.totals[k], 0);
  const owed = agents.reduce((n, a) => n + Math.max(0, a.totals.owed), 0);

  return (
    <div className="wrap py-10">
      <AdminNav lang={lang} t={t} active="agents" />
      <h1 className="mt-6 font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{g.tab}</h1>
      <p className="mt-2 max-w-3xl text-muted">{g.adminLead}</p>

      <dl className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        {[[g.salesTotal, m(sum("sales"))], [g.owedNow, m(owed)], [g.waiting, m(sum("waiting"))], [g.paidOut, m(sum("paid"))]].map(([l, v]) => (
          <div key={l} className="card p-4"><dt className="text-sm text-muted">{l}</dt><dd className="font-display text-2xl font-bold tabular-nums">{v}</dd></div>
        ))}
      </dl>

      {agents.length === 0 ? <p className="mt-8 rounded-2xl bg-paper p-6 text-muted">{g.noAgents}</p> : (
        <div className="mt-8 overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-[15px]" data-testid="agents">
            <thead className="text-sm text-muted"><tr>{[g.agent, g.code, g.rate, g.shops, g.sales, g.waiting, g.owedNow, g.paidOut].map((c, i) => <th key={c} className={`py-2 pr-4 font-medium ${i > 1 ? "text-right" : ""}`}>{c}</th>)}</tr></thead>
            <tbody>
              {agents.map((a) => (
                <tr key={a.user_id} className="border-t border-line" data-agent={a.user_id}>
                  <td className="py-3 pr-4"><Link href={href(lang, `/admin/agents/${a.user_id}`)} className="font-semibold text-brand-600 hover:underline">{a.name}</Link>{!a.active && <span className="ml-2 rounded-full bg-paper px-2 py-0.5 text-xs font-semibold">{g.stopped}</span>}</td>
                  <td className="pr-4 font-mono font-bold">{a.code}</td>
                  <td className="pr-4 text-right">{a.percent ?? rules.percent}%</td>
                  <td className="pr-4 text-right">{num(a.totals.shops, lang)}</td>
                  <td className="pr-4 text-right tabular-nums">{m(a.totals.sales)}</td>
                  <td className="pr-4 text-right tabular-nums">{m(a.totals.waiting)}</td>
                  <td className="pr-4 text-right font-semibold tabular-nums">{m(a.totals.owed)}</td>
                  <td className="pr-4 text-right tabular-nums">{m(a.totals.paid)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className="mt-10">
        <h2 className="font-display text-2xl font-bold">{g.addTitle}</h2>
        <p className="text-[15px] text-muted">{g.addLead}</p>
        <AdminForm url="/api/admin/agents" extra={{ action: "add" }} submit={g.add} className="card mt-4 flex flex-wrap items-end gap-3 p-4">
          <div><label className="label" htmlFor="ag-account">{g.account}</label><input id="ag-account" name="account" required className="input w-72 max-w-full" /></div>
          <div><label className="label" htmlFor="ag-code">{g.codeOptional}</label><input id="ag-code" name="code" maxLength={12} className="input w-44 uppercase" placeholder="AZIZ" /></div>
          <div><label className="label" htmlFor="ag-percent">{g.ownRate}</label><input id="ag-percent" name="percent" type="number" min={1} max={50} className="input w-28" placeholder={String(rules.percent)} /></div>
        </AdminForm>
      </section>

      <section className="mt-10">
        <h2 className="font-display text-2xl font-bold">{g.rulesTitle}</h2>
        <p className="max-w-3xl text-[15px] text-muted">{fill(g.rulesText, { percent: rules.percent, months: rules.months })}</p>
        <AdminForm key={`${rules.percent}-${rules.months}`} url="/api/admin/agents" extra={{ action: "rules" }} submit={g.save} className="card mt-4 flex flex-wrap items-end gap-3 p-4">
          <div><label className="label" htmlFor="ar-percent">{g.rulePercent}</label><input id="ar-percent" name="percent" type="number" min={1} max={50} required defaultValue={rules.percent} className="input w-28" /></div>
          <div><label className="label" htmlFor="ar-months">{g.ruleMonths}</label><input id="ar-months" name="months" type="number" min={1} max={60} required defaultValue={rules.months} className="input w-28" /></div>
        </AdminForm>
      </section>
    </div>
  );
}
