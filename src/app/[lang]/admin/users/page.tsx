import Link from "next/link";
import { db } from "@/lib/db";
import { UserStatusButton } from "@/components/AdminTrust";
import { getConsole } from "@/i18n/console";
import { langOf } from "@/i18n/server";
import { fill, href, num } from "@/i18n/config";
import { LISTINGS_EMAIL } from "@/lib/listings";
import { adminPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/users">) {
  const { lang } = await langOf(props.params);
  return { title: getConsole(lang).owners, robots: { index: false } };
}

const PER = 50;

export default async function Users(props: PageProps<"/[lang]/admin/users">) {
  const { lang, t, user: me } = await adminPage(props.params);
  const tr = t.trust;
  const sp = await props.searchParams;
  const q = String(sp.q ?? "").trim().toLowerCase();
  const status = sp.status === "suspended" ? "suspended" : "";
  // Owners unless asked otherwise. A search looks through everyone.
  const role = sp.role === "admin" ? "admin" : q ? "" : "advertiser";
  const c = getConsole(lang);
  const page = Math.max(1, Number(sp.page) || 1);
  // The account that holds unclaimed starter pages isn't a person.
  const where = `WHERE u.email != '${LISTINGS_EMAIL}' AND (? = '' OR ulower(u.email) LIKE ? OR ulower(u.name) LIKE ?) AND (? = '' OR u.status = ?) AND (? = '' OR u.role = ?)`;
  const args = [q, `%${q}%`, `%${q}%`, status, status, role, role];
  const total = (db().prepare(`SELECT COUNT(*) n FROM users u ${where}`).get(...args) as { n: number }).n;
  const rows = db().prepare(
    `SELECT u.id, u.email, u.name, u.role, u.status, u.totp_enabled, u.created_at,
       (SELECT COUNT(*) FROM brands b WHERE b.user_id = u.id) brands,
       (SELECT COALESCE(SUM(amount_cents),0) FROM orders o WHERE o.user_id = u.id AND o.status = 'paid') spent
     FROM users u ${where} ORDER BY u.id DESC LIMIT ${PER} OFFSET ?`
  ).all(...args, (page - 1) * PER) as { id: number; email: string; name: string; role: string; status: string; totp_enabled: number; created_at: string; brands: number; spent: number }[];
  const pages = Math.max(1, Math.ceil(total / PER));
  const link = (p: number) => href(lang, `/admin/users?${new URLSearchParams({ ...(q && { q }), ...(status && { status }), ...(role === "admin" && { role }), page: String(p) })}`);

  return (
    <div className="wrap py-10">
      <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{c.owners}</h1>
      <p className="mt-1 text-muted">{c.ownersLead}</p>
      <div className="mt-4 flex gap-2">
        {([["advertiser", c.owners, "/admin/users"], ["admin", c.admins, "/admin/users?role=admin"]] as const).map(([k, label, to]) => (
          <Link key={k} href={href(lang, to)} aria-current={role === k ? "true" : undefined} className={`inline-flex min-h-9 items-center rounded-full px-4 text-sm font-semibold ${role === k ? "bg-ink text-white" : "bg-paper hover:bg-brand-50"}`}>{label}</Link>
        ))}
      </div>
      <form className="mt-6 flex flex-wrap gap-2" action={href(lang, "/admin/users")}>
        <label className="sr-only" htmlFor="uq">{tr.searchUsers}</label>
        <input id="uq" name="q" defaultValue={q} placeholder={tr.searchUsers} className="input max-w-sm" />
        <label className="flex items-center gap-2 px-2 text-[15px]"><input type="checkbox" name="status" value="suspended" defaultChecked={!!status} className="h-5 w-5 accent-brand-600" /> {tr.onlySuspended}</label>
        <button className="btn btn-ghost">{t.directory.searchLabel}</button>
      </form>
      <p className="mt-3 text-sm text-muted">{fill(tr.usersCount, { n: num(total, lang) })}</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[860px] text-left text-[15px]">
          <thead className="text-sm text-muted"><tr>{tr.userCols.map((c) => <th key={c} className="py-2 pr-3">{c}</th>)}</tr></thead>
          <tbody>
            {rows.map((u) => (
              <tr key={u.id} className="border-t border-line">
                <td className="py-2 pr-3"><Link href={href(lang, `/admin/users/${u.id}`)} className="font-semibold hover:underline">{u.name}</Link><br /><span className="text-sm text-muted">{u.email}</span></td>
                <td className="pr-3">{u.role === "admin" ? tr.roleAdmin : tr.roleAdvertiser}{u.totp_enabled ? <span className="ml-2 rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-800">2FA</span> : null}</td>
                <td className="pr-3">{num(u.brands, lang)}</td>
                <td className="pr-3">${num(u.spent / 100, lang)}</td>
                <td className="pr-3 text-sm text-muted">{u.created_at.slice(0, 10)}</td>
                <td className="pr-3">{u.status === "active" ? <span className="text-emerald-700">{tr.active}</span> : <span className="font-semibold text-red-700">{tr.suspended}</span>}</td>
                <td>{u.id !== me.id && <UserStatusButton id={u.id} status={u.status} />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pages > 1 && (
        <nav className="mt-6 flex items-center gap-3 text-[15px]">
          {page > 1 && <Link href={link(page - 1)} className="btn btn-ghost">{t.directory.prev}</Link>}
          <span className="text-muted">{fill(t.directory.page, { p: page, n: pages })}</span>
          {page < pages && <Link href={link(page + 1)} className="btn btn-ghost">{t.directory.next}</Link>}
        </nav>
      )}
    </div>
  );
}
