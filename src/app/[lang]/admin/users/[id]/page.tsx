import Link from "next/link";
import { notFound } from "next/navigation";
import { UserStatusButton } from "@/components/AdminTrust";
import { OrderTable } from "@/components/OrderTable";
import { logoUrl } from "@/lib/brands";
import { money } from "@/lib/config";
import { siteDay } from "@/lib/day";
import { db } from "@/lib/db";
import { LISTINGS_EMAIL } from "@/lib/listings";
import { ordersOf } from "@/lib/orders";
import { managedBrands } from "@/lib/team";
import { getConsole } from "@/i18n/console";
import { langOf } from "@/i18n/server";
import { ago, href, INTL, num } from "@/i18n/config";
import { adminPage } from "../../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/users/[id]">) {
  const { lang } = await langOf(props.params);
  return { title: getConsole(lang).owners, robots: { index: false } };
}

// One account: who it is, the brands it runs and what it paid.
export default async function UserPage(props: PageProps<"/[lang]/admin/users/[id]">) {
  const { lang, t, user: me } = await adminPage(props.params);
  const c = getConsole(lang), d = db();
  const u = d.prepare(
    `SELECT u.id, u.name, u.email, u.role, u.status, u.created_at, (SELECT MAX(last_seen) FROM sessions s WHERE s.user_id = u.id) seen,
       (SELECT COALESCE(SUM(amount_cents),0) FROM orders o WHERE o.user_id = u.id AND o.status = 'paid') paid
     FROM users u WHERE u.id = ? AND u.email != ?`
  ).get(Number((await props.params).id), LISTINGS_EMAIL) as { id: number; name: string; email: string; role: string; status: string; created_at: string; seen: string | null; paid: number } | undefined;
  if (!u) notFound();
  const visits = d.prepare("SELECT COALESCE(SUM(count),0) n FROM analytics_events WHERE brand_id = ? AND type = 'profile_view' AND day >= ?");
  const brands = managedBrands(u.id).map((b) => ({ ...b, visits: (visits.get(b.id, siteDay(29)) as { n: number }).n }));
  const orders = ordersOf(u.id, 100);
  return (
    <div className="wrap py-10">
      <Link href={href(lang, "/admin/users")} className="text-sm font-semibold text-brand-700 hover:underline">← {c.back}</Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-[clamp(28px,4vw,40px)] font-extrabold leading-tight">{u.name}</h1>
          <p className="text-muted">{u.email} · {u.role === "admin" ? t.trust.roleAdmin : t.trust.roleAdvertiser} · <span className={u.status === "active" ? "text-emerald-700" : "font-semibold text-red-700"}>{u.status === "active" ? t.trust.active : t.trust.suspended}</span></p>
        </div>
        {u.id !== me.id && <UserStatusButton id={u.id} status={u.status} />}
      </div>
      <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 rounded-2xl bg-paper p-5 lg:grid-cols-4">
        {[[c.joined, u.created_at.slice(0, 10)], [c.lastSeen, u.seen ? ago(u.seen, lang) : c.never], [c.paid, money(u.paid, INTL[lang])], [c.ownerBrands, num(brands.length, lang)]].map(([l, v]) => (
          <div key={l}><dt className="text-sm text-muted">{l}</dt><dd className="font-display text-xl font-bold">{v}</dd></div>
        ))}
      </dl>
      <h2 className="mt-10 font-display text-xl font-bold">{c.ownerBrands}</h2>
      {brands.length === 0 && <p className="mt-2 text-muted">{c.noBrands}</p>}
      <ul className="mt-2 divide-y divide-line">
        {brands.slice(0, 100).map((b) => (
          <li key={b.id} className="flex flex-wrap items-center gap-3 py-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={logoUrl(b)} alt="" loading="lazy" className="h-11 w-11 rounded-lg border border-line object-contain" />
            <span className="min-w-[10rem] flex-1"><Link href={href(lang, `/b/${b.slug}`)} className="font-semibold hover:underline">{b.name}</Link><span className="block text-sm text-muted">{c.statuses[b.status]} · {c.visits30}: {num(b.visits, lang)}</span></span>
            <Link href={href(lang, `/dashboard/brand/${b.id}/stats`)} className="btn btn-ghost">{c.stats}</Link>
            <Link href={href(lang, `/dashboard/brand/${b.id}/site`)} className="btn btn-ghost">{c.edit}</Link>
          </li>
        ))}
      </ul>
      <h2 className="mt-10 font-display text-xl font-bold">{c.ownerOrders}</h2>
      {orders.length ? <OrderTable lang={lang} t={t} orders={orders} admin /> : <p className="mt-2 text-muted">{c.noOrders}</p>}
    </div>
  );
}
