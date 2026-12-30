import Link from "next/link";
import { AdminForm } from "@/components/AdminGrowth";
import { AdminNav } from "@/components/AdminNav";
import { SetupActions, UseFile } from "@/components/SetupAdmin";
import { SetupFiles, SetupTalk } from "@/components/SetupTalk";
import { brandById } from "@/lib/brands";
import { money } from "@/lib/config";
import { planOf } from "@/lib/pages";
import { filesOf, messagesOf, setupList, setupRules, type SetupRow, type SetupStatus } from "@/lib/setups";
import { aiOn } from "@/lib/translate";
import { hasRealEmail } from "@/lib/telegram";
import { langOf } from "@/i18n/server";
import { ago, fill, href, INTL } from "@/i18n/config";
import { adminPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/setups">) {
  const { t } = await langOf(props.params);
  return { title: t.setup.adminTab, robots: { index: false } };
}

const GROUPS: SetupStatus[] = ["asked", "todo", "working", "ready", "unpaid"];

export default async function Setups(props: PageProps<"/[lang]/admin/setups">) {
  const { lang, t } = await adminPage(props.params);
  const g = t.setup, r = setupRules();
  const m = (c: number) => money(c, INTL[lang]);
  const open = setupList("open"), closed = setupList("closed");

  const card = (s: SetupRow) => {
    const plan = planOf(brandById(s.brand_id)!), files = filesOf(s.id);
    const edit = (path: string) => href(lang, `/dashboard/brand/${s.brand_id}${path}`);
    return (
      <article key={s.id} id={`s${s.id}`} className="card min-w-0 scroll-mt-24 p-5 target:ring-2 target:ring-brand-500" data-testid="setup-card" data-status={s.status}>
        <div className="flex flex-wrap items-center gap-2 text-xs font-semibold">
          <span className={`rounded-full px-2 py-0.5 ${s.price_cents ? "bg-emerald-100 text-emerald-800" : "bg-paper text-muted"}`}>{s.price_cents ? fill(g.paidBy, { price: m(s.price_cents), n: s.order_id! }) : s.status === "unpaid" ? g.notPaid : g.freeTag}</span>
          <span className="rounded-full bg-paper px-2 py-0.5 text-muted">{ago(s.created_at, lang)}</span>
          {s.helper && <span className="rounded-full bg-paper px-2 py-0.5 text-muted">{fill(g.by, { name: s.helper })}</span>}
        </div>
        <h3 className="mt-2 font-display text-xl font-bold"><Link href={href(lang, `/b/${s.slug}`)} className="hover:underline">{s.name}</Link></h3>
        <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[15px]">
          <dt className="text-muted">{g.owner}</dt><dd>{[s.owner_name, hasRealEmail(s.owner_email) && s.owner_email, s.owner_telegram && `@${s.owner_telegram}`].filter(Boolean).join(" · ")}</dd>
          {s.contact && <><dt className="text-muted">{g.contactShort}</dt><dd className="font-semibold">{s.contact}</dd></>}
          <dt className="text-muted">{g.plan}</dt><dd>{plan === "free" ? t.builder.freeName : plan === "plus" ? "Page Plus" : "Page Pro"}</dd>
        </dl>
        {s.note && <p className="mt-3 whitespace-pre-line break-words text-[15px]">{s.note}</p>}
        <div className="mt-4 space-y-4 empty:hidden">
          <SetupFiles files={files} t={t} actions={s.status === "working" ? (f) => <UseFile id={s.id} fileId={f.id} used={!!f.used} /> : undefined} />
          <SetupTalk messages={messagesOf(s.id)} mine="admin" owner={s.owner_name} lang={lang} t={t} />
        </div>
        {s.status === "working" && (
          <div className="mt-4 flex flex-wrap items-center gap-2" data-testid="setup-edit">
            {aiOn() && <Link href={edit("/import")} className="btn btn-primary !min-h-10" data-testid="setup-import">{t.imports.adminBtn}</Link>}
            {[["", t.dashboard.edit], ["/site", t.page.tab], ["/catalog", t.catalog.tab]].map(([p, label]) => <Link key={p} href={edit(p)} className="btn btn-ghost !min-h-10">{label}</Link>)}
          </div>
        )}
        <SetupActions key={s.status} id={s.id} status={s.status} paid={s.price_cents > 0} />
      </article>
    );
  };

  return (
    <div className="wrap py-10">
      <AdminNav lang={lang} t={t} active="setups" />
      <h1 className="mt-6 font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{g.adminTab}</h1>
      <p className="mt-2 max-w-3xl text-muted">{g.adminLead}</p>

      {open.length === 0 && <p className="mt-8 rounded-2xl bg-paper p-6 text-muted">{g.noneOpen}</p>}
      {GROUPS.map((k) => {
        const rows = open.filter((s) => s.status === k);
        return rows.length > 0 && (
          <section key={k} className="mt-10" aria-labelledby={`g-${k}`}>
            <h2 id={`g-${k}`} className="font-display text-2xl font-bold">{g.groups[k as keyof typeof g.groups]} <span className="text-muted">{rows.length}</span></h2>
            <div className="mt-4 grid grid-cols-1 items-start gap-4 lg:grid-cols-2">{rows.map(card)}</div>
          </section>
        );
      })}

      <section className="mt-12">
        <h2 className="font-display text-2xl font-bold">{g.beginTitle}</h2>
        <p className="max-w-3xl text-[15px] text-muted">{g.beginLead}</p>
        <AdminForm url="/api/admin/setups" extra={{ action: "begin" }} submit={g.begin} className="card mt-4 flex flex-wrap items-end gap-3 p-4">
          <div className="min-w-0 flex-1 basis-64"><label className="label" htmlFor="sb-business">{g.business}</label><input id="sb-business" name="business" required className="input" /></div>
          <div className="min-w-0 flex-1 basis-64"><label className="label" htmlFor="sb-note">{g.beginNote}</label><input id="sb-note" name="note" maxLength={1000} className="input" /></div>
        </AdminForm>
      </section>

      <section className="mt-10">
        <h2 className="font-display text-2xl font-bold">{g.rulesTitle}</h2>
        <p className="max-w-3xl text-[15px] text-muted">{g.rulesText}</p>
        <AdminForm key={JSON.stringify(r)} url="/api/admin/setups" extra={{ action: "rules" }} submit={g.save} className="card mt-4 flex flex-wrap items-end gap-3 p-4">
          <div><label className="label" htmlFor="sr-price">{g.rulePrice}</label><input id="sr-price" name="price" type="number" min={0} max={1000} step="0.01" required defaultValue={r.cents / 100} className="input w-28" /></div>
          <div><label className="label" htmlFor="sr-days">{g.ruleDays}</label><input id="sr-days" name="days" type="number" min={1} max={30} required defaultValue={r.days} className="input w-28" /></div>
          <label className="flex min-h-11 items-center gap-2 text-[15px]"><input type="checkbox" name="free" value="1" defaultChecked={r.free} className="h-5 w-5 accent-brand-600" />{g.ruleFree}</label>
        </AdminForm>
      </section>

      {closed.length > 0 && (
        <section className="mt-10">
          <h2 className="font-display text-2xl font-bold">{g.closedTitle}</h2>
          <ul className="mt-3 divide-y divide-line text-[15px]" data-testid="setups-closed">
            {closed.map((s) => (
              <li key={s.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5">
                <span><Link href={href(lang, `/b/${s.slug}`)} className="font-semibold hover:underline">{s.name}</Link> <span className="text-muted">{s.price_cents ? m(s.price_cents) : g.freeTag}</span></span>
                <span className="text-muted">{g.states[s.status]} · {ago(s.closed_at ?? s.created_at, lang)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
