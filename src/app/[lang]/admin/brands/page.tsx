import Link from "next/link";
import { BrandToggles, HideBrand } from "@/components/AdminActions";
import { logoUrl, type Brand } from "@/lib/brands";
import { siteDay } from "@/lib/day";
import { db } from "@/lib/db";
import { LISTINGS_EMAIL } from "@/lib/listings";
import { getConsole } from "@/i18n/console";
import { langOf } from "@/i18n/server";
import { fill, href, num } from "@/i18n/config";
import { adminPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/brands">) {
  const { lang } = await langOf(props.params);
  return { title: getConsole(lang).adminBrands, robots: { index: false } };
}

const PER = 50;
const STATUSES = ["live", "draft", "hidden"];
const LOOK: Record<string, string> = { live: "bg-emerald-100 text-emerald-800", draft: "bg-paper text-muted", hidden: "bg-red-100 text-red-800" };

export default async function Brands(props: PageProps<"/[lang]/admin/brands">) {
  const { lang, t } = await adminPage(props.params);
  const c = getConsole(lang), sp = await props.searchParams;
  const q = String(sp.q ?? "").trim().toLowerCase();
  const status = STATUSES.includes(String(sp.status)) ? String(sp.status) : "";
  const page = Math.max(1, Math.floor(Number(sp.page)) || 1);
  const where = "WHERE (? = '' OR ulower(b.name) LIKE ? OR b.slug LIKE ? OR ulower(u.email) LIKE ?) AND (? = '' OR b.status = ?)";
  const args = [q, `%${q}%`, `%${q}%`, `%${q}%`, status, status];
  const total = (db().prepare(`SELECT COUNT(*) n FROM brands b JOIN users u ON u.id = b.user_id ${where}`).get(...args) as { n: number }).n;
  const rows = db().prepare(
    `SELECT b.*, u.email owner_email, u.name owner_name,
       (SELECT COALESCE(SUM(count),0) FROM analytics_events e WHERE e.brand_id = b.id AND e.type = 'profile_view' AND e.day >= ?) visits
     FROM brands b JOIN users u ON u.id = b.user_id ${where} ORDER BY b.id DESC LIMIT ${PER} OFFSET ?`
  ).all(siteDay(29), ...args, (page - 1) * PER) as (Brand & { owner_email: string; owner_name: string; visits: number })[];
  const pages = Math.max(1, Math.ceil(total / PER));
  const link = (o: { status?: string; page?: number }) => { const s = o.status ?? status; return href(lang, `/admin/brands?${new URLSearchParams({ ...(q && { q }), ...(s && { status: s }), ...(o.page && { page: String(o.page) }) })}`); };

  return (
    <div className="wrap py-10">
      <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{c.adminBrands}</h1>
      <p className="mt-1 text-muted">{c.brandsLead}</p>
      <form className="mt-6 flex max-w-xl gap-2" action={href(lang, "/admin/brands")}>
        <label className="sr-only" htmlFor="bq">{c.searchBrands}</label>
        <input id="bq" name="q" defaultValue={q} placeholder={c.searchBrands} className="input" />
        {status && <input type="hidden" name="status" value={status} />}
        <button className="btn btn-primary">{c.search}</button>
      </form>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {["", ...STATUSES].map((s) => <Link key={s} href={link({ status: s })} aria-current={s === status ? "true" : undefined} className={`inline-flex min-h-9 items-center rounded-full px-4 text-sm font-semibold ${s === status ? "bg-ink text-white" : "bg-paper hover:bg-brand-50"}`}>{s ? c.statuses[s] : c.anyStatus}</Link>)}
        <span className="ml-auto text-sm text-muted">{fill(c.brandsN, { n: num(total, lang) })}</span>
      </div>
      {rows.length === 0 ? <p className="mt-6 rounded-2xl bg-paper p-6">{c.noBrands}</p> : (
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-[15px]" data-testid="brand-table">
            <thead className="text-sm text-muted"><tr>{c.brandCols.map((x, i) => <th key={i} className={`py-2 pr-4 font-medium ${i === 3 ? "text-right" : ""}`}>{x}</th>)}</tr></thead>
            <tbody>
              {rows.map((b) => (
                <tr key={b.id} className="border-t border-line">
                  <td className="py-3 pr-4"><Link href={href(lang, `/b/${b.slug}`)} className="flex items-center gap-3 font-semibold hover:underline">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={logoUrl(b)} alt="" loading="lazy" className="h-10 w-10 shrink-0 rounded-lg border border-line object-contain" /><span>{b.name}{b.is_sample ? <span className="ml-2 text-xs font-normal text-muted">{t.admin.sample}</span> : null}</span></Link></td>
                  <td className="pr-4">{b.owner_email === LISTINGS_EMAIL ? <span className="text-muted">{c.starter}</span> : <Link href={href(lang, `/admin/users/${b.user_id}`)} className="hover:underline">{b.owner_name}<span className="block text-sm text-muted">{b.owner_email}</span></Link>}</td>
                  <td className="pr-4"><span className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${LOOK[b.status]}`}>{c.statuses[b.status]}</span></td>
                  <td className="pr-4 text-right tabular-nums"><Link href={href(lang, `/dashboard/brand/${b.id}/stats`)} className="font-semibold text-brand-600 hover:underline" aria-label={`${c.stats}: ${b.name}`}>{num(b.visits, lang)}</Link></td>
                  <td className="pr-4"><BrandToggles brandId={b.id} verified={!!b.verified} featured={!!b.featured} /></td>
                  <td><div className="flex items-center justify-end gap-2"><Link href={href(lang, `/dashboard/brand/${b.id}/site`)} className="btn btn-ghost !px-3 text-sm">{c.edit}</Link>{b.status !== "draft" && <HideBrand id={b.id} hidden={b.status === "hidden"} words={{ hide: c.hide, sure: c.hideSure, show: c.show }} />}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {pages > 1 && (
        <nav className="mt-6 flex items-center gap-3 text-[15px]">
          {page > 1 && <Link href={link({ page: page - 1 })} className="btn btn-ghost">{t.directory.prev}</Link>}
          <span className="text-muted">{fill(t.directory.page, { p: page, n: pages })}</span>
          {page < pages && <Link href={link({ page: page + 1 })} className="btn btn-ghost">{t.directory.next}</Link>}
        </nav>
      )}
    </div>
  );
}
