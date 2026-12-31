"use client";

import { useState } from "react";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/config";
import type { Plan } from "@/lib/design";

type Paid = "plus" | "pro";
export type Prices = Record<Paid, { month: string; year: string }>;

/** The three page plans, paid once for a month or a year. */
export function PlanTab({ brandId, plan, until, prices, live, helper, ai, dirty, save }: { brandId: number; plan: Plan; until: string | null; prices: Prices; live: boolean; helper: boolean; ai: boolean; dirty: boolean; save: () => Promise<boolean> }) {
  const { t, lang } = useI18n();
  const g = t.builder;
  const [period, setPeriod] = useState<"month" | "year">("year");
  const [busy, setBusy] = useState<Paid | null>(null);
  const [err, setErr] = useState("");

  async function buy(kind: Paid) {
    setBusy(kind); setErr("");
    // Going to the checkout leaves the editor, so keep what was changed first.
    if (dirty && !(await save())) { setBusy(null); setErr(g.saveFirst); return; }
    const res = await fetch(`/api/brands/${brandId}/upgrades`, { method: "POST", body: JSON.stringify({ kind, period, lang }) }).catch(() => null);
    const j = await res?.json().catch(() => null);
    if (res?.ok) window.location.href = j.checkoutUrl;
    else { setBusy(null); setErr(j?.error ?? t.page.failed); }
  }

  return (
    <div>
      <h2 className="font-display text-2xl font-bold">{g.plansTitle}</h2>
      <p className="mt-1 text-muted">{g.plansLead}</p>
      {plan !== "free" && until && <p className="mt-3 rounded-xl bg-emerald-50 px-4 py-3 text-emerald-900" role="status" data-testid="plan-until">{fill(g.planUntil, { plan: plan === "pro" ? "Page Pro" : "Page Plus", date: until.slice(0, 10) })}</p>}
      <div className="mt-4 inline-flex rounded-xl bg-paper p-1" role="group" aria-label={g.period}>
        {(["month", "year"] as const).map((p) => <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)} className={`min-h-10 rounded-lg px-4 font-semibold ${period === p ? "bg-white shadow-sm" : "text-muted"}`}>{g.periods[p]}</button>)}
      </div>
      {err && <p role="alert" className="mt-3 text-red-700">{err}</p>}
      <div className="mt-4 space-y-4">
        {(["pro", "plus"] as const).map((k) => (
          <section key={k} className={`rounded-2xl p-5 ${k === "pro" ? "bg-ink text-white" : "border-2 border-sun"}`} data-testid={`plan-${k}`}>
            <h3 className="font-display text-xl font-bold">★ {k === "pro" ? "Page Pro" : "Page Plus"}</h3>
            <p className={k === "pro" ? "text-white/75" : "text-muted"}>{g.planFor[k]}</p>
            <p className="mt-2 font-display text-3xl font-extrabold">{prices[k][period]} <span className={`text-base font-medium ${k === "pro" ? "text-white/70" : "text-muted"}`}>/ {g.per[period]}</span></p>
            <ul className="mt-3 space-y-1.5">{[...g.planPoints[k], ...(k === "pro" && ai ? [t.assistant.planPoint] : [])].map((x) => <li key={x} className="flex gap-2"><span aria-hidden="true">✓</span>{x}</li>)}</ul>
            {helper ? <p className="mt-4 text-sm opacity-75" data-testid="owner-buys">{t.setup.ownerBuys}</p> : live
              ? <button type="button" className={`btn mt-4 w-full ${k === "pro" ? "btn-sun" : "btn-primary"}`} disabled={!!busy} data-testid={`buy-${k}`} onClick={() => buy(k)}>{busy === k ? t.page.opening : fill(plan === k ? g.extend : g.get, { plan: k === "pro" ? "Page Pro" : "Page Plus" })}</button>
              : <p className="mt-4 text-sm opacity-75">{g.afterLive}</p>}
          </section>
        ))}
        <section className="rounded-2xl border border-line p-5">
          <h3 className="font-display text-xl font-bold">{g.freeName}</h3>
          <p className="text-muted">{g.planFor.free}</p>
          <ul className="mt-3 space-y-1.5">{g.planPoints.free.map((x) => <li key={x} className="flex gap-2"><span aria-hidden="true">✓</span>{x}</li>)}</ul>
        </section>
      </div>
      <p className="mt-4 text-sm text-muted">{g.planNote}</p>
    </div>
  );
}
