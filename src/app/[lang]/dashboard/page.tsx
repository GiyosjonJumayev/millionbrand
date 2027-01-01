import { creditBalance } from "@/lib/growth";
import Link from "next/link";
import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { analyticsFor, logoUrl, placementsFor } from "@/lib/brands";
import { managedBrands } from "@/lib/team";
import { TelegramConnect } from "@/components/TelegramConnect";
import { telegramEnabled } from "@/lib/telegram";
import { newLeadCount } from "@/lib/leads";
import { releaseExpired } from "@/lib/inventory";
import { money } from "@/lib/config";
import { RefreshUntilPaid } from "@/components/RefreshUntilPaid";
import { ImportOffer } from "@/components/ImportOffer";
import { SetupOffer } from "@/components/SetupBar";
import { SpotNudge } from "@/components/SpotNudge";
import { BarChart } from "@/components/BarChart";
import { OrderTable } from "@/components/OrderTable";
import { PeriodTiles } from "@/components/Visits";
import { ordersOf } from "@/lib/orders";
import { buckets, CONTACT_TYPES, eventDays, fillBuckets, totals } from "@/lib/reports";
import { getConsole } from "@/i18n/console";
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
  const d = t.dashboard, c = getConsole(lang), days = buckets("day", lang);
  const fmt = (n: number) => num(n, lang);
  const user = await currentUser();
  if (!user) redirect(href(lang, `/login?next=${href(lang, "/dashboard")}`));
  // Admins have a dashboard of their own.
  if (user.role === "admin") redirect(href(lang, "/admin"));
  releaseExpired();
  const sp = await props.searchParams;
  const brands = managedBrands(user.id);
  const unread = newLeadCount(user.id);
  const tg = db().prepare("SELECT telegram_chat_id FROM users WHERE id = ?").get(user.id) as { telegram_chat_id: string | null };
  const orders = ordersOf(user.id);
  // Payme and Click send people back here whether they paid or not, so the order itself says what happened.
  const back = sp.paid ? orders.find((o) => o.id === Number(sp.paid)) : undefined;
  const credit = creditBalance(user.id);
  const claimed = brands.find((b) => b.id === Number(sp.claimed) && b.listing === 2);

  const onWall = brands.some((b) => placementsFor(b.id).length > 0);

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
          <h1 className="font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{fill(c.hello, { name: user.name })}</h1>
          <p className="mt-1 text-muted">{c.helloText}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {unread > 0 && <Link href={href(lang, "/dashboard/inbox")} className="btn btn-ghost">{t.leads.title}<span className="rounded-full bg-brand-600 px-2 py-0.5 text-xs font-bold text-white" data-testid="new-leads">{fill(t.leads.newN, { n: unread })}</span></Link>}
          {credit > 0 && <Link href={href(lang, "/dashboard/invite")} className="btn btn-ghost">{t.growth.inviteTitle}<span className="rounded-full bg-emerald-600 px-2 py-0.5 text-xs font-bold text-white">{money(credit, INTL[lang])}</span></Link>}
          {onWall && <Link href={href(lang, "/advertise")} className="btn btn-primary">{d.buyMore}</Link>}
        </div>
      </div>

      {brands.length === 0 && (
        <div className="mt-8 rounded-2xl bg-paper p-10 text-center">
          <h2 className="font-display text-2xl font-bold">{d.emptyTitle}</h2>
          <p className="mt-2 text-muted">{d.emptyText}</p>
          <ol className="mx-auto mt-6 grid max-w-3xl gap-3 text-left sm:grid-cols-3" data-testid="first-steps">
            {t.home.businessSteps.slice(1).map((step, i) => (
              <li key={i} className="flex gap-3 rounded-xl bg-white p-4 text-[15px]">
                <span aria-hidden="true" className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-600 text-sm font-bold text-white">{i + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
          <Link href={href(lang, "/dashboard/new")} className="btn btn-primary mt-6" data-testid="add-brand">{c.addBrand}</Link>
        </div>
      )}

      {brands.length > 0 && telegramEnabled() && <div className="mt-6"><TelegramConnect enabled connected={!!tg.telegram_chat_id} /></div>}

      <div className="mt-8 space-y-6">
        {brands.map((b) => {
          const visits = eventDays(b.id, ["profile_view"]);
          const bars = fillBuckets(visits, days);
          const a = analyticsFor(b.id).totals, spots = placementsFor(b.id);
          const contacts = totals(eventDays(b.id, CONTACT_TYPES)).month.now;
          return (
            <section key={b.id} className="card overflow-hidden" aria-label={b.name}>
              <div className="flex flex-wrap items-center gap-4 border-b border-line p-5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={logoUrl(b)} alt="" className="h-14 w-14 rounded-xl border border-line object-contain" />
                <div className="min-w-[10rem] flex-1">
                  <h2 className="truncate font-display text-xl font-bold">{b.name}</h2>
                  <p className="text-sm text-muted">{b.status === "live" ? d.live : d.private}{b.my_role === "editor" ? ` · ${t.owner.sharedWithYou}` : ""}</p>
                </div>
                <Link href={href(lang, `/b/${b.slug}`)} className="btn btn-ghost">{d.view}</Link>
                <Link href={href(lang, `/dashboard/brand/${b.id}/site`)} className="btn btn-primary">{c.editPage}</Link>
              </div>
              <ImportOffer lang={lang} t={t} brand={b} place="card" />
              <SetupOffer lang={lang} t={t} id={b.id} card />
              <div className="grid gap-8 p-5 lg:grid-cols-[minmax(0,1fr)_300px]">
                <div className="min-w-0">
                  <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-4"><h3 className="font-semibold">{c.visitsTitle}</h3><Link href={href(lang, `/dashboard/brand/${b.id}/stats`)} className="text-[15px] font-semibold text-brand-600 hover:underline">{c.allStats}</Link></div>
                  <PeriodTiles lang={lang} n={totals(visits)} testid="visits" />
                  <div className="mt-5">{bars.some(Boolean) ? <BarChart title={c.chart.day} bars={days.map((x, i) => ({ ...x, n: bars[i] }))} lang={lang} height={112} table={{ show: c.table, period: c.period, amount: c.pageVisits }} /> : <p className="rounded-xl bg-paper p-5 text-[15px] text-muted">{c.noVisits}</p>}</div>
                  <p className="mt-4 text-sm text-muted">{c.month}: {d.impressions} {fmt(a.impression)} · {c.wallClicks} {fmt(a.wall_click)} · {c.contacts} {fmt(contacts)}{b.is_sample ? d.sampleNums : ""}</p>
                </div>
                <div>
                  <h3 className="font-semibold">{d.placements}</h3>
                  {spots.length === 0 && (b.listing === 2 ? <SpotNudge lang={lang} t={t} id={b.id} /> : (
                    <div className="mt-2 rounded-2xl bg-brand-50 p-4" data-testid="reserve-spot">
                      <p className="text-[15px]">{d.noPlacements}</p>
                      <Link href={href(lang, `/advertise?brand=${b.id}`)} className="btn btn-primary mt-3">{c.reserve}</Link>
                    </div>
                  ))}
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
          <div className="flex items-end justify-between gap-4"><h2 className="font-display text-2xl font-bold">{d.orders}</h2>{orders.length > 5 && <Link href={href(lang, "/dashboard/payments")} className="font-semibold text-brand-600 hover:underline">{c.allPayments}</Link>}</div>
          <OrderTable lang={lang} t={t} orders={orders.slice(0, 5)} />
        </section>
      )}
    </div>
  );
}
