import { creditBalance } from "@/lib/growth";
import { agentOf } from "@/lib/agents";
import { orderItem } from "@/components/orderItem";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { analyticsFor, logoUrl, placementsFor } from "@/lib/brands";
import { managedBrands } from "@/lib/team";
import { TelegramConnect } from "@/components/TelegramConnect";
import { hasRealEmail, telegramEnabled } from "@/lib/telegram";
import { newLeadCount } from "@/lib/leads";
import { releaseExpired } from "@/lib/inventory";
import { money } from "@/lib/config";
import { RefreshUntilPaid } from "@/components/RefreshUntilPaid";
import { ImportOffer } from "@/components/ImportOffer";
import { SetupOffer } from "@/components/SetupBar";
import { SpotNudge } from "@/components/SpotNudge";
import { langOf } from "@/i18n/server";
import { fill, href, INTL, num } from "@/i18n/config";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/dashboard">) {
  const { t } = await langOf(props.params);
  return { title: t.dashboard.title, robots: { index: false } };
}

const STATUS_CLASS: Record<string, string> = {
  reserved: "bg-sun/30 text-ink",
  in_review: "bg-brand-100 text-brand-700",
  live: "bg-emerald-100 text-emerald-800",
  rejected: "bg-red-100 text-red-800",
};

