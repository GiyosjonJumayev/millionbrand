import Link from "next/link";
import { db } from "@/lib/db";
import { AdminNav } from "@/components/AdminNav";
import { AdminButton, AdminForm } from "@/components/AdminGrowth";
import { promoUses } from "@/lib/growth";
import { inventoryStats } from "@/lib/inventory";
import { PRICE_STEPS, money, priceStep } from "@/lib/config";
import { langOf } from "@/i18n/server";
import { fill, href, INTL, num } from "@/i18n/config";
import { adminPage } from "../guard";

export const dynamic = "force-dynamic";
export async function generateMetadata(props: PageProps<"/[lang]/admin/growth">) {
  const { t } = await langOf(props.params);
  return { title: t.growth.adminTab, robots: { index: false } };
}

export default async function Growth(props: PageProps<"/[lang]/admin/growth">) {
  const { lang, t } = await adminPage(props.params);
  const g = t.growth;
  const m = (c: number) => money(c, INTL[lang]);
  const d = db();
  const sold = inventoryStats().sold;
  const step = priceStep(sold);
  const promos = d.prepare("SELECT * FROM promo_codes ORDER BY active DESC, created_at DESC").all() as { code: string; percent: number; partner: string; max_uses: number | null; expires_at: string | null; active: number }[];
  const revenue = d.prepare(
    `SELECT kind, COUNT(*) n, COALESCE(SUM(amount_cents),0) cents FROM orders WHERE status = 'paid' GROUP BY kind`
  ).all() as { kind: string; n: number; cents: number }[];
  const total = revenue.reduce((a, r) => a + r.cents, 0);
  const upgrades = revenue.filter((r) => r.kind !== "placement").reduce((a, r) => a + r.cents, 0);
  const referrals = (d.prepare("SELECT COUNT(*) n, COALESCE(SUM(amount_cents),0) c FROM credits WHERE reason = 'referral'").get() as { n: number; c: number });
  const hunts = d.prepare("SELECT * FROM hunts ORDER BY id DESC LIMIT 10").all() as { id: number; name: string; starts_at: string; ends_at: string; active: number }[];
  const spots = d.prepare("SELECT s.*, b.name, b.slug FROM hunt_spots s JOIN brands b ON b.id = s.brand_id ORDER BY s.id").all() as { id: number; hunt_id: number; hint: string; prize: string; code: string; name: string; slug: string }[];
  const kinds = g.kinds as Record<string, string>;

  return (
    <div className="wrap py-10">
      <AdminNav lang={lang} t={t} active="growth" />
      <h1 className="mt-6 font-display text-[clamp(32px,4vw,44px)] font-extrabold leading-[1.05]">{g.adminTab}</h1>

      <dl className="mt-6 grid grid-cols-2 gap-4 md:grid-cols-4">
        {[[g.upgradeShare, total ? `${Math.round((upgrades / total) * 100)}%` : "—"], ...revenue.map((r) => [kinds[r.kind] ?? r.kind, `${m(r.cents)} · ${num(r.n, lang)}`]), [g.referralsPaid, `${num(referrals.n, lang)} · ${m(referrals.c)}`]].map(([l, v]) => (
          <div key={l} className="card p-4"><dt className="text-sm text-muted">{l}</dt><dd className="font-display text-xl font-bold">{v}</dd></div>
        ))}
      </dl>
      <p className="mt-2 text-sm text-muted">{g.upgradeGoal}</p>

      <section className="mt-10">
        <h2 className="font-display text-2xl font-bold">{g.priceSteps}</h2>
        <ol className="mt-3 grid gap-2 sm:grid-cols-4">
          {PRICE_STEPS.map((s, i) => (
            <li key={s.until} className={`rounded-xl p-4 ${s.cents === step.unitCents ? "bg-brand-600 text-white" : "bg-paper"}`}>
              <p className="font-display text-xl font-bold">{m(s.cents)}</p>
              <p className="text-sm opacity-80">{fill(g.stepRange, { from: num(i ? PRICE_STEPS[i - 1].until : 0, lang), to: num(s.until, lang) })}</p>
            </li>
          ))}
        </ol>
        <p className="mt-2 text-sm text-muted">{fill(g.soldNow, { n: num(sold, lang) })}</p>
      </section>

      <section className="mt-10">
        <h2 className="font-display text-2xl font-bold">{g.promoTitle}</h2>
        <p className="text-[15px] text-muted">{g.promoLead}</p>
        <AdminForm url="/api/admin/promos" submit={g.createCode} className="card mt-4 flex flex-wrap items-end gap-3 p-4">
          <div><label className="label" htmlFor="pc-code">{g.code}</label><input id="pc-code" name="code" required className="input w-40 uppercase" placeholder="TASHKENT20" /></div>
          <div><label className="label" htmlFor="pc-pct">{g.percentOff}</label><input id="pc-pct" name="percent" type="number" min={1} max={100} required className="input w-24" /></div>
          <div><label className="label" htmlFor="pc-partner">{g.partner}</label><input id="pc-partner" name="partner" className="input w-48" /></div>
          <div><label className="label" htmlFor="pc-max">{g.maxUses}</label><input id="pc-max" name="max_uses" type="number" min={1} className="input w-24" /></div>
          <div><label className="label" htmlFor="pc-exp">{g.endsOn}</label><input id="pc-exp" name="expires_at" type="date" className="input" /></div>
        </AdminForm>
        <ul className="mt-4 divide-y divide-line text-[15px]">
          {promos.map((p) => (
            <li key={p.code} className="flex flex-wrap items-center gap-3 py-2">
              <span className="font-mono font-bold">{p.code}</span>
              <span>−{p.percent}%</span>
              <span className="text-muted">{p.partner}</span>
              <span className="text-muted">{fill(g.uses, { n: promoUses(p.code), max: p.max_uses ?? "∞" })}</span>
              {p.expires_at && <span className="text-muted">{fill(g.until, { date: p.expires_at })}</span>}
              <span className="flex-1" />
              {p.active ? <AdminButton url="/api/admin/promos" body={{ deactivate: p.code }} label={g.deactivate} danger /> : <span className="text-sm text-muted">{g.inactive}</span>}
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-10">
        <h2 className="font-display text-2xl font-bold">{g.huntsTitle}</h2>
        <p className="text-[15px] text-muted">{g.huntsLead}</p>
        <AdminForm url="/api/admin/hunts" extra={{ action: "create" }} submit={g.createHunt} className="card mt-4 flex flex-wrap items-end gap-3 p-4">
          <div><label className="label" htmlFor="h-name">{g.huntName}</label><input id="h-name" name="name" required className="input w-64" /></div>
          <div><label className="label" htmlFor="h-s">{g.startsOn}</label><input id="h-s" name="starts" type="date" required className="input" /></div>
          <div><label className="label" htmlFor="h-e">{g.endsOn}</label><input id="h-e" name="ends" type="date" required className="input" /></div>
        </AdminForm>
        <div className="mt-4 space-y-4">
          {hunts.map((h) => (
            <article key={h.id} className="card p-4">
              <div className="flex flex-wrap items-center gap-3">
                <h3 className="font-display text-lg font-bold">{h.name}</h3>
                <span className="text-sm text-muted">{h.starts_at.slice(0, 10)} – {h.ends_at.slice(0, 10)}</span>
                <span className="flex-1" />
                {h.active ? <AdminButton url="/api/admin/hunts" body={{ action: "end", huntId: h.id }} label={g.endHunt} danger /> : <span className="text-sm text-muted">{g.inactive}</span>}
              </div>
              <ul className="mt-2 text-[15px]">
                {spots.filter((s) => s.hunt_id === h.id).map((s) => (
                  <li key={s.id} className="py-1"><Link href={href(lang, `/b/${s.slug}`)} className="font-semibold hover:underline">{s.name}</Link> · {s.hint} → {s.prize}{s.code ? ` (${s.code})` : ""}</li>
                ))}
              </ul>
              {h.active ? (
                <AdminForm url="/api/admin/hunts" extra={{ action: "spot", huntId: h.id }} submit={g.addSpot} className="mt-3 flex flex-wrap items-end gap-2">
                  <div><label className="label" htmlFor={`hs-${h.id}`}>{g.brandAddress}</label><input id={`hs-${h.id}`} name="slug" required className="input w-48" placeholder="silk-road-coffee" /></div>
                  <div><label className="label" htmlFor={`hh-${h.id}`}>{g.hint}</label><input id={`hh-${h.id}`} name="hint" required className="input w-64" /></div>
                  <div><label className="label" htmlFor={`hp-${h.id}`}>{g.prize}</label><input id={`hp-${h.id}`} name="prize" required className="input w-56" /></div>
                  <div><label className="label" htmlFor={`hc-${h.id}`}>{g.code}</label><input id={`hc-${h.id}`} name="code" className="input w-32" /></div>
                </AdminForm>
              ) : null}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
