import Link from "next/link";
import { db } from "@/lib/db";
import { AdminNav } from "@/components/AdminNav";
import { langOf } from "@/i18n/server";
import { fill, href, num } from "@/i18n/config";
import { adminPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/audit">) {
  const { t } = await langOf(props.params);
  return { title: t.trust.audit, robots: { index: false } };
}

const PER = 100;

export default async function Audit(props: PageProps<"/[lang]/admin/audit">) {
  const { lang, t } = await adminPage(props.params);
  const tr = t.trust;
  const sp = await props.searchParams;
  const action = String(sp.action ?? "");
  const who = String(sp.who ?? "").trim().toLowerCase();
  const entity = String(sp.entity ?? "");
  const entityId = String(sp.id ?? "");
  const page = Math.max(1, Number(sp.page) || 1);
  const d = db();
  const actions = (d.prepare("SELECT DISTINCT action FROM audit_log ORDER BY action").all() as { action: string }[]).map((r) => r.action);
  const where = `WHERE (? = '' OR a.action = ?) AND (? = '' OR ulower(u.email) LIKE ?) AND (? = '' OR a.entity = ?) AND (? = '' OR a.entity_id = ?)`;
  const args = [action, action, who, `%${who}%`, entity, entity, entityId, Number(entityId) || 0];
  const total = (d.prepare(`SELECT COUNT(*) n FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ${where}`).get(...args) as { n: number }).n;
  const rows = d.prepare(
    `SELECT a.*, u.email FROM audit_log a LEFT JOIN users u ON u.id = a.actor_id ${where} ORDER BY a.id DESC LIMIT ${PER} OFFSET ?`
  ).all(...args, (page - 1) * PER) as { id: number; action: string; entity: string; entity_id: number | null; data: string; created_at: string; email: string | null }[];
  const pages = Math.max(1, Math.ceil(total / PER));
  const qs = (extra: Record<string, string>) =>
    href(lang, `/admin/audit?${new URLSearchParams(Object.fromEntries(Object.entries({ action, who, entity, id: entityId, ...extra }).filter(([, v]) => v)))}`);

  return (
    <div className="wrap py-10">
      <AdminNav lang={lang} t={t} active="audit" />
      <h1 className="mt-6 font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{tr.audit}</h1>
      <p className="mt-2 text-muted">{tr.auditLead}</p>
      <form className="mt-6 flex flex-wrap gap-2" action={href(lang, "/admin/audit")}>
        <label className="sr-only" htmlFor="aa">{tr.action}</label>
        <select id="aa" name="action" defaultValue={action} className="input max-w-[240px]">
          <option value="">{tr.allActions}</option>
          {actions.map((a) => <option key={a} value={a}>{a}</option>)}
        </select>
        <label className="sr-only" htmlFor="aw">{tr.byWho}</label>
        <input id="aw" name="who" defaultValue={who} placeholder={tr.byWho} className="input max-w-[240px]" />
        {entity && <input type="hidden" name="entity" value={entity} />}
        {entityId && <input type="hidden" name="id" value={entityId} />}
        <button className="btn btn-ghost">{t.directory.searchLabel}</button>
        {(action || who || entity) && <Link href={href(lang, "/admin/audit")} className="btn btn-ghost">{tr.clear}</Link>}
      </form>
      <p className="mt-3 text-sm text-muted">{fill(tr.entries, { n: num(total, lang) })}</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[860px] text-left text-[14px]">
          <thead className="text-sm text-muted"><tr>{tr.auditCols.map((c) => <th key={c} className="py-2 pr-3">{c}</th>)}</tr></thead>
          <tbody>
            {rows.map((l) => (
              <tr key={l.id} className="border-t border-line align-top">
                <td className="whitespace-nowrap py-2 pr-3 text-muted">{l.created_at.replace("T", " ").slice(0, 19)}</td>
                <td className="pr-3">{l.email ?? t.admin.system}</td>
                <td className="pr-3 font-semibold">{l.action}</td>
                <td className="pr-3"><Link className="text-brand-600 hover:underline" href={qs({ entity: l.entity, id: String(l.entity_id ?? ""), page: "" })}>{l.entity}{l.entity_id != null ? ` #${l.entity_id}` : ""}</Link></td>
                <td className="max-w-[420px] break-words font-mono text-xs text-muted">{l.data !== "{}" ? l.data.slice(0, 400) : ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="mt-6 flex items-center gap-3 text-[15px]">
          {page > 1 && <Link href={qs({ page: String(page - 1) })} className="btn btn-ghost">{t.directory.prev}</Link>}
          <span className="text-muted">{fill(t.directory.page, { p: page, n: pages })}</span>
          {page < pages && <Link href={qs({ page: String(page + 1) })} className="btn btn-ghost">{t.directory.next}</Link>}
        </nav>
      )}
    </div>
  );
}