export default async function Dashboard(props: PageProps<"/[lang]/dashboard">) {
  const { lang, t } = await langOf(props.params);
  const d = t.dashboard;
  const fmt = (n: number) => num(n, lang);
  const user = await currentUser();
  if (!user) redirect(href(lang, `/login?next=${href(lang, "/dashboard")}`));
  releaseExpired();
  const sp = await props.searchParams;
  const brands = managedBrands(user.id);
  const unread = newLeadCount(user.id);
  const tg = db().prepare("SELECT telegram_chat_id FROM users WHERE id = ?").get(user.id) as { telegram_chat_id: string | null };
  const orders = db().prepare(
    `SELECT o.*, b.name brand, b.id brand_id, p.w, p.h, EXISTS (SELECT 1 FROM bank_invoices i WHERE i.order_id = o.id AND i.withdrawn_at IS NULL) invoiced FROM orders o JOIN placements p ON p.id = o.placement_id JOIN brands b ON b.id = p.brand_id
     WHERE o.user_id = ? ORDER BY o.id DESC LIMIT 50`
  ).all(user.id) as { id: number; status: string; amount_cents: number; units: number; created_at: string; brand: string; brand_id: number; w: number; h: number; kind: string; meta: string; invoiced: number }[];
  // Payme and Click send people back here whether they paid or not, so the order itself says what happened.
  const back = sp.paid ? orders.find((o) => o.id === Number(sp.paid)) : undefined;
  const credit = creditBalance(user.id);
  const claimed = brands.find((b) => b.id === Number(sp.claimed) && b.listing === 2);

  return (
    <div className="wrap py-10">
      {back && (back.status === "paid" ? (
        <div role="status" className="mb-6 rounded-2xl bg-emerald-50 p-5 text-emerald-900" data-testid="paid">
          <p className="font-semibold">{d.paidTitle}</p>
          <p className="text-[15px]">{back.kind === "placement" ? d.paidText : back.kind === "setup" ? t.setup.paidText : back.kind === "address" ? t.address.paidText : d.paidUpgradeText}</p>
          {back.kind === "setup" && <Link href={href(lang, `/dashboard/brand/${back.brand_id}/setup`)} className="btn btn-primary mt-3">{t.setup.open}</Link>}
          {back.kind === "address" && <Link href={href(lang, `/dashboard/brand/${back.brand_id}/address`)} className="btn btn-primary mt-3">{t.address.nameBtn}</Link>}
        </div>
      ) : back.status === "pending" && (
        <div role="status" className="mb-6 rounded-2xl bg-sun/20 p-5" data-testid="paying">
          <p className="font-semibold">{d.payingTitle}</p>
          <p className="text-[15px]">{d.payingText}</p>
          <Link href={href(lang, `/checkout/${back.id}`)} className="btn btn-ghost mt-3">{d.finish}</Link>
          <RefreshUntilPaid />
        </div>
      ))}
      {claimed && (
        <div role="status" className="mb-6 rounded-2xl bg-emerald-50 p-5 text-emerald-900" data-testid="claimed">
          <p className="font-semibold">{fill(t.listings.welcomeTitle, { name: claimed.name })}</p>
          <p className="text-[15px]">{t.listings.welcomeText}</p>
          <Link href={href(lang, `/dashboard/brand/${claimed.id}`)} className="btn btn-primary mt-3">{d.edit}</Link>
        </div>
      )}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{d.brands}</h1>
          <p className="mt-1 text-muted">{hasRealEmail(user.email) ? fill(d.signedIn, { email: user.email }) : fill(t.tgAuth.signedInTg, { name: user.name })}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href={href(lang, "/dashboard/inbox")} className="btn btn-ghost">
            {t.leads.title}
            {unread > 0 && <span className="rounded-full bg-brand-600 px-2 py-0.5 text-xs font-bold text-white" data-testid="new-leads">{fill(t.leads.newN, { n: unread })}</span>}
          </Link>
          {agentOf(user.id) && <Link href={href(lang, "/dashboard/agent")} className="btn btn-ghost" data-testid="agent-link">{t.agents.link}</Link>}
          <Link href={href(lang, "/dashboard/invite")} className="btn btn-ghost">
            {t.growth.inviteTitle}
            {credit > 0 && <span className="rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white">{money(credit, INTL[lang])}</span>}
          </Link>
          <Link href={href(lang, "/dashboard/digest")} className="btn btn-ghost">{t.digest.link}</Link>
          <Link href={href(lang, "/dashboard/security")} className="btn btn-ghost">{t.security.link}</Link>
          <Link href={href(lang, "/help")} className="btn btn-ghost">{t.nav.help}</Link>
          <Link href={href(lang, "/advertise")} className="btn btn-primary">{d.buyMore}</Link>
        </div>
      </div>

      {brands.length === 0 && (
        <div className="mt-8 rounded-2xl bg-paper p-10 text-center">
          <h2 className="font-display text-2xl font-bold">{d.emptyTitle}</h2>
          <p className="mt-2 text-muted">{d.emptyText}</p>
          <ol className="mx-auto mt-6 grid max-w-3xl gap-3 text-left sm:grid-cols-2 lg:grid-cols-4" data-testid="first-steps">
            {t.home.businessSteps.map((step, i) => (
              <li key={i} className="flex gap-3 rounded-xl bg-white p-4 text-[15px]">
                <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-600 text-sm font-bold text-white">{i + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
          <Link href={href(lang, "/advertise")} className="btn btn-primary mt-6">{t.nav.getSpot}</Link>
        </div>
      )}

      {brands.length > 0 && telegramEnabled() && <div className="mt-6"><TelegramConnect enabled connected={!!tg.telegram_chat_id} /></div>}

      <div className="mt-8 space-y-6">
        {brands.map((b) => {
          const a = analyticsFor(b.id);
          const max = Math.max(1, ...a.days.map((d) => d.impression));
          const spots = placementsFor(b.id);
          const ctr = a.totals.impression ? (a.totals.wall_click / a.totals.impression) * 100 : 0;
          return (
            <section key={b.id} className="card overflow-hidden">
              <div className="flex flex-wrap items-center gap-4 border-b border-line p-5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl(b)} alt="" className="h-14 w-14 rounded-xl border border-line object-contain" />
                <div className="min-w-[10rem] flex-1">
                  <h2 className="truncate font-display text-xl font-bold">{b.name}</h2>
                  <p className="text-sm text-muted">{b.status === "live" ? d.live : d.private}{b.my_role === "editor" ? ` · ${t.owner.sharedWithYou}` : ""}</p>
                </div>
                <Link href={href(lang, `/b/${b.slug}`)} className="btn btn-ghost">{d.view}</Link>
                <Link href={href(lang, `/dashboard/brand/${b.id}`)} className="btn btn-ghost">{d.edit}</Link>
                <Link href={href(lang, `/dashboard/brand/${b.id}/stats`)} className="btn btn-ghost">{t.owner.stats}</Link>
                <Link href={href(lang, `/dashboard/brand/${b.id}/promote`)} className="btn btn-ghost">{t.owner.promote}</Link>
                <Link href={href(lang, `/dashboard/brand/${b.id}/team`)} className="btn btn-ghost">{t.owner.team}</Link>
              </div>
              <ImportOffer lang={lang} t={t} brand={b} place="card" />
              <SetupOffer lang={lang} t={t} id={b.id} card />
              <div className="grid gap-6 p-5 lg:grid-cols-[minmax(0,1fr)_320px]">
                <div className="min-w-0">
                  <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                    {[[d.impressions, a.totals.impression], [d.clicks, a.totals.wall_click], [d.views, a.totals.profile_view], [d.visits, a.totals.website_click]].map(([l, n]) => (
                      <div key={l as string}><dt className="text-sm text-muted">{l}</dt><dd className="font-display text-2xl font-bold">{fmt(n as number)}</dd></div>
                    ))}
                  </dl>
                  <p className="mt-1 text-sm text-muted">{fill(d.period, { r: ctr.toFixed(1) })}{b.is_sample ? d.sampleNums : ""}</p>
                  {a.totals.impression === 0 ? (
                    <p className="mt-4 grid h-28 place-items-center rounded-xl bg-paper text-[15px] text-muted">{d.noData}</p>
                  ) : (
                  <div className="mt-4 flex h-28 items-end gap-[3px]" aria-label={d.chart} role="img">
                    {a.days.map((day) => {
                      const v = day.impression;
                      return <div key={day.day} title={fill(d.dayTip, { d: day.day, n: fmt(v) })} className="flex-1 rounded-t bg-brand-500/80 hover:bg-brand-700" style={{ height: `${Math.max(2, (v / max) * 100)}%` }} />;
                    })}
                  </div>
                  )}
                </div>
                <div>
                  <h3 className="font-semibold">{d.placements}</h3>
                  {spots.length === 0 && (b.listing === 2 ? <SpotNudge lang={lang} t={t} id={b.id} /> : <p className="mt-2 text-[15px] text-muted">{d.noPlacements}</p>)}
                  <ul className="mt-2 space-y-2">
                    {spots.map((p) => {
                      const label = d.status[p.status] ?? p.status, cls = STATUS_CLASS[p.status] ?? "bg-paper";
                      return (
                        <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-paper px-3 py-2 text-[15px]">
                          <span>{fill(t.checkout.placementVal, { w: p.w, h: p.h, x: p.x, y: p.y })}</span>
                          <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{label}</span>
                          {p.status === "rejected" && p.notes && <p className="w-full text-sm text-muted" data-testid="declined-reason">{fill(d.declinedReason, { notes: p.notes })}</p>}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            </section>
          );
        })}
      </div>

      {orders.length > 0 && (
        <section className="mt-12">
          <h2 className="font-display text-2xl font-bold">{d.orders}</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[560px] text-left text-[15px]">
              <thead className="text-sm text-muted"><tr>{d.cols.map((c, i) => <th key={c} className={i === 0 ? "py-2" : undefined}>{c}</th>)}<th /></tr></thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id} className="border-t border-line">
                    <td className="py-3">#{o.id}</td>
                    <td>{new Date(o.created_at.replace(" ", "T") + "Z").toLocaleDateString(INTL[lang])}</td>
                    <td>{o.brand}</td>
                    <td>{o.kind === "placement" ? `${o.w} × ${o.h}` : orderItem(o, t)}</td>
                    <td>{money(o.amount_cents, INTL[lang])}</td>
                    <td>{o.status === "pending" ? <Link href={href(lang, `/checkout/${o.id}`)} className="font-semibold text-brand-600 hover:underline">{o.invoiced ? t.bank.waitingShort : d.finish}</Link> : d.orderStatus[o.status] ?? o.status}</td>
                    <td>{o.status !== "pending" && <Link href={href(lang, `/receipt/${o.id}`)} className="text-brand-600 hover:underline">{t.pay.receipt}</Link>}{o.status === "pending" && !!o.invoiced && <Link href={href(lang, `/invoice/${o.id}`)} className="text-brand-600 hover:underline">{t.bank.invoice}</Link>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
